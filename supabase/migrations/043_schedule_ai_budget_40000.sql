-- 043: 일정 AI 전역 월 예산만 60,000원에서 40,000원으로 변경.
create or replace function public.reserve_schedule_ai(p_user uuid,p_cost bigint)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
  t timestamptz := clock_timestamp();
  month_start timestamptz;
  request_id uuid;
begin
  if p_user is null or p_cost is null or p_cost <= 0 or p_cost > 40000000000 then return null; end if;
  -- 전역 예산과 개인 한도를 같은 트랜잭션 잠금으로 보호한다.
  perform pg_advisory_xact_lock(761204213);
  t := clock_timestamp();
  month_start := date_trunc('month',t at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  if (select count(*) from public.schedule_ai_requests where user_id=p_user and created_at>=month_start) >=150
    or (select count(*) from public.schedule_ai_requests where user_id=p_user and created_at>=t-interval '1 minute') >=5
    or (select count(*) from public.schedule_ai_requests where user_id=p_user and created_at>=t-interval '1 hour') >=10
    or (select coalesce(sum(cost_micros),0) from public.schedule_ai_requests where created_at>=month_start)+p_cost>40000000000 then
    return null;
  end if;
  insert into public.schedule_ai_requests(user_id,created_at,cost_micros) values(p_user,t,p_cost) returning id into request_id;
  return request_id;
end;
$$;
revoke all on function public.reserve_schedule_ai(uuid,bigint) from public,anon,authenticated;
grant execute on function public.reserve_schedule_ai(uuid,bigint) to service_role;
