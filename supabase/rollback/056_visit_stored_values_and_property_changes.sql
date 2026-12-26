-- 056 되돌리기. 이미 갱신된 일정 저장값은 되돌리지 않는다. 변경 기록 표는 함께 지운다.
drop trigger if exists listed_properties_after_change on public.listed_properties;
drop trigger if exists listed_properties_purge_changes on public.listed_properties;
drop trigger if exists schedules_refresh_visit_slots on public.schedules;
drop function if exists public.listed_properties_after_change();
drop function if exists public.listed_properties_purge_changes();
drop function if exists public.schedules_refresh_visit_slots();
drop function if exists public.refresh_visit_slots(jsonb, uuid);
drop function if exists public.visit_schedule_open(jsonb);
drop index if exists public.schedules_payload_properties_idx;
drop table if exists public.listed_property_changes;
