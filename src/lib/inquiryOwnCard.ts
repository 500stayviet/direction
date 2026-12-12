import type { Customer, ListedProperty } from "@/lib/types";
import { displayRoomType } from "@/lib/constants";
import { propertyListBaseAddress, propertyListPlaceLine } from "@/lib/propertyRoomNo";
import { formatCardAddress } from "@/lib/seoulRegions";
import { formatPreferredLocationLabel } from "@/lib/preferredLocation";
import { listCardBudgetText } from "@/lib/listCardPresentation";

/** 소유자 확인 후에만 반환하는 카드 전용 허용 필드. 상대 기록에는 절대 사용하지 않는다. */
export type OwnInquiryCard = {
  kind: "customer" | "property";
  id: string;
  dealType: string;
  typeText: string;
  primary: string;
  secondary: string;
  amount: string;
};

export function ownInquiryCardOf(kind: OwnInquiryCard["kind"], id: string, payload: unknown): OwnInquiryCard | null {
  if (!payload || typeof payload !== "object" || !id) return null;
  const item = payload as Customer | ListedProperty;
  const dealType = typeof item.dealType === "string" ? item.dealType : "";
  const typeText = displayRoomType(item.roomType, item.buildingKind);
  const amount = listCardBudgetText({ ...item, dealType });
  if (kind === "property") {
    const p = item as ListedProperty;
    const address = typeof p.address === "string" ? p.address : "";
    return { kind, id, dealType, typeText, amount,
      primary: formatCardAddress(propertyListBaseAddress(address) || address) || "주소 미입력",
      secondary: propertyListPlaceLine(p) };
  }
  const c = item as Customer;
  return { kind, id, dealType, typeText, amount,
    primary: typeof c.name === "string" && c.name.trim() ? c.name.trim() : "고객명 미입력",
    secondary: formatPreferredLocationLabel(c, { collapseFullGu: true }) };
}

export function isOwnInquiryCard(value: unknown): value is OwnInquiryCard {
  if (!value || typeof value !== "object") return false;
  const c = value as Partial<OwnInquiryCard>;
  return (c.kind === "customer" || c.kind === "property") && typeof c.id === "string" && !!c.id &&
    [c.dealType, c.typeText, c.primary, c.secondary, c.amount].every((v) => typeof v === "string");
}

/** 허용된 채팅 복귀 경로만 사용. 외부 URL·임의 리다이렉트 금지. */
export function safeChatReturn(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\/chat\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return value;
  if (!value.startsWith("/chat/new?") || value.length > 1500 || /[\r\n#]/.test(value)) return null;
  const q = new URLSearchParams(value.slice(10));
  const kind = q.get("kind"), id = q.get("base"), target = q.get("target");
  const allowed = new Set(["kind", "base", "target", "depositMin", "depositMax", "rentMin", "rentMax"]);
  if ([...q.keys()].some((k) => !allowed.has(k) || q.getAll(k).length !== 1) || (kind !== "customer" && kind !== "property") || !id || id.length > 200 || !target || !/^nm_[cp]_[A-Za-z0-9_-]{32}$/.test(target) || !target.startsWith(kind === "customer" ? "nm_p_" : "nm_c_")) return null;
  return value;
}
export function ownInquiryDetailHref(card: OwnInquiryCard, chatPath: string): string {
  const path = `/${card.kind === "property" ? "properties" : "customers"}/${encodeURIComponent(card.id)}`;
  const safe = safeChatReturn(chatPath);
  return safe ? `${path}?chatReturn=${encodeURIComponent(safe)}` : path;
}

/** 상세에서 돌아올 때 쓰는 메모리만. 계정·인증 세대·경로별, 5분 유휴 만료. */
type ReturnState = { userId: string; epoch: number; path: string; draft: string; scrollTop: number; at: number };
let returnState: ReturnState | null = null;
export function rememberChatReturn(userId: string, epoch: number, path: string, draft: string, scrollTop: number) {
  returnState = { userId, epoch, path, draft, scrollTop, at: Date.now() };
}
export function takeChatReturn(userId: string | null, epoch: number, path: string): ReturnState | null {
  const s = returnState;
  if (!s) return null;
  if (s.userId !== userId || s.epoch !== epoch || Date.now() - s.at > 5 * 60_000) { returnState = null; return null; }
  if (s.path !== path) return null;
  returnState = null;
  return s;
}
export function clearChatReturn() { returnState = null; }
