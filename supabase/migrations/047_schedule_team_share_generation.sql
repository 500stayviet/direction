-- 047: 일정 팀 공유 세대(workspace_share_generation)
-- 038(고객)·040(매물)과 같은 규칙. 공유가 새로 켜질 때마다(INSERT 시 공유 ON, 또는 false→true) 서버가 1씩 올린다.
-- 클라이언트 입력은 세대의 근거가 아니다 — 트리거가 항상 덮어쓰므로 공유 유지 중 정상 편집·구버전 저장·중복 쓰기로는
-- 오르거나 내려가지 않는다. 일정의 기존 숨김·목록·배지 동작은 이 컬럼을 쓰지 않으므로 그대로다.

alter table public.schedules
  add column if not exists workspace_share_generation bigint not null default 0;

create or replace function public.schedules_bump_share_generation()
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

-- 기존 가드 트리거(013 등)보다 뒤에 실행되도록 이름을 정렬 순서 끝으로 둔다.
drop trigger if exists zz_schedules_share_generation on public.schedules;
create trigger zz_schedules_share_generation
  before insert or update on public.schedules
  for each row execute function public.schedules_bump_share_generation();

-- 기존에 이미 공유 중인 일정은 초기 세대 1을 부여한다(트리거는 UPDATE 에서 세대를 보존하므로 먼저 비활성 없이 직접 지정할 수 없어
-- 트리거를 잠시 끄고 갱신한다). 공유가 꺼진 행은 0 그대로.
alter table public.schedules disable trigger zz_schedules_share_generation;
update public.schedules
set workspace_share_generation = 1
where coalesce(workspace_shared, false) and workspace_share_generation = 0;
alter table public.schedules enable trigger zz_schedules_share_generation;
