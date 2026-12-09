-- =============================================================================
-- 031: 협력업체 공개 업무 연락처 (선택, 기본 OFF)   ※ 미적용 — Codex 검수 후 적용
--
-- * agency_public_contacts: 계정(user_id)당 한 행. 로그인 전화번호(profiles.phone)와 등록 전화번호와
--   분리된, 사용자가 직접 입력한 업무용 번호 + 협력업체 공개 동의.
-- * 번호는 consent=true 이고 consented_phone 이 현재 phone 과 같을 때만 공개된다.
--   번호가 바뀌면(서버가 consent=false, consented_phone=null 로 내린다) 다시 동의해야 하고,
--   혹시 서버가 놓쳐도 consented_phone 불일치로 공개되지 않는다.
-- * 서버 전용: anon/authenticated 에 권한을 주지 않는다(번호는 동의 상태와 함께 서버가 판단해 응답한다).
--   RLS 와 소유자 정책은 방어선으로 유지한다.
--
-- profiles / user_ui_prefs(JSON) 는 건드리지 않는다. 030 이후에 적용합니다. 001~030 원본은 수정하지 않습니다.
-- =============================================================================

create table if not exists public.agency_public_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- phone 이 null 인 행 = 번호 없음(삭제됨). 삭제해도 행과 version 을 남겨 재등록 시 이전 버전이 재사용되지 않게 한다
  phone text check (phone is null or phone ~ '^[0-9]{8,11}$'),
  consent boolean not null default false,
  consented_phone text check (consented_phone is null or consented_phone ~ '^[0-9]{8,11}$'),
  consented_at timestamptz,
  updated_at timestamptz not null default now(),
  -- 번호·동의가 바뀔 때마다 +1 — 화면이 확인한 상태와 비교해 오래된 요청이 덮어쓰지 못하게 한다
  version bigint not null default 1,
  -- 동의가 켜져 있으면 동의 당시 번호가 있어야 한다
  constraint agency_public_contacts_consent_has_phone
    check (consent = false or (phone is not null and consented_phone is not null and consented_phone = phone))
);

alter table public.agency_public_contacts enable row level security;

drop policy if exists "agency_public_contacts_select_own" on public.agency_public_contacts;
create policy "agency_public_contacts_select_own"
  on public.agency_public_contacts for select
  using (auth.uid() = user_id);

revoke all on table public.agency_public_contacts from anon, authenticated;
grant all on table public.agency_public_contacts to service_role;

-- -----------------------------------------------------------------------------
-- save_agency_public_contact — 계정별 원자적 저장 (서버 전용 RPC)
--   p_op: 'set_phone' | 'delete' | 'consent_on' | 'consent_off'
--   * 계정 단위 advisory lock + 행 FOR UPDATE 로 동시 요청을 직렬화한다.
--   * version 은 계정당 단조 증가하며 행을 지우지 않는다(번호 삭제 = phone null 로 비우고 version 유지·증가).
--     행이 없는 상태는 version 0 으로 본다. 번호 삭제 후 재등록에서도 이전 확인 버전이 통하지 않는다.
--   * set_phone 은 p_expected_version(필수), consent_on 은 p_expected_version 과 p_expected_phone(필수) 이
--     DB 최신 상태와 일치할 때만. 누락은 PC003, 불일치는 PC001.
--   * delete / consent_off 는 확인값 없이 항상 허용하고, 이미 비공개·번호 없음이어도 version 을 올려
--     이전에 확인한 동의 요청을 무효화한다. 삭제 시 번호·동의 정보는 제거된다.
--   * 번호가 바뀌면 동의는 항상 해제된다.
--   * 반환: 저장 후 행(jsonb, 번호 없음이면 phone null).
-- -----------------------------------------------------------------------------
create or replace function public.save_agency_public_contact(
  p_user_id uuid,
  p_op text,
  p_phone text,
  p_expected_phone text,
  p_expected_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  cur public.agency_public_contacts%rowtype;
  found_row boolean;
begin
  if p_user_id is null or p_op is null then
    raise exception 'invalid_contact' using errcode = 'PC003';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('agency_public_contact:' || p_user_id::text, 0));
  select * into cur from public.agency_public_contacts where user_id = p_user_id for update;
  found_row := found;

  if p_op = 'delete' or p_op = 'consent_off' then
    if not found_row then
      insert into public.agency_public_contacts (user_id, phone) values (p_user_id, null)
      returning * into cur;
      return to_jsonb(cur);
    end if;
    update public.agency_public_contacts
       set phone = case when p_op = 'delete' then null else phone end,
           consent = false, consented_phone = null, consented_at = null,
           version = version + 1, updated_at = now()
     where user_id = p_user_id
     returning * into cur;
    return to_jsonb(cur);

  elsif p_op = 'consent_on' then
    if p_expected_version is null or p_expected_phone is null then
      raise exception 'invalid_contact' using errcode = 'PC003';
    end if;
    if not found_row
       or cur.phone is null
       or cur.phone <> p_expected_phone
       or cur.version <> p_expected_version then
      raise exception 'contact_conflict' using errcode = 'PC001';
    end if;
    if cur.consent and cur.consented_phone = cur.phone then
      return to_jsonb(cur);
    end if;
    update public.agency_public_contacts
       set consent = true, consented_phone = phone, consented_at = now(),
           version = version + 1, updated_at = now()
     where user_id = p_user_id
     returning * into cur;
    return to_jsonb(cur);

  elsif p_op = 'set_phone' then
    if p_expected_version is null or p_phone is null or p_phone !~ '^[0-9]{8,11}$' then
      raise exception 'invalid_phone' using errcode = 'PC003';
    end if;
    if p_expected_version <> (case when found_row then cur.version else 0 end) then
      raise exception 'contact_conflict' using errcode = 'PC001';
    end if;
    if not found_row then
      insert into public.agency_public_contacts (user_id, phone)
      values (p_user_id, p_phone)
      returning * into cur;
      return to_jsonb(cur);
    end if;
    if cur.phone is not distinct from p_phone then
      return to_jsonb(cur);
    end if;
    -- 번호가 바뀌면 공개 동의를 해제해 다시 확인받는다
    update public.agency_public_contacts
       set phone = p_phone, consent = false, consented_phone = null, consented_at = null,
           version = version + 1, updated_at = now()
     where user_id = p_user_id
     returning * into cur;
    return to_jsonb(cur);
  end if;

  raise exception 'invalid_contact' using errcode = 'PC003';
end;
$$;

revoke all on function public.save_agency_public_contact(uuid, text, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.save_agency_public_contact(uuid, text, text, text, bigint)
  to service_role;

-- =============================================================================
-- SQL 검증 기준 (적용 전 격리 DB 에서 Codex 가 확인)
--  1. authenticated/anon 으로 SELECT·INSERT·UPDATE·DELETE 가 모두 거부된다. service_role 만 가능하다.
--  2. phone 은 null(번호 없음) 또는 숫자 8~11자리만, consent=true 인데 consented_phone 이 phone 과 다른 행은 거부된다.
--  3. 계정 삭제 시 행이 함께 삭제된다(cascade).
--  5. save_agency_public_contact 는 service_role 만 실행하고 authenticated/anon 실행은 거부된다.
--  6. 같은 계정에 번호 변경·동의 ON·동의 OFF·삭제를 동시에 보내도 직렬화되고,
--     오래된 expected_phone/expected_version 의 consent_on·set_phone 은 PC001 로 거부된다.
--  7. 번호가 바뀌면 consent=false·consented_phone=null 이 되고, 삭제(phone null, version 유지·증가) 후 재등록에서도
--     삭제 이전에 확인한 version 의 set_phone/consent_on 은 PC001 로 거부된다. 비공개·번호 없음 상태의 OFF/삭제도 version 이 오른다.
--  8. set_phone/consent_on 에 p_expected_version(및 consent_on 의 p_expected_phone) 이 null 이면 PC003 으로 거부된다.
--  4. 기존 profiles.phone 값은 이 테이블로 복사되지 않는다(마이그레이션에 백필 없음).
-- =============================================================================
