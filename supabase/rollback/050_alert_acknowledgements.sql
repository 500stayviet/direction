-- 050 롤백(격리 환경 전용 — 운영 적용은 별도 승인). migrations 밖에 두어 자동 적용되지 않는다.
-- 확인 기록·합성 사건·카운터가 모두 삭제된다.

do $$
begin
  if exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'alert_acknowledgements'
  ) then
    alter publication supabase_realtime drop table public.alert_acknowledgements;
  end if;
end;
$$;

drop function if exists public.ack_alert_share(uuid, text, uuid, text, bigint);
drop function if exists public.alert_share_snapshot(uuid, uuid, text);
drop function if exists public.ack_alert_external(uuid, text);
drop function if exists public.ack_alert_pair(uuid, text, uuid, uuid);
drop function if exists public.ack_alert(uuid, text, uuid, bigint);
drop table if exists public.alert_acknowledgements;
drop table if exists public.alert_synthetic_events;
drop table if exists public.alert_ack_cursors;
