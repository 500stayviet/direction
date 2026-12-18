import { normalizeRoomType, normalizeBuildingKind } from "@/lib/constants";
import { customerParkingMatters } from "@/lib/customerParking";
import { customerLoanValue, customerNeedValue, insuranceDepositOf, isInsuranceJoined, needsJeonseInsurance, needsLoanFlag, propertyAvailValue, propertyInsuranceValue, resolveCustomerLoanNeeded } from "@/lib/format";
import {
  autoAmountRange,
  compareMatchOrder,
  distanceToWish,
  boundContains,
  boundOverlapsWish,
  isAmountInRange,
  isBoundActive,
  ratioToWish,
  wishRangeForAmount,
  type AmountBound,
  type AmountKind,
  type AmountRange,
  type AmountStage,
  type MatchAmountFilter,
  type MatchFilterKind,
  type StageFilterBasis,
  type StageFilterField,
} from "@/lib/matchAmountFilter";
import { addressMatchesPreferredDongs } from "@/lib/preferredLocation";
import type { Customer, ListedProperty, RoomType } from "@/lib/types";

/**
 * 사이트내 매칭 — `crossMember*` 인자(워크스페이스 비공유 풀 등)가
 * 비어 있지 않을 때만 partner 결과를 계산한다.
 */
export const CROSS_MEMBER_PROPERTY_MATCH_ENABLED = true;

// ─────────────────────────────────────────────
// 기존 후보군 생성(boolean) 로직 — 배지/알람에서 계속 사용
// ─────────────────────────────────────────────

function rangeBounds(
  from: number | undefined,
  to: number | undefined,
  single?: boolean
): { min: number; max: number } | null {
  if (typeof from !== "number" || Number.isNaN(from)) return null;
  if (single === false && typeof to === "number" && to > 0 && to !== from) {
    return { min: Math.min(from, to), max: Math.max(from, to) };
  }
  if (typeof to === "number" && to > 0 && to !== from) {
    return { min: Math.min(from, to), max: Math.max(from, to) };
  }
  return { min: from, max: from };
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}/;

function parseDay(iso?: string): string | null {
  const s = (iso ?? "").trim();
  if (!DAY_RE.test(s)) return null;
  return s.slice(0, 10);
}

/**
 * openEnded(매물용): 단일일이 명시되지 않고 시작일만 있으면 "그 날부터 입주 가능"으로 해석한다.
 * 고객 희망일은 기존처럼 시작일만 있으면 하루로 본다.
 */
function moveInDayRange(
  from?: string,
  to?: string,
  single?: boolean,
  openEnded = false
): { start: string; end: string } | null {
  const f = parseDay(from);
  const t = parseDay(to);
  if (!f && !t) return null;
  if (single || (!openEnded && f && !t) || (f && t === f)) {
    const d = f ?? t!;
    return { start: d, end: d };
  }
  if (f && t) {
    return f <= t ? { start: f, end: t } : { start: t, end: f };
  }
  if (f) return { start: f, end: "9999-12-31" };
  return { start: "0001-01-01", end: t! };
}

function moveInPeriodsOverlap(
  customer: Customer,
  property: ListedProperty
): boolean {
  if (customer.nonOccupancy || customer.roomType === "토지") return true;
  const c = moveInDayRange(
    customer.moveInFrom,
    customer.moveInTo,
    customer.moveInSingle
  );
  const p = moveInDayRange(
    property.moveInFrom,
    property.moveInTo,
    property.moveInSingle,
    true
  );
  if (!c || !p) return true;
  return c.start <= p.end && p.start <= c.end;
}

/**
 * 고객 희망 금액이 의미 있을 때만 범위를 돌려준다(미입력·0 이하는 조건 없음).
 * zeroWish는 월세 보증금을 정확히 0으로 명시한 고객이다. 이때만 0~0을 실제 경계로 처리해
 * 무보증만 원하는 고객이 보증금 있는 매물과 무조건 매칭되지 않게 한다. 자동 범위는 0으로 유지된다.
 */
function wishBounds(
  from: number | undefined,
  to: number | undefined,
  single?: boolean,
  zeroWish = false
): { min: number; max: number } | null {
  const bounds = rangeBounds(from, to, single);
  if (!bounds) return null;
  if (bounds.max <= 0) return zeroWish ? bounds : null;
  return bounds;
}

/** 월세 고객이 보증금 0원(무보증)을 명시한 희망인지. 0~양수 범위는 일반 범위로 처리된다. */
export function customerWantsNoDeposit(
  customer: Pick<Customer, "dealType" | "deposit">
): boolean {
  return customer.dealType === "월세" && customer.deposit === 0;
}

function amountFits(
  propertyAmount: number | undefined,
  customerFrom: number | undefined,
  customerTo: number | undefined,
  customerSingle: boolean | undefined,
  kind: AmountKind,
  zeroWish = false
): boolean {
  if (typeof propertyAmount !== "number") return true;
  const bounds = wishBounds(customerFrom, customerTo, customerSingle, zeroWish);
  if (!bounds) return true;
  return isAmountInRange(
    propertyAmount,
    autoAmountRange(bounds.min, bounds.max, kind)
  );
}

function effectiveRoomCount(
  roomType: RoomType | string | undefined,
  roomCount?: number
): number | null {
  const type = normalizeRoomType(roomType) ?? roomType;
  if (type === "원룸") return 1;
  if (type === "투룸") return 2;
  if (type === "3룸+" || type === "아파트" || type === "오피스텔") {
    if (typeof roomCount === "number" && roomCount > 0) return roomCount;
    return null;
  }
  return null;
}

function isVillaLike(
  type: RoomType | string | undefined
): type is "원룸" | "투룸" | "3룸+" {
  return type === "원룸" || type === "투룸" || type === "3룸+";
}

/** 매칭만 원룸과 방 1개 오피스텔을 동급 처리한다. 저장/표시 유형은 유지한다. */
function isStudioOfficetelPair(customer: Customer, property: ListedProperty): boolean {
  const cType = normalizeRoomType(customer.roomType) ?? customer.roomType;
  const pType = normalizeRoomType(property.roomType) ?? property.roomType;
  return (cType === "원룸" && pType === "오피스텔" && property.roomCount === 1) ||
    (pType === "원룸" && cType === "오피스텔" && customer.roomCount === 1);
}

function roomTypesCompatible(
  customer: Customer,
  property: ListedProperty
): boolean {
  const cType = normalizeRoomType(customer.roomType) ?? customer.roomType;
  const pType = normalizeRoomType(property.roomType) ?? property.roomType;
  if (!cType || !pType) return true;
  if (isStudioOfficetelPair(customer, property)) return true;

  if (cType === "건물" && customer.buildingKind && property.buildingKind) {
    const cKind = normalizeBuildingKind(customer.buildingKind);
    const pKind = normalizeBuildingKind(property.buildingKind);
    if (cKind && pKind && cKind !== pKind) return false;
  }

  if (cType === pType) {
    if (cType === "아파트" || cType === "오피스텔" || cType === "3룸+" || cType === "투룸") {
      const cr = effectiveRoomCount(cType, customer.roomCount);
      const pr = effectiveRoomCount(pType, property.roomCount);
      if (cr && pr) return cr === pr;
    }
    return true;
  }

  const villaToApt =
    (isVillaLike(cType) && pType === "아파트") ||
    (isVillaLike(pType) && cType === "아파트");
  if (!villaToApt) return false;

  const cr = effectiveRoomCount(cType, customer.roomCount);
  const pr = effectiveRoomCount(pType, property.roomCount);
  if (!cr || !pr) return false;
  return cr === pr;
}

/**
 * 적용 대상 조건 판정. 양쪽 값이 확정(유/무)이어야 하며 빈값·알 수 없는 값은 제외한다.
 * 고객 필요(유)는 매물 가능(유)만, 고객 무관(무)은 가능·불가 모두 허용한다.
 */
export function wantsYesFits(
  customerWant: "유" | "무" | null,
  propertyHas: "유" | "무" | null
): boolean {
  if (!customerWant || !propertyHas) return false;
  return customerWant === "무" || propertyHas === "유";
}

/** 로컬 기준 오늘(YYYY-MM-DD) */
function todayDay(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * 입주 가능 기간이 끝난 매물. 종료일(또는 명시적 단일일)이 오늘 이전일 때만 만료이며
 * 종료일 당일은 유효하다. 시작일만 지난 열린 기간·공실·협의가능은 유지한다.
 */
function isMoveInExpired(property: ListedProperty): boolean {
  if (property.moveInVacant || property.moveInNegotiable) return false;
  const range = moveInDayRange(
    property.moveInFrom,
    property.moveInTo,
    property.moveInSingle,
    true
  );
  return !!range && range.end < todayDay();
}

/**
 * 상세 화면 전용 수동 금액 조정. 알림 판정에는 전달하지 않는다.
 * - detail "customer": 고객 상세 — 후보 매물의 실제 금액이 입력 범위 안인지
 * - detail "property": 매물 상세 — 입력 범위와 후보 고객의 희망 범위가 겹치는지
 * 조정한 항목만 자동 규칙을 대체하고, 후보 금액이 미입력이면 충족으로 보지 않는다.
 */
export type ManualAmountFilter = {
  detail: MatchFilterKind;
  filter: MatchAmountFilter;
};

function manualAmountFits(
  detail: MatchFilterKind,
  bound: AmountBound,
  propertyAmount: number | undefined,
  from: number | undefined,
  to: number | undefined,
  single: boolean | undefined,
  allowZero = false
): boolean {
  if (detail === "customer") {
    return (
      typeof propertyAmount === "number" &&
      Number.isFinite(propertyAmount) &&
      (propertyAmount > 0 || (allowZero && propertyAmount === 0)) &&
      boundContains(propertyAmount, bound)
    );
  }
  const wish = wishBounds(from, to, single, allowZero && from === 0);
  if (!wish) return false;
  return boundOverlapsWish(wish.min, wish.max, bound);
}

/**
 * 고객·매물 쌍의 유일한 후보 판정 — 고객 상세, 매물 상세, 알림이 모두 이 함수를 쓴다.
 * 정렬·표시 개수와 무관하다. 적용 대상 조건은 양쪽 값이 확정되어야 통과한다.
 */
export function propertyMatchesCustomer(
  customer: Customer,
  property: ListedProperty,
  manual?: ManualAmountFilter
): boolean {
  if (customer.contractCompleted || property.contractCompleted) return false;
  if (property.dealType !== customer.dealType) return false;
  if (!addressMatchesPreferredDongs(property.address, customer.preferredDongs)) return false;
  if (!roomTypesCompatible(customer, property)) return false;
  const depositBound = manual?.filter.deposit;
  if (manual && isBoundActive(depositBound)) {
    if (!manualAmountFits(
      manual.detail,
      depositBound!,
      property.deposit,
      customer.deposit,
      customer.depositTo,
      customer.depositSingle,
      customer.dealType === "월세"
    )) return false;
  } else if (!amountFits(property.deposit, customer.deposit, customer.depositTo, customer.depositSingle, "price", customerWantsNoDeposit(customer))) {
    return false;
  }
  if (customer.dealType === "월세") {
    const rentBound = manual?.filter.monthlyRent;
    if (manual && isBoundActive(rentBound)) {
      if (!manualAmountFits(manual.detail, rentBound!, property.monthlyRent, customer.monthlyRent, customer.monthlyRentTo, customer.monthlyRentSingle)) return false;
    } else if (!amountFits(property.monthlyRent, customer.monthlyRent, customer.monthlyRentTo, customer.monthlyRentSingle, "rent")) {
      return false;
    }
  }
  if (isMoveInExpired(property)) return false;
  if (!moveInPeriodsOverlap(customer, property)) return false;
  if (needsLoanFlag(customer.roomType) && !wantsYesFits(customerLoanValue(customer), propertyAvailValue(property.loanAvailable))) return false;
  if (needsJeonseInsurance(customer.dealType, customer.roomType, insuranceDepositOf(customer.deposit, customer.depositTo)) && !wantsYesFits(customerNeedValue(customer.insuranceNeeded), propertyInsuranceValue(property.insuranceType))) return false;
  // 11-c: 매매 고객은 주차를 묻지 않으므로 과거 주차값도 후보 판정에 쓰지 않는다
  if (customerParkingMatters(customer) && !wantsYesFits(customerNeedValue(customer.parkingType), propertyAvailValue(property.parkingType))) return false;
  if (customer.roomType !== "토지" && !wantsYesFits(customerNeedValue(customer.elevatorNeeded), propertyAvailValue(property.elevator))) return false;
  return true;
}

// ─────────────────────────────────────────────
// 점수 시스템 — 매칭 리스트 정렬용
// ─────────────────────────────────────────────

/**
 * 호실 문자열에서 층수를 파싱.
 * 앞자리 숫자가 층수인 국내 호실 관례(예: 1201호 → 12층, 301호 → 3층)를 따름.
 * 파싱 실패 시 null 반환.
 */
function parseFloorFromRoomNo(roomNo?: string): number | null {
  if (!roomNo) return null;
  const digits = roomNo.replace(/[^0-9]/g, "");
  if (digits.length < 3) return null;
  // 4자리: 앞 2자리가 층(예: 1201 → 12), 3자리: 앞 1자리가 층(예: 301 → 3)
  if (digits.length >= 4) return parseInt(digits.slice(0, digits.length - 2), 10) || null;
  return parseInt(digits.slice(0, 1), 10) || null;
}

/**
 * 임대인 전환율(보증금 → 월세 산정 기준).
 * 아파트: 연 3~4%(중간값 3.5%), 일반: 연 4~5%(중간값 4.5%).
 * 월 환산 시 /12.
 */
function monthlyConversionRate(roomType?: string | null): number {
  const t = normalizeRoomType(roomType) ?? roomType;
  if (t === "아파트") return 0.035 / 12; // 연 3.5% → 월
  return 0.045 / 12; // 연 4.5% → 월
}

/**
 * 점수 클램프 유틸.
 */
function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * 금액 근접도 점수 (0~1).
 * - 매물이 희망보다 낮으면 최고점.
 * - 초과 시 가파르게 감점.
 * - 극단(너무 낮거나 너무 높음)은 급락.
 */
function depositScore(
  propertyDeposit: number,
  customerMin: number,
  customerMax: number
): number {
  if (customerMax <= 0) return 0.8;
  // 너무 낮음(40% 미만): 급락
  if (propertyDeposit < customerMin * 0.4) return 0.05;
  // 희망 이하: 낮을수록 좋음(최고점)
  if (propertyDeposit <= customerMax) {
    const ratio = propertyDeposit / customerMax;
    // 70% ~ 100%: 0.85~1.0
    if (ratio >= 0.7) return 0.85 + (ratio - 0.7) / 0.3 * 0.15;
    // 40% ~ 70%: 0.6~0.85
    return 0.6 + (ratio - 0.4) / 0.3 * 0.25;
  }
  // 희망 초과: 가파르게 감점
  const overRatio = (propertyDeposit - customerMax) / customerMax;
  // 10% 초과까지는 완만하게
  if (overRatio <= 0.1) return 0.75 - overRatio * 1.5;
  // 30% 초과: 급락
  if (overRatio <= 0.3) return 0.60 - (overRatio - 0.1) * 2.0;
  return Math.max(0.05, 0.20 - (overRatio - 0.3) * 1.0);
}

/**
 * 월세 근접도 점수 (0~1).
 * - 75% 미만: 퀄리티 의심(급락)
 * - 110% 초과: 부담(급락)
 * - 그 사이: 희망에 가까울수록 높은 점수
 */
function monthlyRentScore(
  propertyRent: number,
  customerMin: number,
  customerMax: number
): number {
  if (customerMax <= 0) return 0.8;
  const mid = (customerMin + customerMax) / 2;
  if (mid <= 0) return 0.8;
  const ratio = propertyRent / mid;
  // 너무 낮음(75% 미만): 퀄리티 하락 급락
  if (ratio < 0.75) return Math.max(0.05, 0.3 * (ratio / 0.75));
  // 너무 높음(110% 초과): 부담 급락
  if (ratio > 1.1) return Math.max(0.05, 0.5 - (ratio - 1.1) * 2.0);
  // 정상 구간(75%~110%): 중간(100%)이 최고점
  const dist = Math.abs(ratio - 1.0);
  return 1.0 - dist * 1.5;
}

/**
 * 반전세 여부 판정 및 연이자율 점수.
 * 보증금 8천~1.4억, 월세 30~55만 구간.
 * 연이자율(= 월세*12/보증금) 1.8% 이하면 가점, 초과면 감점.
 */
function halfJeonseAnnualRateScore(
  deposit: number,
  monthlyRent: number
): number | null {
  // 반전세 구간 탐지 (만원 단위: 8000~14000, 월세 30~55만)
  if (deposit < 8000 || deposit > 14000) return null;
  if (monthlyRent < 30 || monthlyRent > 55) return null;
  const annualRate = (monthlyRent * 12) / deposit;
  if (annualRate <= 0.018) return 1.0; // 버팀목/중기청 금리 이하: 최고점
  if (annualRate <= 0.025) return 0.7 - (annualRate - 0.018) / 0.007 * 0.3;
  return Math.max(0.1, 0.4 - (annualRate - 0.025) * 5.0);
}

/**
 * 보증금-월세 총부담 환산 점수 (월세 고객용).
 * 임대인 전환율 기준으로 총부담(보증금×전환율+월세)을 환산해 비교.
 */
function totalBurdenScore(
  customer: Customer,
  property: ListedProperty
): number {
  const cDeposit = customer.deposit ?? 0;
  const cRent = customer.monthlyRent ?? 0;
  const pDeposit = property.deposit ?? 0;
  const pRent = property.monthlyRent ?? 0;
  if (cDeposit <= 0 && cRent <= 0) return 0.5;

  const rate = monthlyConversionRate(property.roomType);
  const customerBurden = cDeposit * rate + cRent;
  const propertyBurden = pDeposit * rate + pRent;
  if (customerBurden <= 0) return 0.5;

  const ratio = propertyBurden / customerBurden;
  // 총부담 낮을수록 좋음 (보증금↑ 월세↓ 선호 반영)
  if (ratio <= 0.9) return 1.0;
  if (ratio <= 1.0) return 0.85 + (1.0 - ratio) / 0.1 * 0.15;
  if (ratio <= 1.1) return 0.85 - (ratio - 1.0) / 0.1 * 0.25;
  if (ratio <= 1.3) return 0.60 - (ratio - 1.1) / 0.2 * 0.25;
  return Math.max(0.05, 0.35 - (ratio - 1.3) * 1.0);
}

/**
 * 대출 상한 임계값 점수.
 * 버팀목 기준: 2억 이하 → 대출 커버 가능(가점), 3억 초과 → 불가(급락).
 * 구간 경계를 선형 보간해 연속 점수로 세분화.
 */
function loanThresholdScore(deposit: number, dealType: string): number {
  if (dealType === "매매") {
    if (deposit <= 20000) return 0.90;
    if (deposit <= 30000) return 0.90 - ((deposit - 20000) / 10000) * 0.15; // 0.90→0.75
    return Math.max(0.40, 0.75 - ((deposit - 30000) / 20000) * 0.35); // 0.75→0.40
  }
  // 전세·반전세·월세: 버팀목 대출 상한 기준
  if (deposit <= 20000) return 1.00;
  if (deposit <= 30000) return 1.00 - ((deposit - 20000) / 10000) * 0.25; // 1.00→0.75
  return Math.max(0.20, 0.75 - ((deposit - 30000) / 20000) * 0.55); // 0.75→0.20
}

/**
 * 엘베 점수.
 * 고객이 유를 원할 때:
 *   - 엘베 있음: 최고점
 *   - 엘베 없음 + 층수 4층 이상: 급락
 *   - 엘베 없음 + 층수 3층 이하: 낮은 감점
 *   - 엘베 없음 + 층수 불명: 중간 감점
 * 고객이 무/미입력: 중립
 */
function elevatorScore(customer: Customer, property: ListedProperty): number {
  if (customer.elevatorNeeded !== "유") return 0.50;
  if (property.elevator === true) return 1.00;
  if (property.elevator === false) {
    const floor = parseFloorFromRoomNo(property.roomNo);
    if (floor === null) return 0.25;
    // 4층 이상: 층수가 높을수록 더 급락 (4층=0.10, 10층=0.02)
    if (floor >= 4) return Math.max(0.02, 0.14 - (floor - 4) * 0.02);
    // 1~3층: 낮을수록 덜 불편 (1층=0.50, 3층=0.38)
    return 0.50 - (floor - 1) * 0.06;
  }
  return 0.28; // 미기재
}

/**
 * 주차 점수.
 * 고객이 유를 원할 때:
 *   - 매물 유: 최고점
 *   - 매물 무: 급락
 *   - 미기재: 중간 감점
 * 고객이 무/미입력: 중립
 */
function parkingScore(customer: Customer, property: ListedProperty): number {
  // 11-c: 매매 고객은 기존 무요구와 같은 중립값
  if (!customerParkingMatters(customer)) return 0.5;
  if (customer.parkingType !== "유") return 0.5;
  if (property.parkingType === "유") return 1.0;
  if (property.parkingType === "무") return 0.05;
  return 0.3; // 미기재
}

/**
 * 대출 가능 점수.
 * 고객이 대출 필요:
 *   - 매물 유: 최고점
 *   - 매물 무: 급락(위반건축물 포함)
 *   - 미기재: 중간 감점
 * 고객이 대출 불필요/미입력: 중립
 */
function loanAvailableScore(customer: Customer, property: ListedProperty): number {
  if (!needsLoanFlag(customer.roomType)) return 0.5;
  const loanNeeded = resolveCustomerLoanNeeded(customer);
  if (loanNeeded !== "유") return 0.5;
  if (property.loanAvailable === "유") return 1.0;
  if (property.loanAvailable === "무") return 0.05;
  return 0.3; // 미기재
}

/**
 * 전세보증보험 점수.
 * 전세 + 해당 유형일 때만 의미.
 * 고객이 유:
 *   - 매물 가입: 최고점
 *   - 매물 미가입: 급락
 *   - 미기재: 중간 감점
 */
function insuranceScore(customer: Customer, property: ListedProperty): number {
  if (!needsJeonseInsurance(customer.dealType, customer.roomType, insuranceDepositOf(customer.deposit, customer.depositTo))) return 0.5;
  if (customer.insuranceNeeded !== "유") return 0.5;
  if (isInsuranceJoined(property.insuranceType)) return 1.0;
  if (property.insuranceType === "무" || property.insuranceType === "미가입") return 0.05;
  return 0.3; // 미기재
}

/**
 * 입주일 점수.
 * - 공실: 최고점
 * - 협의가능: 가점
 * - 날짜 겹침: 근접할수록 가점
 * - 미입력: 중립
 */
function moveInScore(customer: Customer, property: ListedProperty): number {
  if (customer.nonOccupancy || customer.roomType === "토지") return 0.8;
  if (property.moveInVacant) return 1.0;
  if (property.moveInNegotiable) return 0.85;
  const overlaps = moveInPeriodsOverlap(customer, property);
  if (!overlaps) return 0.1;
  // 날짜가 정확히 맞으면 더 높은 점수
  const c = moveInDayRange(customer.moveInFrom, customer.moveInTo, customer.moveInSingle);
  const p = moveInDayRange(property.moveInFrom, property.moveInTo, property.moveInSingle, true);
  if (!c || !p) return 0.7;
  // 고객 희망 시작일과 매물 입주 가능일의 차이(일)
  const cStart = new Date(c.start).getTime();
  const pStart = new Date(p.start).getTime();
  const diffDays = Math.abs(cStart - pStart) / (1000 * 60 * 60 * 24);
  if (diffDays <= 7) return 0.95;
  if (diffDays <= 30) return 0.85;
  if (diffDays <= 60) return 0.75;
  return 0.65;
}

/**
 * 전세 금액 점수 (보증금 단독, 목돈 예민).
 */
function jeonseAmountScore(customer: Customer, property: ListedProperty): number {
  const cMin = customer.deposit ?? 0;
  const cMax = customer.depositTo ?? cMin;
  const pDep = property.deposit ?? 0;
  const depScore = depositScore(pDep, cMin, Math.max(cMin, cMax));
  const ltScore = loanThresholdScore(pDep, "전세");
  return depScore * 0.7 + ltScore * 0.3;
}

/**
 * 월세 금액 점수.
 * 보증금 + 월세 연동, 총부담 환산, 반전세 특이케이스 포함.
 */
function wolseAmountScore(customer: Customer, property: ListedProperty): number {
  const cDepMin = customer.deposit ?? 0;
  const cDepMax = customer.depositTo ?? cDepMin;
  const cRentMin = customer.monthlyRent ?? 0;
  const cRentMax = customer.monthlyRentTo ?? cRentMin;
  const pDep = property.deposit ?? 0;
  const pRent = property.monthlyRent ?? 0;

  // 반전세 특이케이스 확인
  const halfScore = halfJeonseAnnualRateScore(pDep, pRent);
  if (halfScore !== null) {
    // 반전세 구간: 연이자율 점수 우선
    const ltScore = loanThresholdScore(pDep, "월세");
    return halfScore * 0.5 + ltScore * 0.5;
  }

  // 일반 월세: 보증금(예민) + 월세(완화) + 총부담 환산
  const depScore = depositScore(pDep, cDepMin, Math.max(cDepMin, cDepMax));
  const rentScore = monthlyRentScore(pRent, cRentMin, Math.max(cRentMin, cRentMax));
  const burdenScore = totalBurdenScore(customer, property);
  const ltScore = loanThresholdScore(pDep, "월세");

  // 보증금 예민(40%) + 월세 완화(20%) + 총부담(25%) + 대출상한(15%)
  return depScore * 0.40 + rentScore * 0.20 + burdenScore * 0.25 + ltScore * 0.15;
}

/**
 * 매매 금액 점수 (구매심리 — 허용폭 큼).
 */
function maeamaeAmountScore(customer: Customer, property: ListedProperty): number {
  const cMin = customer.deposit ?? 0;
  const cMax = customer.depositTo ?? cMin;
  const pDep = property.deposit ?? 0;
  if (cMax <= 0) return 0.7;
  const ratio = pDep / Math.max(cMin, cMax);
  // 허용폭 넓게: ±30% 구간은 완만 감점
  if (ratio <= 1.0) return Math.max(0.5, 0.95 - (1.0 - ratio) * 0.3);
  if (ratio <= 1.3) return Math.max(0.2, 0.95 - (ratio - 1.0) * 1.5);
  return Math.max(0.05, 0.5 - (ratio - 1.3) * 1.0);
}

/**
 * 금액 점수 — 거래유형별 분기.
 */
function amountScore(customer: Customer, property: ListedProperty): number {
  if (customer.dealType === "전세") return jeonseAmountScore(customer, property);
  if (customer.dealType === "월세") return wolseAmountScore(customer, property);
  return maeamaeAmountScore(customer, property);
}

/**
 * 매물 유형 선호도 점수 (0~1).
 * 아파트 > 오피스텔 > 빌라(원룸/투룸/3룸+) 선호 순위 반영.
 * 고객이 원한 유형과 다른 유형이 매칭됐을 때 패널티 부여.
 * 유형 미입력이거나 같으면 최고점.
 */
function roomTypePreferenceScore(customer: Customer, property: ListedProperty): number {
  const cType = normalizeRoomType(customer.roomType) ?? customer.roomType;
  const pType = normalizeRoomType(property.roomType) ?? property.roomType;
  if (!cType || !pType || cType === pType || isStudioOfficetelPair(customer, property)) return 1.0;

  // 고객이 원룸·투룸·3룸+ 희망
  if (cType === "원룸" || cType === "투룸" || cType === "3룸+") {
    if (pType === "오피스텔") return 0.6; // 동급 원룸 조합은 위에서 최고점 처리
    if (pType === "아파트") return 0.5;   // 가격이 월등히 높아 금액에서 이미 걸림
    return 0.7; // 동일 빌라류 간(원룸↔투룸 등): 방수 필터에서 이미 처리됐으므로 중립
  }
  // 고객이 오피스텔 희망
  if (cType === "오피스텔") {
    if (pType === "아파트") return 0.6;
    if (pType === "원룸" || pType === "투룸" || pType === "3룸+") return 0.55;
    return 0.7;
  }
  // 고객이 아파트 희망
  if (cType === "아파트") {
    if (pType === "오피스텔") return 0.5;
    if (pType === "원룸" || pType === "투룸" || pType === "3룸+") return 0.4;
    return 0.7;
  }
  return 0.7; // 상가·사무실·토지·건물 등 특수 유형: 중립
}

/**
 * 메모(notes)에서 준공연도/연식을 파싱.
 * 패턴: "2015년 준공", "15년식", "신축", "구축", "2010년 건축", "입주 2018년" 등.
 * 파싱 실패 시 null 반환.
 */
function parseBuildYearFromNotes(notes?: string): number | null {
  if (!notes) return null;
  const currentYear = new Date().getFullYear();

  // "신축" → 현재연도로 처리
  if (/신축/.test(notes)) return currentYear;
  // "구축" → 명시 연도 없이 "오래됨" 신호. null 반환 후 구축 감점은 별도 처리
  // 4자리 연도 패턴: 1970~현재연도
  const fullYear = notes.match(/\b(19[7-9]\d|20[0-2]\d)\b/);
  if (fullYear) {
    const y = parseInt(fullYear[1], 10);
    if (y >= 1970 && y <= currentYear) return y;
  }
  // 2자리 연식: "15년식", "98년식" 등
  const shortYear = notes.match(/\b(\d{2})년\s*식/);
  if (shortYear) {
    const yy = parseInt(shortYear[1], 10);
    // 00~현재연도 뒷2자리: 2000년대, 나머지 1900년대
    const pivot = currentYear % 100;
    return yy <= pivot ? 2000 + yy : 1900 + yy;
  }
  return null;
}

/**
 * 연식(준공연도) 점수 (0~1).
 * 메모에서 파싱한 준공연도 기준.
 * - 신축급 기준: 7년 이내
 * - 오래될수록 점수 하락 (사람마다 다르므로 완만하게)
 * - "구축" 명시: 감점
 * - "신축" 명시: 7년 이내 기준 최고점
 * - 미파싱: 중립
 */
function buildYearScore(property: ListedProperty): number {
  const notes = property.notes ?? "";
  if (/구축/.test(notes) && !/신축/.test(notes)) return 0.40;
  if (/신축/.test(notes)) return 1.0;

  const year = parseBuildYearFromNotes(notes);
  if (year === null) return 0.65;

  const age = Math.max(0, new Date().getFullYear() - year);
  // 구간 선형 보간으로 연속 점수
  if (age <= 3)  return 1.00;
  if (age <= 7)  return 1.00 - ((age - 3)  / 4)  * 0.08; // 1.00→0.92
  if (age <= 10) return 0.92 - ((age - 7)  / 3)  * 0.10; // 0.92→0.82
  if (age <= 15) return 0.82 - ((age - 10) / 5)  * 0.12; // 0.82→0.70
  if (age <= 20) return 0.70 - ((age - 15) / 5)  * 0.12; // 0.70→0.58
  if (age <= 30) return 0.58 - ((age - 20) / 10) * 0.10; // 0.58→0.48
  return Math.max(0.25, 0.48 - (age - 30) * 0.008);
}

/**
 * 평수(usableArea) 점수 (0~1).
 * 유형별 기준 평수보다 작으면 약가점(신규 가능성),
 * 기준보다 크면 약감점(구형 가능성).
 * usableArea 미입력 시 중립.
 */
function areaSizeScore(property: ListedProperty): number {
  const area = property.usableArea;
  if (area == null || area <= 0) return 0.7; // 미입력 중립

  const pType = normalizeRoomType(property.roomType) ?? property.roomType;
  // 유형별 기준 평수
  const baseline: Record<string, number> = {
    원룸: 10,
    투룸: 15,
    "3룸+": 20,
    오피스텔: 10,
    아파트: 25,
    상가: 20,
    사무실: 20,
  };
  const base = pType ? (baseline[pType] ?? 20) : 20;
  const ratio = area / base;

  // 기준보다 작음: 약가점(신규 가능성)
  if (ratio < 1.0) {
    // 너무 작으면(50% 미만): 중립으로 복귀
    if (ratio < 0.5) return 0.65;
    return 0.75 + (1.0 - ratio) * 0.1; // 0.75~0.85
  }
  // 기준보다 큼: 약감점(구형 가능성)
  if (ratio <= 1.3) return 0.70 - (ratio - 1.0) * 0.15; // 0.70~0.655
  if (ratio <= 2.0) return 0.655 - (ratio - 1.3) * 0.15;
  return Math.max(0.4, 0.655 - (ratio - 1.3) * 0.15);
}

/**
 * 반려동물 점수 (0~1).
 * 매물 notes에서 불가 여부를 파싱.
 * - "불가/강아지 불가/고양이 불가" 명시 → 반려동물 있는 고객 급락
 * - "가능" 명시 → 가점
 * - 아무 표시 없음 → 가능 확률 약 30% → 중간 감점
 * 고객 petAllowed가 "무"이거나 매물 타입 무관이면 중립
 */
function petScore(customer: Customer, property: ListedProperty): number {
  if (customer.petAllowed !== "유") return 0.5; // 고객 반려동물 없음: 중립
  const notes = (property.notes ?? "").toLowerCase();
  const notAllowed = /반려동물\s*불가|강아지\s*불가|고양이\s*불가|애완\s*불가|펫\s*불가|pet\s*no/i.test(notes);
  const allowed = /반려동물\s*가능|강아지\s*가능|고양이\s*가능|펫\s*가능|pet\s*ok|애완\s*가능/i.test(notes);
  // 매물 필드(petAllowed)도 확인
  if (property.petAllowed === "유" || allowed) return 1.0;
  if (property.petAllowed === "무" || notAllowed) return 0.05; // 불가 급락
  return 0.30; // 미표기: 가능 확률 30%
}

/**
 * 선호 동 점수 (0~1).
 * 고객이 preferredDongs를 입력한 경우:
 * - 매물 주소가 선호 동에 포함 → 최고점
 * - 선호 동 미입력 → 중립
 * - 불일치 → 감점 크게
 */
function preferredDongScore(customer: Customer, property: ListedProperty): number {
  const dongs = customer.preferredDongs;
  if (!dongs || dongs.length === 0) return 0.7; // 중립
  const addr = property.address ?? "";
  const match = dongs.some((d) => {
    // "구|동" 형식에서 동만 추출해 주소에 포함되는지 확인
    const dong = d.includes("|") ? d.split("|")[1] : d;
    return dong ? addr.includes(dong) : false;
  });
  if (match) return 1.0;
  return 0.15; // 다른 동네: 감점 크게
}

/**
 * 필수 축(주차·대출·보험·엘베) 합산 점수 (0~1).
 */
function requiredAxisScore(customer: Customer, property: ListedProperty): number {
  const elev = elevatorScore(customer, property);
  const park = parkingScore(customer, property);
  const loan = loanAvailableScore(customer, property);
  const ins = insuranceScore(customer, property);
  // 가중치: 엘베(30%) + 주차(30%) + 대출(25%) + 보험(15%)
  return elev * 0.30 + park * 0.30 + loan * 0.25 + ins * 0.15;
}

/**
 * 매물 → 고객 종합 점수 (0~100).
 *
 * 가중치:
 *   - 금액(거래유형별 곡선): 44%
 *   - 필수 축(엘베·주차·대출·보험): 30%
 *   - 입주일: 12%
 *   - 반려동물: 5%
 *   - 선호 동: 4%
 *   - 매물유형 선호도: 2%
 *   - 연식(메모 파싱): 2%
 *   - 평수: 1%
 */
export function scorePropertyForCustomer(
  customer: Customer,
  property: ListedProperty
): number {
  const amount = amountScore(customer, property);
  const required = requiredAxisScore(customer, property);
  const moveIn = moveInScore(customer, property);
  const pet = petScore(customer, property);
  const dong = preferredDongScore(customer, property);
  const typePref = roomTypePreferenceScore(customer, property);
  const buildYear = buildYearScore(property);
  const area = areaSizeScore(property);
  const raw =
    amount * 0.44 +
    required * 0.30 +
    moveIn * 0.12 +
    pet * 0.05 +
    dong * 0.04 +
    typePref * 0.02 +
    buildYear * 0.02 +
    area * 0.01;
  return Math.round(clamp(raw, 0, 1) * 10000) / 100; // 소수점 2자리 (0.00~100.00)
}

// ─────────────────────────────────────────────
// 금액 조정 모달 기준값 — 2번(모달)에서 사용
// ─────────────────────────────────────────────

function stagesOf(rangeFor: (stage: AmountStage) => AmountRange): Record<AmountStage, AmountRange> {
  return { 1: rangeFor(1), 2: rangeFor(2), 3: rangeFor(3) };
}

function customerField(
  from: number | undefined,
  to: number | undefined,
  single: boolean | undefined,
  kind: AmountKind,
  zeroWish = false
): StageFilterField | null {
  const bounds = wishBounds(from, to, single, zeroWish);
  if (!bounds) return null;
  return {
    wish: bounds,
    stages: stagesOf((stage) => autoAmountRange(bounds.min, bounds.max, kind, stage)),
  };
}

/**
 * 고객 상세: 기준금액은 고객 희망(범위 또는 단일), 단계별 범위는 조회되는 매물 금액 범위.
 * 1단계는 자동 매칭과 같은 값이다.
 */
export function customerFilterBasis(customer: Customer): StageFilterBasis {
  return {
    deposit: customerField(
      customer.deposit,
      customer.depositTo,
      customer.depositSingle,
      "price",
      customerWantsNoDeposit(customer)
    ),
    monthlyRent:
      customer.dealType === "월세"
        ? customerField(customer.monthlyRent, customer.monthlyRentTo, customer.monthlyRentSingle, "rent")
        : null,
  };
}

function propertyField(
  amount: number | undefined,
  kind: AmountKind,
  allowZero = false
): StageFilterField | null {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount > Number.MAX_SAFE_INTEGER) {
    return null;
  }
  if (!(amount > 0) && !(allowZero && amount === 0)) return null;
  return {
    wish: { min: amount, max: amount },
    stages: stagesOf((stage) => wishRangeForAmount(amount, kind, stage)),
  };
}

/**
 * 매물 상세: 기준금액은 매물 등록 금액(단일), 단계별 범위는 조회되는 고객 희망 금액 범위.
 * 고객 희망이 이 범위와 겹치면 후보다(고객 희망 × 단계 비율이 매물 금액을 덮는 조건과 같다).
 */
export function propertyFilterBasis(property: ListedProperty): StageFilterBasis {
  return {
    // 월세 보증금 0원은 무보증 등록 금액이므로 실제 값으로 본다. 그 밖의 0은 미입력이다.
    deposit: propertyField(property.deposit, "price", property.dealType === "월세"),
    monthlyRent:
      property.dealType === "월세" ? propertyField(property.monthlyRent, "rent") : null,
  };
}

// ─────────────────────────────────────────────
// 금액 적합도 정렬 + 공개 API
// 후보 판정(propertyMatchesCustomer)이 먼저, 정렬은 그 결과에만 적용한다.
// 표시 개수 제한은 matchDisplay.ts에서 알림과 무관하게 적용한다.
// ─────────────────────────────────────────────

function componentFitness(
  propertyAmount: number | undefined,
  from: number | undefined,
  to: number | undefined,
  single: boolean | undefined,
  asRatio: boolean,
  zeroWish = false
): number | null {
  const bounds = wishBounds(from, to, single, zeroWish);
  if (!bounds) return null;
  if (typeof propertyAmount !== "number") return Infinity;
  return asRatio
    ? ratioToWish(propertyAmount, bounds.min, bounds.max)
    : distanceToWish(propertyAmount, bounds.min, bounds.max);
}

/**
 * 희망 금액과의 차이(작을수록 적합). 범위 안은 0.
 * 월세는 보증금·월세 차이를 각 희망 대비 비율로 구해 평균한다.
 */
export function amountFitnessForPair(
  customer: Customer,
  property: ListedProperty
): number {
  if (customer.dealType === "월세") {
    const parts = [
      componentFitness(property.deposit, customer.deposit, customer.depositTo, customer.depositSingle, true, customerWantsNoDeposit(customer)),
      componentFitness(property.monthlyRent, customer.monthlyRent, customer.monthlyRentTo, customer.monthlyRentSingle, true),
    ].filter((v): v is number => v !== null);
    if (parts.length === 0) return 0;
    return parts.reduce((s, v) => s + v, 0) / parts.length;
  }
  return (
    componentFitness(property.deposit, customer.deposit, customer.depositTo, customer.depositSingle, false) ?? 0
  );
}

/** 후보 매물 전체(개수 제한 없음) — 금액 적합도 → 최초 등록일 최신 → ID 순 */
export function findMatchingProperties(
  customer: Customer,
  properties: ListedProperty[],
  manual?: ManualAmountFilter
): ListedProperty[] {
  return properties
    .filter((p) => propertyMatchesCustomer(customer, p, manual))
    .map((p) => ({ p, fitness: amountFitnessForPair(customer, p) }))
    .sort((a, b) =>
      compareMatchOrder(
        { fitness: a.fitness, createdAt: a.p.createdAt, id: a.p.id },
        { fitness: b.fitness, createdAt: b.p.createdAt, id: b.p.id }
      )
    )
    .map(({ p }) => p);
}

/** 후보 고객 전체(개수 제한 없음) — 같은 판정·같은 정렬 규칙 */
export function findMatchingCustomers(
  property: ListedProperty,
  customers: Customer[],
  manual?: ManualAmountFilter
): Customer[] {
  return customers
    .filter((c) => propertyMatchesCustomer(c, property, manual))
    .map((c) => ({ c, fitness: amountFitnessForPair(c, property) }))
    .sort((a, b) =>
      compareMatchOrder(
        { fitness: a.fitness, createdAt: a.c.createdAt, id: a.c.id },
        { fitness: b.fitness, createdAt: b.c.createdAt, id: b.c.id }
      )
    )
    .map(({ c }) => c);
}

/**
 * 내 리스트 매물 + (향후) 사이트내공유 매물 매칭.
 * - own: 내가 등록한 매물 전부(협력부동산 태그 포함)
 * - partner: 다른 계정 사이트내공유 매물
 */
export function findMatchingPropertiesGrouped(
  customer: Customer,
  myProperties: ListedProperty[],
  crossMemberProperties: ListedProperty[] = [],
  manual?: ManualAmountFilter
): {
  own: ListedProperty[];
  partner: ListedProperty[];
} {
  const own = findMatchingProperties(customer, myProperties, manual);
  if (
    !CROSS_MEMBER_PROPERTY_MATCH_ENABLED ||
    crossMemberProperties.length === 0
  ) {
    return { own, partner: [] };
  }
  const ownIds = new Set(own.map((p) => p.id));
  const partner = findMatchingProperties(
    customer,
    crossMemberProperties,
    manual
  ).filter((p) => !ownIds.has(p.id));
  return { own, partner };
}

/**
 * 내 고객 + (향후) 사이트내공유 고객 매칭.
 * - own: 내가 등록한 고객
 * - partner: 다른 계정 사이트내공유 고객
 */
export function findMatchingCustomersGrouped(
  property: ListedProperty,
  myCustomers: Customer[],
  crossMemberCustomers: Customer[] = [],
  manual?: ManualAmountFilter
): {
  own: Customer[];
  partner: Customer[];
} {
  const own = findMatchingCustomers(property, myCustomers, manual);
  if (
    !CROSS_MEMBER_PROPERTY_MATCH_ENABLED ||
    crossMemberCustomers.length === 0
  ) {
    return { own, partner: [] };
  }
  const ownIds = new Set(own.map((c) => c.id));
  const partner = findMatchingCustomers(
    property,
    crossMemberCustomers,
    manual
  ).filter((c) => !ownIds.has(c.id));
  return { own, partner };
}
