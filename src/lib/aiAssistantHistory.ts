/**
 * AI 비서 대화 보관(이 기기의 브라우저에만, 서버에는 보내지 않는다).
 * - 최근 10개·7일·대화당 100말풍선까지만 둔다. 넘으면 오래된 것부터 지운다.
 * - 계정마다 키가 다르다. 로그아웃하면 모두 지우고, 다른 계정의 기록은 열 때 치운다.
 * - 카드(일정·고객·매물 데이터)와 확인을 기다리던 버튼은 저장하지 않는다: 글자만 남는다.
 */

export type StoredChoice = { targetId: string; label: string; href: string; say?: string };
export type StoredMessage = {
  id: number;
  who: "bot" | "me";
  text: string;
  lines?: string[];
  choices?: StoredChoice[];
  /** 확인을 기다리던 버튼(또는 카드)이 있었다. 다시 열면 이어지지 않는다는 안내를 붙인다 */
  open?: true;
};
export type Conversation = { id: string; createdAt: number; updatedAt: number; messages: StoredMessage[] };

export const HISTORY_PREFIX = "aiasst.history.v1.";
export const HISTORY_MAX_CONVERSATIONS = 10;
export const HISTORY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const HISTORY_MAX_MESSAGES = 100;
/** 마지막 대화 뒤 이 시간 안에 열면 같은 대화를 이어서 보여 준다 */
export const CONTINUE_WINDOW_MS = 10 * 60 * 1000;
export const NOT_RESUMED_NOTE = "이전 작업은 이어지지 않아요. 필요하면 다시 말씀해 주세요.";

/** localStorage 와 같은 모양(시험에서는 가짜를 넣는다) */
export type KV = {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export const historyKey = (userId: string) => `${HISTORY_PREFIX}${userId}`;
/** "방금 만든 거"를 풀기 위한 마지막으로 다룬 일정 하나(10분만 기억). 같은 접두어라 로그아웃·계정 전환 때 함께 지워진다 */
export const lastTargetKey = (userId: string) => `${HISTORY_PREFIX}last.${userId}`;
export const LAST_TARGET_TTL_MS = 10 * 60 * 1000;

export function saveLastTarget(kv: KV | null, userId: string | null, scheduleId: string, now: number): void {
  if (!kv || !userId) return;
  try {
    kv.setItem(lastTargetKey(userId), JSON.stringify({ id: scheduleId, at: now }));
  } catch {
    /* ignore */
  }
}

export function loadLastTarget(kv: KV | null, userId: string | null, now: number): string | null {
  if (!kv || !userId) return null;
  try {
    const raw = kv.getItem(lastTargetKey(userId));
    if (!raw) return null;
    const o = JSON.parse(raw) as { id?: unknown; at?: unknown };
    if (typeof o.id !== "string" || typeof o.at !== "number" || now - o.at > LAST_TARGET_TTL_MS) return null;
    return o.id;
  } catch {
    return null;
  }
}

export function browserKV(): KV | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function isMessage(m: unknown): m is StoredMessage {
  if (!m || typeof m !== "object") return false;
  const o = m as Record<string, unknown>;
  return typeof o.id === "number" && (o.who === "bot" || o.who === "me") && typeof o.text === "string";
}

function isConversation(c: unknown): c is Conversation {
  if (!c || typeof c !== "object") return false;
  const o = c as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.createdAt === "number" &&
    typeof o.updatedAt === "number" &&
    Array.isArray(o.messages) &&
    o.messages.every(isMessage)
  );
}

/** 기한이 지난 것과 개수를 넘는 것을 치운다(가장 최근 것부터 남긴다) */
export function pruneConversations(list: Conversation[], now: number): Conversation[] {
  return list
    .filter((c) => now - c.updatedAt <= HISTORY_MAX_AGE_MS && c.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, HISTORY_MAX_CONVERSATIONS);
}

export function loadConversations(kv: KV | null, userId: string | null, now: number): Conversation[] {
  if (!kv || !userId) return [];
  try {
    const raw = kv.getItem(historyKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return pruneConversations(parsed.filter(isConversation), now);
  } catch {
    return [];
  }
}

export function saveConversations(kv: KV | null, userId: string | null, list: Conversation[]): void {
  if (!kv || !userId) return;
  try {
    if (list.length === 0) kv.removeItem(historyKey(userId));
    else kv.setItem(historyKey(userId), JSON.stringify(list));
  } catch {
    /* 저장 공간이 없거나 막혀 있으면 보관만 건너뛴다 */
  }
}

/** 대화 하나를 넣거나 바꾼다. 말풍선은 최근 100개만 남긴다 */
export function upsertConversation(list: Conversation[], conv: Conversation, now: number): Conversation[] {
  const trimmed: Conversation = { ...conv, messages: conv.messages.slice(-HISTORY_MAX_MESSAGES) };
  const rest = list.filter((c) => c.id !== conv.id);
  return pruneConversations([trimmed, ...rest], now);
}

export function removeConversation(list: Conversation[], id: string): Conversation[] {
  return list.filter((c) => c.id !== id);
}

/** 사용자가 한 말이 하나라도 있는 대화만 보관할 가치가 있다 */
export function hasUserMessage(messages: readonly { who: string }[]): boolean {
  return messages.some((m) => m.who === "me");
}

/** 마지막 대화 뒤 10분이 안 지났으면 그 대화를 이어서 쓴다 */
export function continuableConversation(list: Conversation[], now: number): Conversation | undefined {
  const last = list[0];
  if (!last || !hasUserMessage(last.messages)) return undefined;
  return now - last.updatedAt <= CONTINUE_WINDOW_MS ? last : undefined;
}

export function conversationTitle(conv: Conversation): string {
  const first = conv.messages.find((m) => m.who === "me")?.text.trim();
  if (!first) return "새 대화";
  return first.length > 28 ? `${first.slice(0, 28)}…` : first;
}

/** 목록에 보여 줄 시간 표시: 오늘/어제/날짜 */
export function conversationWhen(updatedAt: number, now: number): string {
  const d = new Date(updatedAt);
  const t = new Date(now);
  const hh = d.getHours();
  const clock = `${hh < 12 ? "오전" : "오후"} ${hh % 12 === 0 ? 12 : hh % 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((dayStart(t) - dayStart(d)) / 86_400_000);
  if (diff === 0) return `오늘 ${clock}`;
  if (diff === 1) return `어제 ${clock}`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** 화면의 말풍선을 보관용으로 줄인다(카드·버튼 데이터는 버린다) */
export function toStoredMessage(m: {
  id: number;
  who: "bot" | "me";
  text: string;
  lines?: readonly string[];
  choices?: StoredChoice[];
  actions?: string[];
  customerPick?: unknown[];
  brief?: unknown;
  search?: unknown;
}): StoredMessage {
  const out: StoredMessage = { id: m.id, who: m.who, text: m.text };
  if (m.lines?.length) out.lines = [...m.lines];
  if (m.choices?.length) out.choices = m.choices.map((c) => ({ ...c }));
  if (m.actions?.length || m.customerPick?.length) out.open = true;
  return out;
}

/**
 * 보관한 대화를 화면으로 되살린다. 확인을 기다리던 버튼이 있던 마지막 말풍선이면,
 * 이어지지 않는다는 안내를 한 줄 붙인다(예전 "삭제하기" 버튼을 잘못 누르는 일을 막는다).
 */
export function restoreMessages(conv: Conversation): { messages: StoredMessage[]; nextId: number } {
  const messages = conv.messages.map((m) => ({ ...m }));
  const last = messages[messages.length - 1];
  let nextId = messages.reduce((n, m) => Math.max(n, m.id), 0) + 1;
  if (last && last.who === "bot" && last.open) {
    messages.push({ id: nextId++, who: "bot", text: NOT_RESUMED_NOTE });
  }
  return { messages, nextId };
}

/** 로그아웃: 이 기기의 모든 AI 비서 대화를 지운다 */
export function clearAllHistory(kv: KV | null): void {
  if (!kv) return;
  try {
    const drop: string[] = [];
    for (let i = 0; i < kv.length; i++) {
      const k = kv.key(i);
      if (k && k.startsWith(HISTORY_PREFIX)) drop.push(k);
    }
    for (const k of drop) kv.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** 다른 계정의 기록을 치운다(내 것은 남긴다) */
export function purgeOtherUsers(kv: KV | null, userId: string | null): void {
  if (!kv) return;
  try {
    const keep = userId ? [historyKey(userId), lastTargetKey(userId)] : [];
    const drop: string[] = [];
    for (let i = 0; i < kv.length; i++) {
      const k = kv.key(i);
      if (k && k.startsWith(HISTORY_PREFIX) && !keep.includes(k)) drop.push(k);
    }
    for (const k of drop) kv.removeItem(k);
  } catch {
    /* ignore */
  }
}

export function clearAiAssistantHistory(): void {
  clearAllHistory(browserKV());
}
