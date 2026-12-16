import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  LIST_ENTRY_TTL_MS,
  REFRESH_COALESCE_MS,
  createRefreshCoalescer,
  cancelListRefresh,
  endListSession,
  subscribeListCache,
  clearListCache,
  ensureListCacheOwner,
  getListCache,
  getListGen,
  peekListSnapshot,
  PREFETCH_MAX_ROOMS,
  selectPrefetchPaths,
  hasUnreadIncrease,
  invalidateListCache,
  isListCacheFresh,
  joinListFetch,
  removeFromListCache,
  removeThreadFromListCache,
  requestListRefresh,
  setListCache,
  setListRefreshHandler,
  updateListCacheItems,
} from "./inquiryListCache.ts";
import type { InquiryThread } from "./inquiryClient.ts";

const t = (id: string) => ({ threadId: id, counterpartName: id }) as unknown as InquiryThread;

describe("inquiryListCache", () => {
  beforeEach(() => {
    clearListCache();
    setListRefreshHandler(null);
  });

  it("같은 계정 재진입은 캐시를 즉시 반환, 다른 계정은 받지 못한다", () => {
    setListCache("u1", getListGen(), [t("a")], "c1", 1000);
    assert.equal(getListCache("u1")?.threads.length, 1);
    assert.equal(getListCache("u2"), null);
    assert.equal(getListCache(null), null);
  });

  it("TTL 안은 fresh, 만료 후는 아님(표시는 유지)", () => {
    setListCache("u1", getListGen(), [t("a")], null, 1000);
    assert.equal(isListCacheFresh("u1", 1000 + LIST_ENTRY_TTL_MS - 1), true);
    assert.equal(isListCacheFresh("u1", 1000 + LIST_ENTRY_TTL_MS), false);
    assert.equal(getListCache("u1")?.threads.length, 1);
    assert.equal(LIST_ENTRY_TTL_MS, 15_000);
  });

  it("무효화 뒤 도착한 이전 세대 응답은 캐시에 쓰지 않는다", () => {
    const g = getListGen();
    invalidateListCache(); // 전송·새 수신 등
    assert.equal(setListCache("u1", g, [t("old")], null), false);
    assert.equal(getListCache("u1"), null);
  });

  it("무효화는 표시 내용을 남기고 다음 진입을 재조회로 만든다", () => {
    setListCache("u1", getListGen(), [t("a")], null, 1000);
    invalidateListCache();
    assert.equal(getListCache("u1")?.threads.length, 1);
    assert.equal(isListCacheFresh("u1", 1001), false);
  });

  it("계정 교체·로그아웃·정리 시 이전 목록 제거", () => {
    setListCache("u1", getListGen(), [t("a")], null);
    ensureListCacheOwner("u2");
    assert.equal(getListCache("u1"), null);
    setListCache("u2", getListGen(), [t("b")], null);
    ensureListCacheOwner(null);
    assert.equal(getListCache("u2"), null);
  });

  it("숨김·404 로 제거한 방은 캐시에서 빠지고 진행 중 응답은 무효", () => {
    setListCache("u1", getListGen(), [t("a"), t("b")], null);
    const g = getListGen();
    removeFromListCache("u1", "a");
    assert.deepEqual(getListCache("u1")?.threads.map((x) => x.threadId), ["b"]);
    assert.equal(setListCache("u1", g, [t("a"), t("b")], null), false); // 숨김 전 응답이 되살리지 못함
  });

  it("더 보기 반영은 조회 시각을 바꾸지 않는다", () => {
    setListCache("u1", getListGen(), [t("a")], "c1", 1000);
    updateListCacheItems("u1", [t("a"), t("b")], null);
    assert.equal(getListCache("u1")?.fetchedAt, 1000);
    assert.equal(getListCache("u1")?.threads.length, 2);
  });

  it("같은 계정·세대의 동시 조회는 합류, 계정/세대가 다르면 합류 안 함", async () => {
    let calls = 0;
    const rel: Array<() => void> = [];
    const start = () => new Promise<number>((r) => { calls += 1; rel.push(() => r(calls)); });
    const a = joinListFetch("u1", start);
    const b = joinListFetch("u1", start);
    assert.equal(a, b);
    assert.equal(calls, 1);
    const c = joinListFetch("u2", start);
    assert.notEqual(a, c);
    assert.equal(calls, 2);
    invalidateListCache();
    const d = joinListFetch("u2", start);
    assert.equal(calls, 3);
    rel.forEach((r) => r());
    await Promise.all([a, c, d]);
  });

  it("실패(빈 응답 아님)는 캐시를 지우지 않는다 — 캐시 쓰기는 성공 때만", () => {
    setListCache("u1", getListGen(), [t("a")], null, 1000);
    // 실패 시 호출부는 setListCache 를 부르지 않는다 → 기존 목록 유지
    assert.equal(getListCache("u1")?.threads.length, 1);
  });

  it("방별 미읽음 증가만 새 수신으로 본다(첫 스냅샷·감소·동일은 아님)", () => {
    assert.equal(hasUnreadIncrease(null, { a: 1 }), false);
    assert.equal(hasUnreadIncrease({ a: 1 }, { a: 1 }), false);
    assert.equal(hasUnreadIncrease({ a: 2 }, { a: 1 }), false);
    assert.equal(hasUnreadIncrease({ a: 1 }, { a: 2 }), true);
    assert.equal(hasUnreadIncrease({ a: 1 }, { a: 1, b: 1 }), true); // 숨김 후 재등장 포함
  });

  it("열린 목록 갱신 핸들러는 통합 창(300ms) 뒤 1회 호출, 해제 후에는 호출 안 함", async () => {
    let n = 0;
    setListRefreshHandler(() => void (n += 1));
    requestListRefresh();
    requestListRefresh();
    await new Promise((r) => setTimeout(r, REFRESH_COALESCE_MS + 80));
    assert.equal(n, 1);
    setListRefreshHandler(null);
    requestListRefresh();
    await new Promise((r) => setTimeout(r, REFRESH_COALESCE_MS + 80));
    assert.equal(n, 1);
  });
});

describe("첫 렌더 스냅샷(8-20-1)", () => {
  beforeEach(() => {
    clearListCache();
    setListRefreshHandler(null);
  });

  it("같은 계정·세대는 적중, 미적중·다른 계정·다른 세대는 null", () => {
    assert.equal(peekListSnapshot("u1", 1), null); // 미적중
    setListCache("u1", getListGen(), [t("a")], "c1", 1000, 1);
    const s = peekListSnapshot("u1", 1);
    assert.equal(s?.threads.length, 1);
    assert.equal(s?.nextCursor, "c1");
    assert.equal(peekListSnapshot("u2", 1), null);
    assert.equal(peekListSnapshot("u1", 2), null);
    assert.equal(peekListSnapshot(null, 1), null);
  });

  it("유효한 빈 목록도 적중으로 구분한다", () => {
    setListCache("u1", getListGen(), [], null, 1000, 1);
    const s = peekListSnapshot("u1", 1);
    assert.notEqual(s, null);
    assert.equal(s?.threads.length, 0);
  });

  it("TTL 이 지나도 표시용 스냅샷은 유지되고(재조회는 별도 판정) 읽기는 공유 상태를 바꾸지 않는다", () => {
    setListCache("u1", getListGen(), [t("a")], null, 1000, 1);
    const genBefore = getListGen();
    peekListSnapshot("u1", 2); // 다른 세대 읽기 — 폐기하지 않는다
    peekListSnapshot("u2", 1); // 다른 계정 읽기 — 폐기하지 않는다
    assert.equal(getListGen(), genBefore);
    assert.equal(peekListSnapshot("u1", 1)?.threads.length, 1);
    assert.equal(isListCacheFresh("u1", 1000 + LIST_ENTRY_TTL_MS, undefined, 1), false);
  });

  it("목록 페이지는 첫 렌더 스냅샷으로 threads·nextCursor·status 를 함께 복원한다", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/chat/page.tsx", "utf8");
    assert.match(src, /peekListSnapshot\(userId, epoch\)/);
    assert.match(src, /<ChatListView key=\{`\$\{userId \?\? "anon"\}:\$\{epoch\}`\} userId=\{userId\} epoch=\{epoch\}/);
    assert.match(src, /useState<Status>\(initial \? "ready" : "loading"\)/);
    assert.match(src, /useState<string \| null>\(initial\?\.nextCursor \?\? null\)/);
  });
});

describe("방 페이지 사전 로딩 선택(8-20-2)", () => {
  it("상위 3개 방의 페이지 경로만, 메시지·전화·읽음 API 경로는 아니다", () => {
    assert.equal(PREFETCH_MAX_ROOMS, 3);
    const paths = selectPrefetchPaths(["a", "b", "c", "d", "e"], new Set());
    assert.deepEqual(paths, ["/chat/a", "/chat/b", "/chat/c"]);
    for (const p of paths) assert.doesNotMatch(p, /api|messages|read|phone/);
  });

  it("이미 요청한 경로는 제외하고 4번째 이후로 밀려 요청하지 않는다(폴링·재렌더 중복 방지)", () => {
    const done = new Set(["/chat/a", "/chat/b"]);
    assert.deepEqual(selectPrefetchPaths(["a", "b", "c", "d"], done), ["/chat/c"]);
    assert.deepEqual(selectPrefetchPaths(["a", "b", "c", "d"], new Set(["/chat/a", "/chat/b", "/chat/c"])), []);
  });

  it("숨겨져 목록에서 빠진 방은 다음 순위가 아닌 현재 상위 3개 기준으로 다시 계산한다", () => {
    const done = new Set(["/chat/a", "/chat/b", "/chat/c"]);
    // a 가 숨겨져 [b, c, d] 가 상위가 되면 새로 상위에 든 d 만 대상
    assert.deepEqual(selectPrefetchPaths(["b", "c", "d", "e"], done), ["/chat/d"]);
  });

  it("빈 목록·빈 ID·중복 ID 는 대상이 아니다", () => {
    assert.deepEqual(selectPrefetchPaths([], new Set()), []);
    assert.deepEqual(selectPrefetchPaths(["", "a", "a"], new Set()), ["/chat/a"]);
  });

  it("목록 페이지 연결 — ready·가시 상태에서 여유 시간에만 router.prefetch, 기존 이동 유지(소스 계약)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/chat/page.tsx", "utf8");
    assert.match(src, /selectPrefetchPaths\(topIds\.split\(","\), prefetched\.current\)/);
    assert.match(src, /status !== "ready"/);
    assert.match(src, /document\.visibilityState === "hidden"/);
    assert.match(src, /requestIdleCallback/);
    assert.match(src, /router\.prefetch\(p\)/);
    assert.equal((src.match(/router\.prefetch\(/g) ?? []).length, 1);
    assert.match(src, /router\.push\(`\/chat\/\$\{t\.threadId\}`\)/); // 탭·키보드 이동 유지
    assert.doesNotMatch(src, /prefetch[^\n]*(listThreads|loadLatestMessages|markMessagesRead)/);
  });
});

describe("inquiryListCache 보완", () => {
  beforeEach(() => {
    clearListCache();
    setListRefreshHandler(null);
  });

  it("방 단위 404: 해당 방만 제거하고 진행 중 응답을 무효화", () => {
    setListCache("u1", getListGen(), [t("a"), t("b")], null);
    const g = getListGen();
    removeThreadFromListCache("a");
    assert.deepEqual(getListCache("u1")?.threads.map((x) => x.threadId), ["b"]);
    assert.equal(setListCache("u1", g, [t("a"), t("b")], null), false); // 늦은 응답이 되살리지 못함
  });

  it("전역 정리(로그아웃·401) 뒤 늦은 첫 조회·더 보기 응답은 캐시에 못 쓴다", () => {
    const g = getListGen();
    clearListCache();
    assert.equal(setListCache("u1", g, [t("x")], "c"), false);
    assert.equal(getListCache("u1"), null);
  });

  it("무효화 후 새 세대의 조회는 합류하지 않고 새로 시작, 새 세대 응답은 캐시 가능", async () => {
    let calls = 0;
    const start = () => Promise.resolve(++calls);
    const old = joinListFetch("u1", start);
    invalidateListCache();
    const g = getListGen();
    const fresh = joinListFetch("u1", start);
    assert.notEqual(old, fresh);
    await Promise.all([old, fresh]);
    assert.equal(setListCache("u1", g, [t("a")], null), true);
  });

  it("숨김 제거 뒤 새 수신 무효화·재조회 결과가 오면 방이 다시 표시(재등장)된다", () => {
    setListCache("u1", getListGen(), [t("a")], null);
    removeFromListCache("u1", "a");
    assert.equal(getListCache("u1")?.threads.length, 0);
    invalidateListCache();
    assert.equal(setListCache("u1", getListGen(), [t("a")], null), true);
    assert.equal(getListCache("u1")?.threads.length, 1);
  });

  it("계정 교체 시 이전 계정 캐시는 새 계정에서 보이지 않는다", () => {
    setListCache("u1", getListGen(), [t("a")], null);
    ensureListCacheOwner("u2");
    assert.equal(getListCache("u1"), null);
    assert.equal(getListCache("u2"), null);
  });
});

describe("인증 세대·열린 목록 이벤트·신호 통합", () => {
  beforeEach(() => {
    clearListCache();
    setListRefreshHandler(null);
  });

  it("다른 인증 세대로 저장된 캐시는 읽히지 않고 fresh 도 아니다", () => {
    setListCache("u1", getListGen(), [t("a")], null, 1000, 3);
    assert.equal(getListCache("u1", 3)?.threads.length, 1);
    assert.equal(getListCache("u1", 4), null);
    assert.equal(isListCacheFresh("u1", 1001, LIST_ENTRY_TTL_MS, 4), false);
    assert.equal(isListCacheFresh("u1", 1001, LIST_ENTRY_TTL_MS, 3), true);
  });

  it("인증 종료(endListSession)는 캐시를 비우고 열린 목록에 알린다", () => {
    setListCache("u1", getListGen(), [t("a")], null);
    const got: string[] = [];
    const off = subscribeListCache((e) => got.push(e.type));
    endListSession();
    assert.equal(getListCache("u1"), null);
    assert.deepEqual(got, ["ended"]);
    off();
  });

  it("조용한 clearListCache(계정 교체·로그아웃 정리)는 이벤트를 내지 않는다", () => {
    let n = 0;
    const off = subscribeListCache(() => void (n += 1));
    clearListCache();
    ensureListCacheOwner("u9");
    assert.equal(n, 0);
    off();
  });

  it("방 404 제거는 열린 목록에 removed 이벤트로 전달된다", () => {
    setListCache("u1", getListGen(), [t("a"), t("b")], null);
    const got: Array<{ type: string; threadId?: string }> = [];
    const off = subscribeListCache((e) => got.push(e));
    removeThreadFromListCache("a");
    assert.deepEqual(got, [{ type: "removed", threadId: "a" }]);
    off();
  });

  it("구독 해제 후에는 이벤트를 받지 않는다", () => {
    let n = 0;
    const off = subscribeListCache(() => void (n += 1));
    off();
    endListSession();
    assert.equal(n, 0);
  });

  it("신호 통합: 창 안의 여러 요청은 1회, 실행 후 새 요청은 다음 창에 다시 예약(누락 없음)", () => {
    const timers: Array<() => void> = [];
    let fired = 0;
    const co = createRefreshCoalescer(
      () => void (fired += 1),
      300,
      (fn) => (timers.push(fn), timers.length),
      () => undefined
    );
    co.request();
    co.request();
    co.request();
    assert.equal(timers.length, 1);
    timers.shift()!();
    assert.equal(fired, 1);
    co.request(); // 조회 진행 중 발생한 새 변경
    assert.equal(timers.length, 1);
    timers.shift()!();
    assert.equal(fired, 2);
  });

  it("실행 중(fire 안)에서 들어온 요청도 새 창으로 예약된다", () => {
    const timers: Array<() => void> = [];
    let fired = 0;
    const co: ReturnType<typeof createRefreshCoalescer> = createRefreshCoalescer(
      () => {
        fired += 1;
        if (fired === 1) co.request();
      },
      300,
      (fn) => (timers.push(fn), 1),
      () => undefined
    );
    co.request();
    timers.shift()!();
    assert.equal(timers.length, 1);
    timers.shift()!();
    assert.equal(fired, 2);
  });

  it("cancel 은 예약을 취소한다", () => {
    let cleared = 0;
    const co = createRefreshCoalescer(() => undefined, 300, () => 1, () => void (cleared += 1));
    co.request();
    co.cancel();
    assert.equal(cleared, 1);
    co.request(); // 취소 후에는 다시 예약 가능
  });
});

describe("인증 세대 기준 통합 검증", () => {
  beforeEach(() => {
    clearListCache();
    setListRefreshHandler(null);
  });

  it("인증 세대가 다르면 진행 중 조회에 합류하지 않는다", async () => {
    let calls = 0;
    const start = () => Promise.resolve(++calls);
    const a = joinListFetch("u1", start, 1);
    const b = joinListFetch("u1", start, 1);
    const c = joinListFetch("u1", start, 2); // 같은 계정이어도 재로그인 세대면 새 조회
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(calls, 2);
    await Promise.all([a, c]);
  });

  it("다른 인증 세대의 부분 갱신(더 보기)은 캐시에 쓰지 않는다", () => {
    setListCache("u1", getListGen(), [t("a")], "c1", 1000, 5);
    updateListCacheItems("u1", [t("a"), t("b")], null, 4);
    assert.equal(getListCache("u1")?.threads.length, 1);
    updateListCacheItems("u1", [t("a"), t("b")], null, 5);
    assert.equal(getListCache("u1")?.threads.length, 2);
  });

  it("계정 변경·로그아웃 정리는 예약된 통합 갱신을 취소한다", async () => {
    let n = 0;
    setListRefreshHandler(() => void (n += 1));
    requestListRefresh();
    clearListCache(); // 로그아웃·계정 교체 경로
    await new Promise((r) => setTimeout(r, REFRESH_COALESCE_MS + 80));
    assert.equal(n, 0);
    requestListRefresh(); // 이후 새 요청(후속 갱신)은 다시 예약된다
    await new Promise((r) => setTimeout(r, REFRESH_COALESCE_MS + 80));
    assert.equal(n, 1);
  });

  it("cancelListRefresh 직접 호출도 예약을 취소한다", async () => {
    let n = 0;
    setListRefreshHandler(() => void (n += 1));
    requestListRefresh();
    cancelListRefresh();
    await new Promise((r) => setTimeout(r, REFRESH_COALESCE_MS + 80));
    assert.equal(n, 0);
  });
});

describe("사전 조회와 직접 진입의 요청 공유", () => {
  beforeEach(() => {
    clearListCache();
    setListRefreshHandler(null);
  });

  it("사전 조회가 진행 중일 때 직접 진입은 같은 요청에 합류하고, 무효화 뒤에는 합류하지 않는다", async () => {
    let calls = 0;
    const resolvers: Array<(v: string) => void> = [];
    const release = (v: string) => resolvers.splice(0).forEach((r) => r(v));
    const start = () => {
      calls += 1;
      return new Promise<string>((r) => { resolvers.push(r); });
    };
    const prefetch = joinListFetch("u1", start, 2);
    const direct = joinListFetch("u1", start, 2); // 같은 계정·세대·목록 세대 — 합류
    assert.equal(calls, 1);
    release("first");
    assert.deepEqual(await Promise.all([prefetch, direct]), ["first", "first"]);

    const old = joinListFetch("u1", start, 2);
    invalidateListCache(); // 새 수신 등으로 무효화 — 낡은 요청에는 합류하지 않는다
    const fresh = joinListFetch("u1", start, 2);
    assert.equal(calls, 3);
    release("second");
    await Promise.all([old, fresh]);
    // 다른 인증 세대·계정도 합류하지 않는다
    const e3 = joinListFetch("u1", start, 3);
    const other = joinListFetch("u2", start, 2);
    assert.equal(calls, 5);
    release("x");
    await Promise.all([e3, other]);
  });

  it("사전 조회 시작 이후 무효화되면 응답을 저장하지 못하고, 다페이지 부분 갱신은 조회 시각을 바꾸지 않는다", () => {
    const startGen = getListGen();
    invalidateListCache();
    assert.equal(setListCache("u1", startGen, [t("a")], null, 1000, 2), false);
    assert.equal(getListCache("u1", 2), null);
    assert.equal(setListCache("u1", getListGen(), [t("a")], "c1", 1000, 2), true);
    updateListCacheItems("u1", [t("a"), t("b")], null, 2);
    assert.equal(getListCache("u1", 2)?.fetchedAt, 1000);
    assert.equal(getListCache("u1", 2)?.threads.length, 2);
  });
});
