-- 044: 홈 뉴스·시행 법령 수집 저장소. 서버(service_role)만 읽고 쓴다.
--
-- 뉴스(국토교통부 보도자료)는 approved=true 로, 법령 후보는 approved=false 로 저장된다.
-- 법령 검토·공개 절차:
--   1) payload 의 title, summary, article, appliesTo, changes, preparation 을 원문 확인 후 채운다.
--      (하나라도 비어 있으면 approved=true 여도 공개되지 않는다.)
--      조항별 시행일이 다르면 payload.effectiveAt 을 해당 조항의 시행일로 정정한다.
--   2) approved=true 로 바꾼다. added_on(첫 공개일, KST)은 비어 있으면 자동 기록되어 그날 '신규' 안내 대상이 된다.
--      과거 법령을 보강하는 경우에는 added_on 에 지난 날짜를 직접 지정해 신규 안내에서 뺀다.
--   공개를 취소할 때는 행을 지우지 말고 approved=false 로 둔다(지우면 다음 수집에서 다시 들어온다).
create table if not exists public.home_update_feed (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,100}$'),
  category text not null check (category in ('news', 'legal')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  approved boolean not null default false,
  published_on date not null,
  added_on date,
  created_at timestamptz not null default now(),
  collected_at timestamptz not null default now()
);

create index if not exists home_update_feed_public_idx
  on public.home_update_feed (category, approved, published_on desc, collected_at desc);
create index if not exists home_update_feed_day_idx
  on public.home_update_feed (category, published_on);

create or replace function public.set_home_update_added_on()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  -- 첫 등록일은 한 번 기록되면 재승인해도 유지한다.
  if tg_op = 'UPDATE' and old.added_on is not null and new.added_on is null then
    new.added_on := old.added_on;
  end if;
  if new.approved and new.added_on is null then
    new.added_on := (now() at time zone 'Asia/Seoul')::date;
  end if;
  return new;
end;
$$;

drop trigger if exists home_update_feed_added_on on public.home_update_feed;
create trigger home_update_feed_added_on
  before insert or update on public.home_update_feed
  for each row execute function public.set_home_update_added_on();

alter table public.home_update_feed enable row level security;
revoke all on public.home_update_feed from public, anon, authenticated;
grant select, insert, update, delete on public.home_update_feed to service_role;
