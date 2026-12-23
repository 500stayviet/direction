/**
 * 비서의 채팅(문의) 읽기·보내기와 알림 읽기. 규칙으로만 읽는다(AI 0회).
 * - 읽기: 목록 응답(상대 이름·마지막 메시지·안 읽은 수)만 쓰고 읽음 처리는 하지 않는다. 전화번호는 말하지 않는다.
 * - 보내기: 이미 있는 대화방에만 보낸다. 받는 사람과 글을 확인 카드로 한 번 더 보여 주고(글은 소리로도 다시 읽는다),
 *   "보내기"라고 말하거나 버튼을 눌렀을 때만 보낸다. 새 채팅은 매물 상세의 문의하기에서만 시작한다.
 * - 알림 읽기: 앱의 알림 상태(배너·배지)에서 개수만 말한다. 읽음·확인 처리는 하지 않는다.
 */
import { maskPhones } from "./aiAssistantAi";
import { INQUIRY_MESSAGE_MAX, type InquiryThread } from "./inquiryClient";
import { totalUnseenFromState, unseenMatchSummaryFromState } from "./alertCounts";
import type { AlertState } from "./teamAlerts";

const READ_LIMIT = 5;
const READ_BODY_MAX = 80;

/** 소리·화면에 쓸 글: 전화번호를 가리고 길면 줄인다 */
export function safeChatText(text: string, max = READ_BODY_MAX): string {
  const t = maskPhones(text).replace(/\[전화번호\]/g, "전화번호").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

export const threadName = (t: Pick<InquiryThread, "counterpartName">): string => t.counterpartName?.trim() || "상대 업체";

/** 채팅 읽기 문장. 안 읽은 대화를 먼저(최근 순) 말하고, 없으면 대화 수만 말한다 */
export function chatReadText(threads: readonly InquiryThread[]): { text: string; spoken: string } {
  const open = threads.filter((t) => !t.closed);
  const unread = [...threads].filter((t) => (t.unreadCount ?? 0) > 0).sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  if (threads.length === 0) return { text: "아직 채팅이 없어요.", spoken: "아직 채팅이 없어요." };
  if (unread.length === 0) {
    const text = `새 문의는 없어요. 진행 중인 대화는 ${open.length}건이에요.`;
    return { text, spoken: text };
  }
  const total = unread.reduce((n, t) => n + (t.unreadCount ?? 0), 0);
  const shown = unread.slice(0, READ_LIMIT).map((t) => {
    const last = t.lastMessage && !t.lastMessage.mine ? safeChatText(t.lastMessage.body) : "";
    return `${threadName(t)}${last ? `: ${last}` : ""}`;
  });
  const more = unread.length > READ_LIMIT ? ` 외 ${unread.length - READ_LIMIT}곳은 채팅 화면에서 확인해 주세요.` : "";
  const text = `읽지 않은 메시지가 ${total}건 있어요. ${shown.join(" / ")}${more}`;
  return { text, spoken: text };
}

/** 알림 읽기 문장. 앱의 알림 상태와 읽지 않은 문의 수에서 개수만 말한다(읽음 처리 없음). chatUnread 가 null 이면 문의는 확인하지 못한 것 */
export function alertReadText(state: AlertState, chatUnread: number | null): string {
  const m = unseenMatchSummaryFromState(state);
  const total = totalUnseenFromState(state) + (chatUnread ?? 0);
  const parts = [
    m.matchOwn ? `내 고객·매물 매칭 ${m.matchOwn}건` : "",
    m.matchPartner ? `협업업체 새 매칭 ${m.matchPartner}건` : "",
    m.share ? `공유 ${m.share}건` : "",
    chatUnread ? `읽지 않은 문의 ${chatUnread}건` : "",
  ].filter(Boolean);
  const unknown = chatUnread === null ? " 문의 알림은 확인하지 못했어요." : "";
  if (total === 0) return `새 알림이 없어요.${unknown}`;
  return `확인하지 않은 알림이 ${total}건 있어요. ${parts.join(", ")}.${unknown} 자세한 내용은 해당 화면에서 확인해 주세요.`;
}

export type ChatSendRequest = { recipient: string; body: string };

const QUOTED = /["“”'‘’「『]([^"“”'‘’」』]{1,1000})["“”'‘’」』]/;
const TAIL_SAY = /\s*(?:라고|이라고|라구|이라구|하고)?\s*(?:보내\s*줘|보내줘|보내\s*주세요|보내|전송\s*해\s*줘|전송해줘|전송|전해\s*줘|전해줘|답장\s*해\s*줘|답장해줘|답장|답변\s*해\s*줘|답변해줘|써\s*줘|써줘|말해\s*줘|말해줘)[.!?\s]*$/;
/** 받는 사람 + 조사. "에"는 업체 이름 끝말(부동산·중개사·사무소·업체·님)이 앞에 있을 때만 받는 사람으로 본다 */
const TO_WORD = /^(.+?)\s*(?:에게|한테|께)\s*(.*)$|^(.+?(?:부동산|공인중개사|중개사무소|중개사|사무소|업체|사장님|님))\s*에\s*(.*)$/;
/** 받는 사람 없이 "…라고 보내줘"로만 말한 글 */
const SAY_ONLY = /^(.+?)\s*(?:라고|이라고|라구|이라구)\s*(?:보내|전해|전송|답장|답변|써|말해)/;
/** 받는 사람 이름에서 뺄 말 */
const NAME_DROP = /채팅|문의|메시지|메세지|문자|답장|답변|대화방|대화|업체님?|사장님|님|에게|한테|께/g;

/**
 * "김철수부동산에 내일 가능해요라고 보내줘"·"김철수부동산에게 '내일 가능해요' 보내줘"·"답장 보내줘"에서
 * 받는 사람과 보낼 글을 나눈다. 못 읽은 칸은 빈 글이다(되묻는다).
 */
export function parseChatSend(raw: string): ChatSendRequest {
  const text = raw.trim();
  const quoted = QUOTED.exec(text);
  const head = quoted ? text.slice(0, quoted.index) : text;
  const to = TO_WORD.exec(head);
  const recipient = (to?.[1] ?? to?.[3] ?? "").replace(NAME_DROP, "").replace(/[.,!?]/g, "").trim();
  let body = quoted ? quoted[1]!.trim() : "";
  if (!body && !to) body = SAY_ONLY.exec(text)?.[1]?.trim() ?? "";
  if (!body && to) {
    // 받는 사람 뒤에 말한 글에서 "라고 보내줘"·"채팅 보내줘" 같은 부탁 말을 뺀 나머지
    body = (to[2] ?? to[4] ?? "").replace(TAIL_SAY, "").replace(/^(?:채팅|문의|메시지|메세지|문자)\s*(?:을|를|으로|로)?\s*/, "").trim();
    if (/^(?:채팅|문의|메시지|메세지|문자|답장|답변)$/.test(body)) body = "";
  }
  return { recipient, body: body.slice(0, INQUIRY_MESSAGE_MAX) };
}

/** 확인 단계 이후에 오는 보낼 글(부탁 말을 뺀다) */
export function cleanChatBody(raw: string): string {
  return raw.replace(TAIL_SAY, "").trim().slice(0, INQUIRY_MESSAGE_MAX);
}

const norm = (v: string) => v.replace(/\s+/g, "").toLowerCase();

export type ChatTargets = {
  /** 보낼 수 있는 대화방(거래가 끝나지 않은 것) */
  open: InquiryThread[];
  /** 말한 이름에 맞지만 거래가 끝나 보낼 수 없는 대화방이 있었는지 */
  closedOnly: boolean;
};

/** 받는 사람 이름으로 대화방을 찾는다. 이름이 없으면 안 읽은 대화방(없으면 최근 대화방) 5개까지 */
export function findChatTargets(threads: readonly InquiryThread[], recipient: string): ChatTargets {
  const sorted = [...threads].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const word = norm(recipient);
  if (!word) {
    const unread = sorted.filter((t) => !t.closed && (t.unreadCount ?? 0) > 0);
    const pool = unread.length ? unread : sorted.filter((t) => !t.closed);
    return { open: pool.slice(0, READ_LIMIT), closedOnly: false };
  }
  const matched = sorted.filter((t) => {
    const name = norm(threadName(t));
    return name.includes(word) || (name.length >= 2 && word.includes(name));
  });
  const open = matched.filter((t) => !t.closed);
  return { open, closedOnly: open.length === 0 && matched.length > 0 };
}

/** 여러 대화방 중 고르는 버튼 글: "1번 김철수부동산" */
export const chatPickLabels = (threads: readonly InquiryThread[]): string[] => threads.map((t, i) => `${i + 1}번 ${threadName(t)}`);
