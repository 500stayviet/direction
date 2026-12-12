import type { ListedProperty } from "@/lib/types";

/** 확정 매물 리스트 시안 전용. 상세/매칭 카드에는 적용하지 않는다. */
export function propertyListFacts(p: ListedProperty): string[] {
  const out: string[] = [];
  const land = p.roomType === "토지";
  if (land && p.landCategory?.trim()) out.push(`지목 ${p.landCategory.trim()}`);
  const area = land ? p.landArea : p.usableArea ?? p.buildingArea ?? p.landArea;
  if (area != null) out.push(`${area}평`);
  if (!land) {
    if (p.roomCount != null && p.roomCount > 0) out.push(`방 ${p.roomCount}`);
    if (p.bathroomCount != null && p.bathroomCount > 0) out.push(`화장실 ${p.bathroomCount}`);
  }
  return out;
}

function compactMoney(amount?: number | null): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) return "";
  const n = Math.round(amount);
  const eok = Math.floor(n / 10000), man = n % 10000;
  const comma = (v: number) => v.toLocaleString("en-US");
  return eok ? `${comma(eok)}억${man ? ` ${comma(man)}만` : ""}` : `${comma(n)}만`;
}

export function propertyListAmount(p: Pick<ListedProperty, "dealType" | "deposit" | "monthlyRent">): string {
  const deposit = compactMoney(p.deposit);
  if (p.dealType !== "월세") return deposit;
  const rent = compactMoney(p.monthlyRent);
  if (deposit && rent) return `${deposit} / ${rent}`;
  if (deposit) return `${deposit} / 월세 미입력`;
  if (rent) return `보증금 미입력 / ${rent}`;
  return "";
}

export function propertyListRegisteredDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${month}.${day} 등록`;
}
