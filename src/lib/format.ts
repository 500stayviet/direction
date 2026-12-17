import { skipsResidentialExtras, propertyHasParkingInMaintenance, LOAN_TYPES } from "./constants";

/** 전각 숫자 → ASCII */
function toAsciiDigits(phone: string): string {
  return phone.replace(/[０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xff10 + 0x30)
  );
}

/** 숫자만 추출 (휴대폰 최대 11자리). 한국 번호는 0국번 유지 */
export function onlyDigits(phone: string, max = 11): string {
  return toKrPhoneDigits(phone).slice(0, max);
}

/** 82 국가번호는 버리고, 한국 번호는 항상 0으로 시작하게 */
export function toKrPhoneDigits(phone: string): string {
  let d = toAsciiDigits(phone).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("82") && d.length >= 10) {
    d = d.startsWith("820") ? d.slice(2) : `0${d.slice(2)}`;
  }
  d = restoreKrTrunkZero(d);
  return d.slice(0, 11);
}

function restoreKrTrunkZero(d: string): string {
  if (!d || d.startsWith("0")) return d;
  if (/^1[016789]\d{7,8}$/.test(d)) return `0${d}`;
  if (/^2\d{7,8}$/.test(d)) return `0${d}`;
  if (/^(3[1-3]|4[1-4]|5[1-5]|6[1-4]|70|80)\d{6,8}$/.test(d)) return `0${d}`;
  return d;
}

/**
 * 업장명 정규화 — 「부동산」「공인중개사사무소」가 없으면
 * 「공인중개사사무소」를 붙여 저장 (예: 천호동 → 천호동 공인중개사사무소)
 * 미입력·기본값「현장동선」은 그대로 둠 (접미사 붙이지 않음)
 */
export function normalizeShopName(
  raw: string,
  emptyDefault = "현장동선"
): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return emptyDefault;
  if (trimmed === emptyDefault) return trimmed;
  if (
    trimmed.includes("부동산") ||
    trimmed.includes("공인중개사사무소")
  ) {
    return trimmed;
  }
  return `${trimmed} 공인중개사사무소`;
}

/** 이미 저장된 업장명 보정용 — normalizeShopName 과 동일 규칙 */
export function backfillShopName(raw: string | null | undefined): string {
  return normalizeShopName(raw ?? "");
}

/**
 * 입력 중에도 자동 하이픈
 * - 휴대폰: 010-1234-5678
 * - 서울: 02-123-4567 / 02-1234-5678
 * - 기타 지역: 031-123-4567 형태
 */
/** 대화 입력 전화 칸 — 휴대폰(01x)은 11자리, 유선은 국번별 최소 자리 */
export function isTalkPhoneComplete(phone: string): boolean {
  const d = toKrPhoneDigits(phone);
  if (!d.startsWith("0")) return false;
  if (/^01[016789]/.test(d)) return d.length === 11;
  if (d.startsWith("02")) return d.length >= 9 && d.length <= 10;
  return d.length >= 10 && d.length <= 11;
}

export function formatPhoneInput(phone: string): string {
  const d = toKrPhoneDigits(phone);
  if (!d) return "";

  // 서울 (02)
  if (d.startsWith("02")) {
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) {
      return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    }
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}`;
  }

  // 휴대폰·지역번호 3자리
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 10) {
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  }
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 11)}`;
}

export function formatPhone(phone: string): string {
  return formatPhoneInput(phone) || phone;
}

export function toTelHref(phone: string): string {
  const d = onlyDigits(phone);
  return d ? `tel:${d}` : "tel:";
}

/** 검색어가 이름/번호 혼합일 때 번호 부분은 숫자로 비교 */
export function matchesPhoneSearch(phone: string, query: string): boolean {
  const qDigits = onlyDigits(query, 20);
  if (!qDigits) return false;
  return onlyDigits(phone).includes(qDigits);
}

/** 보증금·매매가·월세(만원) 숫자 검색 */
export function matchesBudgetSearch(
  customer: {
    deposit?: number;
    depositTo?: number;
    monthlyRent?: number;
    monthlyRentTo?: number;
    budget?: string;
  },
  query: string
): boolean {
  const digits = query.replace(/\D/g, "");
  if (!digits) return false;
  const n = Number(digits);
  if (typeof customer.deposit === "number") {
    if (customer.deposit === n || String(customer.deposit).includes(digits)) {
      return true;
    }
  }
  if (typeof customer.depositTo === "number") {
    if (
      customer.depositTo === n ||
      String(customer.depositTo).includes(digits)
    ) {
      return true;
    }
  }
  if (typeof customer.monthlyRent === "number") {
    if (
      customer.monthlyRent === n ||
      String(customer.monthlyRent).includes(digits)
    ) {
      return true;
    }
  }
  if (typeof customer.monthlyRentTo === "number") {
    if (
      customer.monthlyRentTo === n ||
      String(customer.monthlyRentTo).includes(digits)
    ) {
      return true;
    }
  }
  if (customer.budget) {
    const budgetDigits = customer.budget.replace(/\D/g, "");
    if (budgetDigits.includes(digits)) return true;
  }
  return false;
}

/**
 * 만원 단위 입력값 표시
 * - 500 → 500만
 * - 1000 → 1000만
 * - 10000 → 1억
 * - 100000 → 10억
 * - 15000 → 1억 5000만
 */
export function formatMoney(amount: number | null | undefined): string {
  if (!amount && amount !== 0) return "-";
  const n = Math.round(amount);
  if (n >= 10000) {
    const eok = Math.floor(n / 10000);
    const man = n % 10000;
    if (man === 0) return `${eok}억`;
    return `${eok}억 ${man}만`;
  }
  return `${n}만`;
}

/**
 * 만원 단위 → 원 단위 표현
 * - 500 → 500만원
 * - 10000 → 1억원
 * - 15000 → 1억 5000만원
 */
export function formatMoneyWon(amount: number): string {
  if (!amount && amount !== 0) return "-";
  const n = Math.round(amount);
  if (n >= 10000) {
    const eok = Math.floor(n / 10000);
    const man = n % 10000;
    if (man === 0) return `${eok}억원`;
    return `${eok}억 ${man}만원`;
  }
  return `${n}만원`;
}

/**
 * 매물·채팅 공용 주차비 문구. 주차 유 전월세(토지·건물 제외)에만 값이 있고 나머지는 null.
 * 값 누락을 무료로 추정하지 않는다. 임의 문자열·잘못된 타입·비정상 숫자는 공개하지 않는다.
 */
export function formatParkingFeeText(p: {
  parkingType?: unknown;
  dealType?: unknown;
  roomType?: unknown;
  maintenanceFee?: unknown;
  maintenanceIncludes?: unknown;
  parkingFeeType?: unknown;
  parkingFee?: unknown;
} | null | undefined): string | null {
  if (!p || p.parkingType !== "유") return null;
  const dealType = p.dealType === "월세" || p.dealType === "전세" ? p.dealType : null;
  const roomType = typeof p.roomType === "string" ? p.roomType : null;
  if (!dealType || roomType === "토지" || roomType === "건물") return null;
  const includes = Array.isArray(p.maintenanceIncludes)
    ? p.maintenanceIncludes.filter((v): v is string => typeof v === "string")
    : [];
  const fee = typeof p.maintenanceFee === "number" && Number.isFinite(p.maintenanceFee) ? p.maintenanceFee : null;
  if (propertyHasParkingInMaintenance({ roomType, dealType, maintenanceFee: fee, maintenanceIncludes: includes })) {
    return "관리비 포함";
  }
  const pf = p.parkingFee;
  if (typeof pf === "number" && Number.isSafeInteger(pf) && pf > 0) {
    return `월 ${formatMoneyWon(pf)}`;
  }
  if (p.parkingFeeType === "포함" && (pf === undefined || pf === null || pf === 0)) {
    return "별도 주차비 없음";
  }
  if (pf === 0) return "별도 주차비 없음";
  return "주차비 미입력";
}

/**
 * 만원 입력 → 파란 칸 표시 (매매가·보증금)
 * - 10000 → 1억
 * - 14500 → 1억 4500만원
 * - 15000 → 1억 5000만원
 * - 5000 → 5000만원
 * - 200 → 200만원
 */
export function formatManReadable(amount: number): string {
  const n = Math.round(amount);
  if (!n) return "";
  const eok = Math.floor(n / 10000);
  const man = n % 10000;
  const tail = formatManRemainder(man);
  if (eok > 0) return tail ? `${eok}억 ${tail}` : `${eok}억`;
  return formatManRemainder(n);
}

function formatManRemainder(man: number): string {
  if (man <= 0) return "";
  return `${man}만원`;
}

function formatMoneyWonRange(from: number, to?: number): string {
  if (to != null && to > 0 && to !== from) {
    return `${formatMoneyWon(from)}~${formatMoneyWon(to)}`;
  }
  return formatMoneyWon(from);
}

function formatManReadableRange(from: number, to?: number): string {
  if (to != null && to > 0 && to !== from) {
    return `${formatManReadable(from)}~${formatManReadable(to)}`;
  }
  return formatManReadable(from);
}

export function formatDepositRent(
  dealType: string,
  deposit: number,
  monthlyRent?: number,
  depositTo?: number,
  monthlyRentTo?: number
): string {
  const amount = formatManReadableRange(deposit, depositTo) || formatMoney(deposit);
  if (dealType === "매매") return `매매가 ${amount}`;
  if (dealType === "전세") return `보증금 ${amount}`;
  const rent =
    formatManReadableRange(monthlyRent ?? 0, monthlyRentTo) ||
    formatMoney(monthlyRent ?? 0);
  return `보증금 ${amount} · 월 ${rent}`;
}

/** 고객 카드용: 보증금/월세(또는 매매가) 줄 단위 */
export function getCustomerBudgetLines(customer: {
  dealType: string;
  deposit?: number;
  depositTo?: number;
  monthlyRent?: number;
  monthlyRentTo?: number;
  budget?: string;
}): string[] {
  if (typeof customer.deposit !== "number") {
    return customer.budget ? [customer.budget] : ["-"];
  }
  const amount = formatMoneyWonRange(customer.deposit, customer.depositTo);
  if (customer.dealType === "매매") {
    return [`매매가 ${amount}`];
  }
  const lines = [`보증금 ${amount}`];
  if (customer.dealType === "월세") {
    lines.push(
      `월세 ${formatMoneyWonRange(
        customer.monthlyRent ?? 0,
        customer.monthlyRentTo
      )}`
    );
  }
  return lines;
}

/**
 * 고객 목록 카드 전용 — 한 줄로 이어 붙일 수 있는 짧은 조각(공백 없는 만원 단위, '원' 생략).
 * 월세=[보증금, 월] (카드가 ' / '로 잇고 폭이 모자랄 때만 줄바꿈), 전세=[보증금], 매매=[매매가]. 예전 budget 문자열만 있으면 그대로 한 줄.
 */
export function getCustomerBudgetLinesCompact(customer: {
  dealType: string;
  deposit?: number;
  depositTo?: number;
  depositSingle?: boolean;
  monthlyRent?: number;
  monthlyRentTo?: number;
  monthlyRentSingle?: boolean;
  budget?: string;
}): string[] {
  if (typeof customer.deposit !== "number") {
    const b = customer.budget?.trim();
    return b && b !== "-" ? [b] : [];
  }
  const to =
    customer.depositSingle === false
      ? customer.depositTo
      : customer.depositTo != null && customer.depositTo !== customer.deposit
        ? customer.depositTo
        : undefined;
  const rentTo =
    customer.monthlyRentSingle === false
      ? customer.monthlyRentTo
      : customer.monthlyRentTo != null && customer.monthlyRentTo !== customer.monthlyRent
        ? customer.monthlyRentTo
        : undefined;
  const compact = (s: string) => s.replace(/\s+/g, "");
  const amount = compact(formatManReadableRange(customer.deposit, to) || formatMoney(customer.deposit));
  const trim = (s: string) => s.replace(/원$/, "");
  if (customer.dealType === "매매") return [`매매가 ${trim(amount)}`];
  if (customer.dealType === "전세") return [`보증금 ${trim(amount)}`];
  const rent = compact(
    formatManReadableRange(customer.monthlyRent ?? 0, rentTo) || formatMoney(customer.monthlyRent ?? 0)
  );
  return [`보증금 ${trim(amount)}`, `월 ${trim(rent)}`];
}

/** 목록 카드 금액 조각 — label 은 작은 글씨, value 는 숫자 */
export interface ListBudgetPart {
  label: string;
  value: string;
}

/** 목록 전용: 숫자에 붙은 '원' 제거 (예: 5000만원~1억 → 5000만~1억) */
function stripWonSuffix(text: string): string {
  return text.replace(/(\d|만|억)원/g, "$1");
}

/** 목록 전용 한 항목 — 단일/범위 판정·역순 정렬·'원' 제거 */
function listAmount(
  from: number | undefined,
  to: number | undefined,
  single: boolean | undefined
): string | null {
  if (typeof from !== "number" || !Number.isFinite(from)) {
    // 시작 없이 끝만 저장된 경우에도 있는 금액을 보여 준다
    if (typeof to === "number" && Number.isFinite(to) && to > 0) {
      return stripWonSuffix(formatManReadable(to).replace(/\s+/g, "")) || String(to);
    }
    return null;
  }
  const text = (n: number) =>
    stripWonSuffix(formatManReadable(n).replace(/\s+/g, "")) || String(n);
  const isRange =
    single !== true &&
    typeof to === "number" &&
    Number.isFinite(to) &&
    to > 0 &&
    to !== from;
  if (!isRange) return text(from);
  const lo = Math.min(from, to as number);
  const hi = Math.max(from, to as number);
  return `${text(lo)}~${text(hi)}`;
}

/**
 * 고객 목록 카드 전용 금액 조각. 월세=[보증금, 월], 전세=[보증금], 매매=[매매가].
 * 한쪽 항목만 있으면 있는 것만, 구조화 금액이 없으면 예전 budget 문자열을 라벨 없는 한 조각으로 돌려준다.
 */
export function getCustomerBudgetListParts(customer: {
  dealType: string;
  deposit?: number;
  depositTo?: number;
  depositSingle?: boolean;
  monthlyRent?: number;
  monthlyRentTo?: number;
  monthlyRentSingle?: boolean;
  budget?: string;
}): ListBudgetPart[] {
  const hasStructured =
    typeof customer.deposit === "number" ||
    typeof customer.monthlyRent === "number" ||
    typeof customer.depositTo === "number" ||
    typeof customer.monthlyRentTo === "number";
  if (!hasStructured) {
    const b = customer.budget?.trim();
    return b && b !== "-" ? [{ label: "", value: stripWonSuffix(b) }] : [];
  }
  const parts: ListBudgetPart[] = [];
  const deposit = listAmount(customer.deposit, customer.depositTo, customer.depositSingle);
  const first = customer.dealType === "매매" ? "매매가" : "보증금";
  if (deposit) parts.push({ label: first, value: deposit });
  if (customer.dealType === "월세") {
    const rent = listAmount(
      customer.monthlyRent,
      customer.monthlyRentTo,
      customer.monthlyRentSingle
    );
    if (rent) parts.push({ label: "월", value: rent });
  }
  return parts;
}

/** 예전 budget 문자열만 있는 고객 데이터 호환 */
export function getCustomerBudgetLabel(customer: {
  dealType: string;
  deposit?: number;
  depositTo?: number;
  depositSingle?: boolean;
  monthlyRent?: number;
  monthlyRentTo?: number;
  monthlyRentSingle?: boolean;
  budget?: string;
}): string {
  if (typeof customer.deposit === "number") {
    const to =
      customer.depositSingle === false
        ? customer.depositTo
        : customer.depositTo != null &&
            customer.depositTo !== customer.deposit
          ? customer.depositTo
          : undefined;
    const rentTo =
      customer.monthlyRentSingle === false
        ? customer.monthlyRentTo
        : customer.monthlyRentTo != null &&
            customer.monthlyRentTo !== customer.monthlyRent
          ? customer.monthlyRentTo
          : undefined;
    return formatDepositRent(
      customer.dealType,
      customer.deposit,
      customer.monthlyRent,
      to,
      rentTo
    );
  }
  return customer.budget || "-";
}

function shortDate(iso?: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${y}년 ${m}월 ${d}일`;
}

export function formatMoveInRange(
  from?: string,
  to?: string,
  fallback?: string
): string {
  if (from && to) {
    if (from === to) return shortDate(from);
    return `${shortDate(from)} ~ ${shortDate(to)}`;
  }
  if (from) return `${shortDate(from)} ~`;
  if (to) return `~ ${shortDate(to)}`;
  return fallback || "-";
}

/** 목록 카드 전용 날짜 — 연도 없이 `12월 20일` (해가 바뀌어도 생략) */
function shortDateNoYear(iso?: string): string {
  if (!iso) return "";
  return stripYearText(iso);
}

/** ISO(YYYY-MM-DD) 또는 '2026년 12월 20일' 형태에서 연도만 걷어낸다. 그 밖의 문구는 그대로 둔다 */
function stripYearText(text: string): string {
  const iso = text.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return `${Number(iso[2])}월 ${Number(iso[3])}일`;
  return text.replace(/\d{4}\s*년\s*(?=\d{1,2}\s*월)/g, "");
}

/** 목록 카드 전용 입주 기간 (연도 생략). 기본 formatMoveInRange 는 그대로 둔다 */
export function formatMoveInRangeNoYear(
  from?: string,
  to?: string,
  fallback?: string
): string {
  if (from && to) {
    if (from === to) return shortDateNoYear(from);
    return `${shortDateNoYear(from)} ~ ${shortDateNoYear(to)}`;
  }
  if (from) return `${shortDateNoYear(from)} ~`;
  if (to) return `~ ${shortDateNoYear(to)}`;
  return fallback ? stripYearText(fallback) : "-";
}

export function getPropertyMoveInLabel(property: {
  moveInVacant?: boolean;
  moveInNegotiable?: boolean;
  moveInFrom?: string;
  moveInTo?: string;
  moveInDate?: string;
}): string {
  if (property.moveInVacant || property.moveInDate === "공실") return "공실";
  if (property.moveInNegotiable || property.moveInDate === "협의가능") {
    return "협의가능";
  }
  return formatMoveInRange(
    property.moveInFrom,
    property.moveInTo,
    property.moveInDate
  );
}

/** 대화 가이드의 입주일. 고객의 희망일은 연도까지 표시한다. */
export function formatGuideMoveInRange(from?: string, to?: string, includeYear = false): string {
  const formatDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (!m || !d) return iso;
    return includeYear ? `${y}년 ${m}월 ${d}일` : `${m}/${d}`;
  };
  if (!from) return "";
  if (to && to !== from) {
    const separator = includeYear ? " ~ " : "~";
    return `${formatDate(from)}${separator}${formatDate(to)}`;
  }
  return formatDate(from);
}

export function formatKoreanAmPmTime(time: string): string {
  const [hs, ms] = time.split(":").map(Number);
  if (!Number.isFinite(hs)) return time;
  const period = hs < 12 ? "오전" : "오후";
  const hour12 = hs % 12 === 0 ? 12 : hs % 12;
  const minute = Number.isFinite(ms) ? ms : 0;
  if (!minute) return `${period} ${hour12}시`;
  return `${period} ${hour12}시 ${minute}분`;
}

export function formatVisitDateTime(
  date?: string,
  time?: string
): string {
  if (!date && !time) return "-";
  if (date && time) {
    const timeLabel = formatKoreanAmPmTime(time);
    const [y, m, d] = date.split("-").map(Number);
    if (y && m && d) {
      return `${y}년 ${m}월 ${d}일 ${timeLabel}`;
    }
    return `${date} ${timeLabel}`;
  }
  if (date) {
    const [y, m, d] = date.split("-").map(Number);
    if (y && m && d) return `${y}년 ${m}월 ${d}일`;
    return date;
  }
  return time ? formatKoreanAmPmTime(time) : "-";
}

export function getCustomerMoveInLabel(customer: {
  dealType?: string;
  nonOccupancy?: boolean;
  moveInFrom?: string;
  moveInTo?: string;
  moveInDate?: string;
}): string {
  if (customer.dealType === "매매" && customer.nonOccupancy) {
    return "비입주";
  }
  return formatMoveInRange(
    customer.moveInFrom,
    customer.moveInTo,
    customer.moveInDate
  );
}

/** 고객 목록 카드 전용 — 연도 없는 입주 기간 */
export function getCustomerMoveInListLabel(customer: {
  dealType?: string;
  nonOccupancy?: boolean;
  moveInFrom?: string;
  moveInTo?: string;
  moveInDate?: string;
}): string {
  if (customer.dealType === "매매" && customer.nonOccupancy) {
    return "비입주";
  }
  return formatMoveInRangeNoYear(
    customer.moveInFrom,
    customer.moveInTo,
    customer.moveInDate
  );
}

/** 구데이터 호환: loanNeeded 없으면 loanType으로 유무 추론 */
export function resolveCustomerLoanNeeded(customer: {
  loanNeeded?: "유" | "무";
  loanType?: string;
}): "유" | "무" {
  if (customer.loanNeeded === "유" || customer.loanNeeded === "무") {
    return customer.loanNeeded;
  }
  const t = (customer.loanType ?? "").trim();
  return t && t !== "해당없음" ? "유" : "무";
}

/** 표시용: 유 / 무 / 누락은 "-" (무로 채우지 않는다) */
export function getCustomerLoanLabel(customer: {
  loanNeeded?: "유" | "무";
  loanType?: string;
}): string {
  return customerLoanValue(customer) ?? "-";
}

/** 표시용: 유 / 무 / 누락은 "-" */
export function getCustomerParkingLabel(customer: {
  parkingType?: string;
}): string {
  return customerNeedValue(customer.parkingType) ?? "-";
}

export function isInsuranceJoined(insuranceType?: string): boolean {
  if (!insuranceType) return false;
  return insuranceType !== "무" && insuranceType !== "미가입";
}

export function yesNoLabel(value?: string | boolean | null): string {
  if (value === true || value === "유") return "유";
  return "무";
}

/** 상세·일정 표시: 유 → 가능, 무 → 불가. 그 외는 그대로 */
export function availLabel(value: string): string {
  if (value === "유") return "가능";
  if (value === "무") return "불가";
  return value;
}

/** 상가·사무실·토지는 대출 칸을 쓰지 않는다. 건물 매매는 대출 유무가 중요하다 */
export function needsLoanFlag(roomType?: string | null): boolean {
  if (!roomType) return true;
  return !skipsResidentialExtras(roomType) && roomType !== "토지";
}

/**
 * 전세, 그리고 보증금이 양수인 주거 월세·반전세에 보증보험 칸을 쓴다.
 * 매매·무보증 월세·상가·사무실·토지·건물은 제외.
 * deposit이 undefined/null(금액 미확정)이면 월세를 비적용으로 단정하지 않는다.
 */
export function needsJeonseInsurance(
  dealType?: string | null,
  roomType?: string | null,
  deposit?: number | null
): boolean {
  if (!needsLoanFlag(roomType) || roomType === "건물") return false;
  if (dealType === "전세") return true;
  if (dealType === "월세") {
    if (deposit === undefined || deposit === null) return true;
    return deposit > 0;
  }
  return false;
}

/**
 * 인테이크 반영용 판정 입력.
 * - 거래 종류 미선택이거나, 월세인데 보증금이 아직 양수가 아니면 금액 미확정으로 보아
 *   먼저 들어온 보험 응답을 보존한다(월세액만 있거나 초안의 초기 0은 무보증 확정이 아니다).
 * - 이번 파싱 결과에서 보증금 0이 명시된 경우에만 무보증(0)으로 확정한다.
 * 반환 undefined는 "미확정"이다.
 */
export function intakeInsuranceDeposit(
  dealType: string | null | undefined,
  deposit: number,
  explicitNoDeposit = false
): number | undefined {
  if (dealType === "월세" && deposit <= 0) return explicitNoDeposit ? 0 : undefined;
  return deposit;
}

/** 인테이크 보험 판정: 거래 종류 미선택은 미확정으로 적용 가능 상태로 본다 */
export function intakeInsuranceApplies(
  dealType: string | null | undefined,
  roomType: string | null | undefined,
  deposit: number,
  explicitNoDeposit = false
): boolean {
  if (!dealType) return needsLoanFlag(roomType) && roomType !== "건물";
  return needsJeonseInsurance(
    dealType,
    roomType,
    intakeInsuranceDeposit(dealType, deposit, explicitNoDeposit)
  );
}

/** 고객 희망 보증금(단일/범위) 중 큰 값 — 보험 적용 판정용 */
export function insuranceDepositOf(
  deposit?: number | null,
  depositTo?: number | null
): number {
  return Math.max(deposit ?? 0, depositTo ?? 0);
}

export const AVAIL_TOGGLE = ["가능", "불가"] as const;

/** 고객 등록 — 대출·보증보험·주차·엘리베이터 (매칭은 유/무로 동일) */
export const CUSTOMER_NEED_TOGGLE = ["필요", "무관"] as const;

/** 고객 조건 값 정규화. 필요·유 → 유, 무관·불필요·무 → 무, 그 외·빈값은 null(미확정) */
export function customerNeedValue(value?: unknown): "유" | "무" | null {
  if (value === "유" || value === "필요") return "유";
  if (value === "무" || value === "무관" || value === "불필요") return "무";
  return null;
}

/** 매물 가능 여부 정규화. 유·가능·true → 유, 무·불가·false → 무, 그 외·빈값은 null(미확정) */
export function propertyAvailValue(value?: unknown): "유" | "무" | null {
  if (value === true || value === "유" || value === "가능") return "유";
  if (value === false || value === "무" || value === "불가") return "무";
  return null;
}

/** 매물 보증보험 값. 유·무·미가입과 가입 종류 문자열만 확정하고 빈값·미입력은 null */
export function propertyInsuranceValue(value?: unknown): "유" | "무" | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  if (!t) return null;
  if (t === "무" || t === "미가입" || t === "불가") return "무";
  if (t === "유" || t === "가입" || t === "가능") return "유";
  return KNOWN_INSURANCE_KINDS.has(t.toUpperCase()) ? "유" : null;
}

/** 확인 가능한 보증보험 종류(대문자 비교). 미확인·불명 등은 포함하지 않는다 */
const KNOWN_INSURANCE_KINDS = new Set([
  "HUG",
  "SGI",
  "HF",
  "주택도시보증공사",
  "서울보증보험",
  "한국주택금융공사",
]);

/** 고객 대출 값. loanNeeded가 없으면 구형 loanType에서 의미가 확정될 때만 호환 */
export function customerLoanValue(customer: {
  loanNeeded?: unknown;
  loanType?: string;
}): "유" | "무" | null {
  const direct = customerNeedValue(customer.loanNeeded);
  if (customer.loanNeeded != null) return direct;
  const t = typeof customer.loanType === "string" ? customer.loanType.trim() : "";
  if (!LOAN_TYPES.includes(t)) return null;
  return t === "해당없음" ? "무" : "유";
}

/** 매물 등록 — 엘리베이터 유무 */
export const ELEVATOR_TOGGLE = ["유", "무"] as const;

export function elevatorFromBoolean(
  value?: boolean | null
): "유" | "무" | undefined {
  if (value === true) return "유";
  if (value === false) return "무";
  return undefined;
}

export function booleanFromElevator(value: string): boolean | undefined {
  if (value === "유" || value === "있음") return true;
  if (value === "무" || value === "없음") return false;
  return undefined;
}

/** 매물 카드·상세 표시 */
export function propertyElevatorLabel(value?: boolean | null): string {
  return elevatorFromBoolean(value) ?? "-";
}

export function availFromYesNo(
  value?: string | null
): "가능" | "불가" | undefined {
  if (value === "유") return "가능";
  if (value === "무") return "불가";
  return undefined;
}

export function needFromYesNo(
  value?: string | null
): "필요" | "무관" | undefined {
  if (value === "유") return "필요";
  if (value === "무") return "무관";
  return undefined;
}

export function yesNoFromAvail(value: string): "유" | "무" | "" {
  if (value === "가능" || value === "유") return "유";
  if (value === "불가" || value === "무") return "무";
  return "";
}

export function yesNoFromNeed(value: string): "유" | "무" | "" {
  if (value === "필요" || value === "유") return "유";
  if (value === "무관" || value === "불필요" || value === "무") return "무";
  return "";
}

/** 고객 카드·상세 표시 */
export function customerNeedLabel(value?: string | null): string {
  if (value === "유") return "필요";
  if (value === "무") return "무관";
  return value?.trim() || "-";
}

/** 대화 입력 고객 flags 줄 표시 */
export function formatCustomerTalkFlagValue(value: "유" | "무"): string {
  return value === "유" ? "필요" : "무관";
}

/** 건물 주차 — 예) 지상 5대, 지하 10대 */
export function formatBuildingParking(
  above?: number | null,
  basement?: number | null,
  total?: number | null
): string {
  const a = above ?? 0;
  const b = basement ?? 0;
  if (a > 0 || b > 0) {
    const parts: string[] = [];
    if (a > 0) parts.push(`지상 ${a}대`);
    if (b > 0) parts.push(`지하 ${b}대`);
    return parts.join(", ");
  }
  if (total != null && total > 0) return `지상 ${total}대`;
  return "";
}
