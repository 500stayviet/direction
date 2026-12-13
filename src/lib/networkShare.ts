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

// ---------------------------------------------------------------------------
// 목록 화면 분류(8-17) — 저장/권한 의미를 가진 classifyShareTab 과 별개의 화면 판정
// 상단 두 탭(공유중/비공유) + 공유중 탭의 세부 필터(모두/둘 다/협업만/팀만, 서로 배타)
// ---------------------------------------------------------------------------

/** 화면 위치 하나 — shared=공유중·모두, network/team=공유중 세부, private=비공유 탭 */
export type ShareView = "shared" | "network" | "team" | "private";
export type ShareViewTab = "shared" | "private";

export const DEFAULT_SHARE_VIEW: ShareView = "shared";

export const SHARE_VIEW_TAB_LABEL: Record<ShareViewTab, string> = { shared: "공유중", private: "비공유" };

/** 공유중 탭의 세부 필터 순서 — 첫 항목(모두)이 기본 */
export const SHARE_DETAIL_ORDER: readonly Exclude<ShareView, "private">[] = ["shared", "network", "team"];

export const SHARE_DETAIL_LABEL: Record<Exclude<ShareView, "private">, string> = {
  shared: "모두",
  network: "협업공유",
  team: "팀공유",
};

export function shareViewTab(view: ShareView): ShareViewTab {
  return view === "private" ? "private" : "shared";
}

/**
 * URL 해석 — 새 `shareTab`(shared|private) + `shareDetail`(all|network|team), 구 both는 모두로 해석.
 * 구 링크 `shareTab=shared|team|private`, `shareFilter=all|shared|team|private|completed` 도 대응 위치로 읽는다.
 * 완료 링크는 비공유(하단 완료 구역), 알 수 없거나 없으면 공유중·모두.
 */
export function parseShareView(
  tab: string | null | undefined,
  detail?: string | null,
  legacyFilter?: string | null
): ShareView {
  const t = (tab ?? "").trim();
  const d = (detail ?? "").trim();
  if (t === "private") return "private";
  if (t === "shared" || t === "team") {
    if (t === "team") return "team"; // 구 shareTab=team
    if (d === "network" || d === "team") return d;
    return "shared";
  }
  const f = (legacyFilter ?? "").trim();
  if (f === "private" || f === "completed") return "private";
  if (f === "team") return "team";
  if (f === "shared" || f === "all") return "shared";
  return DEFAULT_SHARE_VIEW;
}

/** 위치를 URL 쿼리 값으로 — 공유중·모두는 값 없음(기본) */
export function shareViewParams(view: ShareView): { shareTab: string | null; shareDetail: string | null } {
  if (view === "private") return { shareTab: "private", shareDetail: null };
  if (view === "shared") return { shareTab: null, shareDetail: null };
  return { shareTab: "shared", shareDetail: view };
}

/**
 * 한 항목이 화면 위치에 속하는지. 공유중=진행 중 협업 또는 팀 ON, 두 공유가 ON이면 두 세부 필터 모두 포함,
 * 비공유=진행 중 두 공유 OFF + 계약완료(하단 구역). 값 누락은 OFF.
 */
export function matchesShareView(item: ShareFlags, view: ShareView): boolean {
  const done = item.contractCompleted === true;
  const net = item.networkShared === true;
  const team = item.workspaceShared === true;
  if (view === "private") return done || (!net && !team);
  if (done) return false;
  if (view === "shared") return net || team;
  if (view === "network") return net;
  return team;
}

/** 목록 경로 + 위치 쿼리 — 등록 직후 저장된 공유 상태에 맞는 탭으로 이동할 때 쓴다 */
export function shareViewHref(basePath: string, view: ShareView): string {
  const q = shareViewParams(view);
  return q.shareTab ? `${basePath}?shareTab=${q.shareTab}${q.shareDetail ? `&shareDetail=${q.shareDetail}` : ""}` : basePath;
}

/** 항목이 실제로 속한 탭의 기본 위치 — 알림 이동·등록 후 이동에 사용 */
export function homeShareView(item: ShareFlags): ShareView {
  return matchesShareView(item, "shared") ? "shared" : "private";
}

/**
 * 현재 위치가 항목을 포함하면 그대로, 아니면 항목의 탭 기본 위치.
 * 같은 탭의 다른 세부 필터면 모두로 옮긴다.
 */
export function viewForItem(item: ShareFlags, current: ShareView): ShareView {
  return matchesShareView(item, current) ? current : homeShareView(item);
}

/** 위치별 개수(원본 단위, 검색 전) — 공유중 전체는 중복 없이, 두 세부 필터는 중복 포함 가능 */
export function countByShareView(items: readonly (ShareFlags & { id?: string })[]): Record<ShareView, number> {
  const counts: Record<ShareView, number> = { shared: 0, network: 0, team: 0, private: 0 };
  const seen = new Set<string>();
  for (const item of items) {
    if (item.id !== undefined) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    for (const v of ["shared", "network", "team", "private"] as const) {
      if (matchesShareView(item, v)) counts[v] += 1;
    }
  }
  return counts;
}

/**
 * 위치 적용 + 정렬 — 진행 항목은 등록 최신순, 비공유 탭에서만 하단 완료 구역(완료일 최신순).
 * 같은 원본은 한 번만 나온다(입력 id 중복 제거).
 */
export function splitByShareView<T extends ShareFlags & CompletedSortFields>(
  items: readonly T[],
  view: ShareView
): { active: T[]; completed: T[] } {
  const seen = new Set<string>();
  const active: T[] = [];
  const completed: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    if (!matchesShareView(item, view)) continue;
    seen.add(item.id);
    (item.contractCompleted === true ? completed : active).push(item);
  }
  active.sort((a, b) => desc(a.createdAt ?? "", b.createdAt ?? "") || desc(a.id, b.id));
  completed.sort(compareCompletedDesc);
  return { active, completed };
}

// ---------------------------------------------------------------------------
// 고객·매물 목록 단일 필터(전체/협업공유/팀공유/비공유) — 기존 ShareView 와 분리
// ---------------------------------------------------------------------------

export type CustomerShareView = "all" | "network" | "team" | "private";

export const DEFAULT_CUSTOMER_SHARE_VIEW: CustomerShareView = "all";

export const CUSTOMER_SHARE_VIEW_ORDER: readonly CustomerShareView[] = [
  "all",
  "network",
  "team",
  "private",
];

export const CUSTOMER_SHARE_VIEW_LABEL: Record<CustomerShareView, string> = {
  all: "전체",
  network: "협업공유",
  team: "팀공유",
  private: "비공유",
};

/**
 * 고객 목록 URL 해석 — 없거나 알 수 없으면 전체.
 * `shareTab=all|private|team|shared`(+`shareDetail=network|team`) 와 구 `shareFilter` 링크를 모두 읽는다.
 * 구 공유중·모두(shared/both)는 전체, 구 완료 링크는 비공유.
 */
export function parseCustomerShareView(
  tab: string | null | undefined,
  detail?: string | null,
  legacyFilter?: string | null
): CustomerShareView {
  const t = (tab ?? "").trim();
  const d = (detail ?? "").trim();
  if (t === "private") return "private";
  if (t === "team") return "team";
  if (t === "network") return "network";
  if (t === "all") return "all";
  if (t === "shared") return d === "network" || d === "team" ? d : "all";
  const f = (legacyFilter ?? "").trim();
  if (f === "private" || f === "completed") return "private";
  if (f === "team") return "team";
  return DEFAULT_CUSTOMER_SHARE_VIEW;
}

/** 고객 목록 위치를 URL 쿼리 값으로 — 전체는 값 없음(기본) */
export function customerShareViewParams(view: CustomerShareView): {
  shareTab: string | null;
  shareDetail: string | null;
} {
  if (view === "all") return { shareTab: null, shareDetail: null };
  if (view === "private") return { shareTab: "private", shareDetail: null };
  return { shareTab: "shared", shareDetail: view };
}

/** 고객 목록 경로 + 위치 쿼리 */
export function customerShareViewHref(basePath: string, view: CustomerShareView): string {
  const q = customerShareViewParams(view);
  return q.shareTab
    ? `${basePath}?shareTab=${q.shareTab}${q.shareDetail ? `&shareDetail=${q.shareDetail}` : ""}`
    : basePath;
}

/**
 * 고객 한 건이 필터에 속하는지. 전체=모두 포함, 협업/팀=진행 중 해당 공유 ON(둘 다 ON이면 두 필터 모두 포함),
 * 비공유=진행 중 두 공유 OFF + 계약완료. 값 누락은 OFF.
 */
export function matchesCustomerShareView(
  item: ShareFlags,
  view: CustomerShareView
): boolean {
  if (view === "all") return true;
  return matchesShareView(item, view);
}

/** 항목이 실제로 속한 필터의 기본 위치 — 현재 위치가 포함하면 유지, 아니면 전체 */
export function customerViewForItem(
  item: ShareFlags,
  current: CustomerShareView
): CustomerShareView {
  return matchesCustomerShareView(item, current) ? current : "all";
}

/** 필터별 개수(원본 id 단위, 검색 전) — 양쪽 공유 고객은 전체에 한 번, 협업·팀 각각에도 포함 */
export function countByCustomerShareView(
  items: readonly (ShareFlags & { id?: string })[]
): Record<CustomerShareView, number> {
  const counts: Record<CustomerShareView, number> = { all: 0, network: 0, team: 0, private: 0 };
  const seen = new Set<string>();
  for (const item of items) {
    if (item.id !== undefined) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    for (const v of CUSTOMER_SHARE_VIEW_ORDER) {
      if (matchesCustomerShareView(item, v)) counts[v] += 1;
    }
  }
  return counts;
}

/**
 * 고객 필터 적용 + 정렬 — 진행 항목은 등록 최신순, 완료 구역(완료일 최신순)은 전체·비공유에서만 나온다.
 * 같은 원본은 한 번만 나온다.
 */
export function splitByCustomerShareView<T extends ShareFlags & CompletedSortFields>(
  items: readonly T[],
  view: CustomerShareView
): { active: T[]; completed: T[] } {
  const seen = new Set<string>();
  const active: T[] = [];
  const completed: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    if (!matchesCustomerShareView(item, view)) continue;
    seen.add(item.id);
    (item.contractCompleted === true ? completed : active).push(item);
  }
  active.sort((a, b) => desc(a.createdAt ?? "", b.createdAt ?? "") || desc(a.id, b.id));
  completed.sort(compareCompletedDesc);
  return { active, completed };
}

// 단일 공유 필터 공통 API. 기존 고객 이름 및 구 공유중/비공유 API의 계약을 유지한다.
export type ListShareView = CustomerShareView;
export const LIST_SHARE_VIEW_ORDER = CUSTOMER_SHARE_VIEW_ORDER;
export const LIST_SHARE_VIEW_LABEL = CUSTOMER_SHARE_VIEW_LABEL;
export const parseListShareView = parseCustomerShareView;
export const listShareViewParams = customerShareViewParams;
export const listShareViewHref = customerShareViewHref;
export const matchesListShareView = matchesCustomerShareView;
export const listViewForItem = customerViewForItem;
export const countByListShareView = countByCustomerShareView;
export const splitByListShareView = splitByCustomerShareView;

/**
 * 알림 대상(scrollShare) 카드를 보이게 하는 최소 조치.
 * - 대상이 없거나(미로드·접근 불가) 이미 보이면 아무것도 바꾸지 않는다(기존 권한·일반 검색/필터 유지).
 * - 현재 위치가 대상을 포함하지 않으면 대상의 탭(기본 위치)으로 전환하고, 그 위치에서도 검색이 가리면 검색을 해제한다.
 * - 위치는 맞는데 검색이 가리면 검색만 해제한다.
 */
export function planScrollReveal(input: {
  hasTarget: boolean;
  shownNow: boolean;
  viewMatches: boolean;
  shownInHomeWithQuery: boolean;
}): { nextView: "home" | null; clearSearch: boolean } {
  if (!input.hasTarget || input.shownNow) return { nextView: null, clearSearch: false };
  if (!input.viewMatches) return { nextView: "home", clearSearch: !input.shownInHomeWithQuery };
  return { nextView: null, clearSearch: true };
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

/** 공유 토글이 허용되는 항목인지 — 본인 소유, 미완료 */
export function canChangeShare(args: {
  ownerId: string | undefined;
  myUserId: string | undefined;
  contractCompleted?: boolean | null;
}): boolean {
  if (args.contractCompleted === true) return false;
  return Boolean(args.myUserId) && args.ownerId === args.myUserId;
}

export function hasAnyShare(item: ShareFlags): boolean {
  return item.networkShared === true || item.workspaceShared === true;
}

export type ListShareRights = {
  /** 팀·협업 공유 토글 (본인·미완료) */
  canToggleShare: boolean;
  /** 좌→우: 실제 공유 중인 본인 일반 카드에서만 `비공유로 전환`/`모든 공유 끄기` */
  canRevokeAll: boolean;
  /** 우→좌: 본인 진행 건의 계약완료 */
  canComplete: boolean;
  /** 우→좌: 본인 완료 건의 복구/수정 */
  canRestore: boolean;
};

/** 리스트 카드의 조작 권한 — 팀원 소유·비공유는 좌→우를 숨기고, 팀원 건은 완료도 숨긴다 */
export function listShareRights(args: {
  ownerId: string | undefined;
  myUserId: string | undefined;
  item: ShareFlags;
}): ListShareRights {
  const own = Boolean(args.myUserId) && args.ownerId === args.myUserId;
  const completed = args.item.contractCompleted === true;
  const canToggleShare = canChangeShare({
    ownerId: args.ownerId,
    myUserId: args.myUserId,
    contractCompleted: args.item.contractCompleted,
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
