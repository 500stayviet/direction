import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compareMessageKey,
  validMessagePage,
  validSendResult,
  cooldownSeconds,
  draftAfterSend,
  mergeMessages,
  moreResponseIsCurrent,
  appendMessages,
  inquiryFilterBody,
  isNearBottom,
  mergeThreadPages,
  phoneToDial,
  prependMessages,
  requestIdForSend,
  scrollTopAfterPrepend,
  threadSummary,
  threadTargetLabel,
  validateDraft,
  type InquiryMessage,
  type InquiryThread,
} from "@/lib/inquiryClient";

const msg = (id: string, mine = false): InquiryMessage => ({ id, mine, body: id, createdAt: "2026-01-01T00:00:00Z" });
const thr = (id: string): InquiryThread => ({
  threadId: id,
  role: "initiator",
  initiatorKind: "customer",
  summary: null,
  createdAt: "",
  lastMessageAt: "",
  lastMessage: null,
  counterpartName: id,
  counterpartPhone: null,
});

describe("inquiryClient", () => {
  it("입력은 공백 금지·1000자 제한", () => {
    assert.equal(validateDraft("   ").ok, false);
    assert.equal(validateDraft("a".repeat(1001)).ok, false);
    const ok = validateDraft("  안녕  ");
    assert.ok(ok.ok && ok.body === "안녕");
    assert.equal(validateDraft("a".repeat(1000)).ok, true);
  });

  it("실패 재시도는 같은 본문이면 같은 요청 ID, 본문이 바뀌면 새 ID", () => {
    const first = requestIdForSend(null, "hi", () => "id-1");
    assert.equal(first.id, "id-1");
    assert.equal(requestIdForSend(first, "hi", () => "id-2").id, "id-1");
    assert.equal(requestIdForSend(first, "hello", () => "id-2").id, "id-2");
  });

  it("메시지 병합은 ID 중복 없이 서버 순서를 유지한다", () => {
    const a = [msg("1"), msg("2")];
    assert.deepEqual(appendMessages(a, [msg("2"), msg("3")]).map((m) => m.id), ["1", "2", "3"]);
    assert.equal(appendMessages(a, [msg("1")]), a);
    assert.deepEqual(prependMessages(a, [msg("0"), msg("1")]).map((m) => m.id), ["0", "1", "2"]);
  });

  it("전화 버튼은 최신 조회 성공 + 유효한 번호일 때만", () => {
    const t = { counterpartPhone: "01012345678" };
    assert.equal(phoneToDial(t, true), "01012345678");
    assert.equal(phoneToDial(t, false), null);
    assert.equal(phoneToDial({ counterpartPhone: null }, true), null);
    assert.equal(phoneToDial({ counterpartPhone: "x" }, true), null);
    assert.equal(phoneToDial(null, true), null);
  });

  it("목록 갱신은 새 첫 페이지를 앞에 두고 더 읽은 항목을 유지한다", () => {
    const prev = [thr("a"), thr("b"), thr("c"), thr("d")];
    const m = mergeThreadPages(prev, [thr("n"), thr("a"), thr("b")], "cur-fresh", "cur-prev");
    assert.deepEqual(m.threads.map((t) => t.threadId), ["n", "a", "b", "c", "d"]);
    assert.equal(m.nextCursor, "cur-prev");
    const only = mergeThreadPages([thr("a")], [thr("a")], "cur-fresh", null);
    assert.deepEqual(only.threads.map((t) => t.threadId), ["a"]);
    assert.equal(only.nextCursor, "cur-fresh");
  });

  it("스크롤 판정과 과거 메시지 추가 후 위치 유지", () => {
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 }), true);
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 100, clientHeight: 400 }), false);
    assert.equal(scrollTopAfterPrepend(50, 1000, 1400), 450);
  });

  it("금액 범위는 공란과 0을 구분해 보낸다", () => {
    assert.equal(inquiryFilterBody(null), undefined);
    assert.deepEqual(inquiryFilterBody({ deposit: { min: 0, max: 500 } }), { depositMin: 0, depositMax: 500 });
    assert.deepEqual(inquiryFilterBody({ monthlyRent: { max: 70 } }), { rentMax: 70 });
  });

  it("요약 형태가 다르면 null, 대상 라벨은 방향별", () => {
    assert.equal(threadSummary({ initiatorKind: "customer", summary: { x: 1 } }), null);
    assert.equal(threadTargetLabel({ initiatorKind: "customer", role: "initiator" }), "상대 매물");
    assert.equal(threadTargetLabel({ initiatorKind: "property", role: "recipient" }), "내 고객");
  });

  it("병합은 서버 시각(마이크로초)+ID 순으로 정렬하고 중복을 없앤다", () => {
    const m = (id: string, at: string): InquiryMessage => ({ id, mine: false, body: id, createdAt: at });
    // 같은 밀리초 안에서 마이크로초가 다른 두 메시지 — Date 로 바꾸면 순서가 뒤집힌다
    const a = m("b", "2026-01-01T00:00:00.123456+00:00");
    const b = m("a", "2026-01-01T00:00:00.123789+00:00");
    assert.ok(compareMessageKey(a, b) < 0);
    assert.deepEqual(mergeMessages([b], [a, b]).map((x) => x.id), ["b", "a"]);
    // 같은 시각이면 ID 순
    const c = m("c", "2026-01-01T00:00:00Z");
    const d = m("d", "2026-01-01T00:00:00.000000Z");
    assert.deepEqual(mergeMessages([d], [c]).map((x) => x.id), ["c", "d"]);
    // 과거 페이지는 앞으로, 전송 응답은 사이에 들어가도 순서를 지킨다
    const old = m("z", "2025-12-31T23:59:59Z");
    assert.deepEqual(mergeMessages([c], [old]).map((x) => x.id), ["z", "c"]);
  });

  it("전송 중 새로 쓴 초안은 성공 뒤에도 남긴다", () => {
    assert.equal(draftAfterSend("안녕", "안녕"), "");
    assert.equal(draftAfterSend("안녕 그리고 추가", "안녕"), "안녕 그리고 추가");
  });

  it("429 대기 초는 서버 값을 따르되 1~300초로 제한한다", () => {
    assert.equal(cooldownSeconds(12), 12);
    assert.equal(cooldownSeconds(2.2), 3);
    assert.equal(cooldownSeconds(undefined), 30);
    assert.equal(cooldownSeconds(9999), 300);
  });

  it("더 보기 응답은 커서가 그대로일 때만 반영한다", () => {
    assert.equal(moreResponseIsCurrent("c1", "c1"), true);
    assert.equal(moreResponseIsCurrent("c1", "c2"), false);
    assert.equal(moreResponseIsCurrent("c1", null), false);
  });

  it("목록 갱신 뒤에도 더 읽은 항목과 그 커서를 유지하고, 위치를 못 찾으면 더 읽기를 다시 시작한다", () => {
    const prev = [thr("a"), thr("b"), thr("c")];
    const lost = mergeThreadPages(prev, [thr("x"), thr("y")], "fresh", "old");
    assert.deepEqual(lost.threads.map((t) => t.threadId), ["x", "y"]);
    assert.equal(lost.nextCursor, "fresh");
  });

  it("메시지 페이지는 방 ID·hasMore·커서가 맞을 때만 유효", () => {
    const base = (over: Record<string, unknown> = {}) =>
      ({
        thread: thr("t1"),
        messages: [msg("m1")],
        hasMore: false,
        olderCursor: null,
        newestCursor: "c|1",
        ...over,
      }) as unknown as Parameters<typeof validMessagePage>[0];
    assert.equal(validMessagePage(base(), "t1", "latest"), true);
    assert.equal(validMessagePage(base(), "other", "latest"), false); // 다른 방
    assert.equal(validMessagePage(base({ hasMore: undefined }), "t1", "latest"), false);
    assert.equal(validMessagePage(base({ hasMore: true }), "t1", "latest"), false); // olderCursor 누락
    assert.equal(validMessagePage(base({ hasMore: true, olderCursor: "o|1" }), "t1", "before"), true);
    assert.equal(validMessagePage(base({ newestCursor: null }), "t1", "after"), false); // 커서 누락
    assert.equal(validMessagePage(base({ messages: [], newestCursor: null }), "t1", "latest"), true);
    assert.equal(validMessagePage(base({ hasMore: true }), "t1", "after"), true); // after 는 olderCursor 불필요
    assert.equal(validMessagePage(base({ messages: [{ id: "" }] }), "t1", "latest"), false);
  });

  it("전송 응답은 본문·mine·필수값이 맞아야 성공", () => {
    const ok = { duplicate: false, message: { id: "m", mine: true, body: "hi", createdAt: "2026-01-01T00:00:00Z" } };
    assert.equal(validSendResult(ok, "hi"), true);
    assert.equal(validSendResult({ ...ok, duplicate: undefined }, "hi"), false);
    assert.equal(validSendResult(ok, "other"), false); // 본문 불일치
    assert.equal(validSendResult({ ...ok, message: { ...ok.message, mine: false } }, "hi"), false);
    assert.equal(validSendResult({ duplicate: true, message: { id: "", mine: true, body: "hi", createdAt: "x" } }, "hi"), false);
    assert.equal(validSendResult({ duplicate: false }, "hi"), false);
  });
});
