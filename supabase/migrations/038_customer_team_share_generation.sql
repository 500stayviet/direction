-- 038: 고객 팀 공유 세대(workspace_share_generation)
-- 공유가 새로 켜질 때마다(INSERT 시 공유 ON, 또는 false→true) 서버가 1씩 올린다.
-- 클라이언트는 값을 쓸 수 없고(트리거가 항상 덮어씀), 수신자의 "내 목록에서 숨김"은
-- 숨긴 시점의 세대를 기억해 더 큰 세대(재공유)가 오면 다시 보이게 한다.

alter table public.customers
  add column if not exists workspace_share_generation bigint not null default 0;

create or replace function public.customers_bump_share_generation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.workspace_share_generation := case when coalesce(new.workspace_shared, false) then 1 else 0 end;
  else
    if coalesce(new.workspace_shared, false) and not coalesce(old.workspace_shared, false) then
      new.workspace_share_generation := coalesce(old.workspace_share_generation, 0) + 1;
    else
      new.workspace_share_generation := coalesce(old.workspace_share_generation, 0);
    end if;
  end if;
  return new;
end;
$$;

-- 기존 가드 트리거(customers_guard_network_share)보다 뒤에 실행되도록 이름을 정렬 순서 끝으로 둔다.
drop trigger if exists zz_customers_share_generation on public.customers;
create trigger zz_customers_share_generation
  before insert or update on public.customers
  for each row execute function public.customers_bump_share_generation();

-- 기존 공유 행은 세대 0 으로 둔다(기존 숨김 기록 = 세대 0 이므로 계속 숨김 유지).
