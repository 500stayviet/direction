import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import {
  THREAD_CACHE_IDLE_MS,
  THREAD_CACHE_MAX_MESSAGES,
  THREAD_CACHE_MAX_ROOMS,
  clearThreadCache,
  getThreadCache,
  removeThreadCache,
  setThreadCache,
} from "./inquiryThreadCache";
import { removeThreadFromListCache } from "./inquiryListCache";
import { mergeMessages, reconcileLatest, type InquiryMessage, type InquiryThread } from "./inquiryClient";

const NOW = Date.parse("2026-06-01T00:00:00.000Z");
const thread = (id = "t1"): InquiryThread => ({
  threadId: id,
  role: "initiator",
  initiatorKind: "customer",
  summary: {},
  createdAt: "2026-05-30T00:00:00.000Z",
  lastMessageAt: "2026-05-31T00:00:00.000Z",
  lastMessage: null,
  counterpartName: "상대",
  counterpartPhone: "010-1234-5678",
  unreadCount: 3,
});
const msg = (n: number, mine = false, at = NOW - 60_000 + n * 1000): InquiryMessage => ({
  id: `m${String(n).padStart(4, "0")}`,
  mine,
  body: `b${n}`,
  createdAt: new Date(at).toISOString(),
});
const seq = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => msg(a + i));
const put = (threadId = "t1", over: Partial<Parameters<typeof setThreadCache>[0]> = {}, now = NOW) =>
  setThreadCache(
    { userId: "u1", epoch: 1, threadId, thread: thread(threadId), messages: seq(1, 5), olderCursor: "c1", readIds: [], readCheckedAt: 0, ...over },
    now
  );

describe("inquiryThreadCache", () => {
  beforeEach(() => clearThreadCache());

  it("같은 계정·세대·방은 즉시 복원하고 전화번호·미읽음 수는 저장하지 않는다", () => {
    put();
    const c = getThreadCache("u1", 1, "t1", NOW + 1000);
    assert.equal(c?.messages.length, 5);
    assert.equal(c?.thread.counterpartPhone, null);
    assert.equal(c?.thread.unreadCount, undefined);
    assert.equal(c?.olderCursor, "c1");
  });

  it("확정 읽음(초록)은 유지하고 캐시에 없는 ID 는 버린다", () => {
    put("t1", { readIds: ["M0001", "zzz"] });
    assert.deepEqual(getThreadCache("u1", 1, "t1", NOW)?.readIds, ["m0001"]);
  });

  it("다른 계정·인증 세대·방은 읽지 못하고 불일치 항목은 폐기한다", () => {
    put();
    assert.equal(getThreadCache("u2", 1, "t1", NOW), null);
    assert.equal(getThreadCache("u1", 1, "t1", NOW), null); // 이미 폐기
    put();
    assert.equal(getThreadCache("u1", 2, "t1", NOW), null);
    put();
    assert.equal(getThreadCache("u1", 1, "t2", NOW), null);
    assert.ok(getThreadCache("u1", 1, "t1", NOW));
  });

  it("401/404 제거·로그아웃 정리", () => {
    put();
    removeThreadCache("t1");
    assert.equal(getThreadCache("u1", 1, "t1", NOW), null);
    put();
    clearThreadCache();
    assert.equal(getThreadCache("u1", 1, "t1", NOW), null);
  });

  it("목록 쪽 방 404 처리(removeThreadFromListCache)도 방 캐시를 제거하고 다른 방은 유지", () => {
    put("t1");
    put("t2");
    removeThreadFromListCache("t1");
    assert.equal(getThreadCache("u1", 1, "t1", NOW), null);
    assert.ok(getThreadCache("u1", 1, "t2", NOW));
  });

  it("5분 이상 접근 없으면 제거, 접근하면 갱신", () => {
    put();
    assert.ok(getThreadCache("u1", 1, "t1", NOW + THREAD_CACHE_IDLE_MS - 1));
    assert.ok(getThreadCache("u1", 1, "t1", NOW + 2 * THREAD_CACHE_IDLE_MS - 2));
    put();
    assert.equal(getThreadCache("u1", 1, "t1", NOW + THREAD_CACHE_IDLE_MS), null);
  });

  it("30일 지난 메시지는 읽기·쓰기마다 제거", () => {
    const old = msg(0, false, NOW - 31 * 24 * 3600_000);
    put("t1", { messages: [old, ...seq(1, 3)] });
    assert.equal(getThreadCache("u1", 1, "t1", NOW)?.messages.length, 3);
    // 쓰기 시점에도 걸러진다
    put("t1", { messages: [old, ...seq(1, 2)] });
    assert.equal(getThreadCache("u1", 1, "t1", NOW)?.messages.length, 2);
  });

  it("방은 최대 5개(LRU), 메시지는 최신 100개 — 자르면 커서를 만들지 않는다", () => {
    for (let i = 0; i < THREAD_CACHE_MAX_ROOMS + 2; i += 1) put(`r${i}`, {}, NOW + i);
    assert.equal(getThreadCache("u1", 1, "r0", NOW + 10), null);
    assert.equal(getThreadCache("u1", 1, "r1", NOW + 10), null);
    assert.ok(getThreadCache("u1", 1, "r6", NOW + 10));
    put("big", { messages: seq(1, 150), olderCursor: "real" }, NOW + 20);
    const c = getThreadCache("u1", 1, "big", NOW + 21);
    assert.equal(c?.messages.length, THREAD_CACHE_MAX_MESSAGES);
    assert.equal(c?.messages[0].id, "m0051");
    assert.equal(c?.olderCursor, null);
    assert.equal(c?.olderKnown, false);
  });
});

describe("reconcileLatest", () => {
  const cached = (a: number, b: number, known = true) => ({ messages: seq(a, b), olderCursor: "cc", olderKnown: known });

  it("겹치면 병합하고 캐시의 확정 커서 유지, 중복 없음", () => {
    const r = reconcileLatest(cached(1, 5), { messages: seq(4, 8), olderCursor: "sv", hasMore: true });
    assert.deepEqual(r.messages.map((m) => m.id), seq(1, 8).map((m) => m.id));
    assert.equal(r.olderCursor, "cc");
  });

  it("겹치지 않으면(빈틈 가능) 최신 페이지와 서버 커서만 사용", () => {
    const r = reconcileLatest(cached(1, 5), { messages: seq(20, 25), olderCursor: "sv", hasMore: true });
    assert.deepEqual(r.messages.map((m) => m.id), seq(20, 25).map((m) => m.id));
    assert.equal(r.olderCursor, "sv");
  });

  it("캐시가 잘렸거나 서버에 이전이 없으면 서버 결과 사용", () => {
    assert.equal(reconcileLatest(cached(1, 5, false), { messages: seq(4, 8), olderCursor: "sv", hasMore: true }).olderCursor, "sv");
    const r = reconcileLatest(cached(1, 5), { messages: seq(4, 8), olderCursor: "sv", hasMore: false });
    assert.equal(r.olderCursor, null);
    assert.deepEqual(r.messages.map((m) => m.id), seq(4, 8).map((m) => m.id));
  });

  it("서버가 지운(만료) 메시지는 전체 조회 결과에서 사라진다", () => {
    const r = reconcileLatest(cached(1, 5), { messages: seq(3, 5), olderCursor: null, hasMore: false });
    assert.equal(r.messages.length, 3);
    assert.equal(mergeMessages(r.messages, [msg(5)]).length, 3);
  });
});

describe("채팅방 페이지 계약", () => {
  const src = readFileSync("src/app/chat/[threadId]/page.tsx", "utf8");
  it("복원·미확인 전송 제한·확정 후 저장·정리 경로 연결", () => {
    assert.match(src, /getThreadCache\(/);
    assert.match(src, /setThreadCache\(/);
    assert.match(src, /removeThreadCache\(threadId\)/);
    assert.match(src, /reconcileLatest\(/);
    assert.match(src, /unconfirmedRef\.current\) return/);
    assert.match(src, /ready: status === "ready" && !unconfirmed/);
    assert.match(src, /loadedFor\.current !== threadId/);
    assert.doesNotMatch(src, /disabled=\{!canSend \|\| unconfirmed\}/); // 작성(textarea)은 막지 않는다
  });
  it("잠정 상태에서는 과거 조회·읽음 조회를 막고, 응답은 시작 세대 기준으로 검증한다", () => {
    assert.match(src, /olderBusy \|\| unconfirmedRef\.current\) return/);
    assert.match(src, /disabled=\{olderBusy \|\| unconfirmed\}/);
    assert.match(src, /readCheckBusy\.current \|\| unconfirmedRef\.current\) return/);
    assert.equal((src.match(/epoch !== getAuthEpoch\(\)/g) ?? []).length >= 5, true); // 최신·이후·읽음·과거·전송
    assert.match(src, /stateEpoch\.current !== getAuthEpoch\(\)\) return/); // 저장은 확정 세대일 때만
  });
  it("첫 읽음 조회와 폴링은 같은 주기에 중복 조회하지 않는다", () => {
    assert.match(src, /lastReadCheckAt\.current < THREAD_POLL_MS \/ 2\) return/);
    assert.match(src, /readCheckBusy\.current/);
  });
  it("방·계정 전환 시 읽음 조회 잠금을 초기화한다", () => {
    const effect = src.slice(src.indexOf("방·계정이 바뀌면 이전 대화"), src.indexOf("화면을 떠난 뒤 도착하는 응답"));
    assert.match(effect, /readCheckBusy\.current = false/);
    assert.match(src, /if \(gen !== genRef\.current\) return; \/\/ 방·계정 변경/); // 이전 응답은 새 세대 상태에 영향 없음
  });
  it("같은 방에서 인증 세대만 바뀌면 다시 제한하고 재확인하되 초안은 지우지 않는다", () => {
    const block = src.slice(src.indexOf("stateEpoch.current !== epoch"), src.indexOf("const res = await loadLatestMessages"));
    assert.match(block, /setUnconfirmed\(true\)/);
    assert.match(block, /unconfirmedRef\.current = true/);
    assert.match(block, /readCheckBusy\.current = false/);
    assert.doesNotMatch(block, /setDraft/);
    assert.match(src, /immediateRead\.current = true/); // 확인 성공 뒤 읽음 재확인 연결
  });
  it("메모리 전용 — 브라우저 저장소를 쓰지 않는다", () => {
    const mod = readFileSync("src/lib/inquiryThreadCache.ts", "utf8");
    assert.doesNotMatch(mod, /localStorage|sessionStorage|document\.cookie|serviceWorker/);
  });
});
