/**
 * 외부 협력업체 매칭(8-2) — 클라이언트 쪽 순수 로직과 조회.
 * 외부 공개 ID(nm_…)와 내부 원본 ID 영역을 섞지 않도록 신규 기록·제외 키를 외부 전용으로 만든다.
 * 내부 매칭과의 중복 제거는 서버 판정에 맡기고, 공개 ID와 내부 ID를 직접 비교하지 않는다.
 */
import { TEAM_PRIVATE_CHAT_ENABLED } from "@/lib/teamPrivateChatGate";
import type { NetworkScheduleKind, ScheduleNetworkProperty } from "./scheduleNetworkProperties";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "./scheduleNetworkGate";
import { formatManReadable } from "@/lib/format";
import type { CardCheck, PoolRefreshResult } from "@/lib/matchPoolFreshness";
import { matchPairKey } from "@/lib/matchPools";
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import type {
  PublicNetworkCustomer,
  PublicNetworkProperty,
} from "@/lib/publicNetworkMatch";

/** 기준 기록 종류: customer=내 고객 기준(외부 매물), property=내 매물 기준(외부 고객) */
export type NetworkBaseKind = "customer" | "property";

export type NetworkMatchItem = (PublicNetworkProperty | PublicNetworkCustomer) & {
  /** 탭에서 복원한 카드의 마지막 공개 연락처 유무. 번호는 저장하지 않는다. */
  cachedPhoneAvailable?: boolean;
};

/** 외부 전용 신규 기록 키 — 내부 상세 키(customer:ID)와 분리한다. */
export function networkDetailKey(kind: NetworkBaseKind, baseId: string): string {
  return `network-${kind}:${baseId}`;
}

/**
 * 제외 쌍은 기존 저장소의 (고객ID, 매물ID) 인자에 맞춘다.
 * 외부 쪽 자리에는 공개 ID(nm_…)가 들어가므로 내부 쌍 키와 겹치지 않는다.
 */
export function networkPairArgs(
  kind: NetworkBaseKind,
  baseId: string,
  publicId: string
): { customerId: string; propertyId: string } {
  return kind === "customer"
    ? { customerId: baseId, propertyId: publicId }
    : { customerId: publicId, propertyId: baseId };
}

/** 제외 쌍 키 — 저장소가 쓰는 `고객::매물` 형식에 외부 공개 ID를 넣은 값 */
export function networkPairKey(kind: NetworkBaseKind, baseId: string, publicId: string): string {
  const a = networkPairArgs(kind, baseId, publicId);
  return matchPairKey(a.customerId, a.propertyId);
}

/** 수동 금액 범위를 서버 쿼리로 — 네 경계를 독립적으로 보내며 공란과 0을 구분한다. */
export function buildNetworkMatchUrl(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null | undefined,
  schedule?: { kind: NetworkScheduleKind; publicId?: string }
): string {
  const q = new URLSearchParams();
  q.set(kind === "customer" ? "customerId" : "propertyId", baseId);
  if (isFilterActive(filter)) {
    const put = (name: string, v: number | undefined) => {
      if (v !== undefined) q.set(name, String(v));
    };
    put("depositMin", filter.deposit?.min);
    put("depositMax", filter.deposit?.max);
    put("rentMin", filter.monthlyRent?.min);
    put("rentMax", filter.monthlyRent?.max);
  }
  if (schedule) {
    q.set("scheduleKind", schedule.kind);
    if (schedule.publicId !== undefined) q.set("publicId", schedule.publicId);
    return `/api/schedules/network-properties?${q.toString()}`;
  }
  return `/api/network-matches?${q.toString()}`;
}

export type NetworkFetchResult<T> =
  | { ok: true; matches: T[] }
  | { ok: false; reason: "auth" | "gone" | "error" };

type NetworkBody = { ok?: boolean; matches?: unknown; unchanged?: unknown; version?: unknown };

async function requestNetworkMatches(
  url: string,
  signal?: AbortSignal
): Promise<{ ok: true; body: NetworkBody } | { ok: false; reason: "auth" | "gone" | "error" }> {
  try {
    if (signal?.aborted) return { ok: false, reason: "error" };
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, reason: "auth" };
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (res.status === 401) return { ok: false, reason: "auth" };
    if (res.status === 404) return { ok: false, reason: "gone" };
    if (!res.ok) return { ok: false, reason: "error" };
    const body = (await res.json()) as NetworkBody;
    if (!body.ok) return { ok: false, reason: "error" };
    return { ok: true, body };
  } catch {
    return { ok: false, reason: "error" };
  }
}

export async function fetchScheduleNetworkProperties(
  kind: NetworkScheduleKind, customerId: string, filter: MatchAmountFilter | null,
  signal: AbortSignal, publicId?: string
): Promise<NetworkFetchResult<ScheduleNetworkProperty>> {
  if (!SCHEDULE_NETWORK_PICKER_ENABLED) return { ok: false, reason: "gone" };
  const url = buildNetworkMatchUrl("customer", customerId, filter, { kind, publicId });
  const response = await requestNetworkMatches(url, signal);
  if (!response.ok) return response;
  const matches = response.body.matches;
  if (!Array.isArray(matches) || matches.some(m => !m?.publicId || !m.agency) ||
      (publicId !== undefined && (matches.length !== 1 || matches[0].publicId !== publicId))) {
    return { ok: false, reason: "error" };
  }
  return { ok: true, matches };
}

/** 인증된 외부 매칭 조회. 오류·404 는 빈 성공이 아닌 실패로 돌려준다. */
export async function fetchNetworkMatches<T extends NetworkMatchItem>(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null | undefined,
  signal?: AbortSignal
): Promise<NetworkFetchResult<T>> {
  const r = await requestNetworkMatches(buildNetworkMatchUrl(kind, baseId, filter), signal);
  if (!r.ok) return r;
  if (!Array.isArray(r.body.matches)) return { ok: false, reason: "error" };
  return { ok: true, matches: r.body.matches as T[] };
}

/** matches 가 null 이면 변경 없음. version 이 null 이면 서버가 버전을 확정하지 않았다. */
export type NetworkCheckResult<T> =
  | { ok: true; matches: T[] | null; version: string | null }
  | { ok: false; reason: "auth" | "gone" | "error" };

/**
 * 상세 화면용 변경 확인. `known` 이 빈 문자열이면 전체 목록과 새 버전을 요청한다.
 * 버전을 보내지 않았는데 온 "변경 없음"은 믿지 않는다.
 */
export async function checkNetworkMatches<T extends NetworkMatchItem>(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null | undefined,
  known: string,
  signal?: AbortSignal
): Promise<NetworkCheckResult<T>> {
  const url = `${buildNetworkMatchUrl(kind, baseId, filter)}&version=${encodeURIComponent(known)}`;
  const r = await requestNetworkMatches(url, signal);
  if (!r.ok) return r;
  const version = typeof r.body.version === "string" && r.body.version ? r.body.version : null;
  if (r.body.unchanged === true) {
    return known && version === known
      ? { ok: true, matches: null, version }
      : { ok: false, reason: "error" };
  }
  if (!Array.isArray(r.body.matches)) return { ok: false, reason: "error" };
  return { ok: true, matches: r.body.matches as T[], version };
}

export const NETWORK_CHECK_BASE_MS = 30_000;
export const NETWORK_CHECK_MAX_MS = 60_000;
export const NETWORK_CHECK_ERROR_MAX_MS = 120_000;
const NETWORK_CHECK_MIN_GAP_MS = 5_000;
/** 동시 호출을 흩뜨리는 분산 폭 — 간격을 최대 10% 앞당긴다(상한은 넘지 않는다) */
const NETWORK_CHECK_JITTER = 0.1;

/** unversioned: 버전 없이 전체 조회됨 · skipped: 결과를 쓰지 않았거나 다른 확인에 양보 */
export type NetworkCheckOutcome = "changed" | "unchanged" | "unversioned" | "error" | "skipped";

/**
 * 열린 상세의 확인 주기. 30초에서 시작해 변경이 없으면 60초까지, 오류면 120초까지 늘린다.
 * 확인은 겹치지 않으며 진행 중에 온 신호는 후속 확인 한 번으로 묶는다.
 */
export function startNetworkCheckScheduler(deps: {
  check: () => Promise<NetworkCheckOutcome>;
  isActive: () => boolean;
  now: () => number;
  random: () => number;
  setTimer: (fn: () => void, ms: number) => () => void;
}) {
  let delay = NETWORK_CHECK_BASE_MS;
  let running = false;
  let pending = false;
  let stopped = false;
  let lastAt = 0;
  let cancel: (() => void) | undefined;

  const clear = () => {
    cancel?.();
    cancel = undefined;
  };
  const schedule = (ms = delay * (1 - deps.random() * NETWORK_CHECK_JITTER)) => {
    clear();
    if (stopped || !deps.isActive()) return;
    cancel = deps.setTimer(() => void run(), ms);
  };
  const run = async (): Promise<void> => {
    if (stopped || !deps.isActive()) return;
    if (running) {
      pending = true;
      return;
    }
    running = true;
    clear();
    lastAt = deps.now();
    let outcome: NetworkCheckOutcome;
    try {
      outcome = await deps.check();
    } catch {
      outcome = "error";
    }
    running = false;
    if (outcome === "changed" || outcome === "unversioned") delay = NETWORK_CHECK_BASE_MS;
    else if (outcome === "unchanged") delay = Math.min(NETWORK_CHECK_MAX_MS, delay * 1.5);
    else if (outcome === "error") delay = Math.min(NETWORK_CHECK_ERROR_MAX_MS, delay * 2);
    if (pending) {
      pending = false;
      await run();
      return;
    }
    schedule();
  };

  return {
    /** 첫 조회 — 숨김·오프라인이면 건너뛰고 복귀·연결 복구 때 읽는다 */
    start: () => void run(),
    /** 저장 신호·연결 복구 */
    checkNow: () => void run(),
    /** 복귀·포커스 — 직전 확인 직후면 남은 최소 간격 뒤로 미룬다 */
    resume() {
      if (stopped || running || !deps.isActive()) return;
      const wait = NETWORK_CHECK_MIN_GAP_MS - (deps.now() - lastAt);
      if (wait > 0) schedule(wait);
      else void run();
    },
    /** 숨김·오프라인 */
    pause: clear,
    stop() {
      stopped = true;
      clear();
    },
  };
}

/**
 * 자동 확인과 카드 강제 확인의 요청 중복 방지. `request(force)` 의 matches 가 null 이면 변경 없음이다.
 * - 카드 확인 때 자동 확인이 진행 중이면 그 결과를 기다리고, 전체 목록이면 그대로 쓴다.
 * - 변경 없음·지난 응답은 카드 확인 근거가 아니므로 전체 최신 조회를 한 번 더 한다.
 */
export function createNetworkRequestGate<T, D extends { matches: T[] | null }>(
  request: (force: boolean) => Promise<PoolRefreshResult<D>>
) {
  let pending: Promise<PoolRefreshResult<D>> | null = null;
  return {
    async auto(): Promise<PoolRefreshResult<D>> {
      const current = request(false);
      pending = current;
      try {
        return await current;
      } finally {
        if (pending === current) pending = null;
      }
    },
    async forCard(): Promise<PoolRefreshResult<T[]>> {
      if (pending) {
        const r = await pending;
        if (r.status === "error") return r;
        if (r.status === "applied" && r.data.matches !== null) {
          return { status: "applied", data: r.data.matches };
        }
      }
      const r = await request(true);
      if (r.status !== "applied") return r;
      return r.data.matches === null
        ? { status: "stale" }
        : { status: "applied", data: r.data.matches };
    },
  };
}

export type CustomerCountFetchResult =
  | { ok: true; matches: Record<string, string[]> }
  | { ok: false; reason: "auth" | "error" };

/**
 * 고객 목록용 외부 매칭 일괄 조회 — 고객별 요청 없이 한 번에 받는다.
 * 응답에 없는 고객은 외부 조회 비대상(본인 소유·진행 중 아님). 오류는 빈 성공이 아닌 실패로 돌려준다.
 */
export async function fetchCustomerExternalMatchIds(
  customers: readonly {
    id: string;
    depositMin?: number;
    depositMax?: number;
    rentMin?: number;
    rentMax?: number;
  }[],
  signal?: AbortSignal
): Promise<CustomerCountFetchResult> {
  try {
    if (signal?.aborted) return { ok: false, reason: "error" };
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, reason: "auth" };
    const res = await fetch("/api/customer-match-counts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ customers }),
      signal,
    });
    if (res.status === 401) return { ok: false, reason: "auth" };
    if (!res.ok) return { ok: false, reason: "error" };
    const body = (await res.json()) as { ok?: boolean; matches?: unknown };
    if (!body.ok || !body.matches || typeof body.matches !== "object") {
      return { ok: false, reason: "error" };
    }
    const out: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(body.matches as Record<string, unknown>)) {
      if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) {
        return { ok: false, reason: "error" };
      }
      out[id] = list as string[];
    }
    return { ok: true, matches: out };
  } catch {
    return { ok: false, reason: "error" };
  }
}

/** 매물 목록용 외부 매칭 일괄 조회 — 고객 쪽(`fetchCustomerExternalMatchIds`)과 같은 규약 */
export async function fetchPropertyExternalMatchIds(
  properties: readonly {
    id: string;
    depositMin?: number;
    depositMax?: number;
    rentMin?: number;
    rentMax?: number;
  }[],
  signal?: AbortSignal
): Promise<CustomerCountFetchResult> {
  try {
    if (signal?.aborted) return { ok: false, reason: "error" };
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, reason: "auth" };
    const res = await fetch("/api/property-match-counts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ properties }),
      signal,
    });
    if (res.status === 401) return { ok: false, reason: "auth" };
    if (!res.ok) return { ok: false, reason: "error" };
    const body = (await res.json()) as { ok?: boolean; matches?: unknown };
    if (!body.ok || !body.matches || typeof body.matches !== "object") {
      return { ok: false, reason: "error" };
    }
    const out: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(body.matches as Record<string, unknown>)) {
      if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) {
        return { ok: false, reason: "error" };
      }
      out[id] = list as string[];
    }
    return { ok: true, matches: out };
  } catch {
    return { ok: false, reason: "error" };
  }
}

/** 제외한 공개 ID를 표시에서 뺀다. 신규 판정용으로 제외 전 전체 ID도 함께 돌려준다. */
export function splitExcluded<T extends { publicId: string }>(
  items: readonly T[],
  isExcluded: (publicId: string) => boolean
): { visible: T[]; eligibleIds: string[]; excludedIds: string[] } {
  const visible: T[] = [];
  const excludedIds: string[] = [];
  for (const item of items) {
    if (isExcluded(item.publicId)) excludedIds.push(item.publicId);
    else visible.push(item);
  }
  return { visible, eligibleIds: items.map((i) => i.publicId), excludedIds };
}

function money(n: number | null): string {
  if (n === null) return "";
  if (n === 0) return "0원";
  return formatManReadable(n);
}

/** 월세 보증금 — 미입력(null)은 명시적 무보증(0)과 구별한다. */
function rentDepositLabel(n: number | null): string {
  if (n === null) return "보증금 미입력";
  if (n === 0) return "보증금 없음";
  return money(n);
}

function rentLabel(n: number | null): string {
  return n === null ? "월세 미입력" : `월 ${money(n)}`;
}

function range(r: { from: number | null; to: number | null }): string {
  const a = money(r.from);
  const b = money(r.to);
  if (!a && !b) return "";
  if (!a || !b || r.from === r.to) return a || b;
  return `${a} ~ ${b}`;
}

/** 월세 고객 보증금 희망 — 양쪽 미입력은 미입력, 0만 있으면 무보증 */
function rentDepositRangeLabel(r: { from: number | null; to: number | null }): string {
  if (r.from === null && r.to === null) return "보증금 미입력";
  if (r.from === 0 && (r.to === 0 || r.to === null)) return "보증금 없음";
  return range(r);
}

/** 공개 지역을 구 단위로 묶어 같은 구 이름의 반복만 줄인다. */
export function compactPublicRegions(regions: readonly string[]): string {
  const groups = new Map<string, { whole: boolean; dongs: string[] }>();
  for (const region of regions) {
    const text = region.replace(/^서울(?:특별시|시)?\s+/, "");
    const m = /^([^ ]+구) (.+)$/.exec(text);
    const key = m ? m[1] : text;
    const value = groups.get(key) ?? { whole: false, dongs: [] };
    if (m && !value.dongs.includes(m[2])) value.dongs.push(m[2]);
    if (!m) value.whole = true;
    groups.set(key, value);
  }
  return [...groups].flatMap(([gu, { whole, dongs }]) => [
    ...(whole ? [gu] : []),
    ...(dongs.length ? [`${gu} · ${dongs.join(", ")}`] : []),
  ]).join(" / ");
}

/** 채팅 문의를 보일지 — 팀원 비공유 건은 DB 준비 스위치를 따른다. 서버도 같은 스위치로 다시 막는다. */
export function networkChatOpen(item: Pick<NetworkMatchItem, "teamPrivate">): boolean {
  return !item.teamPrivate || TEAM_PRIVATE_CHAT_ENABLED;
}

export type NetworkItemSummary = {
  /** 카드 첫 줄 — 거래 종류와 금액 */
  title: string;
  /** 카드에 보이는 보조 줄 */
  lines: string[];
  agencyName: string;
  registeredDate: string | null;
  /** 번호 공개가 확인된 경우에만 값이 있다 — 없으면 전화 버튼을 숨긴다 */
  phone: string | null;
};

/** 공개 DTO 만으로 카드 문구를 만든다(원본 필드를 읽지 않는다). */
export function summarizeNetworkItem(
  kind: NetworkBaseKind,
  item: NetworkMatchItem
): NetworkItemSummary {
  if (kind === "customer") {
    const p = item as PublicNetworkProperty;
    const amount =
      p.dealType === "월세"
        ? `${rentDepositLabel(p.deposit)} / ${rentLabel(p.monthlyRent)}`
        : money(p.deposit) || "금액 미입력";
    const title = [p.dealType, amount].filter(Boolean).join(" ");
    const lines = [
      [p.roomType, p.areaBand, p.roomCount ? `방 ${p.roomCount}` : null, p.bathroomCount ? `화장실 ${p.bathroomCount}` : null]
        .filter(Boolean)
        .join(" · "),
      p.region ?? "",
      p.moveInLabel ?? "",
      p.maintenanceFee !== null ? `관리비 ${money(p.maintenanceFee) || "없음"}` : "",
      p.options.length ? `옵션 ${p.options.join(", ")}` : "",
    ].filter(Boolean);
    return {
      title: title || "매물",
      lines,
      agencyName: p.agency.name,
      registeredDate: p.registeredDate,
      phone: p.agency.phone,
    };
  }
  const c = item as PublicNetworkCustomer;
  const amount =
    c.dealType === "월세"
      ? `${rentDepositRangeLabel(c.deposit)} / ${
          c.monthlyRent.from === null && c.monthlyRent.to === null
            ? "월세 미입력"
            : `월 ${range(c.monthlyRent)}`
        }`
      : range(c.deposit) || "금액 미입력";
  const title = [c.dealType, amount].filter(Boolean).join(" ");
  const lines = [
    [c.roomType, c.areaBand, c.roomCount ? `방 ${c.roomCount}` : null, c.bathroomCount ? `화장실 ${c.bathroomCount}` : null]
      .filter(Boolean)
      .join(" · "),
    c.preferredRegions.length ? c.preferredRegions.join(", ") : "",
    c.moveInLabel ?? "",
  ].filter(Boolean);
  return {
    title: title || "고객",
    lines,
    agencyName: c.agency.name,
    registeredDate: c.registeredDate,
    phone: c.agency.phone,
  };
}

/**
 * 외부 카드 탭 확인 — 최신 서버 조회에서 공개 ID가 확인될 때만 "ok".
 * - 목록에 없거나 404·인증 실패면 "gone", 일시 오류나 최신 응답을 끝내 못 받으면 "error".
 * - 세대가 지난(stale) 응답은 쓰지 않고 다시 읽는다.
 */
export async function verifyNetworkCard<T extends { publicId: string } = NetworkMatchItem>(
  refresher: {
    refresh: (o?: { force?: boolean }) => Promise<PoolRefreshResult<T[]>>;
  },
  publicId: string,
  maxAttempts = 3,
  /** 조회 세션이 정리되면 true — 이후 새 요청을 시작하지 않고 결과도 쓰지 않는다 */
  isClosed: () => boolean = () => false
): Promise<CardCheck> {
  for (let i = 0; i < maxAttempts; i += 1) {
    if (isClosed()) return "error";
    const r = await refresher.refresh({ force: true });
    if (isClosed()) return "error";
    if (r.status === "error") {
      return r.reason === "gone" || r.reason === "auth" ? "gone" : "error";
    }
    if (r.status === "applied") {
      return r.data.some((item) => item.publicId === publicId) ? "ok" : "gone";
    }
  }
  return "error";
}

/**
 * 신규 구분 — 서버가 준 순서를 그대로 유지한 채 미확인(신규) ID만 위 그룹으로 나눈다.
 * 날짜 등으로 다시 정렬하지 않는다(같은 날 등록한 건의 순서가 바뀌지 않게).
 */
export function splitFreshKeepOrder<T extends { publicId: string }>(
  items: readonly T[],
  unseenIds: ReadonlySet<string>
): { fresh: T[]; rest: T[] } {
  const fresh: T[] = [];
  const rest: T[] = [];
  for (const item of items) (unseenIds.has(item.publicId) ? fresh : rest).push(item);
  return { fresh, rest };
}

export type NetworkAlertPairDto = {
  baseKind: NetworkBaseKind;
  baseId: string;
  publicId: string;
  /** 앱 안 알림 제목 표시용(선택) — 저장하지 않는다 */
  counterpartShopName?: string;
};

/** 외부 매칭 알림 스냅샷 — 오류·인증 실패는 빈 성공이 아닌 실패로 돌려준다. */
export async function fetchNetworkAlertPairs(
  signal?: AbortSignal
): Promise<{ ok: true; pairs: NetworkAlertPairDto[] } | { ok: false; reason: "auth" | "error" }> {
  try {
    if (signal?.aborted) return { ok: false, reason: "error" };
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, reason: "auth" };
    const res = await fetch("/api/network-match-alerts", {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (res.status === 401) return { ok: false, reason: "auth" };
    if (!res.ok) return { ok: false, reason: "error" };
    const body = (await res.json()) as { ok?: boolean; pairs?: unknown };
    if (!body.ok || !Array.isArray(body.pairs)) return { ok: false, reason: "error" };
    const pairs: NetworkAlertPairDto[] = [];
    for (const p of body.pairs as Record<string, unknown>[]) {
      if (
        !p ||
        (p.baseKind !== "customer" && p.baseKind !== "property") ||
        typeof p.baseId !== "string" ||
        typeof p.publicId !== "string"
      ) {
        return { ok: false, reason: "error" }; // 일부만 신뢰하지 않는다
      }
      const name = typeof p.counterpartShopName === "string" ? p.counterpartShopName : undefined;
      pairs.push({
        baseKind: p.baseKind,
        baseId: p.baseId,
        publicId: p.publicId,
        ...(name ? { counterpartShopName: name } : {}),
      });
    }
    return { ok: true, pairs };
  } catch {
    return { ok: false, reason: "error" };
  }
}
