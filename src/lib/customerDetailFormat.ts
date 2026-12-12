import { formatMoney, getCustomerBudgetLinesCompact, getPropertyMoveInLabel } from "@/lib/format";
import type { ListedProperty } from "@/lib/types";
import type { PublicNetworkProperty } from "@/lib/publicNetworkMatch";

/** 고객 상세 매칭 카드 전용 표시 포맷 — 공통 포맷터는 변경하지 않는다. 없는 값은 만들지 않는다. */

export function dealBlockColor(dealType?: string | null): string {
  switch (dealType) {
    case "월세":
      return "#2F6F9F";
    case "전세":
      return "#2D7A6E";
    case "매매":
      return "#6458A8";
    default:
      return "#64748B";
  }
}

const money = (v: number) => formatMoney(v);

/** 매물(내부/외부 공통) 금액 한 줄. 월세는 보증금/월세, 그 외는 가격. 값이 없으면 빈 문자열. */
export function detailAmountText(
  dealType: string | null | undefined,
  deposit: number | null | undefined,
  monthlyRent: number | null | undefined
): string {
  if (deposit == null) return "";
  if (dealType === "월세") {
    return `${money(deposit)} / ${monthlyRent == null ? "월세 미입력" : money(monthlyRent)}`;
  }
  return money(deposit);
}

function maintenanceText(fee: number | null | undefined): string {
  if (fee == null) return "";
  return fee === 0 ? "관리비 0" : `관리비 ${money(fee)}`;
}

/** 내부 매물 핵심 확인정보(있는 값만) */
export function propertyDetailFacts(p: ListedProperty, opts?: { includeUnit?: boolean }): string[] {
  const out: string[] = [];
  const isLand = p.roomType === "토지";
  if (isLand) {
    if (p.landCategory?.trim()) out.push(`지목 ${p.landCategory.trim()}`);
    if (p.landUse?.trim()) out.push(`용도 ${p.landUse.trim()}`);
    if (p.landArea != null) out.push(`${p.landArea}평`);
  } else {
    const area = p.usableArea ?? p.buildingArea ?? p.landArea;
    if (area != null) out.push(`${area}평`);
    if (p.roomCount != null || p.bathroomCount != null) {
      out.push(
        [
          p.roomCount != null ? `방 ${p.roomCount}` : "",
          p.bathroomCount != null ? `화장실 ${p.bathroomCount}` : "",
        ]
          .filter(Boolean)
          .join(" · ")
      );
    }
    const ua = p.unitAddress;
    if (opts?.includeUnit !== false && p.roomType === "상가" && ua?.ho?.trim()) {
      out.push(`${ua.floorKind === "basement" ? "지하 " : ""}${ua.ho.trim()}호`);
    }
  }
  const moveIn = getPropertyMoveInLabel(p);
  if (moveIn && moveIn !== "-") out.push(moveIn);
  const fee = maintenanceText(p.maintenanceFee);
  if (fee && !isLand) out.push(fee);
  if (p.roomType === "상가" && p.loanAvailable) out.push(`대출 ${p.loanAvailable}`);
  if (!isLand && p.roomType !== "건물" && p.parkingType) out.push(`주차 ${p.parkingType}`);
  if (!isLand && p.elevator != null) out.push(`엘리베이터 ${p.elevator ? "유" : "무"}`);
  return out.filter(Boolean);
}

/** 외부 공개 DTO 핵심 확인정보 — 이미 공개된 값만 */
export function networkDetailFacts(p: PublicNetworkProperty): string[] {
  const out: string[] = [];
  if (p.areaBand) out.push(p.areaBand);
  if (p.roomCount != null || p.bathroomCount != null) {
    out.push(
      [
        p.roomCount != null ? `방 ${p.roomCount}` : "",
        p.bathroomCount != null ? `화장실 ${p.bathroomCount}` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    );
  }
  if (p.moveInLabel) out.push(p.moveInLabel);
  const fee = maintenanceText(p.maintenanceFee);
  if (fee) out.push(fee);
  if (p.parking) out.push(`주차 ${p.parking}`);
  if (p.elevator != null) out.push(`엘리베이터 ${p.elevator ? "유" : "무"}`);
  return out.filter(Boolean);
}

/**
 * 고객 상세 조건 카드의 큰 금액 — 시안 1처럼 라벨 없이 값만(예: `1억 / 25만`).
 * 거래종류는 같은 카드의 칩이 알려 주며, 값·단위·범위·미입력은 getCustomerBudgetLinesCompact 결과 그대로 쓴다.
 */
export function detailBudgetText(customer: Parameters<typeof getCustomerBudgetLinesCompact>[0]): string {
  const lines = getCustomerBudgetLinesCompact(customer);
  if (lines.length === 0) return "-";
  return lines
    .map((l) => l.replace(/^(매매가|보증금|월세|월)\s+/, ""))
    .join(" / ");
}

export type DetailBudgetGroup = { label: string; value: string };

/**
 * 고객 상세 금액 박스용 라벨/값 그룹 — getCustomerBudgetLinesCompact의 각 행을 그대로 쓰고
 * 접두 라벨만 분리한다(월세 → [보증금, 월세], 전세/매매 → 한 그룹). 값·단위·범위·명시적 0은 보존한다.
 * 월세 금액이 실제로 입력되지 않았으면(기본 0 생성 방지) 월세 그룹은 만들지 않고, 보증금도 없으면 원문/“-” 한 값.
 */
export function detailBudgetGroups(
  customer: Parameters<typeof getCustomerBudgetLinesCompact>[0]
): DetailBudgetGroup[] {
  const lines = getCustomerBudgetLinesCompact(customer);
  if (lines.length === 0) return [{ label: "", value: "-" }];
  const groups = lines.map((l) => {
    const m = l.match(/^(매매가|보증금|월세|월)\s+(.*)$/);
    if (!m) return { label: "", value: l };
    return { label: m[1] === "월" ? "월세" : m[1], value: m[2] };
  });
  if (typeof customer.deposit === "number" && customer.dealType === "월세" && customer.monthlyRent == null) {
    return groups.filter((g) => g.label !== "월세");
  }
  return groups;
}
