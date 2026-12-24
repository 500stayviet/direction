/**
 * 매물 찾기(대상을 말하지 않았을 때). 현장에서는 매물을 "성내동 원룸 월세 50 5층"처럼 동·유형·거래종류·금액·층으로 기억한다.
 * 내 매물(공유·계약완료 제외)에서 이 조건에 모두 맞는 것을 찾고, 여럿이면 조건을 붙인 버튼으로 고르게 한다.
 */
import { conditionsOf } from "@/lib/aiAssistantCustomerPick";
import { floorLabel, floorOfProperty, parseFloorWord } from "@/lib/propertyFloor";
import { isPrivateItem } from "@/lib/aiAssistantSearch";
import { formatDepositRent } from "@/lib/format";
import { findAllDongsInText, parseSeoulAddress } from "@/lib/seoulRegions";
import type { ListedProperty } from "@/lib/types";

/** 매물 한 건을 사람이 알아보는 말로("성내동 123-4 · 502호(5층) · 월세 1000만원 / 월 50만원 · 원룸"). 버튼 글자로도 쓰며 다시 읽어도 같은 매물이 나온다 */
export function describeProperty(p: ListedProperty): string {
  const a = parseSeoulAddress(p.address ?? "");
  const base = a.dong ? `${a.gu ? `${a.gu} ` : ""}${a.dong} ${a.detail}`.trim() : (p.address ?? "").replace(/^서울\s*/, "");
  const floor = floorLabel(floorOfProperty(p));
  const room = (p.roomNo ?? "").trim();
  const roomText = room ? `${room}${floor ? `(${floor})` : ""}` : "";
  const money = formatDepositRent(p.dealType ?? "", p.deposit, p.monthlyRent).replace(/^(?:보증금|매매가)\s*/, "").replace(/\s*·\s*/g, " / ");
  const deal = p.dealType ? [p.dealType, money].filter(Boolean).join(" ") : "";
  return [[base, roomText].filter(Boolean).join(" "), deal, p.roomType ?? ""].map((v) => v.trim()).filter(Boolean).join(" · ");
}

export type PropertyConditions = { dong?: string; deal?: string; room?: string; amounts: number[]; floor: ReturnType<typeof parseFloorWord>; ho?: string; jibun?: string; building?: string };

export function propertyConditionsOf(text: string): PropertyConditions {
  let t = text.replace(/[·]/g, " ").replace(/\s+/g, " ").trim();
  const floor = parseFloorWord(t);
  const ho = t.match(/(?:^|[\s(])(\d{1,4})\s*호(?![가-힣])/)?.[1];
  // 층·호 말은 금액으로 읽히지 않게 지운다("(5층)", "502호")
  t = t.replace(/\(?\s*(?:지하\s*)?\d{1,2}\s*층\s*\)?/g, " ").replace(/\d{1,4}\s*호(?![가-힣])/g, " ").replace(/지하/g, " ");
  let dong: string | undefined;
  let jibun: string | undefined;
  const hit = findAllDongsInText(t)[0];
  if (hit) {
    dong = hit.dong;
    const after = t.slice(hit.end).match(/^\s*(?:산\s*)?(\d+(?:-\d+)?)(?:번지)?(?![\d억만천원])/);
    if (after) {
      jibun = after[1];
      t = t.slice(0, hit.end) + " " + t.slice(hit.end).replace(after[0], " ");
    }
    t = t.replace(hit.dong, " ");
  }
  t = t.replace(/[가-힣]+구(?=\s)/g, " ");
  const c = conditionsOf(t);
  const rest = c.rest.replace(/매물|집/g, "").replace(/\s+/g, " ").trim();
  return { dong, deal: c.deal, room: c.room, amounts: c.amounts, floor, ho, jibun, building: rest.length >= 2 ? rest : undefined };
}

export const hasPropertyCondition = (c: PropertyConditions) => !!(c.dong || c.deal || c.room || c.amounts.length || c.floor || c.ho || c.jibun);

/** 말에 모두 맞는 내 매물(공유·계약완료 제외). 조건이 하나도 없으면 빈 목록 */
export function findListedByText(text: string, items: readonly ListedProperty[], myId: string | null | undefined): ListedProperty[] {
  const c = propertyConditionsOf(text);
  if (!hasPropertyCondition(c)) return [];
  return items.filter((p) => {
    if (!isPrivateItem(p, myId ?? null) || p.contractCompleted) return false;
    const a = parseSeoulAddress(p.address ?? "");
    if (c.dong && a.dong !== c.dong) return false;
    if (c.jibun && !new RegExp(`(?:^|\\s)${c.jibun.replace("-", "\\-")}(?:\\s|$)`).test(a.detail)) return false;
    if (c.deal && p.dealType !== c.deal) return false;
    if (c.room && p.roomType !== c.room) return false;
    if (c.ho && ((p.unitAddress?.ho ?? (p.roomNo ?? "").replace(/^.*?동\s*/, "").replace(/호$/, "")).replace(/^(?:지하|B)/i, "") !== c.ho)) return false;
    if (c.floor) {
      const f = floorOfProperty(p);
      if (!f || f.basement !== c.floor.basement || (c.floor.n !== 0 && f.n !== c.floor.n)) return false;
    }
    if (c.building && !`${p.buildingName ?? ""}${p.address ?? ""}`.replace(/\s+/g, "").includes(c.building.replace(/\s+/g, ""))) return false;
    return c.amounts.every((v) => p.deposit === v || p.monthlyRent === v);
  });
}
