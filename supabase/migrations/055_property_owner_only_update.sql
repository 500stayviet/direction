-- =============================================================================
-- 팀원의 매물 수정 불허 (사용자 확정 2026-12-26)
-- 팀 공유 매물은 등록한 사람만 고친다. 팀원은 조회와 "내 목록에서 숨기기"만 한다.
-- 등록자 수정(listed_properties_update_own), service_role, 소유자 확인을 하는 RPC 는 그대로다.
-- 되돌리기: supabase/rollback/055_property_owner_only_update.sql
-- =============================================================================

drop policy if exists "listed_properties_update_workspace_shared" on public.listed_properties;
