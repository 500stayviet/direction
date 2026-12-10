-- 036: 체험(demo) 샘플 정리 도구 (8-24-2, 8-24-4 보완).
--
-- 이 파일은 함수만 만든다. 적용해도 데이터는 삭제되지 않는다.
-- 삭제는 사용자가 건수를 검토·승인한 뒤 service_role 로 retire_demo_data(true) 를 직접 호출할 때만 일어난다.
--   1) select * from public.retire_demo_data(false);  -- 읽기 전용: 삭제 가능/보류 건수만 보고
--   2) 백업 확인 + 사용자 승인 후 select * from public.retire_demo_data(true);  -- 같은 규칙으로 실제 삭제, 실제 삭제 건수 보고
--   3) 보류(held_*) 건수가 0 이 될 때까지 037·최종 앱 공개 금지. 보류가 남으면 별도 사용자 결정(p_include_edited=true 등) 필요.
--
-- 대상은 정확한 샘플 ID 3개: customers.demo_cust_1, listed_properties.demo_prop_1, schedules.demo_sch_1
-- (LIKE 'demo_%' 의 _ 는 와일드카드이므로 삭제 조건으로 쓰지 않는다. 같은 이름·주소·전화로 판정하지 않는다.)
-- 자동 삭제 조건(모두 만족해야 함):
--   · 사용자가 수정하지 않은 행 — updated_at = created_at 이고 payload.id 가 있으면 행 id 와 같음.
--     수정된 샘플은 p_include_edited=true 로 명시 승인하기 전에는 held_edited_* 로만 보고한다.
--   · 공유 중이 아님(network_shared·workspace_shared 가 모두 false/null) — 아니면 held_shared_*.
--   · 같은 소유자의 실제 일정/문의 방이 그 샘플을 참조하지 않음 — 아니면 held_conflict_*.
--     (참조 검사는 같은 user_id 의 일정 payload 구조 필드와 소유자 컬럼 기준이며 다른 계정을 과잉 제외하지 않는다.)
-- 동시성: advisory lock 으로 정리끼리 직렬화하고, 실제 삭제(true) 때는 관련 테이블에 share row exclusive 잠금을 잡은 뒤 판정·삭제해 일반 쓰기 경쟁을 막는다.
--   false 와 true 사이의 변경은 true 호출이 잠금 후 다시 판정하므로 반영된다.
-- 사용자 단위 보류: 한 사용자의 샘플 중 하나라도 수정·공유·참조 충돌이면 그 사용자의 샘플 전체를 삭제하지 않는다(held_conflict_* 에 합산).
-- profiles.recent_customer_ids 에서는 'demo_cust_1' 값만 제거한다. auth 메타데이터·ui_prefs·alert_push_log·감사 로그는 건드리지 않는다.
-- 001~035 원본은 수정하지 않는다. profiles.demo_seed_version 컬럼은 제거하지 않는다.

create or replace function public.retire_demo_data(
  p_apply boolean default false,
  p_include_edited boolean default false
)
returns table (item text, n bigint)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_c bigint := 0; v_p bigint := 0; v_s bigint := 0; v_r bigint := 0;
  v_hold_edit_c bigint; v_hold_edit_p bigint; v_hold_edit_s bigint;
  v_hold_share_c bigint; v_hold_share_p bigint; v_hold_share_s bigint;
  v_hold_conf_c bigint; v_hold_conf_p bigint; v_hold_conf_s bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('retire_demo_data', 0));
  -- 실제 삭제 시에는 관련 테이블의 쓰기를 이 트랜잭션 동안 막아(읽기는 허용) 판정과 삭제 사이에 편집·공유·참조 생성이 끼어들지 못하게 한다.
  if p_apply then
    lock table public.customers, public.listed_properties, public.schedules,
      public.property_inquiry_thread_links in share row exclusive mode;
  end if;

  -- 판정 뷰(같은 정의를 집계와 삭제에 공통 사용): 샘플 행 + 보류 사유
  create temporary table if not exists _demo_rows (
    tbl text, user_id uuid, id text,
    edited boolean, shared boolean, conflict boolean
  ) on commit drop;
  truncate _demo_rows;

  insert into _demo_rows
  select 'customers', c.user_id, c.id,
    (c.updated_at is distinct from c.created_at
      or (c.payload ->> 'id' is not null and c.payload ->> 'id' <> c.id)),
    coalesce(c.network_shared, false) or coalesce(c.workspace_shared, false),
    exists (select 1 from public.schedules s
              where s.user_id = c.user_id and s.id <> 'demo_sch_1'
                and s.payload ->> 'customerId' = 'demo_cust_1')
    or exists (select 1 from public.property_inquiry_thread_links l
              where (l.customer_owner_id = c.user_id and l.customer_id = 'demo_cust_1'))
  from public.customers c where c.id = 'demo_cust_1';

  insert into _demo_rows
  select 'listed_properties', p.user_id, p.id,
    (p.updated_at is distinct from p.created_at
      or (p.payload ->> 'id' is not null and p.payload ->> 'id' <> p.id)),
    coalesce(p.network_shared, false) or coalesce(p.workspace_shared, false),
    exists (select 1 from public.schedules s
              where s.user_id = p.user_id and s.id <> 'demo_sch_1'
                and jsonb_typeof(s.payload -> 'properties') = 'array'
                and exists (select 1 from jsonb_array_elements(s.payload -> 'properties') e
                              where e ->> 'id' in ('demo_prop_1', 'demo_sch_prop_1a')))
    or exists (select 1 from public.property_inquiry_thread_links l
              where (l.property_owner_id = p.user_id and l.property_id = 'demo_prop_1'))
  from public.listed_properties p where p.id = 'demo_prop_1';

  insert into _demo_rows
  select 'schedules', s.user_id, s.id,
    (s.updated_at is distinct from s.created_at
      or (s.payload ->> 'id' is not null and s.payload ->> 'id' <> s.id)),
    coalesce(s.workspace_shared, false),
    false
  from public.schedules s where s.id = 'demo_sch_1';

  -- 사용자 단위 보류: 그 사용자의 샘플 중 하나라도 수정·공유·참조 충돌이면 같은 사용자의 샘플 전체를 보류한다
  -- (보류된 샘플 일정이 참조하는 고객·매물만 지워지는 일을 막는다). 보류 사유는 conflict 로 합산 보고한다.
  update _demo_rows d set conflict = true
  where not d.conflict
    and exists (
      select 1 from _demo_rows h
      where h.user_id = d.user_id
        and (h.shared or h.conflict or (h.edited and not p_include_edited)));

  select count(*) into v_hold_edit_c  from _demo_rows where tbl = 'customers'         and edited and not p_include_edited;
  select count(*) into v_hold_edit_p  from _demo_rows where tbl = 'listed_properties' and edited and not p_include_edited;
  select count(*) into v_hold_edit_s  from _demo_rows where tbl = 'schedules'         and edited and not p_include_edited;
  select count(*) into v_hold_share_c from _demo_rows where tbl = 'customers'         and shared;
  select count(*) into v_hold_share_p from _demo_rows where tbl = 'listed_properties' and shared;
  select count(*) into v_hold_share_s from _demo_rows where tbl = 'schedules'         and shared;
  select count(*) into v_hold_conf_c  from _demo_rows where tbl = 'customers'         and conflict;
  select count(*) into v_hold_conf_p  from _demo_rows where tbl = 'listed_properties' and conflict;
  select count(*) into v_hold_conf_s  from _demo_rows where tbl = 'schedules'         and conflict;

  -- 삭제 가능 건수(= 보류 사유가 하나도 없는 행)
  select count(*) into v_c from _demo_rows where tbl = 'customers'         and not shared and not conflict and (p_include_edited or not edited);
  select count(*) into v_p from _demo_rows where tbl = 'listed_properties' and not shared and not conflict and (p_include_edited or not edited);
  select count(*) into v_s from _demo_rows where tbl = 'schedules'         and not shared and not conflict and (p_include_edited or not edited);

  if p_apply then
    -- 일정 → 매물 → 고객 순. 각 문장은 삭제 대상을 행 잠금 하에 다시 평가해 실제 삭제 건수를 센다.
    delete from public.schedules s
    using _demo_rows d
    where d.tbl = 'schedules' and s.user_id = d.user_id and s.id = d.id
      and not d.shared and not d.conflict and (p_include_edited or not d.edited);
    get diagnostics v_s = row_count;

    delete from public.listed_properties p
    using _demo_rows d
    where d.tbl = 'listed_properties' and p.user_id = d.user_id and p.id = d.id
      and not d.shared and not d.conflict and (p_include_edited or not d.edited);
    get diagnostics v_p = row_count;

    delete from public.customers c
    using _demo_rows d
    where d.tbl = 'customers' and c.user_id = d.user_id and c.id = d.id
      and not d.shared and not d.conflict and (p_include_edited or not d.edited);
    get diagnostics v_c = row_count;

    -- 샘플 고객이 실제로 남아 있는 사용자(보류)의 최근 고객 목록은 건드리지 않는다
    update public.profiles pr
      set recent_customer_ids = coalesce(
        (select jsonb_agg(e) from jsonb_array_elements(pr.recent_customer_ids) e
          where e <> to_jsonb('demo_cust_1'::text)), '[]'::jsonb)
      where pr.recent_customer_ids ? 'demo_cust_1'
        and not exists (
          select 1 from public.customers c where c.user_id = pr.id and c.id = 'demo_cust_1');
    get diagnostics v_r = row_count;
  else
    -- 미리보기: 실제 삭제 때와 같은 기준 — 샘플 고객이 없거나 삭제 가능한 사용자만 센다(보류 사용자 제외)
    select count(*) into v_r from public.profiles pr
      where pr.recent_customer_ids ? 'demo_cust_1'
        and (
          not exists (select 1 from public.customers c where c.user_id = pr.id and c.id = 'demo_cust_1')
          or exists (
            select 1 from _demo_rows d
            where d.tbl = 'customers' and d.user_id = pr.id
              and not d.shared and not d.conflict and (p_include_edited or not d.edited))
        );
  end if;

  return query values
    (case when p_apply then 'deleted_customers'   else 'would_delete_customers'   end, v_c),
    (case when p_apply then 'deleted_properties'  else 'would_delete_properties'  end, v_p),
    (case when p_apply then 'deleted_schedules'   else 'would_delete_schedules'   end, v_s),
    (case when p_apply then 'cleaned_recent_customer_ids' else 'would_clean_recent_customer_ids' end, v_r),
    ('held_edited_customers', v_hold_edit_c), ('held_edited_properties', v_hold_edit_p), ('held_edited_schedules', v_hold_edit_s),
    ('held_shared_customers', v_hold_share_c), ('held_shared_properties', v_hold_share_p), ('held_shared_schedules', v_hold_share_s),
    ('held_conflict_customers', v_hold_conf_c), ('held_conflict_properties', v_hold_conf_p), ('held_conflict_schedules', v_hold_conf_s);
end;
$$;

revoke all on function public.retire_demo_data(boolean, boolean) from public, anon, authenticated;
grant execute on function public.retire_demo_data(boolean, boolean) to service_role;

-- 검증 기준(격리 DB, Codex): 적용만으로 어떤 행도 지워지지 않음 · false 호출은 읽기 전용 ·
-- 수정된 샘플(updated_at≠created_at)은 p_include_edited=false 에서 삭제되지 않고 held_edited_* 로 보고 ·
-- 공유 중인 샘플·실제 일정/문의 참조가 있는 소유자의 샘플은 보류 · 다른 계정은 영향 없음 · 같은 이름/주소의 정상 행과 'demo_x' 형태 실제 행 보존 ·
-- recent_customer_ids 다른 값 보존 · anon/authenticated 실행 거부 · 반복 호출 안전 · 동시 호출 직렬화.
