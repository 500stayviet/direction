-- 049, 050, 051 중 어느 시점에도 사용 가능. public 스키마에 설치된 객체의 상태만 읽는다.
begin read only;
set local statement_timeout = '10s';
with expected(step, signature) as (values
  ('050','ack_alert(uuid,text,uuid,bigint)'),
  ('050','ack_alert_pair(uuid,text,uuid,uuid)'),
  ('050','ack_alert_external(uuid,text)'),
  ('050','alert_share_snapshot(uuid,uuid,text)'),
  ('050','ack_alert_share(uuid,text,uuid,text,bigint)'),
  ('051','inquiry_notification_events(uuid,uuid[])'),
  ('051','inquiry_notification_page(uuid,uuid[],integer)'),
  ('051','ack_inquiry_notifications(uuid,text[])'),
  ('051','mark_inquiry_read_and_ack(uuid,uuid,uuid[])'),
  ('051','hide_inquiry_with_notification_count(uuid,uuid,uuid,text)')
), f as (
  select step, to_regprocedure('public.'||signature)::oid as fn from expected
), security as (
  select count(fn) filter (where step='050') as rpc_050,
         count(fn) filter (where step='051') as rpc_051,
         count(*) filter (where has_function_privilege('service_role',fn,'EXECUTE')) as server_rpc,
         count(*) filter (where has_function_privilege('anon',fn,'EXECUTE')
                             or has_function_privilege('authenticated',fn,'EXECUTE')) as client_rpc
  from f
), a as (select to_regclass('public.alert_acknowledgements')::oid as tbl)
select security.*, tbl is not null as ack_table,
  (select relrowsecurity from pg_class where oid=tbl) as rls,
  has_table_privilege('authenticated',tbl,'SELECT') as user_read,
  (has_table_privilege('authenticated',tbl,'INSERT, UPDATE, DELETE') or
   has_table_privilege('anon',tbl,'INSERT, UPDATE, DELETE')) as client_write,
  exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='alert_acknowledgements') as realtime
from security cross join a;
rollback;
