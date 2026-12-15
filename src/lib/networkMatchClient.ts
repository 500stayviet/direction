/**
 * 외부 협력업체 매칭(8-2) — 클라이언트 쪽 순수 로직과 조회.
 * 외부 공개 ID(nm_…)와 내부 원본 ID 영역을 섞지 않도록 신규 기록·제외 키를 외부 전용으로 만든다.
 * 내부 매칭과의 중복 제거는 서버 판정에 맡기고, 공개 ID와 내부 ID를 직접 비교하지 않는다.
 */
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

export type NetworkMatchItem = PublicNetworkProperty | PublicNetworkCustomer;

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
  filter: MatchAmountFilter | null | undefined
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
  return `/api/network-matches?${q.toString()}`;
}

export type NetworkFetchResult<T> =
  | { ok: true; matches: T[] }
  | { ok: false; reason: "auth" | "gone" | "error" };

/** 인증된 외부 매칭 조회. 오류·404 는 빈 성공이 아닌 실패로 돌려준다. */
export async function fetchNetworkMatches<T extends NetworkMatchItem>(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null | undefined,
  signal?: AbortSignal
): Promise<NetworkFetchResult<T>> {
  try {
    if (signal?.aborted) return { ok: false, reason: "error" };
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, reason: "auth" };
    const res = await fetch(buildNetworkMatchUrl(kind, baseId, filter), {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (res.status === 401) return { ok: false, reason: "auth" };
    if (res.status === 404) return { ok: false, reason: "gone" };
    if (!res.ok) return { ok: false, reason: "error" };
    const body = (await res.json()) as { ok?: boolean; matches?: unknown };
    if (!body.ok || !Array.isArray(body.matches)) return { ok: false, reason: "error" };
    return { ok: true, matches: body.matches as T[] };
  } catch {
    return { ok: false, reason: "error" };
  }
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
export async function verifyNetworkCard(
  refresher: {
    refresh: (o?: { force?: boolean }) => Promise<PoolRefreshResult<NetworkMatchItem[]>>;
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
