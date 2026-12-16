/**
 * 채팅 협업 카드(양쪽) — 서버가 검증해 내려준 공개 형식 값과 순수 헬퍼.
 * 클라이언트·서버 모두 import 하므로 서버 전용 모듈(node:crypto 등)은 type import 만 쓴다.
 * 비공개 고객명·상세 주소·원본 ID·메모·번호는 이 형식에 없다(카드의 업체 전화도 항상 null).
 */
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import type { OwnInquiryCard } from "@/lib/inquiryOwnCard";
import { displayRoomType } from "@/lib/constants";
import {
  conditionDetailParts, conditionDetailText, listCardBudgetText, publicCustomerConditions, publicPropertyConditions,
  type ConditionTone,
} from "@/lib/listCardPresentation";
import { formatCardAddress } from "@/lib/seoulRegions";
import { formatMoney } from "@/lib/format";
import { compactPublicRegions } from "@/lib/networkMatchClient";

export type MatchOwner = "mine" | "other";
export type MatchKind = "customer" | "property";
export type InquiryMatchSide = {
  owner: MatchOwner;
  kind: MatchKind;
  /** 공개 DTO — publicId 는 비어 있고 agency.phone 은 항상 null */
  item: PublicNetworkProperty | PublicNetworkCustomer;
  /** 상세 전용 — 주차 유 전월세 매물의 주차비 문구 하나(서버 생성). 목록 투영에는 없다. */
  parkingFeeText?: string;
};
/** null = 공개 해제·삭제·완료·권한 미확인(빈 상태로 표시). 필드 자체가 없으면(undefined) 보강 실패 */
export type InquiryMatchCards = { mine: InquiryMatchSide | null; other: InquiryMatchSide | null };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function isMatchSide(v: unknown, owner: MatchOwner): v is InquiryMatchSide {
  if (!isObj(v) || v.owner !== owner || (v.kind !== "customer" && v.kind !== "property")) return false;
  const item = v.item;
  if (!isObj(item) || !isObj(item.agency) || typeof item.agency.name !== "string") return false;
  return item.dealType === null || typeof item.dealType === "string";
}

export function isInquiryMatchCards(v: unknown): v is InquiryMatchCards {
  if (!isObj(v)) return false;
  const { mine, other } = v;
  if (mine !== null && !isMatchSide(mine, "mine")) return false;
  if (other !== null && !isMatchSide(other, "other")) return false;
  // 고객↔매물 한 쌍 — 같은 종류 두 장은 있을 수 없다
  return !(mine && other && (mine as InquiryMatchSide).kind === (other as InquiryMatchSide).kind);
}

export const matchLabel = (side: Pick<InquiryMatchSide, "owner" | "kind">) =>
  `${side.owner === "mine" ? "내" : "상대"} ${side.kind === "customer" ? "고객" : "매물"}`;

/** 내 정보가 먼저 */
export function orderedMatchSides(cards: InquiryMatchCards): InquiryMatchSide[] {
  return [cards.mine, cards.other].filter((s): s is InquiryMatchSide => !!s);
}

const asProperty = (s: InquiryMatchSide) => (s.kind === "property" ? (s.item as PublicNetworkProperty) : null);
const asCustomer = (s: InquiryMatchSide) => (s.kind === "customer" ? (s.item as PublicNetworkCustomer) : null);

export function matchAmountText(side: InquiryMatchSide): string {
  const p = asProperty(side);
  const c = asCustomer(side);
  return (
    listCardBudgetText({
      dealType: side.item.dealType ?? "",
      deposit: p?.deposit ?? c?.deposit.from ?? undefined,
      depositTo: c?.deposit.to ?? undefined,
      monthlyRent: p?.monthlyRent ?? c?.monthlyRent.from ?? undefined,
      monthlyRentTo: c?.monthlyRent.to ?? undefined,
    }) || "금액 미입력"
  );
}

export function matchRegionText(side: InquiryMatchSide): string {
  const p = asProperty(side);
  const c = asCustomer(side);
  return p?.region ? formatCardAddress(p.region) : c ? compactPublicRegions(c.preferredRegions) : "";
}

export function matchTypeText(side: InquiryMatchSide): string {
  const t = displayRoomType(side.item.roomType ?? undefined, side.item.buildingKind ?? undefined);
  return t === "-" ? "" : t;
}

export function matchFacts(side: InquiryMatchSide): string[] {
  const p = asProperty(side);
  const it = side.item;
  return [
    it.areaBand ? (side.kind === "customer" ? `희망 ${it.areaBand}` : it.areaBand) : "",
    it.roomCount ? `방 ${it.roomCount}` : "",
    it.bathroomCount ? `화 ${it.bathroomCount}` : "",
    p && p.maintenanceFee != null ? `관리비 ${formatMoney(p.maintenanceFee)}` : "",
  ].filter(Boolean);
}

/** label=카드에 보이는 항목명, text=상세 문구(상태 포함), visible/hidden=상세에서 보이는 글자와 sr-only 상태, detail=true 면 실제 옵션명처럼 상세에서만 보인다 */
export type MatchTag = { label: string; text: string; tone: ConditionTone; visible: string; hidden: string; detail?: boolean };

/** 내/상대 카드 공통 — 대출·보증보험·주차·엘베(+옵션)를 목록 카드와 같은 기준·색으로 만든다. 옵션은 상세에서 실제 옵션명까지 이어진다. */
export function matchTags(side: InquiryMatchSide): MatchTag[] {
  const p = asProperty(side);
  const c = asCustomer(side);
  const rows = p ? publicPropertyConditions(p) : c ? publicCustomerConditions(c) : [[], []];
  const out: MatchTag[] = rows.flat().filter((chip) => chip.label !== "옵션").map((chip) => ({ label: chip.label, text: conditionDetailText(chip), tone: chip.tone, ...conditionDetailParts(chip) }));
  if (p) for (const o of p.options) out.push({ label: "옵션", text: o, tone: "yes", visible: o, hidden: "", detail: true });
  return out;
}

// ---------------------------------------------------------------------------
// 채팅 상세 — 리스트 상세와 같은 순서의 값 행, 내 기록 사용 조건, 접힘/요약 복원
// ---------------------------------------------------------------------------

export type MatchRow = { label: string; value: string };

/** 매물: 금액→관리비→방→입주 / 고객: 보증금(전세)→선호지역→방→입주. 위치·주소·이름은 상단 블록이 맡는다. */
export function matchDetailRows(side: InquiryMatchSide): MatchRow[] {
  const p = asProperty(side);
  const c = asCustomer(side);
  const it = side.item;
  const rooms = [it.roomCount ? `방 ${it.roomCount}개` : "", it.bathroomCount ? `화장실 ${it.bathroomCount}개` : ""].filter(Boolean).join(" · ");
  const rows: MatchRow[] = [{ label: c && it.dealType === "전세" ? "보증금" : "금액", value: matchAmountText(side) }];
  if (p && p.maintenanceFee !== null) {
    rows.push({
      label: "관리비",
      value: [p.maintenanceFee ? formatMoney(p.maintenanceFee) : "없음", p.maintenanceIncludes.length ? `(${p.maintenanceIncludes.join(", ")} 포함)` : ""].filter(Boolean).join(" "),
    });
  }
  if (p && p.parking === "유" && p.dealType !== "매매" && typeof side.parkingFeeText === "string" && side.parkingFeeText) {
    rows.push({ label: "주차비", value: side.parkingFeeText });
  }
  if (c) rows.push({ label: "선호지역", value: matchRegionText(side) });
  rows.push({ label: "방 · 화장실", value: rooms });
  rows.push({ label: c ? "입주희망" : "입주 가능", value: it.moveInLabel ?? "" });
  return rows.filter((r) => r.value);
}

/** 내 기록 상세(고객명·주소)는 최신 카드의 mine 과 같은 종류일 때만 쓴다 — 다른 종류·mine 없음이면 쓰지 않는다. */
export function usableOwnRecord(cards: InquiryMatchCards | null | undefined, own: OwnInquiryCard | null | undefined): OwnInquiryCard | null {
  return own && cards?.mine?.owner === "mine" && cards.mine.kind === own.kind ? own : null;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const FOLD_PREFIX = "direction.chatMatchFold.v1";
const foldKey = (userId: string, threadId: string) => `${FOLD_PREFIX}:${userId}:${threadId}`;

/** 접힘 여부만 저장한다(기본 펼침). 저장소 오류는 기본값으로 처리. */
export function readMatchFold(storage: StorageLike | null | undefined, userId: string | null, threadId: string): boolean {
  if (!storage || !userId || !threadId) return false;
  try { return storage.getItem(foldKey(userId, threadId)) === "1"; } catch { return false; }
}
export function writeMatchFold(storage: StorageLike | null | undefined, userId: string | null, threadId: string, collapsed: boolean): void {
  if (!storage || !userId || !threadId) return;
  try {
    if (collapsed) storage.setItem(foldKey(userId, threadId), "1");
    else storage.removeItem(foldKey(userId, threadId));
  } catch { /* 저장 불가 환경은 무시 */ }
}

/** 첫 응답 대기 중에만 비활성으로 보여 주는 요약 한 줄 — 공개 거래종류·금액·지역만. 이름·주소·상세 없음. */
export type MatchSummaryLine = { owner: MatchOwner; label: string; dealType: string; amount: string; region: string };

export function matchSummary(cards: InquiryMatchCards | undefined): MatchSummaryLine[] | null {
  if (!cards) return null;
  const lines = orderedMatchSides(cards).map((s) => ({ owner: s.owner, label: matchLabel(s), dealType: s.item.dealType ?? "", amount: matchAmountText(s), region: matchRegionText(s) }));
  return lines.length ? lines : null;
}

// ---------------------------------------------------------------------------
// 목록용 — 내→상대 두 줄, 검색 대상 문자열
// ---------------------------------------------------------------------------

type ThreadLike = {
  role?: "initiator" | "recipient";
  initiatorKind?: MatchKind;
  ownRecord?: OwnInquiryCard | null;
  matchCards?: InquiryMatchCards;
};

export type ChatLine = {
  owner: MatchOwner;
  label: string;
  dealType: string;
  amount: string;
  /** ok=표시 가능, gone=공개 해제·권한 없음(복원하지 않음), pending=보강 실패/확인 전 */
  state: "ok" | "gone" | "pending";
};

function myKind(t: ThreadLike): MatchKind {
  if (t.ownRecord) return t.ownRecord.kind;
  if (t.matchCards?.mine) return t.matchCards.mine.kind;
  const init: MatchKind = t.initiatorKind ?? "customer";
  return t.role === "recipient" ? (init === "customer" ? "property" : "customer") : init;
}

export function threadMatchLines(t: ThreadLike): ChatLine[] {
  const mk = myKind(t);
  const ok = (side: InquiryMatchSide): ChatLine => ({
    owner: side.owner, label: matchLabel(side), dealType: side.item.dealType ?? "", amount: matchAmountText(side), state: "ok",
  });
  const mine: ChatLine = t.matchCards?.mine
    ? ok(t.matchCards.mine)
    : t.ownRecord
      ? { owner: "mine", label: matchLabel({ owner: "mine", kind: t.ownRecord.kind }), dealType: t.ownRecord.dealType, amount: t.ownRecord.amount || "금액 미입력", state: "ok" }
      : { owner: "mine", label: matchLabel({ owner: "mine", kind: mk }), dealType: "", amount: "", state: t.matchCards ? "gone" : "pending" };
  const other: ChatLine = t.matchCards?.other
    ? ok(t.matchCards.other)
    : { owner: "other", label: matchLabel({ owner: "other", kind: mk === "customer" ? "property" : "customer" }), dealType: "", amount: "", state: t.matchCards ? "gone" : "pending" };
  return [mine, other];
}

/** 공백·쉼표·가운뎃점 제거, 소문자, 한글 NFC — 조합 중간 상태가 아닌 완성 문자열 비교용 */
export function compactSearch(s: string): string {
  return s.normalize("NFC").replace(/[\s,·/|]+/g, "").toLowerCase();
}

/** 검색 대상 — 내 정보(소유 확인된 값)와 상대의 공개 요약만. 상대 비공개 값은 애초에 응답에 없다. */
export function threadSearchText(t: ThreadLike & { counterpartName: string }): string {
  const parts: string[] = [t.counterpartName];
  const own = t.ownRecord;
  if (own) parts.push(own.primary, own.secondary, own.typeText, own.dealType, own.amount, matchLabel({ owner: "mine", kind: own.kind }));
  for (const side of t.matchCards ? orderedMatchSides(t.matchCards) : []) {
    const p = asProperty(side);
    const c = asCustomer(side);
    parts.push(matchLabel(side), side.item.dealType ?? "", matchTypeText(side), matchRegionText(side), matchAmountText(side), side.item.areaBand ?? "");
    if (p?.region) parts.push(p.region);
    if (c) parts.push(...c.preferredRegions);
  }
  return compactSearch(parts.join(" "));
}

export function filterThreadsBySearch<T extends ThreadLike & { counterpartName: string }>(threads: T[], query: string): T[] {
  const q = compactSearch(query);
  if (!q) return threads;
  return threads.filter((t) => threadSearchText(t).includes(q));
}

// ---------------------------------------------------------------------------
// 경량 delta 전용 — 카드를 다시 조회하지 않는 응답에서만 이전 값을 잇는다.
// 최신 전체 응답(목록·최신 메시지)은 보강 실패여도 이전 상대 카드로 채우지 않는다.
// ---------------------------------------------------------------------------

type Enriched = { threadId: string; ownRecord?: OwnInquiryCard | null; matchCards?: InquiryMatchCards };

export function keepEnrichment<T extends Enriched>(prev: T | null | undefined, next: T): T {
  if (!prev || prev.threadId !== next.threadId || next.matchCards !== undefined) return next;
  if (prev.matchCards === undefined && prev.ownRecord === undefined) return next;
  return { ...next, ownRecord: next.ownRecord ?? prev.ownRecord, matchCards: prev.matchCards };
}
