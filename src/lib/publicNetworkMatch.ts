/**
 * 외부 협력업체 매칭(8-1) — 서버 조회와 공개 DTO.
 *
 * - 기준 기록은 요청자 본인 소유·미삭제·미완료 건만 인정한다.
 * - 후보는 network_shared=true 인 타인 건. 같은 팀의 팀 공유 ON 건은 내부 매칭이 우선이라 제외한다.
 * - 같은 팀 구성원이 두 공유를 모두 끈 건도 요약만 후보에 넣는다(다른 팀에는 나가지 않음).
 * - 판정은 기존 `propertyMatchesCustomer` 를 그대로 쓴다.
 * - 응답은 공개 허용 항목만으로 새로 구성한다(원본 객체를 펼치지 않는다).
 */
import { todayISO } from "@/lib/date";
import { cardMoveInDays, getCustomerMoveInTarget } from "@/lib/deadline";
import { customerParkingMatters } from "@/lib/customerParking";
import {
  customerLoanValue,
  customerNeedValue,
  insuranceDepositOf,
  needsJeonseInsurance,
  needsLoanFlag,
  propertyAvailValue,
  propertyInsuranceValue,
} from "@/lib/format";
import { createHmac } from "node:crypto";
import { loadPublicPhones } from "@/lib/publicContact";
import { TEAM_PRIVATE_CHAT_ENABLED } from "@/lib/teamPrivateChatGate";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  BUILDING_KINDS,
  DEAL_TYPES,
  MAINTENANCE_OPTIONS,
  PROPERTY_OPTIONS,
  ROOM_TYPES,
} from "@/lib/constants";
import {
  SEOUL_GU_LIST,
  canonicalizeDongName,
  isKnownSeoulDong,
  resolveGuFromDong,
} from "@/lib/seoulRegions";
import {
  compareMatchOrder,
  isFilterActive,
  parseAmountBound,
  type MatchAmountFilter,
} from "@/lib/matchAmountFilter";
import {
  amountFitnessForPair,
  propertyMatchesCustomer,
  type ManualAmountFilter,
} from "@/lib/matchCustomerProperty";
import type { Customer, ListedProperty } from "@/lib/types";

type Admin = ReturnType<typeof createAdminClient>;

export class NetworkMatchLoadError extends Error {
  constructor(message = "외부 매칭을 불러오지 못했습니다.") {
    super(message);
    this.name = "NetworkMatchLoadError";
  }
}

/** 서버가 알고 있는 행 정보(원본 payload 포함) — 응답에는 직접 쓰지 않는다. */
export type NetworkRow<T> = {
  id: string;
  user_id: string;
  workspace_id: string | null;
  workspace_shared: boolean;
  network_shared: boolean;
  deleted_at: string | null;
  payload: T;
  /** 서버 조회가 현재 같은 팀 구성원의 두 공유 OFF 기록으로 확인한 행에만 붙인다. DB 열이 아니다. */
  team_private?: true;
};

export type PublicAgency = {
  name: string;
  /** 공개를 허용한 업무 번호가 확인된 경우에만 숫자 문자열, 아니면 null */
  phone: string | null;
};

export type PublicRegion = {
  /** 시·구·행정동으로 확인된 부분까지만 (예: "서울 강동구 성내동") */
  label: string;
};

export type PublicNetworkProperty = {
  publicId: string;
  roomType: string | null;
  buildingKind: string | null;
  dealType: string | null;
  deposit: number | null;
  monthlyRent: number | null;
  maintenanceFee: number | null;
  areaBand: string | null;
  roomCount: number | null;
  bathroomCount: number | null;
  moveInLabel: string | null;
  moveInDays?: number | null;
  region: string | null;
  options: string[];
  maintenanceIncludes: string[];
  parking: "유" | "무" | null;
  elevator: boolean | null;
  petAllowed: "유" | "무" | null;
  /** 대출 가능 여부 — 적용 대상 유형만 값이 있고 그 외·미입력은 null. 예전 캐시에는 필드가 없다. 금융 종류는 담지 않는다. */
  loan?: "유" | "무" | null;
  /** 보증보험 가능 여부 — 적용 대상(전세·보증금 있는 주거 월세)만. 보험 종류는 담지 않는다. */
  insurance?: "유" | "무" | null;
  agency: PublicAgency;
  /** 한국 시간 기준 YYYY-MM-DD */
  registeredDate: string | null;
  /** 같은 팀 구성원이 공유하지 않은 건 — 다른 협업처럼 요약만 보인다. 다른 팀에는 나가지 않는다. */
  teamPrivate?: true;
};

export type PublicNetworkCustomer = {
  publicId: string;
  roomType: string | null;
  buildingKind: string | null;
  dealType: string | null;
  deposit: { from: number | null; to: number | null };
  monthlyRent: { from: number | null; to: number | null };
  areaBand: string | null;
  roomCount: number | null;
  bathroomCount: number | null;
  moveInLabel: string | null;
  moveInDays?: number | null;
  preferredRegions: string[];
  wantsParking: "유" | "무" | null;
  wantsElevator: "유" | "무" | null;
  hasPet: "유" | "무" | null;
  /** 대출 필요 여부 — 적용 대상 유형만(필요=유, 무관=무). 대출 종류는 담지 않는다. */
  wantsLoan?: "유" | "무" | null;
  /** 보증보험 필요 여부 — 적용 대상만 */
  wantsInsurance?: "유" | "무" | null;
  agency: PublicAgency;
  registeredDate: string | null;
  /** 같은 팀 구성원이 공유하지 않은 건 — 다른 협업처럼 요약만 보인다. 다른 팀에는 나가지 않는다. */
  teamPrivate?: true;
};

export type NetworkMatchBase =
  | { kind: "customer"; row: NetworkRow<Customer> }
  | { kind: "property"; row: NetworkRow<ListedProperty> };

export type NetworkMatchResult =
  | { kind: "customer"; matches: PublicNetworkProperty[] }
  | { kind: "property"; matches: PublicNetworkCustomer[] };

// ---------------------------------------------------------------------------
// 공통 유틸
// ---------------------------------------------------------------------------

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function yn(v: unknown): "유" | "무" | null {
  return v === "유" || v === "무" ? v : null;
}

/** 등록 건 단위 불투명 식별자 — 원본 ID를 노출하지 않는다. */
export function publicIdFor(
  kind: "customer" | "property",
  rowId: string,
  secret: string
): string {
  const digest = createHmac("sha256", secret)
    .update(`${kind}:${rowId}`)
    .digest("base64url");
  return `nm_${kind === "customer" ? "c" : "p"}_${digest.slice(0, 32)}`;
}

/** 한국 시간 기준 날짜(YYYY-MM-DD). 정확한 시각은 내보내지 않는다. */
export function toKstDate(iso: unknown): string | null {
  if (typeof iso !== "string" || !iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const GU_SET: ReadonlySet<string> = new Set(SEOUL_GU_LIST);

function allowedValue<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : null;
}

/** 확인된 서울 자치구·행정동만으로 지역 문구를 만든다. 확인되지 않은 부분은 생략한다. */
function confirmedRegion(
  hasCity: boolean,
  guRaw: string | undefined,
  dongRaw: string | undefined
): string | null {
  let gu = guRaw && GU_SET.has(guRaw) ? guRaw : undefined;
  let dong: string | undefined;
  if (dongRaw) {
    const canon = canonicalizeDongName(dongRaw, gu);
    if (isKnownSeoulDong(canon.dong)) {
      const resolved = resolveGuFromDong(canon.dong, gu);
      if (!gu || !resolved || resolved === gu) {
        dong = canon.dong;
        gu = gu ?? resolved;
      }
    }
  }
  if (!hasCity && !gu && !dong) return null;
  return ["서울", gu, dong].filter(Boolean).join(" ");
}

/**
 * 주소에서 `seoulRegions` 목록으로 확인되는 서울 시·구·행정동만 추출한다.
 * 번지·건물명·동호수 등은 버린다. 확인되지 않으면 null.
 */
export function publicRegionOf(address: unknown): string | null {
  if (typeof address !== "string") return null;
  const tokens = address.trim().split(/\s+/).filter(Boolean);
  let i = 0;
  const hasCity = /^서울(특별시|시)?$/.test(tokens[0] ?? "");
  if (hasCity) i = 1;
  const gu = GU_SET.has(tokens[i] ?? "") ? tokens[i] : undefined;
  if (gu) i += 1;
  return confirmedRegion(hasCity, gu, tokens[i]);
}

/** 등록한 정확한 평수를 "13평"처럼 표시한다(소수점 유지). 호환을 위해 필드명은 areaBand. */
export function areaBandOf(area: unknown): string | null {
  const a = num(area);
  if (a === null || a <= 0) return null;
  return `${a}평`;
}

/** 공개 카드에는 검증한 월·일만 표시한다. 자유 입력 요약이나 원문은 전달하지 않는다. */
function publicMoveInDay(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return (date.getUTCMonth() + 1) + "월 " + date.getUTCDate() + "일";
}

function publicMoveInRange(item: Customer | ListedProperty): string | null {
  const start = publicMoveInDay(item.moveInFrom || item.moveInDate);
  if (!start || item.moveInSingle) return start;
  const end = publicMoveInDay(item.moveInTo);
  return end && end !== start ? start + " ~ " + end : start;
}

function propertyMoveInLabel(p: ListedProperty): string | null {
  if (p.moveInVacant === true) return "공실";
  if (p.moveInNegotiable === true) return "협의 가능";
  return publicMoveInRange(p);
}

function propertyArea(p: ListedProperty): number | null {
  if (p.roomType === "토지") return num(p.landArea);
  if (p.roomType === "건물") return num(p.landArea) ?? num(p.buildingArea);
  const byType =
    p.roomType === "원룸" || p.roomType === "투룸" || p.roomType === "3룸+"
      ? num(p.roomAreas?.[p.roomType])
      : null;
  return num(p.usableArea) ?? byType;
}

function allowedOnly(values: unknown, allowed: readonly string[]): string[] {
  if (!Array.isArray(values)) return [];
  return allowed.filter((opt) => values.includes(opt));
}

/**
 * 공개 업체 정보 — 상호와, 업체가 직접 입력해 공개에 동의한 업무 번호만 쓴다.
 * 로그인 전화번호·등록 전화번호는 절대 쓰지 않는다. publicPhone 은 호출부가
 * `loadPublicPhones`(동의 + 동의 당시 번호 일치)로 얻은 값이며, 없으면 번호는 null 이다.
 */
export function publicAgencyFromProfile(
  profile: { shop_name?: unknown } | null | undefined,
  publicPhone?: string | null
): PublicAgency {
  const shop = typeof profile?.shop_name === "string" ? profile.shop_name.trim() : "";
  return { name: shop || "등록 업체", phone: publicPhone ?? null };
}

// ---------------------------------------------------------------------------
// 공개 DTO 구성 — 허용 항목을 하나씩 옮긴다
// ---------------------------------------------------------------------------

export function toPublicProperty(
  row: NetworkRow<ListedProperty>,
  agency: PublicAgency,
  secret: string
): PublicNetworkProperty {
  const p = row.payload;
  return {
    publicId: publicIdFor("property", row.id, secret),
    roomType: allowedValue(p.roomType, ROOM_TYPES),
    buildingKind: allowedValue(p.buildingKind, BUILDING_KINDS),
    dealType: allowedValue(p.dealType, DEAL_TYPES),
    deposit: num(p.deposit),
    monthlyRent: num(p.monthlyRent),
    maintenanceFee: num(p.maintenanceFee),
    areaBand: areaBandOf(propertyArea(p)),
    roomCount: num(p.roomCount),
    bathroomCount: num(p.bathroomCount),
    moveInLabel: propertyMoveInLabel(p),
    moveInDays: p.moveInVacant || p.moveInNegotiable || p.contractCompleted || p.roomType === "토지"
      ? null : cardMoveInDays(p.moveInFrom || p.moveInDate),
    region: publicRegionOf(p.address),
    options: allowedOnly(p.options, PROPERTY_OPTIONS),
    maintenanceIncludes: allowedOnly(p.maintenanceIncludes, MAINTENANCE_OPTIONS),
    parking: propertyAvailValue(p.parkingType),
    elevator: ((v) => (v === null ? null : v === "유"))(propertyAvailValue(p.elevator)),
    petAllowed: yn(p.petAllowed),
    loan: needsLoanFlag(p.roomType) || (p.roomType === "상가" && propertyAvailValue(p.loanAvailable) !== null)
      ? propertyAvailValue(p.loanAvailable) : null,
    insurance: needsJeonseInsurance(p.dealType, p.roomType, p.deposit) ? propertyInsuranceValue(p.insuranceType) : null,
    ...publicMark(row, agency),
    registeredDate: toKstDate(p.createdAt),
  };
}

export function toPublicCustomer(
  row: NetworkRow<Customer>,
  agency: PublicAgency,
  secret: string
): PublicNetworkCustomer {
  const c = row.payload;
  const single = (v: boolean | undefined) => v === true;
  const preferredRegions = Array.isArray(c.preferredDongs)
    ? [
        ...new Set(
          c.preferredDongs
            .filter((x): x is string => typeof x === "string")
            .map((x) => {
              const [gu, dong] = x.split("|").map((t) => t.trim());
              return confirmedRegion(false, gu, dong);
            })
            .filter((x): x is string => x !== null)
        ),
      ]
    : [];
  return {
    publicId: publicIdFor("customer", row.id, secret),
    roomType: allowedValue(c.roomType, ROOM_TYPES),
    buildingKind: allowedValue(c.buildingKind, BUILDING_KINDS),
    dealType: allowedValue(c.dealType, DEAL_TYPES),
    deposit: {
      from: num(c.deposit),
      to: single(c.depositSingle) ? num(c.deposit) : (num(c.depositTo) ?? num(c.deposit)),
    },
    monthlyRent: {
      from: num(c.monthlyRent),
      to: single(c.monthlyRentSingle)
        ? num(c.monthlyRent)
        : (num(c.monthlyRentTo) ?? num(c.monthlyRent)),
    },
    areaBand: areaBandOf(c.usableArea),
    roomCount: num(c.roomCount),
    bathroomCount: num(c.bathroomCount),
    moveInLabel: publicMoveInRange(c),
    moveInDays: cardMoveInDays(getCustomerMoveInTarget(c)),
    preferredRegions,
    // 11-c: 매매 고객은 주차를 묻지 않으므로 공개값도 없음(null)
    wantsParking: customerParkingMatters(c) ? customerNeedValue(c.parkingType) : null,
    wantsElevator: customerNeedValue(c.elevatorNeeded),
    hasPet: yn(c.petAllowed),
    wantsLoan: needsLoanFlag(c.roomType) ? customerLoanValue(c) : null,
    wantsInsurance: needsJeonseInsurance(c.dealType, c.roomType, insuranceDepositOf(c.deposit, c.depositTo))
      ? customerNeedValue(c.insuranceNeeded) : null,
    ...publicMark(row, agency),
    registeredDate: toKstDate(c.createdAt),
  };
}

// ---------------------------------------------------------------------------
// 후보 자격과 매칭 (순수 함수)
// ---------------------------------------------------------------------------

/**
 * 외부 후보 자격 — 협업 공유 ON, 타인 소유, 미삭제·미완료.
 * 같은 팀의 팀 공유 ON 건은 내부 매칭이 우선이므로 제외한다.
 */
export function isExternalCandidate<T extends { contractCompleted?: boolean }>(
  row: NetworkRow<T>,
  viewerUserId: string,
  viewerWorkspaceId: string | null
): boolean {
  if (row.network_shared !== true) return false;
  if (row.deleted_at) return false;
  if (row.user_id === viewerUserId) return false;
  if (row.payload?.contractCompleted === true) return false;
  if (
    viewerWorkspaceId &&
    row.workspace_id === viewerWorkspaceId &&
    row.workspace_shared === true
  ) {
    return false;
  }
  return true;
}

/**
 * 같은 팀 구성원이 두 공유를 모두 끈 건 — 요약만 매칭에 쓴다.
 * 소유자가 지금 같은 팀인지는 조회(`loadTeamPrivateCandidates`)가 확인해 `team_private` 로 표시하고,
 * 여기서 나머지 조건을 다시 본다. 다른 팀에 묶여 등록된 기록은 제외한다.
 */
export function isTeamPrivateCandidate<T extends { contractCompleted?: boolean }>(
  row: NetworkRow<T>,
  viewerUserId: string,
  viewerWorkspaceId: string | null
): boolean {
  return (
    row.team_private === true &&
    viewerWorkspaceId !== null &&
    row.user_id !== viewerUserId &&
    row.workspace_shared !== true &&
    row.network_shared !== true &&
    (row.workspace_id === null || row.workspace_id === viewerWorkspaceId) &&
    !row.deleted_at &&
    row.payload?.contractCompleted !== true
  );
}

export function isMatchCandidate<T extends { contractCompleted?: boolean }>(
  row: NetworkRow<T>,
  viewerUserId: string,
  viewerWorkspaceId: string | null
): boolean {
  return (
    isExternalCandidate(row, viewerUserId, viewerWorkspaceId) ||
    isTeamPrivateCandidate(row, viewerUserId, viewerWorkspaceId)
  );
}

/** 번호는 다른 협업과 같이 공개에 동의한 업체 번호만 온다(`loadAgencies`). */
function publicMark(row: NetworkRow<unknown>, agency: PublicAgency) {
  return {
    agency: { name: agency.name, phone: agency.phone },
    ...(row.team_private === true ? { teamPrivate: true as const } : {}),
  };
}

/** 기준 기록 자격 — 본인 소유·미삭제·미완료만. */
export function isOwnedBase(
  row: Pick<NetworkRow<{ contractCompleted?: boolean }>, "id" | "user_id" | "deleted_at" | "payload">,
  viewerUserId: string
): boolean {
  return (
    row.user_id === viewerUserId &&
    !row.deleted_at &&
    row.payload?.contractCompleted !== true
  );
}

/** 내부 정렬과 같은 규칙 — 금액 적합도 → 최초 등록일 최신 → ID. 공개 변환 전 원본으로 계산한다. */
function sortByMatchOrder<T extends { id: string; payload: { createdAt?: string } }>(
  rows: T[],
  fitnessOf: (row: T) => number
): T[] {
  return rows
    .map((row) => ({ row, fitness: fitnessOf(row) }))
    .sort((a, b) =>
      compareMatchOrder(
        { fitness: a.fitness, createdAt: a.row.payload.createdAt, id: a.row.id },
        { fitness: b.fitness, createdAt: b.row.payload.createdAt, id: b.row.id }
      )
    )
    .map(({ row }) => row);
}

/**
 * 수동 금액 조회 쿼리(depositMin·depositMax·rentMin·rentMax) 파싱 — 공란과 0을 구분하고
 * 상세 화면과 같은 `parseAmountBound` 로 검증한다. 모두 비어 있으면 null(자동 범위).
 */
export function parseNetworkMatchFilter(
  params: URLSearchParams
): { ok: true; filter: MatchAmountFilter | null } | { ok: false; message: string } {
  const deposit = parseAmountBound(
    params.get("depositMin") ?? "",
    params.get("depositMax") ?? ""
  );
  const rent = parseAmountBound(params.get("rentMin") ?? "", params.get("rentMax") ?? "");
  if (!deposit.ok) return { ok: false, message: deposit.message };
  if (!rent.ok) return { ok: false, message: rent.message };
  const filter: MatchAmountFilter = {};
  if (deposit.bound.min !== undefined || deposit.bound.max !== undefined) {
    filter.deposit = deposit.bound;
  }
  if (rent.bound.min !== undefined || rent.bound.max !== undefined) {
    filter.monthlyRent = rent.bound;
  }
  return { ok: true, filter: isFilterActive(filter) ? filter : null };
}

function manualFor(
  detail: "customer" | "property",
  filter: MatchAmountFilter | null | undefined
): ManualAmountFilter | undefined {
  return filter && isFilterActive(filter) ? { detail, filter } : undefined;
}

export type BuildNetworkMatchesInput = {
  /** 수동 금액 조정 — 서버 판정(`propertyMatchesCustomer`)에 그대로 전달한다. */
  manualFilter?: MatchAmountFilter | null;
  base: NetworkMatchBase;
  viewerUserId: string;
  viewerWorkspaceId: string | null;
  candidateCustomers: NetworkRow<Customer>[];
  candidateProperties: NetworkRow<ListedProperty>[];
  /** 후보 소유자 user_id → 공개 업체 정보 */
  agencies: ReadonlyMap<string, PublicAgency>;
  secret: string;
};

const UNKNOWN_AGENCY: PublicAgency = { name: "등록 업체", phone: null };

/** 외부 후보도 내부와 같은 금액 적합도·최초 등록일·ID 순으로 정렬한 뒤 공개 정보로 변환한다. */
export function buildNetworkMatches(input: BuildNetworkMatchesInput): NetworkMatchResult {
  const { base, viewerUserId, viewerWorkspaceId, agencies, secret } = input;
  if (!isOwnedBase(base.row, viewerUserId)) {
    return base.kind === "customer"
      ? { kind: "customer", matches: [] }
      : { kind: "property", matches: [] };
  }

  if (base.kind === "customer") {
    const customer = base.row.payload;
    const hits = sortByMatchOrder(
      input.candidateProperties
        .filter((r) => isMatchCandidate(r, viewerUserId, viewerWorkspaceId))
        .filter((r) => propertyMatchesCustomer(customer, r.payload, manualFor("customer", input.manualFilter))),
      (r) => amountFitnessForPair(customer, r.payload)
    );
    return {
      kind: "customer",
      matches: hits.map((r) =>
        toPublicProperty(r, agencies.get(r.user_id) ?? UNKNOWN_AGENCY, secret)
      ),
    };
  }

  const property = base.row.payload;
  const hits = sortByMatchOrder(
    input.candidateCustomers
      .filter((r) => isMatchCandidate(r, viewerUserId, viewerWorkspaceId))
      .filter((r) => propertyMatchesCustomer(r.payload, property, manualFor("property", input.manualFilter))),
    (r) => amountFitnessForPair(r.payload, property)
  );
  return {
    kind: "property",
    matches: hits.map((r) =>
      toPublicCustomer(r, agencies.get(r.user_id) ?? UNKNOWN_AGENCY, secret)
    ),
  };
}

// ---------------------------------------------------------------------------
// 서버 조회 (service_role — 라우트에서만 호출)
// ---------------------------------------------------------------------------

const COLS =
  "id, user_id, workspace_id, workspace_shared, network_shared, deleted_at, payload";

type Table = "customers" | "listed_properties";

function normalizeRow<T>(raw: unknown): NetworkRow<T> {
  const r = raw as Record<string, unknown>;
  return {
    id: String(r.id),
    user_id: String(r.user_id),
    workspace_id: (r.workspace_id as string | null) ?? null,
    workspace_shared: r.workspace_shared === true,
    network_shared: r.network_shared === true,
    deleted_at: (r.deleted_at as string | null) ?? null,
    payload: (r.payload ?? {}) as T,
  };
}

async function loadViewerWorkspaceId(admin: Admin, userId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new NetworkMatchLoadError();
  return (data?.workspace_id as string | undefined) ?? null;
}

async function loadOwnedBase<T>(
  admin: Admin,
  table: Table,
  id: string,
  userId: string
): Promise<NetworkRow<T> | null> {
  const { data, error } = await admin
    .from(table)
    .select(COLS)
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new NetworkMatchLoadError();
  return data ? normalizeRow<T>(data) : null;
}

const PAGE_SIZE = 500;
const MAX_PAGES = 400;
const AGENCY_CHUNK = 100;

/** id 순으로 끝까지 페이지를 읽는다. 조회 상한이나 오류로 일부만 읽은 채 성공 처리하지 않는다. */
async function loadCandidates<T>(
  admin: Admin,
  table: Table,
  userId: string,
  maxRows = Infinity
): Promise<NetworkRow<T>[]> {
  const out: NetworkRow<T>[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await admin
      .from(table)
      .select(COLS)
      .eq("network_shared", true)
      .is("deleted_at", null)
      .neq("user_id", userId)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error || !data) throw new NetworkMatchLoadError();
    for (const r of data as unknown[]) out.push(normalizeRow<T>(r));
    if (out.length > maxRows) throw new NetworkMatchLoadError();
    if (data.length < PAGE_SIZE) return out;
  }
  throw new NetworkMatchLoadError();
}

/** 팀 인원 조회 상한 — 넘으면 일부 팀원만 빠뜨리지 않고 오류로 끝낸다. */
const MAX_TEAM_MEMBERS = 500;

/** 요청자를 뺀 현재 팀 구성원. 팀이 없으면 빈 목록. */
export async function loadTeammateIds(
  admin: Admin,
  userId: string,
  workspaceId: string | null
): Promise<string[]> {
  if (!workspaceId) return [];
  const { data, error } = await admin
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId)
    .order("user_id", { ascending: true })
    .limit(MAX_TEAM_MEMBERS + 1);
  if (error || !data || data.length > MAX_TEAM_MEMBERS) throw new NetworkMatchLoadError();
  return (data as { user_id: string }[]).map((m) => m.user_id).filter((id) => id !== userId);
}

/** 같은 팀 구성원의 두 공유 OFF 행을 소유자·id 순으로 끝까지 읽는다. */
async function loadTeamPrivateRows(
  admin: Admin,
  table: Table,
  teammateIds: string[],
  columns: string,
  maxRows = Infinity
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  if (teammateIds.length === 0) return out;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .in("user_id", teammateIds)
      .eq("workspace_shared", false)
      .eq("network_shared", false)
      .is("deleted_at", null)
      .order("user_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error || !data) throw new NetworkMatchLoadError();
    out.push(...(data as unknown as Record<string, unknown>[]));
    if (out.length > maxRows) throw new NetworkMatchLoadError();
    if (data.length < PAGE_SIZE) return out;
  }
  throw new NetworkMatchLoadError();
}

/** 매칭 후보 전체 — 협업 공유 ON 건과, 같은 팀 구성원의 비공유 건(요약 전용). */
async function loadMatchCandidates<T extends { contractCompleted?: boolean }>(
  admin: Admin,
  table: Table,
  userId: string,
  workspaceId: string | null,
  maxRows = Infinity
): Promise<NetworkRow<T>[]> {
  const loadPrivate = async () =>
    loadTeamPrivateRows(admin, table, await loadTeammateIds(admin, userId, workspaceId), COLS, maxRows);
  const [shared, privateRows] = await Promise.all([
    loadCandidates<T>(admin, table, userId, maxRows),
    loadPrivate(),
  ]);
  const teamPrivate = privateRows
    .map((r): NetworkRow<T> => ({ ...normalizeRow<T>(r), team_private: true }))
    .filter((r) => isTeamPrivateCandidate(r, userId, workspaceId));
  // 두 조회 사이에 공유를 켠 건이 양쪽에 잡히면 공유 건 하나만 남긴다
  const sharedIds = new Set(shared.map((r) => r.id));
  const out = [...shared, ...teamPrivate.filter((r) => !sharedIds.has(r.id))];
  if (out.length > maxRows) throw new NetworkMatchLoadError();
  return out;
}

/**
 * 팀원 비공유 건의 변경 표시 — 046 버전은 협업 공유 건만 세므로 조회 버전에 따로 더한다.
 * 저장·복구는 모두 updated_at 을 바꾸고, 공유·삭제는 목록 자체에서 드나든다. 본문은 읽지 않는다.
 */
async function teamPrivateRevision(
  admin: Admin,
  table: Table,
  userId: string,
  workspaceId: string | null
): Promise<unknown> {
  const teammates = await loadTeammateIds(admin, userId, workspaceId);
  const rows = await loadTeamPrivateRows(
    admin, table, teammates, "id, user_id, workspace_id, updated_at, done:payload->contractCompleted"
  );
  return [teammates, rows.map((r) => [r.user_id, r.id, r.workspace_id ?? null, r.updated_at ?? null, r.done === true])];
}

/** 조건에 맞은 업체만 묶음으로 조회한다. 번호는 최신 공개 동의 기준으로만 채운다. */
async function loadAgencies(
  admin: Admin,
  userIds: string[]
): Promise<Map<string, PublicAgency>> {
  const out = new Map<string, PublicAgency>();
  let phones: Map<string, string>;
  try {
    phones = await loadPublicPhones(admin, userIds);
  } catch {
    throw new NetworkMatchLoadError();
  }
  for (let i = 0; i < userIds.length; i += AGENCY_CHUNK) {
    const chunk = userIds.slice(i, i + AGENCY_CHUNK);
    const { data, error } = await admin
      .from("profiles")
      .select("id, shop_name")
      .in("id", chunk);
    if (error || !data) throw new NetworkMatchLoadError();
    for (const row of data as { id: string; shop_name?: unknown }[]) {
      out.set(row.id, publicAgencyFromProfile(row, phones.get(row.id) ?? null));
    }
  }
  return out;
}

/** 불투명 식별자용 고정 서버 비밀 — 서비스 키와 분리한다. 없으면 조회를 거부한다. */
export function networkMatchSecret(): string {
  const secret = process.env.NETWORK_MATCH_ID_SECRET ?? "";
  if (secret.length < 16) throw new NetworkMatchLoadError();
  return secret;
}

/**
 * 요청자 소유 기준 기록 하나에 대한 외부 매칭을 조회한다.
 * 기준 기록이 없거나 본인 소유가 아니면 null(→ 404).
 */
export async function loadPublicNetworkMatches(
  admin: Admin,
  viewerUserId: string,
  target: { kind: "customer" | "property"; id: string; filter?: MatchAmountFilter | null }
): Promise<NetworkMatchResult | null> {
  const secret = networkMatchSecret();

  if (target.kind === "customer") {
    const row = await loadOwnedBase<Customer>(admin, "customers", target.id, viewerUserId);
    if (!row || !isOwnedBase(row, viewerUserId)) return null;
    const viewerWorkspaceId = await loadViewerWorkspaceId(admin, viewerUserId);
    const candidateProperties = await loadMatchCandidates<ListedProperty>(
      admin, "listed_properties", viewerUserId, viewerWorkspaceId
    );
    const first = buildNetworkMatches({
      base: { kind: "customer", row },
      viewerUserId,
      viewerWorkspaceId,
      candidateCustomers: [],
      candidateProperties,
      manualFilter: target.filter,
      agencies: new Map(),
      secret,
    });
    const matchedIds = new Set(first.matches.map((m) => m.publicId));
    const matched = candidateProperties.filter((r) =>
      matchedIds.has(publicIdFor("property", r.id, secret))
    );
    const agencies = await loadAgencies(admin, [...new Set(matched.map((r) => r.user_id))]);
    return buildNetworkMatches({
      base: { kind: "customer", row },
      viewerUserId,
      viewerWorkspaceId,
      candidateCustomers: [],
      candidateProperties: matched,
      manualFilter: target.filter,
      agencies,
      secret,
    });
  }

  const row = await loadOwnedBase<ListedProperty>(
    admin,
    "listed_properties",
    target.id,
    viewerUserId
  );
  if (!row || !isOwnedBase(row, viewerUserId)) return null;
  const viewerWorkspaceId = await loadViewerWorkspaceId(admin, viewerUserId);
  const candidateCustomers = await loadMatchCandidates<Customer>(
    admin, "customers", viewerUserId, viewerWorkspaceId
  );
  const first = buildNetworkMatches({
    base: { kind: "property", row },
    viewerUserId,
    viewerWorkspaceId,
    candidateCustomers,
    candidateProperties: [],
    manualFilter: target.filter,
    agencies: new Map(),
    secret,
  });
  const matchedIds = new Set(first.matches.map((m) => m.publicId));
  const matched = candidateCustomers.filter((r) =>
    matchedIds.has(publicIdFor("customer", r.id, secret))
  );
  const agencies = await loadAgencies(admin, [...new Set(matched.map((r) => r.user_id))]);
  return buildNetworkMatches({
    base: { kind: "property", row },
    viewerUserId,
    viewerWorkspaceId,
    candidateCustomers: matched,
    candidateProperties: [],
    manualFilter: target.filter,
    agencies,
    secret,
  });
}

// ---------------------------------------------------------------------------
// 변경 확인(PLAN [I]) — 상세 화면이 보낸 조회 버전이 그대로면 후보·업체를 읽지 않는다
// ---------------------------------------------------------------------------

type NetworkTarget = { kind: "customer" | "property"; id: string; filter?: MatchAmountFilter | null };

export type NetworkMatchCheck =
  | { unchanged: true; version: string }
  | ({ unchanged: false; version: string | null } & NetworkMatchResult);

/** 046 버전. 미적용·오류는 null — "변경 없음"으로 단정하지 않는다. */
async function loadRevisions(
  admin: Admin,
  viewerUserId: string,
  scope: "customer" | "property"
): Promise<[string, string] | null> {
  try {
    const { data, error } = await admin.rpc("network_match_revision", {
      p_viewer: viewerUserId,
      p_scope: scope,
    });
    const row = !error && Array.isArray(data)
      ? (data[0] as { candidates?: unknown; agencies?: unknown } | undefined)
      : undefined;
    if (row?.candidates == null || row.agencies == null) return null;
    return [String(row.candidates), String(row.agencies)];
  } catch {
    return null;
  }
}

/**
 * 불투명 조회 버전 — 요청자·기준 기록 내용·정규화한 금액 조건·팀 소속·후보/업체 버전에
 * 오늘 날짜(입주 기간 만료 판정이 날짜에 따라 달라진다)를 더해 서명한다.
 * 기준 기록이 없으면 null, 버전 기록을 읽지 못하면 { version: null }.
 */
async function readQueryVersion(
  admin: Admin,
  viewerUserId: string,
  target: NetworkTarget,
  secret: string
): Promise<{ version: string | null } | null> {
  const table: Table = target.kind === "customer" ? "customers" : "listed_properties";
  const row = await loadOwnedBase<{ contractCompleted?: boolean; updatedAt?: unknown }>(
    admin,
    table,
    target.id,
    viewerUserId
  );
  if (!row || !isOwnedBase(row, viewerUserId)) return null;
  const [[workspaceId, teamPrivate], revisions] = await Promise.all([
    loadViewerWorkspaceId(admin, viewerUserId).then(async (id) => [
      id,
      await teamPrivateRevision(
        admin, target.kind === "customer" ? "listed_properties" : "customers", viewerUserId, id
      ),
    ] as const),
    // 고객 기준이면 매물 후보, 매물 기준이면 고객 후보
    loadRevisions(admin, viewerUserId, target.kind === "customer" ? "property" : "customer"),
  ]);
  if (!revisions) return { version: null };
  const payload = { ...row.payload };
  delete payload.updatedAt;
  const now = new Date();
  const digest = createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "v4", // 팀원 비공유 건 포함
        todayISO(), // 서버 현지 날짜와 별도로 서울 자정에 카드 D-day를 갱신한다.
        viewerUserId,
        target.kind,
        target.id,
        target.filter ?? null,
        workspaceId,
        payload,
        revisions,
        teamPrivate,
        `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`,
      ])
    )
    .digest("base64url");
  return { version: `nv_${digest}` };
}

/**
 * 조건부 조회. `knownVersion` 이 현재 버전과 같으면 변경 없음, 아니면 전체 조회한다.
 * 조회 앞뒤 버전이 다르면 버전을 확정하지 않아(null) 다음 확인에서 다시 전체 조회한다.
 */
export async function loadNetworkMatchesIfChanged(
  admin: Admin,
  viewerUserId: string,
  target: NetworkTarget,
  knownVersion: string
): Promise<NetworkMatchCheck | null> {
  const secret = networkMatchSecret();
  const before = await readQueryVersion(admin, viewerUserId, target, secret);
  if (!before) return null;
  if (before.version && before.version === knownVersion) {
    return { unchanged: true, version: before.version };
  }
  const result = await loadPublicNetworkMatches(admin, viewerUserId, target);
  if (!result) return null;
  let version: string | null = null;
  if (before.version) {
    const after = await readQueryVersion(admin, viewerUserId, target, secret);
    if (!after) return null;
    if (after.version === before.version) version = before.version;
  }
  return { unchanged: false, version, ...result };
}

// ---------------------------------------------------------------------------
// 고객 목록 매칭 수(DESIGN-1) — 본인 진행 고객 여러 건의 외부 유효 공개 ID 를 후보 한 번 조회로 계산한다
// ---------------------------------------------------------------------------

/** 한 번에 계산할 수 있는 고객 수 상한 */
export const MAX_COUNT_CUSTOMERS = 200;
export const MAX_COUNT_COMPARISONS = 2_000_000;

export type CustomerMatchCountRequest = { id: string; filter?: MatchAmountFilter | null };

/**
 * 고객별 외부 유효 공개 ID 목록 — 상세(`loadPublicNetworkMatches`)와 같은 기준 기록 자격·후보 적격성·금액 판정을 쓴다.
 * 본인 소유·미삭제·미완료가 아닌 고객은 결과 맵에서 빠진다(상세의 404 와 같이 외부 대상 아님).
 * 후보 매물은 한 번만 읽고, 상대 원본 ID·연락처는 돌려주지 않는다. 오류·상한 초과는 던진다.
 */
export async function loadCustomerExternalMatchIds(
  admin: Admin,
  viewerUserId: string,
  requests: readonly CustomerMatchCountRequest[]
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = [...new Set(requests.map((r) => r.id))];
  if (ids.length === 0) return out;
  if (ids.length > MAX_COUNT_CUSTOMERS) throw new NetworkMatchLoadError();
  const secret = networkMatchSecret();
  const viewerWorkspaceId = await loadViewerWorkspaceId(admin, viewerUserId);

  const bases: NetworkRow<Customer>[] = [];
  const { data, error } = await admin
    .from("customers")
    .select(COLS)
    .eq("user_id", viewerUserId)
    .is("deleted_at", null)
    .in("id", ids);
  if (error || !data) throw new NetworkMatchLoadError();
  for (const raw of data as unknown[]) {
    const row = normalizeRow<Customer>(raw);
    if (isOwnedBase(row, viewerUserId)) bases.push(row);
  }
  if (bases.length === 0) return out;

  const candidateProperties = await loadMatchCandidates<ListedProperty>(
    admin,
    "listed_properties",
    viewerUserId,
    viewerWorkspaceId,
    MAX_ALERT_CANDIDATE_ROWS
  );
  if (bases.length * candidateProperties.length > MAX_COUNT_COMPARISONS) {
    throw new NetworkMatchLoadError();
  }
  const filterById = new Map(requests.map((r) => [r.id, r.filter ?? null] as const));
  for (const row of bases) {
    const result = buildNetworkMatches({
      base: { kind: "customer", row },
      viewerUserId,
      viewerWorkspaceId,
      candidateCustomers: [],
      candidateProperties,
      manualFilter: filterById.get(row.id) ?? null,
      agencies: new Map(),
      secret,
    });
    out.set(row.id, result.matches.map((m) => m.publicId));
  }
  return out;
}

export const MAX_COUNT_PROPERTIES = 200;

export type PropertyMatchCountRequest = { id: string; filter?: MatchAmountFilter | null };

/**
 * 매물별 외부 유효 공개 ID 목록 — 고객 쪽(`loadCustomerExternalMatchIds`)과 같은 기준으로 계산한다.
 * 본인 소유·미삭제·미완료가 아닌 매물은 결과 맵에서 빠진다. 후보 고객은 한 번만 읽고 상대 원본 ID·연락처는 돌려주지 않는다.
 */
export async function loadPropertyExternalMatchIds(
  admin: Admin,
  viewerUserId: string,
  requests: readonly PropertyMatchCountRequest[]
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = [...new Set(requests.map((r) => r.id))];
  if (ids.length === 0) return out;
  if (ids.length > MAX_COUNT_PROPERTIES) throw new NetworkMatchLoadError();
  const secret = networkMatchSecret();
  const viewerWorkspaceId = await loadViewerWorkspaceId(admin, viewerUserId);

  const bases: NetworkRow<ListedProperty>[] = [];
  const { data, error } = await admin
    .from("listed_properties")
    .select(COLS)
    .eq("user_id", viewerUserId)
    .is("deleted_at", null)
    .in("id", ids);
  if (error || !data) throw new NetworkMatchLoadError();
  for (const raw of data as unknown[]) {
    const row = normalizeRow<ListedProperty>(raw);
    if (isOwnedBase(row, viewerUserId)) bases.push(row);
  }
  if (bases.length === 0) return out;

  const candidateCustomers = await loadMatchCandidates<Customer>(
    admin,
    "customers",
    viewerUserId,
    viewerWorkspaceId,
    MAX_ALERT_CANDIDATE_ROWS
  );
  if (bases.length * candidateCustomers.length > MAX_COUNT_COMPARISONS) {
    throw new NetworkMatchLoadError();
  }
  const filterById = new Map(requests.map((r) => [r.id, r.filter ?? null] as const));
  for (const row of bases) {
    const result = buildNetworkMatches({
      base: { kind: "property", row },
      viewerUserId,
      viewerWorkspaceId,
      candidateCustomers,
      candidateProperties: [],
      manualFilter: filterById.get(row.id) ?? null,
      agencies: new Map(),
      secret,
    });
    out.set(row.id, result.matches.map((m) => m.publicId));
  }
  return out;
}

// ---------------------------------------------------------------------------
// 알림용 스냅샷 (8-8) — 본인 진행 기록 전체 × 외부 협업 후보를 종류별로 한 번씩 조회한다
// ---------------------------------------------------------------------------

/** 알림 스냅샷의 매칭 쌍 — 본인 기준 기록과 상대의 공개 ID만. 상대 원본 ID·연락처·주소는 없다. */
export type NetworkAlertPair = {
  baseKind: "customer" | "property";
  baseId: string;
  /** 기준이 고객이면 외부 매물의 공개 ID, 기준이 매물이면 외부 고객의 공개 ID */
  publicId: string;
  /** 상대 등록 업체의 공개 상호(앱 안 알림 제목용·선택). 조회 실패·결측이면 없다. 상대 계정 ID·전화·주소는 없다. */
  counterpartShopName?: string;
};

/**
 * 규모 상한 — 넘으면 일부만 성공시키지 않고 `NetworkMatchLoadError`(기존 오류 경로)로 끝낸다.
 * - 응답 쌍 수 20000: 알림 스냅샷 응답이 커지는 것을 막는다. 계산 중에도 매번 적용한다.
 * - 비교 횟수 2,000,000: 기준×후보 판정(`propertyMatchesCustomer`)은 한 번에 수 µs 라
 *   이 정도면 요청 한 번이 수 초 안에 끝난다. 계산 시작 전에 거래 종류별 묶음 크기로 미리 합산해 검사한다.
 * - 본인 기록 5000건/종류, 외부 후보 50000건/종류: 페이지를 읽는 도중 넘으면 즉시 중단한다.
 * 실제 운영 규모를 본 뒤 조정한다.
 */
export const MAX_ALERT_PAIRS = 20000;
export const MAX_ALERT_COMPARISONS = 2_000_000;
export const MAX_ALERT_OWN_ROWS = 5000;
export const MAX_ALERT_CANDIDATE_ROWS = 50000;

export type BuildNetworkAlertPairsInput = {
  viewerUserId: string;
  viewerWorkspaceId: string | null;
  ownCustomers: NetworkRow<Customer>[];
  ownProperties: NetworkRow<ListedProperty>[];
  candidateCustomers: NetworkRow<Customer>[];
  candidateProperties: NetworkRow<ListedProperty>[];
  secret: string;
  /** 테스트용 상한 재정의 */
  limits?: { maxPairs?: number; maxComparisons?: number };
  /**
   * 서버 내부 전용 — 쌍별 상대 등록 계정 ID 를 모은다(키: `baseKind|baseId|publicId`).
   * 반환 쌍(응답)에는 들어가지 않으며 상호 일괄 조회에만 쓴다.
   */
  collectOwners?: Map<string, string>;
};

export function alertPairOwnerKey(p: Pick<NetworkAlertPair, "baseKind" | "baseId" | "publicId">): string {
  return `${p.baseKind}|${p.baseId}|${p.publicId}`;
}

/** 거래 종류가 같아야만 매칭되므로(`propertyMatchesCustomer`) 후보를 거래 종류별로 묶는다. */
function groupByDealType<T extends { dealType?: unknown }>(
  rows: NetworkRow<T>[]
): Map<unknown, NetworkRow<T>[]> {
  const out = new Map<unknown, NetworkRow<T>[]>();
  for (const r of rows) {
    const list = out.get(r.payload?.dealType);
    if (list) list.push(r);
    else out.set(r.payload?.dealType, [r]);
  }
  return out;
}

/**
 * 순수 판정 — 상세 화면과 같은 규칙(`isOwnedBase`·`isExternalCandidate`·`propertyMatchesCustomer`)을
 * 기본(자동) 금액 기준으로 적용한다. 수동 금액 범위는 알림에 쓰지 않는다.
 * 비교 횟수와 쌍 수가 상한을 넘으면 던진다(부분 결과를 돌려주지 않는다).
 */
export function buildNetworkAlertPairs(input: BuildNetworkAlertPairsInput): NetworkAlertPair[] {
  const { viewerUserId, viewerWorkspaceId, secret } = input;
  const maxPairs = input.limits?.maxPairs ?? MAX_ALERT_PAIRS;
  const maxComparisons = input.limits?.maxComparisons ?? MAX_ALERT_COMPARISONS;

  const ownCustomers = input.ownCustomers.filter((r) => isOwnedBase(r, viewerUserId));
  const ownProperties = input.ownProperties.filter((r) => isOwnedBase(r, viewerUserId));
  // 본인 기준 기록이 없는 방향은 후보 자격 검사·묶음 자체를 생략한다
  const propertiesByDeal = ownCustomers.length
    ? groupByDealType(
        input.candidateProperties.filter((r) => isMatchCandidate(r, viewerUserId, viewerWorkspaceId))
      )
    : new Map<unknown, NetworkRow<ListedProperty>[]>();
  const customersByDeal = ownProperties.length
    ? groupByDealType(
        input.candidateCustomers.filter((r) => isMatchCandidate(r, viewerUserId, viewerWorkspaceId))
      )
    : new Map<unknown, NetworkRow<Customer>[]>();

  // 계산 전에 비교 횟수를 합산해 상한을 검사한다
  let comparisons = 0;
  for (const base of ownCustomers) comparisons += propertiesByDeal.get(base.payload.dealType)?.length ?? 0;
  for (const base of ownProperties) comparisons += customersByDeal.get(base.payload.dealType)?.length ?? 0;
  if (comparisons > maxComparisons) throw new NetworkMatchLoadError();

  // 공개 ID 는 후보당 한 번만 계산한다
  const idCache = new Map<string, string>();
  const publicOf = (kind: "customer" | "property", id: string) => {
    const key = `${kind}:${id}`;
    let v = idCache.get(key);
    if (v === undefined) {
      v = publicIdFor(kind, id, secret);
      idCache.set(key, v);
    }
    return v;
  };

  const pairs: NetworkAlertPair[] = [];
  const push = (pair: NetworkAlertPair) => {
    if (pairs.length >= maxPairs) throw new NetworkMatchLoadError(); // 계산 중에도 상한 적용
    pairs.push(pair);
  };

  for (const base of ownCustomers) {
    for (const cand of propertiesByDeal.get(base.payload.dealType) ?? []) {
      if (propertyMatchesCustomer(base.payload, cand.payload)) {
        const pub = publicOf("property", cand.id);
        push({ baseKind: "customer", baseId: base.id, publicId: pub });
        input.collectOwners?.set(alertPairOwnerKey({ baseKind: "customer", baseId: base.id, publicId: pub }), cand.user_id);
      }
    }
  }
  for (const base of ownProperties) {
    for (const cand of customersByDeal.get(base.payload.dealType) ?? []) {
      if (propertyMatchesCustomer(cand.payload, base.payload)) {
        const pub = publicOf("customer", cand.id);
        push({ baseKind: "property", baseId: base.id, publicId: pub });
        input.collectOwners?.set(alertPairOwnerKey({ baseKind: "property", baseId: base.id, publicId: pub }), cand.user_id);
      }
    }
  }

  return pairs.sort(
    (a, b) =>
      (a.baseKind === b.baseKind ? 0 : a.baseKind < b.baseKind ? -1 : 1) ||
      (a.baseId === b.baseId ? 0 : a.baseId < b.baseId ? -1 : 1) ||
      (a.publicId === b.publicId ? 0 : a.publicId < b.publicId ? -1 : 1)
  );
}

/** 본인 소유·미삭제 기록 전체를 id 순으로 끝까지 읽는다. 상한 초과·오류는 부분 성공 없이 던진다. */
async function loadOwnedAll<T>(admin: Admin, table: Table, userId: string): Promise<NetworkRow<T>[]> {
  const out: NetworkRow<T>[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await admin
      .from(table)
      .select(COLS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error || !data) throw new NetworkMatchLoadError();
    for (const r of data as unknown[]) out.push(normalizeRow<T>(r));
    if (out.length > MAX_ALERT_OWN_ROWS) throw new NetworkMatchLoadError();
    if (data.length < PAGE_SIZE) return out;
  }
  throw new NetworkMatchLoadError();
}

/**
 * 인증된 본인의 진행 고객·매물 전체와 외부 협업 공유 후보를 종류별로 한 번씩 읽어 알림용 쌍을 만든다.
 * 본인 기준 기록이 없는 방향은 외부 후보 조회를 생략한다.
 * 오류·상한 초과는 던진다(빈 성공으로 바꾸지 않는다).
 */
export async function loadNetworkAlertPairs(admin: Admin, viewerUserId: string): Promise<NetworkAlertPair[]> {
  const secret = networkMatchSecret();
  const viewerWorkspaceId = await loadViewerWorkspaceId(admin, viewerUserId);
  const [ownCustomers, ownProperties] = await Promise.all([
    loadOwnedAll<Customer>(admin, "customers", viewerUserId),
    loadOwnedAll<ListedProperty>(admin, "listed_properties", viewerUserId),
  ]);
  const needProperties = ownCustomers.some((r) => isOwnedBase(r, viewerUserId));
  const needCustomers = ownProperties.some((r) => isOwnedBase(r, viewerUserId));
  const [candidateCustomers, candidateProperties] = await Promise.all([
    needCustomers
      ? loadMatchCandidates<Customer>(admin, "customers", viewerUserId, viewerWorkspaceId, MAX_ALERT_CANDIDATE_ROWS)
      : Promise.resolve([] as NetworkRow<Customer>[]),
    needProperties
      ? loadMatchCandidates<ListedProperty>(admin, "listed_properties", viewerUserId, viewerWorkspaceId, MAX_ALERT_CANDIDATE_ROWS)
      : Promise.resolve([] as NetworkRow<ListedProperty>[]),
  ]);
  const owners = new Map<string, string>();
  const pairs = buildNetworkAlertPairs({
    viewerUserId,
    viewerWorkspaceId,
    ownCustomers,
    ownProperties,
    candidateCustomers,
    candidateProperties,
    secret,
    collectOwners: owners,
  });
  // 상대 업체명은 알림 제목용 부가 정보 — 조회 실패는 이름만 생략하고(일반 제목) 매칭 결과 자체는 그대로 돌려준다.
  const names = await loadAlertShopNames(admin, [...new Set(owners.values())]);
  if (names.size === 0) return pairs;
  return pairs.map((p) => {
    const owner = owners.get(alertPairOwnerKey(p));
    const name = owner ? names.get(owner) : undefined;
    return name ? { ...p, counterpartShopName: name } : p;
  });
}

/** 기본 상호(미설정)로 쓰이는 값은 업체명으로 보여 주지 않는다 */
const NON_NAMES = new Set(["", "현장동선", "등록 업체"]);

/** 알림 제목용 상대 상호 일괄 조회(100명씩) — 실패하면 빈 맵(이름만 생략) */
export async function loadAlertShopNames(admin: Admin, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    for (let i = 0; i < userIds.length; i += 100) {
      const { data, error } = await admin
        .from("profiles")
        .select("id, shop_name")
        .in("id", userIds.slice(i, i + 100));
      if (error || !data) return new Map();
      for (const p of data as { id: string; shop_name?: unknown }[]) {
        const name = typeof p.shop_name === "string" ? p.shop_name.trim() : "";
        if (!NON_NAMES.has(name)) out.set(p.id, name);
      }
    }
  } catch {
    return new Map();
  }
  return out;
}

// ---------------------------------------------------------------------------
// 문의 대상 재검증 (8-3) — 매칭 목록과 같은 판정으로 공개 ID 하나를 다시 확인한다
// ---------------------------------------------------------------------------

/**
 * 서버가 매칭 판정에 사용한 행 상태(서버 내부 전용) — RPC 가 잠근 현재 행과 비교한다.
 * payload 전체(금액·유형·조건·기간 등)와 공유·삭제 플래그를 포함하며 응답에는 절대 내보내지 않는다.
 */
export type InquiryRowState = {
  payload: unknown;
  network_shared: boolean;
  workspace_shared: boolean;
  workspace_id: string | null;
  deleted_at: string | null;
};

export function inquiryRowState(row: NetworkRow<unknown>): InquiryRowState {
  return {
    payload: row.payload,
    network_shared: row.network_shared === true,
    workspace_shared: row.workspace_shared === true,
    workspace_id: row.workspace_id ?? null,
    deleted_at: row.deleted_at ?? null,
  };
}

export type InquiryTarget = {
  /** 대상 기록의 등록 계정 — 클라이언트가 보낸 값이 아니라 서버가 정한다 */
  ownerId: string;
  baseKind: "customer" | "property";
  baseId: string;
  /** 대상 기록 원본 ID — 서버 내부 저장용, 응답에 내보내지 않는다 */
  targetId: string;
  /** 대화방에 저장할 공개 DTO 스냅샷 */
  summary: PublicNetworkProperty | PublicNetworkCustomer;
  /** 판정에 쓴 기준·대상 행 상태 — RPC 에만 전달하고 클라이언트 응답에는 넣지 않는다 */
  baseState: InquiryRowState;
  targetState: InquiryRowState;
};

export type InquiryResolveResult =
  | { ok: true; target: InquiryTarget }
  | { ok: false; reason: "base_not_found" | "target_unavailable" };

/**
 * 팀원 비공유 건은 DB 054 적용 뒤 스위치를 켰을 때만 문의 대상이 된다.
 * 로그인, 기준 기록 소유권, 후보 공유 상태(협업 공유 ON·팀 공유 중복 제외),
 * 삭제·완료, 매칭 조건을 모두 다시 확인한다. 공유 해제·완료·삭제된 건은 target_unavailable.
 */
export async function resolveInquiryTarget(
  admin: Admin,
  viewerUserId: string,
  input: {
    baseKind: "customer" | "property";
    baseId: string;
    targetPublicId: string;
    filter?: MatchAmountFilter | null;
  },
  allowTeamPrivate = TEAM_PRIVATE_CHAT_ENABLED
): Promise<InquiryResolveResult> {
  const secret = networkMatchSecret();
  const viewerWorkspaceId = await loadViewerWorkspaceId(admin, viewerUserId);

  if (input.baseKind === "customer") {
    const base = await loadOwnedBase<Customer>(admin, "customers", input.baseId, viewerUserId);
    if (!base || !isOwnedBase(base, viewerUserId)) return { ok: false, reason: "base_not_found" };
    const candidates = allowTeamPrivate
      ? await loadMatchCandidates<ListedProperty>(admin, "listed_properties", viewerUserId, viewerWorkspaceId)
      : await loadCandidates<ListedProperty>(admin, "listed_properties", viewerUserId);
    const hit = candidates.find((r) => publicIdFor("property", r.id, secret) === input.targetPublicId);
    if (!hit) return { ok: false, reason: "target_unavailable" };
    const agencies = await loadAgencies(admin, [hit.user_id]);
    const result = buildNetworkMatches({
      base: { kind: "customer", row: base },
      viewerUserId,
      viewerWorkspaceId,
      candidateCustomers: [],
      candidateProperties: [hit],
      manualFilter: input.filter,
      agencies,
      secret,
    });
    const summary = result.matches[0];
    if (!summary) return { ok: false, reason: "target_unavailable" };
    return {
      ok: true,
      target: {
        ownerId: hit.user_id,
        baseKind: "customer",
        baseId: input.baseId,
        targetId: hit.id,
        summary,
        baseState: inquiryRowState(base),
        targetState: inquiryRowState(hit),
      },
    };
  }

  const base = await loadOwnedBase<ListedProperty>(admin, "listed_properties", input.baseId, viewerUserId);
  if (!base || !isOwnedBase(base, viewerUserId)) return { ok: false, reason: "base_not_found" };
  const candidates = allowTeamPrivate
    ? await loadMatchCandidates<Customer>(admin, "customers", viewerUserId, viewerWorkspaceId)
    : await loadCandidates<Customer>(admin, "customers", viewerUserId);
  const hit = candidates.find((r) => publicIdFor("customer", r.id, secret) === input.targetPublicId);
  if (!hit) return { ok: false, reason: "target_unavailable" };
  const agencies = await loadAgencies(admin, [hit.user_id]);
  const result = buildNetworkMatches({
    base: { kind: "property", row: base },
    viewerUserId,
    viewerWorkspaceId,
    candidateCustomers: [hit],
    candidateProperties: [],
    manualFilter: input.filter,
    agencies,
    secret,
  });
  const summary = result.matches[0];
  if (!summary) return { ok: false, reason: "target_unavailable" };
  return {
    ok: true,
    target: {
      ownerId: hit.user_id,
      baseKind: "property",
      baseId: input.baseId,
      targetId: hit.id,
      summary,
      baseState: inquiryRowState(base),
      targetState: inquiryRowState(hit),
    },
  };
}
