-- 055 되돌리기: 012 의 팀원 수정 정책을 다시 만든다.
drop policy if exists "listed_properties_update_workspace_shared" on public.listed_properties;

create policy "listed_properties_update_workspace_shared"
  on public.listed_properties for update
  using (
    workspace_id is not null
    and workspace_shared = true
    and public.is_workspace_member(workspace_id)
  )
  with check (
    workspace_id is not null
    and workspace_shared = true
    and public.is_workspace_member(workspace_id)
  );
