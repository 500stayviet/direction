import { formatDepositRent } from "./format";
import { newVisitSlot } from "./visitScheduleProperties";
import type { Property } from "./types";
import type { VisitConvProp } from "./agendaConversation";

/** 대화로 받은 방문 매물을 일정의 방문 매물 칸(직접 입력 폼과 같은 형태)으로 바꾼다. */
export function visitConvToProperties(list: readonly VisitConvProp[]): Property[] {
  return list.map(p => ({
    ...newVisitSlot(),
    id: p.id,
    dealType: p.dealType,
    deposit: p.deposit ?? 0,
    monthlyRent: p.dealType === "월세" ? p.monthlyRent : undefined,
    visitPriceKnown: p.deposit !== undefined,
    roomType: p.roomType,
    address: p.address.trim(),
    notes: p.notes.trim() || undefined,
  }));
}

/** 확인 카드에 덧붙이는 방문 매물 줄. 매물이 없으면 빈 문자열. */
export function visitConvSummary(list: readonly VisitConvProp[]): string {
  return list.map((p, i) => {
    const price = p.dealType && p.deposit !== undefined ? formatDepositRent(p.dealType, p.deposit, p.monthlyRent) : "";
    const parts = [p.dealType, p.roomType, price, p.address.trim(), p.notes.trim() ? "메모: " + p.notes.trim() : ""].filter(Boolean);
    return `\n방문 매물 ${i + 1}: ${parts.join(" · ")}`;
  }).join("");
}
