-- =============================================================================
-- 035: 계정 전화번호(profiles.phone) 공개 동의   ※ 미적용 — Codex 격리 검증 후 별도 승인으로 적용
--
-- * 별도 업무 번호 대신 가입·계정에 등록한 profiles.phone 하나만 공개 연락처 후보로 쓴다.
-- * profile_public_contacts: 계정당 한 행. 번호 자체는 저장하지 않고(profiles 가 유일한 출처)
--   "동의 당시 번호(consented_phone)"만 비교용으로 남긴다. 서버가 읽을 때 현재 profiles.phone 과
--   일치할 때만 공개한다(서버 판단은 publicContact.ts).
-- * profiles.phone 이 바뀌거나 지워지면 트리거가 동의를 해제하고 version 을 올린다.
--   원래 번호로 되돌려도 consented_phone 이 비워져 있으므로 재동의가 필요하다.
-- * 기존 agency_public_contacts(031)는 읽지도, 복사하지도, 삭제하지도 않는다.
--   기존 계정은 행이 없으므로 자동 공개되지 않는다(백필 없음).
-- * 읽기 일관성: 공개 조회는 public_agency_phones() 한 문장(= 하나의 스냅샷)에서 동의 행과 현재 profiles.phone 을
--   조인해 (동의 ON 이고 동의 번호 = 현재 번호)인 번호만 돌려준다. 앱이 두 테이블을 따로 읽지 않는다.
-- * 서버 전용: anon/authenticated 에 권한을 주지 않는다. 001~034 원본은 수정하지 않는다.
-- * 잠금 순서: 항상 profiles 행 → profile_public_contacts 행 (RPC·트리거 모두 동일, 교착 방지)
-- =============================================================================

create table if not exists public.profile_public_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  consent boolean not null default false,
  consented_phone text check (consented_phone is null or consented_phone ~ '^[0-9]{8,11}$'),
  consented_at timestamptz,
  updated_at timestamptz not null default now(),
  -- 동의·번호 변경 때마다 +1 — 화면이 확인한 상태와 비교해 오래된 요청이 덮어쓰지 못하게 한다
  version bigint not null default 1,
  constraint profile_public_contacts_consent_has_phone
    check (consent = false or consented_phone is not null)
);

alter table public.profile_public_contacts enable row level security;

drop policy if exists "profile_public_contacts_select_own" on public.profile_public_contacts;
create policy "profile_public_contacts_select_own"
  on public.profile_public_contacts for select
  using (auth.uid() = user_id);

revoke all on table public.profile_public_contacts from anon, authenticated;
grant all on table public.profile_public_contacts to service_role;

-- -----------------------------------------------------------------------------
-- 번호 정규화 — 앱의 normalizePublicPhone 과 같은 기준:
-- 숫자·하이픈·ASCII 공백류(space \t \n \v \f \r)만 허용(NBSP 등 그 외 문자가 하나라도 있으면 무효)하고,
-- 숫자가 8~11자리일 때만 유효. 로케일에 따라 달라지는 [:space:] 대신 문자를 명시한다.
-- -----------------------------------------------------------------------------
create or replace function public.profile_phone_digits(p_phone text)
returns text
language sql
immutable
set search_path = pg_catalog, public
as $$
  select case
    when p_phone is null then null
    when p_phone ~ '[^0-9 \t\n\v\f\r-]' then null
    when regexp_replace(p_phone, '[^0-9]', '', 'g') ~ '^[0-9]{8,11}$'
      then regexp_replace(p_phone, '[^0-9]', '', 'g')
    else null
  end;
$$;

revoke all on function public.profile_phone_digits(text) from public, anon, authenticated;
grant execute on function public.profile_phone_digits(text) to service_role;

-- -----------------------------------------------------------------------------
-- profiles.phone 변경·삭제 시 동의 무효화 트리거
--   어떤 경로(앱 API, 관리자, admin_upsert_profile RPC, 직접 SQL)로 바뀌어도 동일하게 동작한다.
--   정규화한 번호가 달라질 때만 해제(서식만 다른 변경은 유지). 행이 없으면 아무것도 하지 않는다.
--   동의가 꺼져 있어도 version 은 올려 이전에 확인한 동의 요청을 무효화한다.
-- -----------------------------------------------------------------------------
create or replace function public.invalidate_profile_public_contact()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if public.profile_phone_digits(old.phone) is distinct from public.profile_phone_digits(new.phone) then
    update public.profile_public_contacts
       set consent = false, consented_phone = null, consented_at = null,
           version = version + 1, updated_at = now()
     where user_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.invalidate_profile_public_contact() from public, anon, authenticated;

drop trigger if exists trg_invalidate_profile_public_contact on public.profiles;
create trigger trg_invalidate_profile_public_contact
  after update of phone on public.profiles
  for each row
  execute function public.invalidate_profile_public_contact();

-- -----------------------------------------------------------------------------
-- save_profile_public_contact — 계정별 원자적 동의 저장 (서버 전용 RPC)
--   p_op: 'consent_on' | 'consent_off'
--   * profiles 행을 FOR UPDATE 로 잠근 뒤 동의 행을 FOR UPDATE — 동시 프로필 변경과 직렬화된다.
--   * consent_on: 서버가 현재 profiles.phone 을 직접 읽어 정규화하고, 화면이 확인한 번호(p_expected_phone)와
--     버전(p_expected_version; 행 없음=0)이 최신과 일치할 때만 동의한다. 번호 없음/무효는 PC002,
--     확인값 누락은 PC003, 불일치는 PC001. 동의 번호는 호출자가 아니라 DB 의 현재 번호로 기록한다.
--   * consent_off: 확인값 없이 항상 허용하고 이미 비공개여도 version 을 올린다(행이 없으면 만든다).
--   * 반환: 저장 후 행(jsonb).
-- -----------------------------------------------------------------------------
create or replace function public.save_profile_public_contact(
  p_user_id uuid,
  p_op text,
  p_expected_phone text,
  p_expected_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  prof_phone text;
  digits text;
  cur public.profile_public_contacts%rowtype;
  found_row boolean;
begin
  if p_user_id is null or p_op is null then
    raise exception 'invalid_contact' using errcode = 'PC003';
  end if;

  select phone into prof_phone from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'no_profile' using errcode = 'PC002';
  end if;
  digits := public.profile_phone_digits(prof_phone);

  select * into cur from public.profile_public_contacts where user_id = p_user_id for update;
  found_row := found;

  if p_op = 'consent_off' then
    if not found_row then
      insert into public.profile_public_contacts (user_id) values (p_user_id)
      returning * into cur;
      return to_jsonb(cur);
    end if;
    update public.profile_public_contacts
       set consent = false, consented_phone = null, consented_at = null,
           version = version + 1, updated_at = now()
     where user_id = p_user_id
     returning * into cur;
    return to_jsonb(cur);

  elsif p_op = 'consent_on' then
    if p_expected_version is null or p_expected_phone is null then
      raise exception 'invalid_contact' using errcode = 'PC003';
    end if;
    if digits is null then
      raise exception 'no_phone' using errcode = 'PC002';
    end if;
    if digits <> p_expected_phone
       or p_expected_version <> (case when found_row then cur.version else 0 end) then
      raise exception 'contact_conflict' using errcode = 'PC001';
    end if;
    if found_row and cur.consent and cur.consented_phone = digits then
      return to_jsonb(cur);
    end if;
    if not found_row then
      insert into public.profile_public_contacts (user_id, consent, consented_phone, consented_at)
      values (p_user_id, true, digits, now())
      returning * into cur;
      return to_jsonb(cur);
    end if;
    update public.profile_public_contacts
       set consent = true, consented_phone = digits, consented_at = now(),
           version = version + 1, updated_at = now()
     where user_id = p_user_id
     returning * into cur;
    return to_jsonb(cur);
  end if;

  raise exception 'invalid_contact' using errcode = 'PC003';
end;
$$;

-- -----------------------------------------------------------------------------
-- public_agency_phones — 공개해도 되는 번호만 한 문장(하나의 스냅샷)으로 조회 (서버 전용)
--   동의 ON + 동의 당시 번호 = 현재 profiles.phone(정규화) 일 때만 행을 돌려준다. 동의가 없거나 철회/번호 변경/
--   삭제/원복 후 재동의 전이면 행이 없다. 반환 번호는 정규화된 숫자뿐이며 다른 개인정보는 돌려주지 않는다.
-- -----------------------------------------------------------------------------
create or replace function public.public_agency_phones(p_user_ids uuid[])
returns table (user_id uuid, phone text)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select c.user_id, c.consented_phone
    from public.profile_public_contacts c
    join public.profiles p on p.id = c.user_id
   where c.user_id = any (p_user_ids)
     and c.consent = true
     and c.consented_phone is not null
     and public.profile_phone_digits(p.phone) = c.consented_phone;
$$;

revoke all on function public.public_agency_phones(uuid[]) from public, anon, authenticated;
grant execute on function public.public_agency_phones(uuid[]) to service_role;

revoke all on function public.save_profile_public_contact(uuid, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.save_profile_public_contact(uuid, text, text, bigint)
  to service_role;

-- =============================================================================
-- SQL 검증 기준 (적용 전 격리 DB 에서 Codex 가 확인)
--  1. authenticated/anon 으로 profile_public_contacts SELECT·INSERT·UPDATE·DELETE 및 RPC 실행이 모두 거부된다.
--  2. consent=true 인데 consented_phone 이 null 인 행, 숫자 8~11자리가 아닌 consented_phone 은 거부된다.
--  3. 계정(auth.users) 삭제 시 행이 함께 삭제된다(cascade).
--  4. 마이그레이션 적용만으로 어떤 계정도 공개되지 않는다(행 0건, 031 데이터 복사 없음).
--  5. profiles.phone 을 다른 번호/빈 값으로 바꾸면 consent=false·consented_phone=null·version+1.
--     서식만 다른 변경(02-1234-5678 ↔ 0212345678)은 유지. 원래 번호로 되돌려도 재동의 전에는 공개되지 않는다.
--     update-profile/admin_upsert_profile/직접 UPDATE 모두 동일.
--  6. consent_on: 확인 번호가 현재 profiles.phone 과 다르거나 version 이 오래되면 PC001, 번호 없음 PC002,
--     확인값 누락 PC003. 동의 번호는 DB 의 현재 번호로 기록된다.
--  7. consent_on 과 profiles.phone 변경을 동시에 실행해도 교착 없이 직렬화되고,
--     결과가 (동의 후 해제) 또는 (변경 후 PC001) 중 하나이며 옛 번호로 동의가 남지 않는다.
--  8. consent_off 는 항상 성공하고 이미 비공개·행 없음이어도 version 이 오른다.
--  9. public_agency_phones: service_role 만 실행(anon/authenticated 거부). 미동의·철회·번호 변경·삭제·원복(재동의 전)·
--     NBSP 등 허용 외 문자 번호는 행이 없고, 동의 + 현재 번호 일치만 정규화된 번호를 돌려준다. 다른 컬럼을 노출하지 않는다.
-- 10. profile_phone_digits: TS normalizePublicPhone 과 같은 경계(숫자·하이픈·ASCII 공백류만, 8~11자리, NBSP 무효).
-- =============================================================================
