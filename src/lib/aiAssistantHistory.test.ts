import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONTINUE_WINDOW_MS,
  HISTORY_MAX_AGE_MS,
  HISTORY_MAX_CONVERSATIONS,
  HISTORY_MAX_MESSAGES,
  NOT_RESUMED_NOTE,
  LAST_TARGET_TTL_MS,
  clearAllHistory,
  loadLastTarget,
  saveLastTarget,
  continuableConversation,
  conversationTitle,
  conversationWhen,
  historyKey,
  loadConversations,
  purgeOtherUsers,
  removeConversation,
  restoreMessages,
  saveConversations,
  toStoredMessage,
  upsertConversation,
  type Conversation,
  type KV,
} from "./aiAssistantHistory";

function fakeKV(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const NOW = new Date("2026-12-24T03:00:00Z").getTime();
const conv = (id: string, ageMs: number, text = "고객 목록 보여줘"): Conversation => ({
  id,
  createdAt: NOW - ageMs,
  updatedAt: NOW - ageMs,
  messages: [
    { id: 0, who: "bot", text: "안녕하세요" },
    { id: 1, who: "me", text },
  ],
});

describe("AI 비서 대화 보관", () => {
  it("7일이 지난 대화와 10개를 넘는 대화는 불러올 때 치운다(최근 것을 남긴다)", () => {
    const kv = fakeKV();
    const list = [
      conv("old", HISTORY_MAX_AGE_MS + 1000),
      ...Array.from({ length: 12 }, (_, i) => conv(`c${i}`, (i + 1) * 60_000)),
    ];
    saveConversations(kv, "u1", list);
    const got = loadConversations(kv, "u1", NOW);
    assert.equal(got.length, HISTORY_MAX_CONVERSATIONS);
    assert.ok(!got.some((c) => c.id === "old"));
    assert.equal(got[0]!.id, "c0");
  });

  it("계정마다 따로 보관하고, 로그인 정보가 없으면 아무것도 읽거나 쓰지 않는다", () => {
    const kv = fakeKV();
    saveConversations(kv, "u1", [conv("a", 1000)]);
    assert.equal(loadConversations(kv, "u2", NOW).length, 0);
    assert.equal(loadConversations(kv, null, NOW).length, 0);
    saveConversations(kv, null, [conv("b", 1000)]);
    assert.equal(kv.data.size, 1);
  });

  it("깨진 저장값은 빈 목록으로 본다", () => {
    const kv = fakeKV();
    kv.setItem(historyKey("u1"), "{not json");
    assert.deepEqual(loadConversations(kv, "u1", NOW), []);
    kv.setItem(historyKey("u1"), JSON.stringify([{ id: 1 }, "x"]));
    assert.deepEqual(loadConversations(kv, "u1", NOW), []);
  });

  it("빈 목록을 저장하면 키를 지운다", () => {
    const kv = fakeKV();
    saveConversations(kv, "u1", [conv("a", 1000)]);
    saveConversations(kv, "u1", []);
    assert.equal(kv.data.size, 0);
  });

  it("대화당 말풍선은 최근 100개만 남긴다", () => {
    const messages = Array.from({ length: 150 }, (_, i) => ({ id: i, who: "me" as const, text: `m${i}` }));
    const out = upsertConversation([], { id: "x", createdAt: NOW, updatedAt: NOW, messages }, NOW);
    assert.equal(out[0]!.messages.length, HISTORY_MAX_MESSAGES);
    assert.equal(out[0]!.messages[0]!.text, "m50");
  });

  it("같은 id 는 덮어쓰고, 지우기는 그 대화만 뺀다", () => {
    let list = upsertConversation([], conv("a", 5000), NOW);
    list = upsertConversation(list, conv("b", 1000), NOW);
    list = upsertConversation(list, conv("a", 0, "바뀐 말"), NOW);
    assert.equal(list.length, 2);
    assert.equal(list[0]!.id, "a");
    assert.equal(conversationTitle(list[0]!), "바뀐 말");
    assert.deepEqual(removeConversation(list, "a").map((c) => c.id), ["b"]);
  });

  it("마지막 대화 뒤 10분 안이면 이어서, 지났으면 새 대화로 시작한다", () => {
    assert.equal(continuableConversation([conv("a", CONTINUE_WINDOW_MS - 1000)], NOW)?.id, "a");
    assert.equal(continuableConversation([conv("a", CONTINUE_WINDOW_MS + 1000)], NOW), undefined);
    assert.equal(continuableConversation([], NOW), undefined);
    // 사용자가 말하지 않은 대화는 이어 쓰지 않는다
    const empty: Conversation = { id: "e", createdAt: NOW, updatedAt: NOW, messages: [{ id: 0, who: "bot", text: "안녕" }] };
    assert.equal(continuableConversation([empty], NOW), undefined);
  });

  it("카드·확인 버튼은 저장하지 않고 글자와 이동 버튼만 남긴다", () => {
    const stored = toStoredMessage({
      id: 3,
      who: "bot",
      text: "삭제할까요?",
      actions: ["삭제하기", "취소"],
      brief: { entries: [{ secret: "010-1111-2222" }] },
      search: [{ secret: "김철수" }],
      customerPick: [{}],
      choices: [{ targetId: "schedules", label: "일정 보기", href: "/schedules/1" }],
    });
    const json = JSON.stringify(stored);
    assert.ok(!json.includes("010-1111-2222") && !json.includes("김철수"));
    assert.equal(stored.open, true);
    assert.equal(stored.choices?.[0]?.label, "일정 보기");
    assert.equal(toStoredMessage({ id: 4, who: "bot", text: "만들었어요" }).open, undefined);
  });

  it("확인 버튼이 있던 마지막 말풍선이면, 이어지지 않는다는 안내를 붙인다", () => {
    const c = conv("a", 1000);
    c.messages.push({ id: 2, who: "bot", text: "삭제할까요?", open: true });
    const r = restoreMessages(c);
    assert.equal(r.messages.at(-1)!.text, NOT_RESUMED_NOTE);
    assert.equal(r.nextId, 4);
    const plain = restoreMessages(conv("b", 1000));
    assert.ok(!plain.messages.some((m) => m.text === NOT_RESUMED_NOTE));
  });

  it("로그아웃하면 모든 계정의 기록을 지우고, 열 때는 다른 계정 것만 치운다", () => {
    const kv = fakeKV();
    kv.setItem("other.key", "1");
    saveConversations(kv, "u1", [conv("a", 1000)]);
    saveConversations(kv, "u2", [conv("b", 1000)]);
    purgeOtherUsers(kv, "u1");
    assert.ok(kv.data.has(historyKey("u1")) && !kv.data.has(historyKey("u2")));
    clearAllHistory(kv);
    assert.deepEqual([...kv.data.keys()], ["other.key"]);
  });

  it("목록 표시: 제목은 처음 한 말, 시간은 오늘·어제·날짜", () => {
    assert.equal(conversationTitle(conv("a", 0, "가".repeat(40))).length, 29);
    assert.equal(conversationTitle({ id: "z", createdAt: 0, updatedAt: 0, messages: [{ id: 0, who: "bot", text: "안녕" }] }), "새 대화");
    const now = new Date(2026, 11, 24, 15, 0).getTime();
    assert.equal(conversationWhen(new Date(2026, 11, 24, 14, 14).getTime(), now), "오늘 오후 2:14");
    assert.equal(conversationWhen(new Date(2026, 11, 23, 9, 2).getTime(), now), "어제 오전 9:02");
    assert.equal(conversationWhen(new Date(2026, 11, 20, 9, 2).getTime(), now), "12월 20일");
  });

  it("방금 다룬 일정은 10분만 기억하고, 계정이 다르면 모르며, 로그아웃하면 사라진다", () => {
    const kv = fakeKV();
    saveLastTarget(kv, "u1", "sched-1", NOW);
    assert.equal(loadLastTarget(kv, "u1", NOW + LAST_TARGET_TTL_MS - 1000), "sched-1");
    assert.equal(loadLastTarget(kv, "u1", NOW + LAST_TARGET_TTL_MS + 1000), null);
    assert.equal(loadLastTarget(kv, "u2", NOW), null);
    assert.equal(loadLastTarget(kv, null, NOW), null);
    purgeOtherUsers(kv, "u1");
    assert.equal(loadLastTarget(kv, "u1", NOW), "sched-1");
    purgeOtherUsers(kv, "u2");
    assert.equal(loadLastTarget(kv, "u1", NOW), null);
    saveLastTarget(kv, "u1", "sched-2", NOW);
    clearAllHistory(kv);
    assert.equal(loadLastTarget(kv, "u1", NOW), null);
  });
});
