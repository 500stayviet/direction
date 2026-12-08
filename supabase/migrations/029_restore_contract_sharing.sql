-- =============================================================================
-- 029: 계약완료 복구 시 공유 범위 다시 선택
--
-- * restore_entity_contract 에 p_network_shared / p_workspace_shared 추가 (5 인자)
--   - 소유자·미삭제·완료 상태 검증과 행 잠금은 028 과 같다
--   - 팀 공유는 소유자가 해당 행의 워크스페이스 소속일 때만 허용, 아니면 OFF
--   - 완료 해제·편집 내용·공유 두 값을 한 UPDATE 로 원자적 반영, 반환 행 그대로
-- * 가드 트리거: 복구 시 두 공유를 무조건 OFF 로 고정하던 부분을 RPC 가 정한 값으로 대체
--   (트랜잭션 로컬 설정 app.restore_network_shared / app.restore_workspace_shared)
--   공유 중 삭제 금지 검사를 함께 포함한다 (028 원본은 수정하지 않는다)
-- * 기존 3 인자 restore_entity_contract 는 유지 — 두 공유 OFF 로 복구
--
-- 028 이후에 적용합니다. 001~028 원본은 수정하지 않습니다.
-- =============================================================================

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

    -- 공유 중 삭제 금지: 저장된 현재 공유 상태 기준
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
      -- 복구 RPC 가 정한 공유 값만 반영한다 (설정이 없으면 OFF)
      NEW.network_shared :=
        coalesce(current_setting('app.restore_network_shared', true), '') = 'on';
      NEW.workspace_shared :=
        coalesce(current_setting('app.restore_workspace_shared', true), '') = 'on'
        and OLD.workspace_id is not null;
      NEW.payload := (coalesce(NEW.payload, '{}'::jsonb) - 'contractCompletedAt')
        || jsonb_build_object(
             'contractCompleted', false,
             'workspaceShared', NEW.workspace_shared
           );
      v_new_completed := false;
    elsif v_old_completed then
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

  if v_new_completed
     and (NEW.network_shared is true or NEW.workspace_shared is true) then
    raise exception '계약완료된 항목은 공유할 수 없습니다.';
  end if;

  return NEW;
end;
$$;

-- -----------------------------------------------------------------------------
-- 복구/수정 + 공유 범위 선택 (5 인자). 소유자·미삭제·완료 상태만 대상.
-- -----------------------------------------------------------------------------
create or replace function public.restore_entity_contract(
  p_table text,
  p_id text,
  p_payload jsonb,
  p_network_shared boolean,
  p_workspace_shared boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  result jsonb;
  v_completed boolean;
  v_workspace_id uuid;
  v_team boolean := false;
  v_network boolean := coalesce(p_network_shared, false);
  v_workspace boolean := false;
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

  -- 소유자의 미삭제 행을 잠그고 완료 상태·워크스페이스를 읽는다 (동시 요청 직렬화)
  execute format(
    'select (t.payload ->> ''contractCompleted'') = ''true'', t.workspace_id
       from public.%I as t
      where t.user_id = auth.uid()
        and t.id = $1
        and t.deleted_at is null
      for update',
    p_table
  )
  into v_completed, v_workspace_id
  using p_id;

  if v_completed is null then
    raise exception '복구할 수 있는 항목이 없습니다.';
  end if;
  if v_completed is not true then
    raise exception '이미 복구된 항목입니다.';
  end if;

  -- 팀 자격: 행의 워크스페이스에 소속된 소유자만 팀 공유 가능
  if v_workspace_id is not null then
    select exists (
      select 1
        from public.workspace_members m
       where m.user_id = auth.uid()
         and m.workspace_id = v_workspace_id
    ) into v_team;
  end if;
  v_workspace := coalesce(p_workspace_shared, false) and v_team;

  perform set_config('app.restore_contract', 'on', true);
  perform set_config('app.restore_network_shared', case when v_network then 'on' else 'off' end, true);
  perform set_config('app.restore_workspace_shared', case when v_workspace then 'on' else 'off' end, true);

  execute format(
    'update public.%I as t
        set workspace_shared = $3,
            network_shared = $4,
            payload = ($2 - ''contractCompletedAt'')
              || jsonb_build_object(
                   ''contractCompleted'', false,
                   ''workspaceShared'', $3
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
  using p_id, p_payload, v_workspace, v_network;

  perform set_config('app.restore_contract', 'off', true);
  perform set_config('app.restore_network_shared', 'off', true);
  perform set_config('app.restore_workspace_shared', 'off', true);
  return result;
end;
$$;

revoke all on function public.restore_entity_contract(text, text, jsonb, boolean, boolean) from public;
revoke all on function public.restore_entity_contract(text, text, jsonb, boolean, boolean) from anon;
grant execute on function public.restore_entity_contract(text, text, jsonb, boolean, boolean) to authenticated;
