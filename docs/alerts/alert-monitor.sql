-- 050·051 적용 후 집계 전용. 계정·주소·구독 내용·사건 키를 결과로 내보내지 않는다.
-- SQL Editor에서 전체를 한 번에 실행한다. 0건인 종류는 생략될 수 있다.
begin read only;
set local statement_timeout = '15s';
with bounds as (select now() - interval '24 hours' as since),
recent as (
  select kind, pair_key, sent_at,
    case
      when kind <> 'share' then 'match_log.'||kind
      when pair_key='rs2:ready' then 'ready_new'
      when pair_key ~ '^rs2:[0-9a-f]{16}:[0-9]+:[0-9a-f]{16}$' then 'subscription_receipt'
      when pair_key ~ '^rs2:[0-9a-f]{16}:[0-9]+$' then 'baseline_or_completed'
      when pair_key ~ '^rs2:[0-9a-f]{16}:window$' then 'window'
      when pair_key ~ '^rs2:[0-9a-f]{16}:lock$' then 'lock'
      when pair_key like 'share:%' then 'legacy_share'
      else 'unknown_share'
    end as metric
  from public.alert_push_log, bounds where sent_at >= since
), subs as (
  select user_id, count(*) as n,
         count(*) filter (where updated_at >= (select since from bounds)) as touched
  from public.push_subscriptions group by user_id
), summary as (
  select '01 push 24h' as category, metric, count(*) as n from recent group by metric
  union all select '02 push now','ready_accounts',count(*) from public.alert_push_log
    where kind='share' and pair_key='rs2:ready'
  union all select '02 push now','locks_over_120s',count(*) from public.alert_push_log
    where kind='share' and pair_key ~ '^rs2:[0-9a-f]{16}:lock$' and sent_at < now()-interval '120 seconds'
  union all select '03 subscriptions','current',coalesce(sum(n),0) from subs
  union all select '03 subscriptions','updated_24h',coalesce(sum(touched),0) from subs
  union all select '03 subscriptions','accounts',count(*) from subs
  union all select '03 subscriptions','accounts_without_ready',count(*) from subs s where not exists (
    select 1 from public.alert_push_log l where l.user_id=s.user_id and l.kind='share' and l.pair_key='rs2:ready')
  union all select '04 acknowledgements 24h',kind,count(*) from public.alert_acknowledgements,bounds
    where acked_at >= since group by kind
)
select category, metric, n from summary order by category,metric;
rollback;
