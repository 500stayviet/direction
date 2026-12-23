import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alertReadText, chatPickLabels, chatReadText, cleanChatBody, findChatTargets, parseChatSend, safeChatText } from "./aiAssistantChat";
import type { InquiryThread } from "./inquiryClient";
import type { AlertState } from "./teamAlerts";

function thread(p: Partial<InquiryThread> & { threadId: string; counterpartName: string }): InquiryThread {
  return { role: "recipient", initiatorKind: "customer", summary: null, createdAt: "2026-12-20T00:00:00Z", lastMessageAt: "2026-12-22T00:00:00Z", lastMessage: null, counterpartPhone: "010-9999-8888", ...p } as InquiryThread;
}
const msg = (body: string, mine = false) => ({ id: "m", mine, body, createdAt: "2026-12-22T00:00:00Z" });

describe("채팅 읽기", () => {
  it("안 읽은 대화를 최근 순으로 말하고, 전화번호는 가린다", () => {
    const r = chatReadText([
      thread({ threadId: "a", counterpartName: "김철수부동산", unreadCount: 2, lastMessage: msg("내일 가능해요 010-1234-5678로 연락주세요"), lastMessageAt: "2026-12-22T09:00:00Z" }),
      thread({ threadId: "b", counterpartName: "박영희공인", unreadCount: 1, lastMessage: msg("네 알겠습니다"), lastMessageAt: "2026-12-22T10:00:00Z" }),
      thread({ threadId: "c", counterpartName: "읽음업체", unreadCount: 0 }),
    ]);
    assert.ok(r.text.startsWith("읽지 않은 메시지가 3건 있어요."), r.text);
    assert.ok(r.text.indexOf("박영희공인") < r.text.indexOf("김철수부동산"), r.text);
    assert.ok(!/\d{3}-\d{4}/.test(r.text) && r.text.includes("전화번호"), r.text);
    assert.ok(!r.text.includes("010-9999-8888"));
  });

  it("안 읽은 것이 없거나 채팅이 없을 때", () => {
    assert.equal(chatReadText([]).text, "아직 채팅이 없어요.");
    assert.equal(chatReadText([thread({ threadId: "a", counterpartName: "가", unreadCount: 0 })]).text, "새 문의는 없어요. 진행 중인 대화는 1건이에요.");
  });

  it("긴 글은 줄이고 5곳까지만 말한다", () => {
    const many = Array.from({ length: 7 }, (_, i) => thread({ threadId: `t${i}`, counterpartName: `업체${i}`, unreadCount: 1, lastMessage: msg("가".repeat(200)) }));
    const text = chatReadText(many).text;
    assert.ok(text.includes("외 2곳은 채팅 화면에서 확인해 주세요."), text);
    assert.ok(safeChatText("가".repeat(200)).endsWith("…"));
  });
});

describe("알림 읽기", () => {
  const empty = { unseenShare: { customers: [], properties: [], navi: [] }, unseenMatchCustomer: [], unseenMatchProperty: [], unseenNewMatchCustomer: [], unseenNewMatchProperty: [] } as unknown as AlertState;
  it("개수만 말한다", () => {
    assert.equal(alertReadText(empty, 0), "새 알림이 없어요.");
    assert.equal(alertReadText(empty, null), "새 알림이 없어요. 문의 알림은 확인하지 못했어요.");
    const some = { ...empty, unseenShare: { customers: ["c1"], properties: ["p1", "p2"], navi: [] }, unseenMatchCustomer: ["k1"] } as unknown as AlertState;
    const text = alertReadText(some, 2);
    assert.ok(text.startsWith("확인하지 않은 알림이 6건 있어요."), text);
    assert.ok(text.includes("공유 3건") && text.includes("읽지 않은 문의 2건") && text.includes("내 고객·매물 매칭 1건"), text);
  });
});

describe("채팅 보내기 말 읽기", () => {
  it("받는 사람과 보낼 글을 나눈다(여러 말투)", () => {
    const cases: Array<[string, string, string]> = [
      ["김철수부동산에 내일 가능해요라고 보내줘", "김철수부동산", "내일 가능해요"],
      ["김철수부동산에게 '내일 오후 3시에 가능합니다' 보내줘", "김철수부동산", "내일 오후 3시에 가능합니다"],
      ["성내동 부동산에게 네 알겠습니다 라고 전해줘", "성내동 부동산", "네 알겠습니다"],
      ["김철수부동산에 채팅 보내줘", "김철수부동산", ""],
      ["김철수부동산한테 문의 답장해줘", "김철수부동산", ""],
      ["답장 보내줘", "", ""],
      ["채팅 보내줘", "", ""],
      ["내일 시간 괜찮으시면 알려주세요라고 보내줘", "", "내일 시간 괜찮으시면 알려주세요"],
    ];
    for (const [text, recipient, body] of cases) {
      const r = parseChatSend(text);
      assert.deepEqual([r.recipient, r.body], [recipient, body], text);
    }
    assert.equal(cleanChatBody("내일 가능해요 라고 보내줘"), "내일 가능해요");
    assert.equal(parseChatSend("가".repeat(1500).replace(/^/, "김업체에게 ")).body.length, 1000);
  });

  it("받는 사람 이름으로 보낼 수 있는 대화방을 찾는다", () => {
    const ts = [
      thread({ threadId: "a", counterpartName: "김철수부동산", unreadCount: 1, lastMessageAt: "2026-12-22T09:00:00Z" }),
      thread({ threadId: "b", counterpartName: "김철수공인중개사", lastMessageAt: "2026-12-21T09:00:00Z" }),
      thread({ threadId: "c", counterpartName: "박영희공인", unreadCount: 0, lastMessageAt: "2026-12-20T09:00:00Z" }),
      thread({ threadId: "d", counterpartName: "끝난업체", closed: true, lastMessageAt: "2026-12-19T09:00:00Z" }),
    ];
    assert.deepEqual(findChatTargets(ts, "김철수").open.map((t) => t.threadId), ["a", "b"]);
    assert.deepEqual(findChatTargets(ts, "김철수 부동산").open.map((t) => t.threadId), ["a"]);
    assert.deepEqual(findChatTargets(ts, "박영희").open.map((t) => t.threadId), ["c"]);
    const closed = findChatTargets(ts, "끝난업체");
    assert.deepEqual([closed.open.length, closed.closedOnly], [0, true]);
    assert.deepEqual(findChatTargets(ts, "없는곳"), { open: [], closedOnly: false });
    // 이름이 없으면 안 읽은 대화방을 먼저 후보로
    assert.deepEqual(findChatTargets(ts, "").open.map((t) => t.threadId), ["a"]);
    assert.deepEqual(chatPickLabels(findChatTargets(ts, "김철수").open), ["1번 김철수부동산", "2번 김철수공인중개사"]);
  });
});
