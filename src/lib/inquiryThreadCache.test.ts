import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import {
  THREAD_CACHE_IDLE_MS,
  THREAD_CACHE_MAX_MESSAGES,
  THREAD_CACHE_MAX_ROOMS,
  clearThreadCache,
  getThreadCache,
  joinLatest,
  warmThread,
  peekThreadCache,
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

  it("30분 이상 접근 없으면 제거, 접근하면 갱신", () => {
    assert.equal(THREAD_CACHE_IDLE_MS, 1_800_000);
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

  it("방은 최대 10개(LRU), 메시지는 최신 100개 — 자르면 커서를 만들지 않는다", () => {
    assert.equal(THREAD_CACHE_MAX_ROOMS, 10);
    for (let i = 0; i < THREAD_CACHE_MAX_ROOMS + 2; i += 1) put(`r${i}`, {}, NOW + i);
    assert.equal(getThreadCache("u1", 1, "r0", NOW + 10), null);
    assert.equal(getThreadCache("u1", 1, "r1", NOW + 10), null);
    assert.ok(getThreadCache("u1", 1, "r11", NOW + 12));
    put("big", { messages: seq(1, 150), olderCursor: "real" }, NOW + 20);
    const c = getThreadCache("u1", 1, "big", NOW + 21);
    assert.equal(c?.messages.length, THREAD_CACHE_MAX_MESSAGES);
    assert.equal(c?.messages[0].id, "m0051");
    assert.equal(c?.olderCursor, null);
    assert.equal(c?.olderKnown, false);
  });
  it("첫 전송 응답으로 인계한 1개 메시지는 앞 페이지를 모르는 상태로 저장한다", () => {
    put("first", { messages: seq(5, 5), olderCursor: null, olderKnown: false });
    const c = getThreadCache("u1", 1, "first", NOW);
    assert.equal(c?.olderKnown, false);
    assert.equal(c?.messages.length, 1);
  });

  it("같은 방의 사전 조회와 진입만 합류하고 다른 인증 세대와 완료 응답은 분리", async () => {
    const owner = { userId: "u", epoch: 1 };
    let calls = 0;
    const load = async () => {
      calls++;
      return { ok: false as const, status: 500, message: "retry" };
    };
    const a = joinLatest("t", owner, load);
    assert.equal(a, joinLatest("t", owner, load));
    assert.notEqual(a, joinLatest("t", { ...owner, epoch: 2 }, load));
    await a;
    await joinLatest("t", owner, load);
    assert.equal(calls, 3);
  });

  it("동시 두 방 제한 및 숨김·로그아웃 이후 늦은 사전 조회 폐기", async () => {
    const owner = { userId: "u", epoch: 1 };
    let calls = 0;
    const run = (id: string) => warmThread(id, owner, () => true, async () => {
      calls++;
      return { ...owner, threadId: id, thread: { ...thread(id), lastMessageAt: new Date().toISOString() },
        messages: [], olderCursor: null, newestCursor: "cursor", readIds: [], readCheckedAt: 0 };
    });
    const tasks = [run("a"), run("a"), run("b"), run("c")];
    removeThreadCache("a");
    await Promise.all(tasks);
    assert.equal(calls, 2);
    assert.equal(peekThreadCache("u", 1, "a"), null);
    assert.equal(peekThreadCache("u", 1, "b")?.newestCursor, "cursor");
    const late = run("c");
    clearThreadCache();
    await late;
    assert.equal(peekThreadCache("u", 1, "c"), null);
  });

});

describe("peekThreadCache — 첫 렌더 읽기 전용 스냅샷(8-20-1)", () => {
  beforeEach(() => clearThreadCache());

  it("같은 계정·세대·방은 적중하고 전화번호는 비어 있다", () => {
    put("t1", { readIds: ["M0001"], olderCursor: "c9" });
    const c = peekThreadCache("u1", 1, "t1", NOW + 1000);
    assert.equal(c?.messages.length, 5);
    assert.equal(c?.olderCursor, "c9");
    assert.deepEqual(c?.readIds, ["m0001"]);
    assert.equal(c?.thread.counterpartPhone, null);
  });

  it("미적중·다른 계정·세대·방은 null 이며 불일치 항목을 폐기하지 않는다", () => {
    assert.equal(peekThreadCache("u1", 1, "t1", NOW), null);
    put();
    assert.equal(peekThreadCache("u2", 1, "t1", NOW), null);
    assert.equal(peekThreadCache("u1", 2, "t1", NOW), null);
    assert.equal(peekThreadCache("u1", 1, "t2", NOW), null);
    assert.equal(peekThreadCache(null, 1, "t1", NOW), null);
    assert.equal(peekThreadCache("u1", 1, "t1", NOW)?.messages.length, 5); // 읽기만으로 폐기되지 않음
  });

  it("빈 방도 유효한 적중으로 구분한다", () => {
    put("t1", { messages: [], olderCursor: null });
    const c = peekThreadCache("u1", 1, "t1", NOW);
    assert.notEqual(c, null);
    assert.equal(c?.messages.length, 0);
  });

  it("유휴 30분 이상·30일 지난 메시지는 적중하지 않거나 걸러낸다", () => {
    put();
    assert.equal(peekThreadCache("u1", 1, "t1", NOW + THREAD_CACHE_IDLE_MS), null);
    put("t2", { messages: [msg(1, false, NOW - 31 * 24 * 3600_000), msg(2)] });
    assert.equal(peekThreadCache("u1", 1, "t2", NOW)?.messages.length, 1);
  });

  it("순수성 — 접근 시각·항목 수·만료 정리를 바꾸지 않는다", () => {
    put("t1");
    put("t2", {}, NOW - THREAD_CACHE_IDLE_MS + 1000); // 곧 만료될 항목
    peekThreadCache("u1", 1, "t1", NOW + THREAD_CACHE_IDLE_MS - 1); // t1 은 아직 유효
    peekThreadCache("u1", 1, "t2", NOW + 10 * THREAD_CACHE_IDLE_MS); // 만료 판정만, 삭제 없음
    // peek 가 lastAccess 를 갱신했다면 이후 getThreadCache 가 t1 을 살려 둘 것 — 갱신 없음을 확인
    assert.equal(getThreadCache("u1", 1, "t1", NOW + THREAD_CACHE_IDLE_MS), null);
  });

  const oldThread = (id = "t1"): InquiryThread => ({ ...thread(id), lastMessageAt: new Date(NOW - 31 * 24 * 3600_000).toISOString() });

  it("보관 기간(30일)이 지난 방은 peek/get 모두 복원하지 않고, 유효한 빈 방과 구별한다", () => {
    put("old", { thread: oldThread("old"), messages: [] });
    put("empty", { messages: [] });
    assert.equal(peekThreadCache("u1", 1, "old", NOW), null);
    assert.notEqual(peekThreadCache("u1", 1, "empty", NOW), null);
    assert.equal(getThreadCache("u1", 1, "old", NOW), null);
    assert.notEqual(getThreadCache("u1", 1, "empty", NOW), null);
  });

  it("peek 는 만료 방을 삭제하지 않고 get 이 정리한다", () => {
    put("old", { thread: oldThread("old") });
    assert.equal(peekThreadCache("u1", 1, "old", NOW), null);
    // 삭제 여부 확인 — 만료 판정이 풀리는 과거 시각에서는 아직 남아 있다
    assert.notEqual(peekThreadCache("u1", 1, "old", NOW - 10 * 24 * 3600_000), null);
    assert.equal(getThreadCache("u1", 1, "old", NOW), null);
    assert.equal(peekThreadCache("u1", 1, "old", NOW - 10 * 24 * 3600_000), null);
  });

  it("소유 경계가 바뀌면 첫 렌더 스냅샷은 이전 계정·세대·방의 상태를 내지 않는다", () => {
    put("t1", { userId: "u1", epoch: 1 });
    for (const [u, e, id] of [["u2", 1, "t1"], ["u1", 2, "t1"], ["u1", 1, "t9"], [null, 1, "t1"]] as const) {
      assert.equal(peekThreadCache(u, e, id, NOW), null);
    }
    assert.equal(peekThreadCache("u1", 1, "t1", NOW)?.threadId, "t1");
  });

  it("페이지는 소유 경계를 key 로 지정해 본문을 새로 마운트한다", () => {
    const room = readFileSync("src/app/chat/[threadId]/page.tsx", "utf8");
    const list = readFileSync("src/app/chat/page.tsx", "utf8");
    assert.match(room, /<ChatThreadView\s+key=\{`\$\{userId \?\? "anon"\}:\$\{params\.threadId\}`\}/);
    assert.match(list, /<ChatListView key=\{`\$\{userId \?\? "anon"\}:\$\{epoch\}`\}/);
  });

  it("방 페이지는 첫 렌더 스냅샷으로 방 상태 전체를 복원하고 빈 방도 적중으로 본다", () => {
    const src = readFileSync("src/app/chat/[threadId]/page.tsx", "utf8");
    assert.match(src, /peekThreadCache\(userId, epoch, threadId\)/); // 래퍼가 내려준 epoch props 기준
    assert.match(src, /useState\(Boolean\(initial\)\)/);
    assert.match(src, /useState<Status>\(initial \? "ready" : "loading"\)/);
    assert.doesNotMatch(src, /cached\.messages\.length > 0/);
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
    assert.match(src, /unconfirmedNow\(\)\) return/);
    assert.match(src, /ready: status === "ready" && !unconfirmedView/);
    assert.match(src, /loadedFor\.current !== threadId/);
    assert.doesNotMatch(src, /disabled=\{!canSend \|\| unconfirmed\}/); // 작성(textarea)은 막지 않는다
  });
  it("잠정 상태에서는 과거 조회·읽음 조회를 막고, 응답은 시작 세대 기준으로 검증한다", () => {
    assert.match(src, /olderBusy \|\| unconfirmedNow\(\)\) return/);
    assert.match(src, /disabled=\{olderBusy \|\| unconfirmedView\}/);
    assert.match(src, /if \(!userId \|\| unconfirmedNow\(\)\) return/);
    assert.match(src, /if \(readCheckBusy\.current\) \{ pendingReadCheck\.current = true; return; \}/);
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
    const block = src.slice(src.indexOf("newestRef.current !== null && stateEpoch.current !== epoch"), src.indexOf("const res = await loadLatestMessages"));
    assert.match(block, /setUnconfirmed\(true\)/);
    assert.match(block, /unconfirmedRef\.current = true/);
    assert.match(block, /readCheckBusy\.current = false/);
    assert.doesNotMatch(block, /setDraft/);
    assert.match(src, /immediateRead\.current = true/); // 확인 성공 뒤 읽음 재확인 연결
  });
  it("인증 세대 변경 — 렌더 단계 잠정 판정과 즉시 재확인·요청 소유권(소스 계약)", () => {
    // 렌더 단계: effect 전에도 확정 세대 불일치를 잠정으로 보고 UI·조작 경로를 함께 제한
    assert.match(src, /const epochStale = stateEpoch\.current !== null && stateEpoch\.current !== epoch/);
    assert.match(src, /const unconfirmedView = unconfirmed \|\| epochStale/);
    assert.match(src, /stateEpoch\.current !== getAuthEpoch\(\)\) unconfirmedRef\.current = true/);
    assert.match(src, /canSubmit = [^;]*!unconfirmedView/);
    assert.match(src, /phoneStatus\(thread, latestEff\)/);
    // effect: 세대가 바뀌면 즉시 잠정 전환 + 지연 없는 재조회, 같은 세대는 건너뜀, 초안은 건드리지 않음
    const eff = src.slice(src.indexOf("seenEpoch.current === epoch"), src.indexOf("}, [epoch, refresh]"));
    assert.ok(eff.length > 0 && eff.length < 2000);
    assert.match(eff, /newestRef\.current = null/);
    assert.match(eff, /setUnconfirmed\(true\)/);
    assert.match(eff, /readCheckBusy\.current = false/);
    assert.match(eff, /outboxFail\(/);
    assert.doesNotMatch(eff, /setDraft/);
    // 요청 소유권: 이전 요청의 finally·읽음·전송 완료가 새 요청의 잠금을 풀지 못한다
    assert.match(src, /token === reqSeq\.current\) \{\s*inFlight\.current = false/);
    assert.match(src, /tok !== readSeq\.current\) return/);
    assert.match(src, /token !== sendSeq\.current\) return/);
  });
  it("인증 세대 변경 — 읽음 저장 큐·관찰기 재연결, 과거 조회 소유권, 재전송은 실제 조작 시 세대 확인", () => {
    assert.match(src, /\[threadId, userId, epoch, commitRead, fail\]/); // 큐 effect: 세대 변경 시 dispose 후 재생성
    assert.match(src, /\[shownMessages, status, threadId, userId, epoch, commitRead, unconfirmedView\]/); // 잠정 캐시 확인 뒤 관찰기도 재연결
    assert.match(src, /olderTok !== olderSeq\.current\) return/);
    const eff = src.slice(src.indexOf("seenEpoch.current === epoch"), src.indexOf("}, [epoch, refresh]"));
    assert.match(eff, /olderSeq\.current \+= 1/);
    assert.match(eff, /setOlderBusy\(false\)/);
    assert.doesNotMatch(eff, /setDraft/);
    assert.match(src, /ready: status === "ready" && !unconfirmedNow\(\)/); // dispatchAllowed(재전송 포함)
    // 읽음 저장은 최신 확인 전(잠정)에는 큐로 보내지 않는다
    const commit = src.slice(src.indexOf("const commitRead"), src.indexOf("}, [unconfirmedNow]"));
    assert.match(commit, /unconfirmedNow\(\)\) return/);
  });
  it("메모리 전용 — 브라우저 저장소를 쓰지 않는다", () => {
    const mod = readFileSync("src/lib/inquiryThreadCache.ts", "utf8");
    assert.doesNotMatch(mod, /localStorage|sessionStorage|document\.cookie|serviceWorker/);
  });
});
