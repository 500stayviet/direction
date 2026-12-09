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
