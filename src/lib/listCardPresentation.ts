import { needsMaintenanceFee, skipsResidentialExtras } from "@/lib/constants";
import { customerParkingMatters } from "@/lib/customerParking";
import { customerLoanValue, customerNeedValue, formatMoney, getCustomerBudgetListParts, insuranceDepositOf, propertyInsuranceValue, needsJeonseInsurance, needsLoanFlag, propertyAvailValue } from "@/lib/format";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import type { Customer, ListedProperty } from "@/lib/types";

/** yes=필요·가능(초록) · any=고객 무관(연파랑) · no=매물 불가(연빨강) · neutral=미입력/완료(회색) */
export type ConditionTone = "yes" | "any" | "no" | "neutral";
export type ListCondition = { label: string; value: string; tone: ConditionTone };
export type ListConditionRows = [ListCondition[], ListCondition[]];

function condition(label: string, value: boolean | undefined, kind: "customer" | "property", words?: [string,string]): ListCondition {
  const labels = words ?? (kind === "customer" ? ["필요", "무관"] : ["가능", "불가"]);
  return { label, value: value === undefined ? "미입력" : value ? labels[0] : labels[1], tone: value === undefined ? "neutral" : value ? "yes" : kind === "customer" ? "any" : "no" };
}

/** 상세·미리보기 문구 — 카드는 항목명만 보이지만 상세는 상태를 덧붙인다(엘베 유/무는 있음/없음). */
export function conditionDetailText(c: ListCondition): string {
  if (c.label === "엘베" && c.value === "유") return "엘베 있음";
  if (c.label === "엘베" && c.value === "무") return "엘베 없음";
  if (c.label === "옵션") return "옵션 있음";
  return `${c.label} ${c.value}`;
}

/** 상세 표기 분리 — 긍정(초록)은 항목명만 보이고 상태는 sr-only, 무관·불가·엘베 없음·미입력은 그대로 보인다. */
export function conditionDetailParts(c: ListCondition): { visible: string; hidden: string } {
  const text = conditionDetailText(c);
  if (c.tone !== "yes" || c.label === "옵션") return { visible: text, hidden: "" };
  return { visible: c.label, hidden: text.slice(c.label.length).trim() };
}

const triple = (v: "유" | "무" | null | undefined): boolean | undefined => (v === "유" ? true : v === "무" ? false : undefined);

/** 공개 매물 DTO 의 대출·보증보험·주차·엘베·옵션. 필드가 없는 예전 캐시(undefined)의 대출·보증보험은 숨긴다. */
export function publicPropertyConditions(p: PublicNetworkProperty): ListConditionRows {
  const top: ListCondition[] = [], bottom: ListCondition[] = [];
  const land = p.roomType === "토지", building = p.roomType === "건물";
  const loan = triple(p.loan);
  if (p.loan !== undefined && (needsLoanFlag(p.roomType) || (p.roomType === "상가" && loan !== undefined))) top.push(condition("대출", loan, "property"));
  if (p.insurance !== undefined && needsJeonseInsurance(p.dealType, p.roomType, p.deposit)) top.push(condition("보증보험", triple(p.insurance), "property"));
  if (!land && !building && p.dealType !== "매매") bottom.push(condition("주차", triple(p.parking), "property"));
  if (!land) bottom.push(condition("엘베", p.elevator ?? undefined, "property", ["유", "무"]));
  if (!land && !building && !skipsResidentialExtras(p.roomType) && p.options.length > 0) bottom.push(condition("옵션", true, "property", ["유", "무"]));
  return conditionRows(p.dealType, top, bottom);
}

/** 공개 고객 DTO — 매물과 같은 적용 기준. 고객은 필요(초록)·무관(연파랑)·미입력(회색). */
export function publicCustomerConditions(c: PublicNetworkCustomer): ListConditionRows {
  const top: ListCondition[] = [], bottom: ListCondition[] = [];
  if (c.wantsLoan !== undefined && needsLoanFlag(c.roomType)) top.push(condition("대출", triple(c.wantsLoan), "customer"));
  const deposit = insuranceDepositOf(c.deposit.from, c.deposit.to);
  if (c.wantsInsurance !== undefined && needsJeonseInsurance(c.dealType, c.roomType, deposit)) top.push(condition("보증보험", triple(c.wantsInsurance), "customer"));
  if (customerParkingMatters(c)) bottom.push(condition("주차", triple(c.wantsParking), "customer"));
  if (c.roomType !== "토지") bottom.push(condition("엘베", triple(c.wantsElevator), "customer"));
  return conditionRows(c.dealType, top, bottom);
}
const yesNo = (v?: string | null): boolean | undefined => v === "유" ? true : v === "무" ? false : undefined;
/** 구형 호환값(가능·불가·true·false 등)까지 format.ts 기준으로 정규화 */
const availBool = (v?: unknown): boolean | undefined => yesNo(propertyAvailValue(v));
const commaMoney = (v: number) => formatMoney(v).replace(/\d+(?=만|억)/g, (n) => Number(n).toLocaleString("en-US"));

/** 매매는 보증보험·주차가 빠져 있으므로 남은 조건을 한 줄로 당긴다.
 * 전·월세는 비교하기 쉬운 기존 금융/시설 2줄 구조를 유지한다. */
function conditionRows(dealType: string | undefined | null, top: ListCondition[], bottom: ListCondition[]): ListConditionRows {
  return dealType === "매매" ? [[...top, ...bottom], []] : [top, bottom];
}

export function customerListConditions(c: Customer): ListConditionRows {
  const top: ListCondition[] = [], bottom: ListCondition[] = [];
  const loan = yesNo(customerLoanValue(c));
  if (needsLoanFlag(c.roomType)) top.push(condition("대출", loan, "customer"));
  if (needsJeonseInsurance(c.dealType, c.roomType, insuranceDepositOf(c.deposit, c.depositTo))) top.push(condition("보증보험", yesNo(customerNeedValue(c.insuranceNeeded)), "customer"));
  if (customerParkingMatters(c)) bottom.push(condition("주차", yesNo(customerNeedValue(c.parkingType)), "customer"));
  if (c.roomType !== "토지") bottom.push(condition("엘베", yesNo(customerNeedValue(c.elevatorNeeded)), "customer"));
  return conditionRows(c.dealType, top, bottom);
}

export function propertyListConditions(p: ListedProperty): ListConditionRows {
  const top: ListCondition[] = [], bottom: ListCondition[] = [];
  const land = p.roomType === "토지", building = p.roomType === "건물";
  if (needsLoanFlag(p.roomType) || (p.roomType === "상가" && propertyAvailValue(p.loanAvailable) !== null)) top.push(condition("대출", availBool(p.loanAvailable), "property"));
  if (needsJeonseInsurance(p.dealType, p.roomType, p.deposit)) {
    top.push(condition("보증보험", yesNo(propertyInsuranceValue(p.insuranceType)), "property"));
  }
  if (!land && !building && p.dealType !== "매매") bottom.push(condition("주차", availBool(p.parkingType), "property"));
  if (!land) bottom.push(condition("엘베", availBool(p.elevator), "property", ["유","무"]));
  if (!land && !building && !skipsResidentialExtras(p.roomType) && Array.isArray(p.options) && p.options.length > 0) bottom.push(condition("옵션", true, "property", ["유","무"]));
  return conditionRows(p.dealType, top, bottom);
}

export function customerListBasicFacts(c: Customer): string[] {
  const out: string[] = [];
  if (c.usableArea != null && c.usableArea > 0) out.push(`희망 ${c.usableArea}평`);
  if (c.roomType === "토지" && c.landCategory?.trim()) out.push(`지목 ${c.landCategory.trim()}`);
  // 월세 원룸은 방·화장실 수가 없어도 실제 희망 유형을 한 줄로 표기한다.
  if (c.dealType === "월세" && c.roomType === "원룸") {
    out.push("원룸");
    return out;
  }
  const rooms = c.roomType === "투룸" ? 2 : c.roomCount;
  if (rooms != null && rooms > 0) out.push(`방 ${rooms}`);
  if (c.bathroomCount != null && c.bathroomCount > 0) out.push(`화 ${c.bathroomCount}`);
  return out;
}

export function propertyListBasicFacts(p: ListedProperty): string[] {
  const out: string[] = [];
  if (p.roomType === "토지") {
    if (p.landCategory?.trim()) out.push(`지목 ${p.landCategory.trim()}`);
    if (p.landUse?.trim()) out.push(`용도 ${p.landUse.trim()}`);
  }
  const area = p.roomType === "토지" ? p.landArea : p.usableArea ?? p.buildingArea ?? p.landArea;
  if (area != null && area > 0) out.push(`${area}평`);
  const rooms = p.roomType === "투룸" ? 2 : p.roomCount;
  if (rooms != null && rooms > 0) out.push(`방 ${rooms}`);
  if (p.bathroomCount != null && p.bathroomCount > 0) out.push(`화 ${p.bathroomCount}`);
  if (needsMaintenanceFee(p.dealType, p.roomType) && p.maintenanceFee != null) out.push(`관리비 ${commaMoney(p.maintenanceFee)}`);
  return out;
}

export const displayListAmount = (v: string) => (v === "0" ? "0만" : v).replace(/\d+(?=만|억)/g, (n) => Number(n).toLocaleString("en-US")).replace(/억(?=\d)/g, "억 ").replace(/(\d[\d,]*)만~(\d[\d,]*)만/g, "$1~$2만");

/** 시안의 간결한 금액. 기존 고객 범위/legacy 규칙을 이용하고 빠진 월세 금액은 오인하지 않게 표시. */
export function listCardBudgetText(p: Parameters<typeof getCustomerBudgetListParts>[0]): string {
  const parts = getCustomerBudgetListParts(p);
  if (p.dealType === "월세" && parts.length === 1 && parts[0].label) return `${parts[0].label === "월" ? "월세" : parts[0].label} ${displayListAmount(parts[0].value)}`;
  return parts.map((part) => displayListAmount(part.value)).join(" / ");
}
