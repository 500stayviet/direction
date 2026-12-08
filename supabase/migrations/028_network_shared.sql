-- =============================================================================
-- 028: 협업업체 공유(network_shared) + 계약완료 서버 기록
--
-- * customers / listed_properties 에 network_shared (기본 false) 추가
-- * network_shared 변경은 행 소유자만 (013 과 같은 관리 역할 예외)
-- * 계약완료 건은 팀 공유·협업 공유를 켤 수 없음 (DB 에서 차단)
-- * RPC (SECURITY INVOKER — RLS 그대로 적용, 소유자 행만 대상)
--     - set_entity_all_sharing_off(p_table, p_id)  : 팀·협업 공유 동시 해제
--     - complete_entity_contract(p_table, p_id)    : 계약완료 + 공유 해제 (원자적)
-- * 기존 미삭제 완료 건의 공유 값을 OFF 로 정리하고 완료일 추정값을 한 번 기록
--
-- 앱 배포 전에 먼저 적용합니다. 001~027 원본은 수정하지 않습니다.
-- =============================================================================

alter table public.customers
  add column if not exists network_shared boolean not null default false;

alter table public.listed_properties
  add column if not exists network_shared boolean not null default false;

-- -----------------------------------------------------------------------------
-- 기존 완료 건 정리 (트리거 생성 전에 실행)
--   완료일이 없으면 updated_at(없으면 created_at)을 정렬용 추정값으로 한 번만 기록
-- -----------------------------------------------------------------------------
update public.customers c
set
  workspace_shared = false,
  network_shared = false,
  payload = coalesce(c.payload, '{}'::jsonb)
    || jsonb_build_object('workspaceShared', false)
    || case
      when c.payload ? 'contractCompletedAt' then '{}'::jsonb
      else jsonb_build_object(
        'contractCompletedAt',
        to_char(
          coalesce(c.updated_at, c.created_at) at time zone 'utc',
          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
        )
      )
    end
where c.deleted_at is null
  and (c.payload ->> 'contractCompleted') = 'true';

update public.listed_properties p
set
  workspace_shared = false,
  network_shared = false,
  payload = coalesce(p.payload, '{}'::jsonb)
    || jsonb_build_object('workspaceShared', false)
    || case
      when p.payload ? 'contractCompletedAt' then '{}'::jsonb
      else jsonb_build_object(
        'contractCompletedAt',
        to_char(
          coalesce(p.updated_at, p.created_at) at time zone 'utc',
          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
        )
      )
    end
where p.deleted_at is null
  and (p.payload ->> 'contractCompleted') = 'true';

-- -----------------------------------------------------------------------------
-- 공유 가드 트리거
-- -----------------------------------------------------------------------------
-- 일반 UPDATE 는 행 잠금을 얻은 뒤의 최신 OLD 를 보므로, 동시 요청·오래된 화면의
-- 저장이 DB 의 완료 상태·서버 완료일·공유 값을 덮어쓰지 못한다.
--   * OLD 가 완료: 일반 저장은 완료 상태·완료일을 유지하고 두 공유를 OFF 로 고정
--   * 복구: restore_entity_contract RPC(소유자)만 app.restore_contract 로 허용
--   * 미완료 → 완료: 소유자만, 완료일은 항상 서버 시각 (클라이언트 값 무시)
--     소유자가 아니면 완료 전환을 되돌린다 (팀원 편집 저장은 그대로 성공)
create or replace function public.guard_entity_network_share()
returns trigger
language plpgsql
as $$
declare
  v_old_completed boolean;
  v_new_completed boolean;
  v_restore boolean;
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if coalesce(auth.role(), '') = 'service_role'
     or current_user in ('postgres', 'supabase_admin', 'service_role') then
    return NEW;
  end if;

  v_new_completed := (NEW.payload ->> 'contractCompleted') = 'true';

  if TG_OP = 'INSERT' then
    if NEW.network_shared is true and NEW.user_id is distinct from auth.uid() then
      raise exception '협업 공유는 등록자만 설정할 수 있습니다.';
    end if;
    if v_new_completed then
      -- 완료 상태로 새로 등록: 완료일은 서버 시각, 공유는 OFF
      if NEW.user_id is distinct from auth.uid() then
        raise exception '계약완료 등록은 등록자만 할 수 있습니다.';
      end if;
      NEW.network_shared := false;
      NEW.workspace_shared := false;
      NEW.payload := (coalesce(NEW.payload, '{}'::jsonb) - 'contractCompletedAt')
        || jsonb_build_object(
             'contractCompleted', true,
             'workspaceShared', false,
             'contractCompletedAt', v_now
           );
    end if;
  else
    v_old_completed := (OLD.payload ->> 'contractCompleted') = 'true';
    v_restore := coalesce(current_setting('app.restore_contract', true), '') = 'on';

    -- 공유 중 삭제 금지: 저장된 현재 공유 상태 기준(클라이언트 확인을 우회해도 차단)
    if OLD.deleted_at is null and NEW.deleted_at is not null
       and (OLD.workspace_shared is true or OLD.network_shared is true) then
      raise exception '공유를 모두 끈 후 삭제할 수 있습니다.';
    end if;

    if NEW.network_shared is distinct from OLD.network_shared
       and OLD.user_id is distinct from auth.uid() then
      raise exception '협업 공유는 등록자만 변경할 수 있습니다.';
    end if;

    if v_old_completed and v_restore then
      if OLD.user_id is distinct from auth.uid() then
        raise exception '계약완료 복구는 등록자만 할 수 있습니다.';
      end if;
      NEW.network_shared := false;
      NEW.workspace_shared := false;
      NEW.payload := (coalesce(NEW.payload, '{}'::jsonb) - 'contractCompletedAt')
        || jsonb_build_object('contractCompleted', false, 'workspaceShared', false);
      v_new_completed := false;
    elsif v_old_completed then
      -- 일반 저장: DB 의 완료 상태·완료일 유지, 공유 OFF
      NEW.network_shared := false;
      NEW.workspace_shared := false;
      NEW.payload := (coalesce(NEW.payload, '{}'::jsonb) - 'contractCompletedAt')
        || jsonb_build_object('contractCompleted', true, 'workspaceShared', false)
        || case
          when OLD.payload ? 'contractCompletedAt'
            then jsonb_build_object('contractCompletedAt', OLD.payload -> 'contractCompletedAt')
          else '{}'::jsonb
        end;
      v_new_completed := true;
    elsif v_new_completed then
      if OLD.user_id is distinct from auth.uid() then
        -- 팀원은 완료 전환 불가 — 편집 내용만 저장
        NEW.payload := (coalesce(NEW.payload, '{}'::jsonb) - 'contractCompletedAt')
          || jsonb_build_object('contractCompleted', false);
        v_new_completed := false;
      else
        NEW.network_shared := false;
        NEW.workspace_shared := false;
        NEW.payload := (coalesce(NEW.payload, '{}'::jsonb) - 'contractCompletedAt')
          || jsonb_build_object(
               'contractCompleted', true,
               'workspaceShared', false,
               'contractCompletedAt', v_now
             );
      end if;
    end if;
  end if;

  -- 계약완료 건은 어떤 공유도 켤 수 없다 (INSERT 포함 최종 방어선)
  if v_new_completed
     and (NEW.network_shared is true or NEW.workspace_shared is true) then
    raise exception '계약완료된 항목은 공유할 수 없습니다.';
  end if;

  return NEW;
end;
$$;

drop trigger if exists customers_guard_network_share on public.customers;
create trigger customers_guard_network_share
  before insert or update on public.customers
  for each row
  execute procedure public.guard_entity_network_share();

drop trigger if exists listed_properties_guard_network_share on public.listed_properties;
create trigger listed_properties_guard_network_share
  before insert or update on public.listed_properties
  for each row
  execute procedure public.guard_entity_network_share();

-- -----------------------------------------------------------------------------
-- 모든 공유 끄기 — 두 컬럼과 payload.workspaceShared 를 한 UPDATE 로
-- 반환: 변경된 행의 jsonb (없으면 null)
-- -----------------------------------------------------------------------------
create or replace function public.set_entity_all_sharing_off(
  p_table text,
  p_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if p_table not in ('customers', 'listed_properties') then
    raise exception '지원하지 않는 대상입니다.';
  end if;

  execute format(
    'update public.%I as t
        set workspace_shared = false,
            network_shared = false,
            payload = coalesce(t.payload, ''{}''::jsonb)
              || jsonb_build_object(''workspaceShared'', false),
            updated_at = now()
      where t.user_id = auth.uid()
        and t.id = $1
        and t.deleted_at is null
      returning to_jsonb(t)',
    p_table
  )
  into result
  using p_id;

  return result;
end;
$$;

-- -----------------------------------------------------------------------------
-- 계약완료 — 완료 상태·서버 시각·공유 OFF 를 한 UPDATE 로 (재요청 시 최초 시각 유지)
-- -----------------------------------------------------------------------------
create or replace function public.complete_entity_contract(
  p_table text,
  p_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if p_table not in ('customers', 'listed_properties') then
    raise exception '지원하지 않는 대상입니다.';
  end if;

  execute format(
    'update public.%I as t
        set workspace_shared = false,
            network_shared = false,
            payload = coalesce(t.payload, ''{}''::jsonb)
              || jsonb_build_object(
                   ''contractCompleted'', true,
                   ''workspaceShared'', false,
                   ''contractCompletedAt'',
                   coalesce(
                     t.payload -> ''contractCompletedAt'',
                     to_jsonb(to_char(now() at time zone ''utc'',
                                      ''YYYY-MM-DD"T"HH24:MI:SS.MS"Z"''))
                   )
                 ),
            updated_at = now()
      where t.user_id = auth.uid()
        and t.id = $1
        and t.deleted_at is null
      returning to_jsonb(t)',
    p_table
  )
  into result
  using p_id;

  return result;
end;
$$;

-- -----------------------------------------------------------------------------
-- 복구/수정 — 소유자의 명시적 동작. 완료 상태·완료일 해제, 두 공유 OFF 유지.
-- p_payload 는 복구와 함께 저장할 편집 내용(한 UPDATE 로 원자적 반영)
-- -----------------------------------------------------------------------------
create or replace function public.restore_entity_contract(
  p_table text,
  p_id text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  result jsonb;
  v_completed boolean;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if p_table not in ('customers', 'listed_properties') then
    raise exception '지원하지 않는 대상입니다.';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception '저장할 내용이 올바르지 않습니다.';
  end if;

  -- 실제 완료된 소유자의 미삭제 행만 복구 대상 (행 잠금으로 동시 요청 직렬화)
  execute format(
    'select (t.payload ->> ''contractCompleted'') = ''true''
       from public.%I as t
      where t.user_id = auth.uid()
        and t.id = $1
        and t.deleted_at is null
      for update',
    p_table
  )
  into v_completed
  using p_id;

  if v_completed is null then
    raise exception '복구할 수 있는 항목이 없습니다.';
  end if;
  if v_completed is not true then
    raise exception '이미 복구된 항목입니다.';
  end if;

  -- 이 트랜잭션 안에서만 유효 (set_config 세 번째 인자 true)
  perform set_config('app.restore_contract', 'on', true);

  execute format(
    'update public.%I as t
        set workspace_shared = false,
            network_shared = false,
            payload = ($2 - ''contractCompletedAt'')
              || jsonb_build_object(
                   ''contractCompleted'', false,
                   ''workspaceShared'', false
                 ),
            updated_at = now()
      where t.user_id = auth.uid()
        and t.id = $1
        and t.deleted_at is null
        and (t.payload ->> ''contractCompleted'') = ''true''
      returning to_jsonb(t)',
    p_table
  )
  into result
  using p_id, p_payload;

  perform set_config('app.restore_contract', 'off', true);
  return result;
end;
$$;

revoke all on function public.restore_entity_contract(text, text, jsonb) from public;
revoke all on function public.restore_entity_contract(text, text, jsonb) from anon;
grant execute on function public.restore_entity_contract(text, text, jsonb) to authenticated;

revoke all on function public.set_entity_all_sharing_off(text, text) from public;
revoke all on function public.set_entity_all_sharing_off(text, text) from anon;
grant execute on function public.set_entity_all_sharing_off(text, text) to authenticated;

revoke all on function public.complete_entity_contract(text, text) from public;
revoke all on function public.complete_entity_contract(text, text) from anon;
grant execute on function public.complete_entity_contract(text, text) to authenticated;
