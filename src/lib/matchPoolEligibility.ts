/**
 * 내부 매칭 풀 자격 — 서버·클라이언트 조회 경로가 같은 기준을 쓴다.
 * 본인 진행 건과 팀 공유(workspace_shared) 건만 통과. 타인의 두 공유 OFF 건,
 * 삭제·계약완료 건은 제외한다. 팀원의 두 공유 OFF 건은 원본을 보내지 않고
 * `publicNetworkMatch.ts` 의 요약 매칭으로만 보인다(2026-12-25). 협업업체 노출(network_shared)은 이 풀과 무관하다.
 */
export type MatchPoolRowLike = {
  user_id: string;
  deleted_at: string | null;
  workspace_shared?: boolean | null;
  payload: unknown;
};

export function canEnterMatchPool(row: MatchPoolRowLike, userId: string): boolean {
  if (row.deleted_at) return false;
  const payload = (row.payload ?? {}) as { contractCompleted?: boolean };
  if (payload.contractCompleted === true) return false;
  if (row.user_id === userId) return true;
  return row.workspace_shared === true;
}
