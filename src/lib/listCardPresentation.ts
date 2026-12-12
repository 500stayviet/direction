import { needsMaintenanceFee, skipsResidentialExtras } from "@/lib/constants";
import { customerParkingMatters } from "@/lib/customerParking";
import { formatMoney, getCustomerBudgetListParts, insuranceDepositOf, isInsuranceJoined, needsJeonseInsurance, needsLoanFlag } from "@/lib/format";
import type { Customer, ListedProperty } from "@/lib/types";

export type ListCondition = { label: string; value: string; tone: "yes" | "no" | "neutral" };
export type ListConditionRows = [ListCondition[], ListCondition[]];

function condition(label: string, value: boolean | undefined, kind: "customer" | "property", words?: [string,string]): ListCondition {
  const labels = words ?? (kind === "customer" ? ["필요", "무관"] : ["가능", "불가"]);
  return { label, value: value === undefined ? "미입력" : value ? labels[0] : labels[1], tone: value === undefined ? "neutral" : value ? "yes" : kind === "customer" ? "neutral" : "no" };
}
const yesNo = (v?: string | null): boolean | undefined => v === "유" ? true : v === "무" ? false : undefined;
const commaMoney = (v: number) => formatMoney(v).replace(/\d+(?=만|억)/g, (n) => Number(n).toLocaleString("en-US"));

/** 매매는 보증보험·주차가 빠져 있으므로 남은 조건을 한 줄로 당긴다.
 * 전·월세는 비교하기 쉬운 기존 금융/시설 2줄 구조를 유지한다. */
function conditionRows(dealType: string | undefined | null, top: ListCondition[], bottom: ListCondition[]): ListConditionRows {
  return dealType === "매매" ? [[...top, ...bottom], []] : [top, bottom];
}

export function customerListConditions(c: Customer): ListConditionRows {
  const top: ListCondition[] = [], bottom: ListCondition[] = [];
  const loan = c.loanNeeded === "유" || c.loanNeeded === "무" ? yesNo(c.loanNeeded) : c.loanType?.trim() ? c.loanType.trim() !== "해당없음" : undefined;
  if (needsLoanFlag(c.roomType)) top.push(condition("대출", loan, "customer"));
  if (needsJeonseInsurance(c.dealType, c.roomType, insuranceDepositOf(c.deposit, c.depositTo))) top.push(condition("보증보험", yesNo(c.insuranceNeeded), "customer"));
  if (customerParkingMatters(c)) bottom.push(condition("주차", yesNo(c.parkingType), "customer"));
  if (c.roomType !== "토지") bottom.push(condition("엘베", yesNo(c.elevatorNeeded), "customer"));
  return conditionRows(c.dealType, top, bottom);
}

export function propertyListConditions(p: ListedProperty): ListConditionRows {
  const top: ListCondition[] = [], bottom: ListCondition[] = [];
  const land = p.roomType === "토지", building = p.roomType === "건물";
  if (needsLoanFlag(p.roomType) || (p.roomType === "상가" && p.loanAvailable)) top.push(condition("대출", yesNo(p.loanAvailable), "property"));
  if (needsJeonseInsurance(p.dealType, p.roomType, p.deposit)) {
    const v = p.insuranceType?.trim();
    top.push(condition("보증보험", v && v !== "미입력" ? isInsuranceJoined(v) : undefined, "property"));
  }
  if (!land && !building && p.dealType !== "매매") bottom.push(condition("주차", yesNo(p.parkingType), "property"));
  if (!land) bottom.push(condition("엘베", typeof p.elevator === "boolean" ? p.elevator : undefined, "property", ["유","무"]));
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

/** 시안의 간결한 금액. 기존 고객 범위/legacy 규칙을 이용하고 빠진 월세 금액은 오인하지 않게 표시. */
export function listCardBudgetText(p: Parameters<typeof getCustomerBudgetListParts>[0]): string {
  const parts = getCustomerBudgetListParts(p);
  const display = (v: string) => (v === "0" ? "0만" : v).replace(/\d+(?=만|억)/g, (n) => Number(n).toLocaleString("en-US")).replace(/억(?=\d)/g, "억 ").replace(/(\d[\d,]*)만~(\d[\d,]*)만/g, "$1~$2만");
  if (p.dealType === "월세" && parts.length === 1 && parts[0].label) return `${parts[0].label === "월" ? "월세" : parts[0].label} ${display(parts[0].value)}`;
  return parts.map((part) => display(part.value)).join(" / ");
}
