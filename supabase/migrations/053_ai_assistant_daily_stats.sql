-- 053: AI 비서 사용 통계(날짜별 건수만). 문장·이름·번호·사용자 식별 정보는 저장하지 않는다.
-- * 일반 사용자는 읽기·쓰기 모두 불가. 서버(service_role)만 함수로 더하고 읽는다.
-- * 날짜는 한국 시간(Asia/Seoul) 기준.

create table if not exists public.ai_assistant_daily_stats (
  day date not null,
  event text not null,
  count integer not null default 0 check (count >= 0),
  primary key (day, event)
);

alter table public.ai_assistant_daily_stats enable row level security;
revoke all on table public.ai_assistant_daily_stats from anon, authenticated;
grant all on table public.ai_assistant_daily_stats to service_role;

-- 건수 더하기: 없으면 만들고 있으면 더한다. 허용된 이벤트 이름만, 한 번에 1~50건.
create or replace function public.ai_assistant_stat_add(p_event text, p_n integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_event not in ('rule','rule_ask','rule_refuse','ai_task','ai_ask','ai_chat','ai_unknown','ask_button','ask_typed') then
    raise exception 'invalid event' using errcode = '22023';
  end if;
  if p_n is null or p_n < 1 or p_n > 50 then
    raise exception 'invalid count' using errcode = '22023';
  end if;
  insert into public.ai_assistant_daily_stats (day, event, count)
  values ((now() at time zone 'Asia/Seoul')::date, p_event, p_n)
  on conflict (day, event) do update set count = public.ai_assistant_daily_stats.count + excluded.count;
end;
$$;

revoke all on function public.ai_assistant_stat_add(text, integer) from public, anon, authenticated;
grant execute on function public.ai_assistant_stat_add(text, integer) to service_role;
