import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import {
  LIST_FIRST_PAGE_SIZE,
  PREFETCH_ROOM_MAX,
  isDataSaverOn,
  prefetchChatInbox,
  resetChatPrefetch,
  roomNeedsPrefetch,
  selectPrefetchRooms,
  type PrefetchEnv,
} from "./inquiryPrefetch";
import {
  clearListCache,
  getListCache,
  getListGen,
  invalidateListCache,
  removeThreadFromListCache,
  setListCache,
} from "./inquiryListCache";
import {
  clearMatchSummaries,
  clearThreadCache,
  newestMatchSummary,
  peekMatchSummary,
  peekMatchSummaryAt,
  peekThreadCache,
  rememberMatchSummary,
  setThreadCache,
  warmThread,
} from "./inquiryThreadCache";
import type { InquiryMessage, InquiryThread } from "./inquiryClient";

const nowIso = () => new Date().toISOString();
const m = (id: string): InquiryMessage => ({ id, mine: false, body: "x", createdAt: nowIso() });
const BASE = Date.now() - 60_000;
/** 한 글자 id 는 알파벳 순서대로 최근 → 오래된 순(정렬 후에도 a, b, c … 순서 유지) */
const th = (id: string, over: Partial<InquiryThread> = {}): InquiryThread =>
  ({
    threadId: id,
    counterpartName: id,
    lastMessageAt: new Date(BASE - (id.length === 1 ? (id.codePointAt(0)! - 97) * 1000 : 0)).toISOString(),
    lastMessage: m(`${id}-m1`),
    ...over,
  }) as unknown as InquiryThread;
const ok = (threads: InquiryThread[], nextCursor: string | null = null) => ({ ok: true as const, threads, nextCursor });

function env(over: Partial<PrefetchEnv> = {}): PrefetchEnv & { prepared: string[]; fetches: number } {
  const state = { prepared: [] as string[], fetches: 0 };
  const e: PrefetchEnv = {
    userId: "u1",
    epoch: 3,
    getEpoch: () => 3,
    active: () => true,
    fetchList: async () => {
      state.fetches += 1;
      return ok([th("a"), th("b"), th("c"), th("d")]);
    },
    prepareRoom: async (id) => {
      state.prepared.push(id);
    },
    ...over,
  };
  return Object.defineProperties(e, {
    prepared: { get: () => state.prepared },
    fetches: { get: () => state.fetches },
  }) as PrefetchEnv & { prepared: string[]; fetches: number };
}

describe("inquiryPrefetch — 채팅 목록·최근 방 사전 준비", () => {
  beforeEach(() => {
    clearListCache();
    clearThreadCache();
    resetChatPrefetch();
  });

  it("목록 첫 페이지를 한 번 받아 저장하고 최근 방 3개만 순서대로 준비한다", async () => {
    let running = 0;
    let maxRunning = 0;
    const order: string[] = [];
    const e = env({
      prepareRoom: async (id) => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 1));
        running -= 1;
        order.push(id);
      },
    });
    const out = await prefetchChatInbox(e);
    assert.equal(out.list, "fetched");
    assert.deepEqual(out.rooms, ["a", "b", "c"]);
    assert.deepEqual(order, ["a", "b", "c"]);
    assert.equal(PREFETCH_ROOM_MAX, 3);
    assert.equal(maxRunning, 1); // 순차 준비
    assert.equal(e.fetches, 1);
    assert.equal(getListCache("u1", 3)?.threads.length, 4);
    assert.ok((getListCache("u1", 3)?.fetchedAt ?? 0) > 0);
  });

  it("같은 사용자·인증 세대는 한 번만 시도한다(홈 복귀마다 재조회 금지)", async () => {
    const e = env();
    await prefetchChatInbox(e);
    const again = await prefetchChatInbox(e);
    assert.equal(again.list, "skipped");
    assert.equal(e.fetches, 1);
    // 인증 세대가 바뀌면 새로 준비 가능
    const next = env({ epoch: 4, getEpoch: () => 4 });
    assert.equal((await prefetchChatInbox(next)).list, "fetched");
    // 시도 기록을 비우면(로그아웃·계정 변경) 다시 준비 가능
    resetChatPrefetch();
    clearListCache();
    assert.equal((await prefetchChatInbox(e)).list, "fetched");
  });

  it("신선한 목록은 재사용하고 조회하지 않는다", async () => {
    setListCache("u1", getListGen(), [th("a"), th("b")], null, Date.now(), 3);
    const e = env();
    const out = await prefetchChatInbox(e);
    assert.equal(out.list, "reused");
    assert.equal(e.fetches, 0);
    assert.deepEqual(out.rooms, ["a", "b"]);
  });

  it("여러 페이지를 이미 불러온 목록은 첫 페이지로 줄이지 않는다", async () => {
    const many = Array.from({ length: LIST_FIRST_PAGE_SIZE + 5 }, (_, i) => th(`t${i}`));
    setListCache("u1", getListGen(), many, "cur", 1, 3); // 오래된(만료) 목록
    const e = env();
    const out = await prefetchChatInbox(e);
    assert.equal(out.list, "reused");
    assert.equal(e.fetches, 0);
    assert.equal(getListCache("u1", 3)?.threads.length, LIST_FIRST_PAGE_SIZE + 5);
  });

  it("만료된 한 페이지 목록은 새 첫 페이지로 교체한다", async () => {
    setListCache("u1", getListGen(), [th("old")], null, 1, 3);
    const e = env();
    assert.equal((await prefetchChatInbox(e)).list, "fetched");
    assert.equal(getListCache("u1", 3)?.threads[0].threadId, "a");
  });

  it("보이지 않거나 홈이 아니면(active=false) 요청하지 않는다", async () => {
    const e = env({ active: () => false });
    const out = await prefetchChatInbox(e);
    assert.equal(out.list, "skipped");
    assert.equal(e.fetches, 0);
    assert.equal(getListCache("u1", 3), null);
  });

  it("조회 중 화면 이동·인증 변경이 생기면 응답을 쓰지 않고 방도 준비하지 않으며 다음에 다시 시도할 수 있다", async () => {
    let active = true;
    const e = env({
      fetchList: async () => {
        active = false; // 응답 전에 홈을 벗어남
        return ok([th("a")]);
      },
      active: () => active,
    });
    const out = await prefetchChatInbox(e);
    assert.deepEqual(out, { list: "skipped", rooms: [] });
    assert.equal(getListCache("u1", 3), null);
    assert.equal(e.prepared.length, 0);
    const retry = env();
    assert.equal((await prefetchChatInbox(retry)).list, "fetched");

    resetChatPrefetch();
    clearListCache();
    let epoch = 3;
    const swapped = env({
      getEpoch: () => epoch,
      fetchList: async () => {
        epoch = 4; // 응답 전에 인증 세대 변경
        return ok([th("a")]);
      },
    });
    await prefetchChatInbox(swapped);
    assert.equal(getListCache("u1", 3), null);
    assert.equal(getListCache("u1", 4), null);
    assert.equal(swapped.prepared.length, 0);
  });

  it("조회 중 목록이 무효화되면 낡은 응답을 저장하지 않는다", async () => {
    const e = env({
      fetchList: async () => {
        invalidateListCache();
        return ok([th("a")]);
      },
    });
    const out = await prefetchChatInbox(e);
    assert.equal(out.list, "stale");
    assert.equal(out.rooms.length, 0);
    assert.equal(getListCache("u1", 3), null);
  });

  it("일시 실패는 아무것도 저장하지 않고 재시도를 허용, 401 은 캐시를 정리한다", async () => {
    const fail = env({ fetchList: async () => ({ ok: false as const, status: 500, message: "e" }) });
    assert.equal((await prefetchChatInbox(fail)).list, "failed");
    assert.equal(getListCache("u1", 3), null);
    assert.equal((await prefetchChatInbox(env())).list, "fetched"); // 일시 실패 뒤 재시도

    resetChatPrefetch();
    setListCache("u1", getListGen(), [th("zz")], null, 1, 3);
    const auth = env({ fetchList: async () => ({ ok: false as const, status: 401, message: "no" }) });
    assert.equal((await prefetchChatInbox(auth)).list, "failed");
    assert.equal(getListCache("u1", 3), null); // 이전 내용 제거
    assert.equal((await prefetchChatInbox(env())).list, "skipped"); // 인증 실패 세대는 다시 시도하지 않는다
  });

  it("방 캐시의 최신 메시지가 목록과 같으면 준비를 생략한다", async () => {
    const list = [th("a"), th("b"), th("c")];
    setThreadCache({
      userId: "u1", epoch: 3, threadId: "a", thread: list[0], messages: [m("a-m1")],
      olderCursor: null, readIds: [], readCheckedAt: 0,
    });
    const e = env({ fetchList: async () => ok(list) });
    const out = await prefetchChatInbox(e);
    assert.deepEqual(out.rooms, ["b", "c"]);
  });

  it("종료·만료·중복 방은 준비 대상이 아니다", () => {
    const old = th("old", { lastMessageAt: "2020-01-01T00:00:00.000Z" });
    const picked = selectPrefetchRooms([th("a", { closed: true }), old, th("b"), th("b"), th("c"), th("d"), th("e")]);
    assert.deepEqual(picked.map((t) => t.threadId), ["b", "c", "d"]);
    assert.equal(roomNeedsPrefetch(null, th("a")), true);
    assert.equal(roomNeedsPrefetch({ thread: th("a") }, th("a")), false);
    assert.equal(roomNeedsPrefetch({ thread: th("a") }, th("a", { lastMessage: m("new") })), true);
  });

  it("방 준비 중 방 404·401 정리로 목록 세대가 바뀌면 이후 방은 준비하지 않는다", async () => {
    const e = env({
      prepareRoom: async (id, _u, _e, _a) => {
        e0.prepared.push(id);
        if (id === "a") removeThreadFromListCache("a"); // 404 정리와 같은 효과
      },
    });
    const e0 = e;
    const out = await prefetchChatInbox(e);
    assert.deepEqual(e0.prepared, ["a"]);
    assert.deepEqual(out.rooms, []); // 준비 뒤 세대가 바뀌었으므로 성공으로 세지 않는다
  });

  it("방 준비 전에 목록이 무효화되면 방을 준비하지 않는다", async () => {
    const e = env({
      fetchList: async () => ok([th("a"), th("b")]),
      prepareRoom: async (id) => {
        e.prepared.push(id);
        invalidateListCache();
      },
    });
    await prefetchChatInbox(e);
    assert.deepEqual(e.prepared, ["a"]);
  });

  it("warmThread 는 유효성을 통과한 전체 응답의 요약만 저장하고 delta(요약 없음)는 건드리지 않는다", async () => {
    const owner = { userId: "u1", epoch: 3 };
    const lines = [{ owner: "mine" as const, label: "내 고객", dealType: "월세", amount: "1000/50", region: "강남구" }];
    const room = th("w1");
    const base = { threadId: "w1", ...owner, thread: room, messages: [m("w1-m1")], olderCursor: null, readIds: [], readCheckedAt: 0 };
    // 비활성으로 바뀐 뒤 도착한 늦은 응답은 저장하지 않는다
    let on = true;
    await warmThread("w1", owner, () => on, async () => { on = false; return { ...base, matchSummary: lines }; });
    assert.equal(peekMatchSummary("u1", 3, "w1"), null);
    // 활성 전체 응답은 저장
    await warmThread("w1", owner, () => true, async () => ({ ...base, matchSummary: lines }));
    assert.deepEqual(peekMatchSummary("u1", 3, "w1"), lines);
    // delta 는 요약을 건드리지 않는다
    await warmThread("w1", owner, () => true, async () => ({ ...base }));
    assert.deepEqual(peekMatchSummary("u1", 3, "w1"), lines);
    // 철회된 전체 응답(null)은 지운다
    await warmThread("w1", owner, () => true, async () => ({ ...base, matchSummary: null }));
    assert.equal(peekMatchSummary("u1", 3, "w1"), null);
  });

  it("목록과 방 중 최신 요약만 쓰고 최신 철회가 이전 요약보다 우선한다", () => {
    const a = [{ owner: "mine" as const, label: "내 고객", dealType: "월세", amount: "1/1", region: "A" }];
    const b = [{ owner: "mine" as const, label: "내 고객", dealType: "전세", amount: "2", region: "B" }];
    assert.equal(newestMatchSummary(null, null), null);
    assert.deepEqual(newestMatchSummary({ at: 10, lines: a }, { at: 5, lines: b }), a);
    assert.deepEqual(newestMatchSummary({ at: 5, lines: a }, { at: 10, lines: b }), b);
    assert.equal(newestMatchSummary({ at: 10, lines: null }, { at: 5, lines: b }), null); // 최신 목록 철회
    assert.deepEqual(newestMatchSummary({ at: 5, lines: null }, { at: 10, lines: b }), b); // 방이 더 최신
    assert.deepEqual(newestMatchSummary(null, { at: 1, lines: b }), b);
    rememberMatchSummary({ userId: "u1", epoch: 3 }, "x", a, 100);
    assert.equal(peekMatchSummary("u1", 3, "x", 100 + 5 * 60 * 1000), null); // 5분 제한
  });

  it("직전 목록 요약 + 더 최신 null 방 조합과 동시각에서는 이전 요약을 반환하지 않는다", async () => {
    const a = [{ owner: "mine" as const, label: "내 고객", dealType: "월세", amount: "1/1", region: "A" }];
    const b = [{ owner: "mine" as const, label: "내 고객", dealType: "전세", amount: "2", region: "B" }];
    const owner = { userId: "u1", epoch: 3 };
    const now = Date.now();
    // 방이 최신 null — 목록(오래된 요약)이 되살아나지 않는다. peekMatchSummary 는 null 유지
    rememberMatchSummary(owner, "r1", null, now);
    const roomNull = peekMatchSummaryAt("u1", 3, "r1", now);
    assert.deepEqual(roomNull, { lines: null, at: now });
    assert.equal(peekMatchSummary("u1", 3, "r1", now), null);
    assert.equal(newestMatchSummary({ at: now - 1000, lines: a }, roomNull), null);
    // 동시각: 어느 쪽이 null 이어도 null
    assert.equal(newestMatchSummary({ at: now, lines: a }, roomNull), null);
    assert.equal(newestMatchSummary({ at: now, lines: null }, { at: now, lines: b }), null);
    assert.deepEqual(newestMatchSummary({ at: now, lines: a }, { at: now, lines: b }), a);
    // 목록이 더 최신이면 방의 null 보다 목록 요약
    assert.deepEqual(newestMatchSummary({ at: now + 1, lines: a }, roomNull), a);
    // null 표식도 5분 TTL·사용자·세대 격리
    assert.equal(peekMatchSummaryAt("u1", 3, "r1", now + 5 * 60 * 1000), null);
    assert.equal(peekMatchSummaryAt("u2", 3, "r1", now), null);
    assert.equal(peekMatchSummaryAt("u1", 4, "r1", now), null);
    // warmThread 전체 응답 null 도 같은 표식으로 저장
    const room = th("w2");
    await warmThread("w2", owner, () => true, async () => ({
      threadId: "w2", ...owner, thread: room, messages: [m("w2-m1")], olderCursor: null, readIds: [], readCheckedAt: 0,
      matchSummary: null,
    }));
    assert.equal(peekMatchSummaryAt("u1", 3, "w2")?.lines, null);
  });

  it("조회 도중 매칭 풀 변경(clearMatchSummaries)이 있었으면 늦은 요약은 저장하지 않되 방 준비는 유지한다", async () => {
    const lines = [{ owner: "mine" as const, label: "내 고객", dealType: "월세", amount: "1/1", region: "A" }];
    const owner = { userId: "u1", epoch: 3 };
    const room = th("w3");
    await warmThread("w3", owner, () => true, async () => {
      clearMatchSummaries();
      return { threadId: "w3", ...owner, thread: room, messages: [m("w3-m1")], olderCursor: null, readIds: [], readCheckedAt: 0, matchSummary: lines };
    });
    assert.equal(peekMatchSummaryAt("u1", 3, "w3"), null);
    assert.equal(peekThreadCache("u1", 3, "w3")?.messages.length, 1);
  });

  it("데이터 절약·저속 회선에서는 사전 조회하지 않는다", () => {
    assert.equal(isDataSaverOn({ connection: { saveData: true } }), true);
    assert.equal(isDataSaverOn({ connection: { effectiveType: "2g" } }), true);
    assert.equal(isDataSaverOn({ connection: { effectiveType: "4g" } }), false);
    assert.equal(isDataSaverOn({}), false);
    assert.equal(isDataSaverOn(undefined), false);
  });

  it("GET 조회만 사용하고 읽음·전송·알림 소비·저장소를 쓰지 않으며 홈에서 유휴 시간에 연결된다(소스 계약)", () => {
    const mod = readFileSync("src/lib/inquiryPrefetch.ts", "utf8");
    assert.doesNotMatch(mod, /markMessagesRead|sendInquiryMessage|hideInquiryThread|createInquiry|loadReadStatuses/);
    assert.doesNotMatch(mod, /localStorage|sessionStorage|document\.cookie|\bfetch\(/);
    const sync = readFileSync("src/components/InquiryUnreadSync.tsx", "utf8");
    assert.match(sync, /prefetchChatInbox\(/);
    assert.match(sync, /pathname === "\/"/);
    assert.match(sync, /requestIdleCallback/);
    assert.match(sync, /resetChatPrefetch\(\)/);
    assert.match(sync, /clearMatchSummaries\(\)/);
  });
});
