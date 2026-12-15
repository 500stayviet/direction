-- PLAN [I]: 상세 화면의 협업 매칭 "변경 확인"용 버전 기록. ※ 미적용 — 검증 후 별도 승인으로 적용
--
-- * scope: property(고객 상세의 매물 후보) · customer(매물 상세의 고객 후보) · agency(공개 업체 정보)
-- * (scope, owner_id) 한 행씩 둔다. 읽는 값은 "요청자를 뺀 소유자들의 합"이라 늘어나기만 하고,
--   서로 다른 계정의 저장이 같은 행 잠금을 기다리지 않으며, 본인의 저장은 본인 버전을 바꾸지 않는다.
-- * owner_id 에 FK 를 두지 않는다 — 계정 삭제 때 행이 사라지면 합이 줄어 이전 값과 겹칠 수 있다.
-- * 업무 데이터와 같은 트랜잭션에서 올라가므로 커밋 전 버전이 먼저 보이지 않는다.
-- * 서버 전용(service_role). 001~045 원본은 수정하지 않는다.
begin;

create table if not exists public.network_match_revisions (
  scope text not null check (scope in ('property','customer','agency')),
  owner_id uuid not null,
  revision bigint not null default 1,
  primary key (scope, owner_id)
);
alter table public.network_match_revisions enable row level security;
revoke all on public.network_match_revisions from public, anon, authenticated;
grant all on public.network_match_revisions to service_role;

create or replace function public.bump_network_match_revisions(p_scope text, p_owners uuid[])
returns void language sql security definer set search_path = pg_catalog, public as $$
  insert into public.network_match_revisions as r (scope, owner_id)
  select p_scope, o.uid
  from (select distinct unnest(p_owners) as uid) o
  where o.uid is not null
  order by o.uid
  on conflict (scope, owner_id) do update set revision = r.revision + 1;
$$;
revoke all on function public.bump_network_match_revisions(text,uuid[]) from public, anon, authenticated;

-- 서버 조회(publicNetworkMatch.ts)의 후보 자격 중 행만으로 정해지는 부분
create or replace function public.network_match_is_candidate(p_shared boolean, p_deleted_at timestamptz, p_payload jsonb)
returns boolean language sql immutable set search_path = pg_catalog, public as $$
  select coalesce(p_shared, false)
     and p_deleted_at is null
     and (p_payload->'contractCompleted') is distinct from 'true'::jsonb;
$$;
revoke all on function public.network_match_is_candidate(boolean,timestamptz,jsonb) from public, anon, authenticated;

-- 후보였거나 후보가 된 행의 의미 있는 변화만 올린다(updatedAt 만 바뀐 저장은 제외).
create or replace function public.network_match_candidates_changed()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_owners uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct n.user_id) into v_owners from new_rows n
    where public.network_match_is_candidate(n.network_shared, n.deleted_at, n.payload);
  elsif tg_op = 'DELETE' then
    select array_agg(distinct o.user_id) into v_owners from old_rows o
    where public.network_match_is_candidate(o.network_shared, o.deleted_at, o.payload);
  else
    select array_agg(distinct coalesce(n.user_id, o.user_id)) into v_owners
    from old_rows o
    full join new_rows n on n.user_id = o.user_id and n.id = o.id
    where (public.network_match_is_candidate(o.network_shared, o.deleted_at, o.payload)
        or public.network_match_is_candidate(n.network_shared, n.deleted_at, n.payload))
      and row(o.network_shared, o.deleted_at is null, o.workspace_id, o.workspace_shared,
              case when jsonb_typeof(o.payload) = 'object' then o.payload - 'updatedAt' else o.payload end)
          is distinct from
          row(n.network_shared, n.deleted_at is null, n.workspace_id, n.workspace_shared,
              case when jsonb_typeof(n.payload) = 'object' then n.payload - 'updatedAt' else n.payload end);
  end if;
  if v_owners is not null then
    perform public.bump_network_match_revisions(
      case when tg_table_name = 'customers' then 'customer' else 'property' end, v_owners);
  end if;
  return null;
end;
$$;
revoke all on function public.network_match_candidates_changed() from public, anon, authenticated;

-- transition table 트리거는 이벤트마다 따로 만들어야 한다.
drop trigger if exists network_match_rev_insert on public.customers;
create trigger network_match_rev_insert after insert on public.customers
  referencing new table as new_rows for each statement execute function public.network_match_candidates_changed();
drop trigger if exists network_match_rev_update on public.customers;
create trigger network_match_rev_update after update on public.customers
  referencing old table as old_rows new table as new_rows for each statement execute function public.network_match_candidates_changed();
drop trigger if exists network_match_rev_delete on public.customers;
create trigger network_match_rev_delete after delete on public.customers
  referencing old table as old_rows for each statement execute function public.network_match_candidates_changed();

drop trigger if exists network_match_rev_insert on public.listed_properties;
create trigger network_match_rev_insert after insert on public.listed_properties
  referencing new table as new_rows for each statement execute function public.network_match_candidates_changed();
drop trigger if exists network_match_rev_update on public.listed_properties;
create trigger network_match_rev_update after update on public.listed_properties
  referencing old table as old_rows new table as new_rows for each statement execute function public.network_match_candidates_changed();
drop trigger if exists network_match_rev_delete on public.listed_properties;
create trigger network_match_rev_delete after delete on public.listed_properties
  referencing old table as old_rows for each statement execute function public.network_match_candidates_changed();

-- 공개 상호(프로필 행 생성·삭제 포함). 전화번호 변경은 035 트리거가 동의 행을 바꾸므로 아래 동의 트리거가 반영한다.
create or replace function public.network_match_profile_changed()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_owners uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(n.id) into v_owners from new_rows n
    where nullif(btrim(n.shop_name), '') is not null;
  elsif tg_op = 'DELETE' then
    select array_agg(o.id) into v_owners from old_rows o
    where nullif(btrim(o.shop_name), '') is not null;
  else
    select array_agg(n.id) into v_owners
    from old_rows o join new_rows n on n.id = o.id
    where o.shop_name is distinct from n.shop_name;
  end if;
  if v_owners is not null then
    perform public.bump_network_match_revisions('agency', v_owners);
  end if;
  return null;
end;
$$;
revoke all on function public.network_match_profile_changed() from public, anon, authenticated;
drop trigger if exists network_match_rev_insert on public.profiles;
create trigger network_match_rev_insert after insert on public.profiles
  referencing new table as new_rows for each statement execute function public.network_match_profile_changed();
drop trigger if exists network_match_rev_update on public.profiles;
create trigger network_match_rev_update after update on public.profiles
  referencing old table as old_rows new table as new_rows for each statement execute function public.network_match_profile_changed();
drop trigger if exists network_match_rev_delete on public.profiles;
create trigger network_match_rev_delete after delete on public.profiles
  referencing old table as old_rows for each statement execute function public.network_match_profile_changed();

create or replace function public.network_match_consent_changed()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_owners uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(n.user_id) into v_owners from new_rows n where n.consent;
  elsif tg_op = 'DELETE' then
    select array_agg(o.user_id) into v_owners from old_rows o where o.consent;
  else
    select array_agg(n.user_id) into v_owners
    from old_rows o join new_rows n on n.user_id = o.user_id
    where (o.consent or n.consent)
      and row(o.consent, o.consented_phone) is distinct from row(n.consent, n.consented_phone);
  end if;
  if v_owners is not null then
    perform public.bump_network_match_revisions('agency', v_owners);
  end if;
  return null;
end;
$$;
revoke all on function public.network_match_consent_changed() from public, anon, authenticated;
drop trigger if exists network_match_rev_insert on public.profile_public_contacts;
create trigger network_match_rev_insert after insert on public.profile_public_contacts
  referencing new table as new_rows for each statement execute function public.network_match_consent_changed();
drop trigger if exists network_match_rev_update on public.profile_public_contacts;
create trigger network_match_rev_update after update on public.profile_public_contacts
  referencing old table as old_rows new table as new_rows for each statement execute function public.network_match_consent_changed();
drop trigger if exists network_match_rev_delete on public.profile_public_contacts;
create trigger network_match_rev_delete after delete on public.profile_public_contacts
  referencing old table as old_rows for each statement execute function public.network_match_consent_changed();

-- 한 문장(하나의 스냅샷)으로 후보·업체 버전을 읽는다.
create or replace function public.network_match_revision(p_viewer uuid, p_scope text)
returns table (candidates bigint, agencies bigint)
language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce(sum(r.revision) filter (where r.scope = p_scope), 0)::bigint,
         coalesce(sum(r.revision) filter (where r.scope = 'agency'), 0)::bigint
  from public.network_match_revisions r
  where r.owner_id <> p_viewer and r.scope in (p_scope, 'agency');
$$;
revoke all on function public.network_match_revision(uuid,text) from public, anon, authenticated;
grant execute on function public.network_match_revision(uuid,text) to service_role;

commit;
