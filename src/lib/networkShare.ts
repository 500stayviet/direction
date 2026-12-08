/**
 * 고객·매물 공유 상태 분류 — 두 등록 페이지와 두 리스트가 공통으로 사용한다.
 * 협업업체 공유(networkShared)가 우선하고, 계약완료 건은 항상 비공유로 둔다.
 */

export type ShareTab = "shared" | "team" | "private";

export const DEFAULT_SHARE_TAB: ShareTab = "private";

export type ShareFlags = {
  networkShared?: boolean | null;
  workspaceShared?: boolean | null;
  contractCompleted?: boolean | null;
};

export type CompletedSortFields = {
  id: string;
  createdAt?: string;
  contractCompletedAt?: string;
};

/** 항목당 한 탭만 배정한다. 값 누락은 OFF. 완료 건은 항상 private. */
export function classifyShareTab(item: ShareFlags): ShareTab {
  if (item.contractCompleted === true) return "private";
  if (item.networkShared === true) return "shared";
  if (item.workspaceShared === true) return "team";
  return "private";
}

/** URL `shareTab` 값 해석 — 알 수 없으면 비공유 */
export function parseShareTab(value: string | null | undefined): ShareTab {
  return value === "shared" || value === "team" || value === "private"
    ? value
    : DEFAULT_SHARE_TAB;
}

export function shareTabHref(basePath: string, tab: ShareTab): string {
  return `${basePath}?shareTab=${tab}`;
}

/** 탭별 개수 — 항목당 한 탭, 비공유에는 완료 건 포함 */
export function countByShareTab(
  items: readonly ShareFlags[]
): Record<ShareTab, number> {
  const counts: Record<ShareTab, number> = { shared: 0, team: 0, private: 0 };
  for (const item of items) counts[classifyShareTab(item)] += 1;
  return counts;
}

function desc(a: string, b: string): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

/** 완료일 최신순 → 등록일 최신순 → ID 로 고정 */
export function compareCompletedDesc(
  a: CompletedSortFields,
  b: CompletedSortFields
): number {
  return (
    desc(a.contractCompletedAt ?? "", b.contractCompletedAt ?? "") ||
    desc(a.createdAt ?? "", b.createdAt ?? "") ||
    desc(a.id, b.id)
  );
}

/** 비공유 탭용 — 진행 중(등록일 최신순)과 완료(완료일 최신순) 구역으로 나눈다 */
export function splitPrivateTab<T extends ShareFlags & CompletedSortFields>(
  items: readonly T[]
): { active: T[]; completed: T[] } {
  const active: T[] = [];
  const completed: T[] = [];
  for (const item of items) {
    if (classifyShareTab(item) !== "private") continue;
    (item.contractCompleted === true ? completed : active).push(item);
  }
  active.sort(
    (a, b) => desc(a.createdAt ?? "", b.createdAt ?? "") || desc(a.id, b.id)
  );
  completed.sort(compareCompletedDesc);
  return { active, completed };
}

export type ExistingEntityState = {
  ownerId: string;
  contractCompleted: boolean;
  contractCompletedAt?: string;
};

export type EntityWriteOptions = {
  /** 소유자의 명시적 복구/수정 저장 */
  restoreContract?: boolean;
  /** 복구 시 다시 고른 공유 범위. 없으면 두 공유 OFF. 팀 자격이 없으면 팀 공유는 OFF 로 처리된다 */
  restoreShare?: { networkShared: boolean; workspaceShared: boolean };
  /** 화면 조회 중 자동(기한 경과) 완료 판정의 백그라운드 저장 */
  autoComplete?: boolean;
};

export type EntityWritePlan = {
  /** 복구 요청이 허용되지 않는 경우의 사유 — 호출부는 저장하지 않고 실패 처리한다 */
  rejectReason?: "restore_not_completed" | "restore_not_owner";
  /** true 면 서버에 쓰지 않는다 (팀원 화면의 자동 완료 판정) */
  skipWrite: boolean;
  /** true 면 일반 UPDATE 대신 복구 RPC 한 번으로 저장한다 */
  useRestoreRpc: boolean;
  /** payload 에 덮어쓸 완료 필드 (완료일은 서버가 기록하므로 보내지 않는다) */
  completion: { contractCompleted?: boolean; contractCompletedAt?: string };
  workspaceShared: boolean;
  /** 복구 RPC 로 보낼 협업 공유 값 (복구가 아니면 항상 false) */
  restoreNetworkShared: boolean;
  /** 신규 INSERT 에서만 보내는 값 (기존 행 UPDATE 는 컬럼을 보내지 않는다) */
  insertNetworkShared: boolean;
};

/**
 * 고객·매물 일반 저장의 완료·공유 규칙.
 * 서버(028 트리거)가 같은 규칙을 최종 보호하므로, 오래된 화면·동시 요청이 와도
 * DB 의 최신 완료 상태·완료일·공유 값은 덮어써지지 않는다.
 */
export function planEntityWrite(args: {
  incoming: {
    contractCompleted?: boolean;
    workspaceShared?: boolean;
    networkShared?: boolean;
  };
  existing: ExistingEntityState | null;
  actorId: string;
  opts?: EntityWriteOptions;
}): EntityWritePlan {
  const { incoming, existing, actorId, opts } = args;
  const restoreRequested = opts?.restoreContract === true;
  if (restoreRequested && (!existing || !existing.contractCompleted)) {
    // 이미 복구된 진행 건·없는 행 — 상태와 편집값을 바꾸지 않는다
    return {
      rejectReason: "restore_not_completed",
      skipWrite: true,
      useRestoreRpc: false,
      completion: {},
      workspaceShared: false,
      restoreNetworkShared: false,
      insertNetworkShared: false,
    };
  }
  if (restoreRequested && existing && existing.ownerId !== actorId) {
    return {
      rejectReason: "restore_not_owner",
      skipWrite: true,
      useRestoreRpc: false,
      completion: {},
      workspaceShared: false,
      restoreNetworkShared: false,
      insertNetworkShared: false,
    };
  }
  const restore = restoreRequested;
  const keepCompleted = existing?.contractCompleted === true && !restore;
  const wantsComplete =
    incoming.contractCompleted === true &&
    existing?.contractCompleted !== true &&
    !restore;
  const isOwner = !existing || existing.ownerId === actorId;

  if (wantsComplete && !isOwner && opts?.autoComplete === true) {
    return {
      skipWrite: true,
      useRestoreRpc: false,
      completion: {},
      workspaceShared: false,
      restoreNetworkShared: false,
      insertNetworkShared: false,
    };
  }

  const completion: EntityWritePlan["completion"] = keepCompleted
    ? {
        contractCompleted: true,
        contractCompletedAt: existing?.contractCompletedAt,
      }
    : restore
      ? { contractCompleted: false, contractCompletedAt: undefined }
      : wantsComplete
        ? isOwner
          ? { contractCompleted: true, contractCompletedAt: undefined }
          : { contractCompleted: false, contractCompletedAt: undefined }
        : {};

  const sharesOff = keepCompleted || (wantsComplete && isOwner);
  const restoreShare = opts?.restoreShare;
  return {
    skipWrite: false,
    useRestoreRpc: restore,
    completion,
    workspaceShared: restore
      ? restoreShare?.workspaceShared === true
      : sharesOff
        ? false
        : incoming.workspaceShared === true,
    restoreNetworkShared: restore && restoreShare?.networkShared === true,
    insertNetworkShared:
      !existing && !sharesOff && incoming.networkShared === true,
  };
}

/** 낙관적 표시용 — 바뀔 값만 덮어쓴 사본 (원본은 건드리지 않는다) */
export function withShareOverride<T extends ShareFlags>(
  item: T,
  override: { networkShared?: boolean; workspaceShared?: boolean } | undefined
): T {
  if (!override) return item;
  return { ...item, ...override };
}

/** 모든 공유 끄기 결과 값 */
export const ALL_SHARING_OFF = {
  networkShared: false,
  workspaceShared: false,
} as const;

/** 공유 토글이 허용되는 항목인지 — 본인 소유, 미완료, 비데모 */
export function canChangeShare(args: {
  ownerId: string | undefined;
  myUserId: string | undefined;
  contractCompleted?: boolean | null;
  isDemo?: boolean;
}): boolean {
  if (args.isDemo) return false;
  if (args.contractCompleted === true) return false;
  return Boolean(args.myUserId) && args.ownerId === args.myUserId;
}

export function hasAnyShare(item: ShareFlags): boolean {
  return item.networkShared === true || item.workspaceShared === true;
}

export type ListShareRights = {
  /** 팀·협업 공유 토글 (본인·미완료·비데모) */
  canToggleShare: boolean;
  /** 좌→우: 실제 공유 중인 본인 일반 카드에서만 `비공유로 전환`/`모든 공유 끄기` */
  canRevokeAll: boolean;
  /** 우→좌: 본인 진행 건의 계약완료 */
  canComplete: boolean;
  /** 우→좌: 본인 완료 건의 복구/수정 */
  canRestore: boolean;
};

/** 리스트 카드의 조작 권한 — 팀원 소유·데모·비공유는 좌→우를 숨기고, 팀원 건은 완료도 숨긴다 */
export function listShareRights(args: {
  ownerId: string | undefined;
  myUserId: string | undefined;
  isDemo?: boolean;
  item: ShareFlags;
}): ListShareRights {
  const own = Boolean(args.myUserId) && args.ownerId === args.myUserId;
  const completed = args.item.contractCompleted === true;
  const canToggleShare = canChangeShare({
    ownerId: args.ownerId,
    myUserId: args.myUserId,
    contractCompleted: args.item.contractCompleted,
    isDemo: args.isDemo,
  });
  return {
    canToggleShare,
    canRevokeAll: canToggleShare && hasAnyShare(args.item),
    canComplete: own && !completed,
    canRestore: own && completed,
  };
}

/** 모든 공유 끄기 확인 문구 — 양쪽 ON 이면 `모든 공유 끄기`, 한쪽이면 `비공유로 전환` */
export function revokeActionLabel(item: ShareFlags): string {
  return item.networkShared === true && item.workspaceShared === true
    ? "모든 공유 끄기"
    : "비공유로 전환";
}

/** 공유 중인 건의 계약완료 확인 안내 (없으면 null) */
export function completeShareWarning(item: ShareFlags): string | null {
  return hasAnyShare(item)
    ? "계약완료하면 팀과 협업업체 공유가 해제됩니다"
    : null;
}

/** 삭제는 본인 소유 비공유 항목만 — 공유 중이면 안내 문구를 반환 */
export function deleteBlockReason(args: {
  ownerId: string | undefined;
  myUserId: string | undefined;
  item: ShareFlags;
}): string | null {
  if (args.ownerId === args.myUserId) {
    return hasAnyShare(args.item)
      ? "공유를 모두 끈 후 삭제할 수 있습니다"
      : null;
  }
  return null;
}
