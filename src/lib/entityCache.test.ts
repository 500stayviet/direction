import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  ENTITY_ENTRY_TTL_MS,
  createCoalescedRunner,
  getEntityGen,
  isEntityGenCurrent,
  isEntityListComplete,
  isEntityServerVerified,
  clearEntityCache,
  ensureEntityCacheUser,
  invalidateEntityFresh,
  isEntityFresh,
  commitEntityServerList,
  markEntityFetchFailed,
  markEntityFetched,
  removeCustomerFromCache,
  setCustomersCache,
  setSchedulesCache,
  peekSchedules,
  stripOldScheduleHistory,
  upsertCustomerInCache,
} from "./entityCache.ts";
import type { Customer, Schedule } from "./types.ts";
import { isFullResponse, rowShareGenerationOrUndefined } from "./listCompleteness.ts";
import { readFileSync } from "node:fs";

const store = new Map<string, string>();
Object.assign(globalThis, {
  window: {},
  sessionStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

const c = (id: string) => ({ id }) as unknown as Customer;

describe("entityCache 진입 TTL", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("캐시·사용자 컨텍스트가 없으면 fresh 아님", () => {
    assert.equal(isEntityFresh("customers", "u1"), false);
  });

  it("조회 성공 기록 뒤 TTL 안에서만 fresh, 만료 시 false", () => {
    ensureEntityCacheUser("u1");
    setCustomersCache([c("a")]);
    markEntityFetched("customers", 1000);
    assert.equal(isEntityFresh("customers", "u1", 1001), true);
    assert.equal(isEntityFresh("customers", "u2", 1001), false);
    assert.equal(isEntityFresh("customers", "u1", 1000 + ENTITY_ENTRY_TTL_MS), false);
    assert.equal(isEntityFresh("properties", "u1", 1001), false);
    invalidateEntityFresh();
    assert.equal(isEntityFresh("customers", "u1", 1001), false);
  });

  it("로컬 수정은 조회 시각을 갱신하지 않는다", () => {
    ensureEntityCacheUser("u1");
    setCustomersCache([c("a")]);
    upsertCustomerInCache(c("b"));
    removeCustomerFromCache("a");
    assert.equal(isEntityFresh("customers", "u1"), false);
    markEntityFetched("customers", Date.now());
    clearEntityCache();
    ensureEntityCacheUser("u1");
    setCustomersCache([c("a")]);
    assert.equal(isEntityFresh("customers", "u1"), false);
  });

  it("invalidate/clear 후에는 fresh 아님, TTL 상수는 15초", () => {
    invalidateEntityFresh();
    clearEntityCache();
    assert.equal(ENTITY_ENTRY_TTL_MS, 15_000);
    assert.equal(isEntityFresh("customers", "u1"), false);
  });
});

describe("조회 세대", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("저장·삭제는 해당 버킷 세대를 올려 늦은 응답을 무효화한다", () => {
    ensureEntityCacheUser("u1");
    const g = getEntityGen("customers");
    const gp = getEntityGen("properties");
    upsertCustomerInCache(c("a"));
    assert.equal(isEntityGenCurrent("customers", g), false);
    assert.equal(isEntityGenCurrent("properties", gp), true);
    const g2 = getEntityGen("customers");
    removeCustomerFromCache("a");
    assert.equal(isEntityGenCurrent("customers", g2), false);
  });

  it("계정 정리는 모든 버킷 세대를 올린다", () => {
    const gs = ["customers", "properties", "schedules"].map((b) =>
      getEntityGen(b as "customers")
    );
    clearEntityCache();
    ["customers", "properties", "schedules"].forEach((b, i) =>
      assert.equal(isEntityGenCurrent(b as "customers", gs[i]), false)
    );
  });

  it("조회 성공 기록 자체는 세대를 올리지 않는다", () => {
    ensureEntityCacheUser("u1");
    const g = getEntityGen("customers");
    setCustomersCache([]);
    markEntityFetched("customers");
    assert.equal(isEntityGenCurrent("customers", g), true);
  });
});

describe("createCoalescedRunner", () => {
  it("동시 호출은 한 번만 실행하고 같은 Promise에 합류", async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const run = createCoalescedRunner(
      () =>
        new Promise<void>((r) => {
          calls += 1;
          release = r;
        }),
      1500,
      () => 0
    );
    const a = run();
    const b = run();
    const d = run();
    assert.equal(a, b);
    assert.equal(calls, 1);
    release();
    await Promise.all([a, b, d]);
    assert.equal(calls, 1);
  });

  it("직후 윈도 안에서는 생략하고 윈도가 지나면 다시 실행", async () => {
    let calls = 0;
    let t = 0;
    const run = createCoalescedRunner(async () => void (calls += 1), 1500, () => t);
    await run();
    t = 100;
    await run();
    assert.equal(calls, 1);
    t = 2000;
    await run();
    assert.equal(calls, 2);
  });

  it("실패해도 다음 실행을 막지 않는다", async () => {
    let calls = 0;
    let t = 0;
    const run = createCoalescedRunner(
      async () => {
        calls += 1;
        throw new Error("x");
      },
      10,
      () => t
    );
    await run();
    t = 100;
    await run();
    assert.equal(calls, 2);
  });
});

describe("createCoalescedRunner 키·후속 조회", () => {
  it("실패(false) 직후에는 생략하지 않고 바로 재시도", async () => {
    let calls = 0;
    const run = createCoalescedRunner(async () => (calls += 1, false), 1500, () => 0);
    await run();
    await run();
    assert.equal(calls, 2);
  });

  it("성공 직후라도 키(세대)가 바뀌면 생략하지 않는다", async () => {
    let calls = 0;
    let key = "u1:0";
    const run = createCoalescedRunner(async () => void (calls += 1), 1500, () => 0, () => key);
    await run();
    await run();
    assert.equal(calls, 1);
    key = "u1:1";
    await run();
    assert.equal(calls, 2);
  });

  it("진행 중 키가 바뀌면 합류하지 않고 끝난 뒤 최신 키로 후속 1회 실행", async () => {
    let calls = 0;
    const keysSeen: string[] = [];
    let key = "u1:0";
    const releases: Array<() => void> = [];
    const run = createCoalescedRunner(
      () =>
        new Promise<void>((r) => {
          calls += 1;
          keysSeen.push(key);
          releases.push(r);
        }),
      1500,
      () => 0,
      () => key
    );
    const first = run();
    key = "u1:1"; // 갱신 중 변경
    const second = run();
    const third = run(); // 후속은 하나로 합쳐짐
    assert.equal(second, third);
    assert.notEqual(first, second);
    assert.equal(calls, 1);
    releases[0]();
    await first;
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(calls, 2);
    assert.deepEqual(keysSeen, ["u1:0", "u1:1"]);
    releases[1]();
    await second;
  });

  it("계정이 다르면 합류하지 않는다", async () => {
    let calls = 0;
    let key = "a:0";
    const rel: Array<() => void> = [];
    const run = createCoalescedRunner(
      () => new Promise<void>((r) => { calls += 1; rel.push(r); }),
      1500, () => 0, () => key
    );
    const a = run();
    key = "b:0";
    const b = run();
    assert.notEqual(a, b);
    rel[0]();
    await a;
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(calls, 2);
    rel[1]();
    await b;
  });
});

describe("부분 캐시", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("빈 버킷의 로컬 upsert 는 완전한 목록도, fresh 도 아니다", () => {
    ensureEntityCacheUser("u1");
    upsertCustomerInCache(c("a"));
    assert.equal(isEntityListComplete("customers"), false);
    markEntityFetched("customers"); // 서버 전체 조회 성공
    assert.equal(isEntityListComplete("customers"), true);
    assert.equal(isEntityFresh("customers", "u1"), true);
  });

  it("전체 조회 성공 뒤 로컬 수정은 완전한 목록 상태를 유지", () => {
    ensureEntityCacheUser("u1");
    markEntityFetched("customers");
    setCustomersCache([c("a")]);
    upsertCustomerInCache(c("b"));
    assert.equal(isEntityListComplete("customers"), true);
  });

  it("부분 목록은 sessionStorage 에 저장하지 않는다", () => {
    store.clear();
    ensureEntityCacheUser("u1");
    upsertCustomerInCache(c("a"));
    const raw = store.get("realty_entity_cache_v1:u1");
    assert.ok(!raw || JSON.parse(raw).customers == null);
  });
});

describe("일정 이전 기록은 세션 영속 캐시에 저장·복원하지 않는다", () => {
  const sch = (id: string, visitDate?: string) => ({ id, visitDate }) as unknown as Schedule;
  const today = "2026-12-18";

  it("최근 7일보다 오래된 날짜만 제외하고 미정·미래·형식 불명은 유지", () => {
    const kept = stripOldScheduleHistory(
      [sch("old", "2026-12-10"), sch("edge", "2026-12-11"), sch("today", today), sch("future", "2027-01-02"), sch("none"), sch("bad", "미정")],
      today
    )!.map((s) => s.id);
    assert.deepEqual(kept, ["edge", "today", "future", "none", "bad"]);
    assert.equal(stripOldScheduleHistory(null, today), null);
  });

  it("저장된 세션 값에 오래된 기록이 있어도 복원하지 않고, 저장도 하지 않는다", () => {
    store.clear();
    const far = "2020-01-01";
    store.set(
      "realty_entity_cache_v1:u9",
      JSON.stringify({ schedules: [sch("old", far), sch("none")], updatedAt: { schedules: 1 } })
    );
    clearEntityCache();
    ensureEntityCacheUser("u9");
    assert.deepEqual(peekSchedules()?.map((s) => s.id), ["none"]);
    setSchedulesCache([sch("old2", far), sch("keep")]);
    const saved = JSON.parse(store.get("realty_entity_cache_v1:u9") ?? "{}");
    assert.deepEqual((saved.schedules ?? []).map((s: Schedule) => s.id), ["keep"]);
  });
});

describe("서버 전체 조회 검증본(알림 이력 부재 판단)", () => {
  beforeEach(() => {
    store.clear();
    clearEntityCache();
  });

  it("서버 조회 성공 커밋 직후만 검증본이고 첫 응답 전·세션 복원/로컬 목록은 아니다", () => {
    ensureEntityCacheUser("u1");
    assert.equal(isEntityServerVerified("customers", "u1"), false);
    setCustomersCache([c("a")]); // 조회 성공 표시 없이 채워진 목록(복원·로컬)
    assert.equal(isEntityServerVerified("customers", "u1"), false);
    commitEntityServerList("customers", [c("a")], 1000);
    assert.equal(isEntityServerVerified("customers", "u1", 1001), true);
    assert.equal(isEntityServerVerified("properties", "u1", 1001), false, "일부 종류만 성공");
  });

  it("mark만 하고 이어서 쓰는 set 은 검증본으로 연결되지 않는다(대기 플래그 없음)", () => {
    ensureEntityCacheUser("u1");
    markEntityFetched("customers", 1000);
    setCustomersCache([c("a")]);
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false);
  });

  it("로컬 수정·다른 계정·사용자 없음은 검증본이 아니다", () => {
    ensureEntityCacheUser("u1");
    commitEntityServerList("customers", [c("a")], 1000);
    upsertCustomerInCache(c("b"));
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false);
    commitEntityServerList("customers", [c("a")], 1000);
    assert.equal(isEntityServerVerified("customers", "u2", 1001), false);
    assert.equal(isEntityServerVerified("customers", null, 1001), false);
  });

  it("invalidateEntityFresh 뒤에는 보존(검증본 아님)", () => {
    ensureEntityCacheUser("u1");
    commitEntityServerList("customers", [c("a")], 1000);
    assert.equal(isEntityServerVerified("customers", "u1", 1001), true);
    invalidateEntityFresh();
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false);
  });

  it("시간이 TTL을 넘기면 이전 성공본도 검증본이 아니다", () => {
    ensureEntityCacheUser("u1");
    commitEntityServerList("customers", [c("a")], 1000);
    assert.equal(isEntityServerVerified("customers", "u1", 1000 + ENTITY_ENTRY_TTL_MS - 1), true);
    assert.equal(isEntityServerVerified("customers", "u1", 1000 + ENTITY_ENTRY_TTL_MS), false);
  });

  it("후속 전체 조회 실패 뒤에는 이전 성공본을 검증본으로 보지 않고 목록은 유지", () => {
    ensureEntityCacheUser("u1");
    const list = [c("a")];
    commitEntityServerList("customers", list, 1000);
    markEntityFetchFailed("customers");
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false);
    assert.equal(isEntityFresh("customers", "u1", 1001), false);
    assert.equal(isEntityListComplete("customers"), true);
    commitEntityServerList("customers", list, 2000); // 다음 성공은 다시 검증본
    assert.equal(isEntityServerVerified("customers", "u1", 2001), true);
  });

  it("팀 확인 실패·공유 일부만 받은 목록(verified=false)은 목록·캐시·신선도는 쓰되 부재 판단 근거는 아니다", () => {
    ensureEntityCacheUser("u1");
    const list = [c("a")];
    commitEntityServerList("customers", list, 1000, false);
    assert.equal(isEntityFresh("customers", "u1", 1001), true, "기존 목록 동작·신선도 보존");
    assert.equal(isEntityListComplete("customers"), true, "캐시 목록은 그대로 사용");
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false, "'공유 대상 없음' 근거 아님");
    // 이전 검증본 위에 부분 응답이 덮어써도 이전 검증이 남지 않는다
    commitEntityServerList("customers", [c("a")], 2000);
    assert.equal(isEntityServerVerified("customers", "u1", 2001), true);
    commitEntityServerList("customers", [c("a")], 3000, false);
    assert.equal(isEntityServerVerified("customers", "u1", 3001), false);
    // 다음 완전한 응답은 다시 검증본
    commitEntityServerList("customers", [c("a")], 4000, true);
    assert.equal(isEntityServerVerified("customers", "u1", 4001), true);
  });

  it("정상 빈 목록은 검증본이고, 같은 빈 목록이라도 부분 응답이면 검증본이 아니다(공유 항목이 없다는 근거는 완전한 응답만)", () => {
    ensureEntityCacheUser("u1");
    commitEntityServerList("customers", [], 1000);
    assert.equal(isEntityServerVerified("customers", "u1", 1001), true, "정상 빈 목록");
    assert.equal(isEntityListComplete("customers"), true);
    commitEntityServerList("customers", [], 2000, false);
    assert.equal(isEntityServerVerified("customers", "u1", 2001), false, "팀 확인 실패로 비어 보이는 목록");
    assert.equal(isEntityListComplete("customers"), true, "빈 목록 캐시 동작은 기존과 같다");
  });

  it("계정 순환(정리·전환) 뒤에는 이전 계정 검증본이 남지 않는다", () => {
    ensureEntityCacheUser("u1");
    commitEntityServerList("customers", [c("a")], 1000);
    clearEntityCache();
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false);
    ensureEntityCacheUser("u2");
    commitEntityServerList("customers", [c("x")], 1000);
    clearEntityCache();
    ensureEntityCacheUser("u1");
    assert.equal(isEntityServerVerified("customers", "u1", 1001), false);
    assert.equal(isEntityServerVerified("customers", "u2", 1001), false);
  });
});

describe("최초 목록과 부분 갱신 경합", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("최초 조회 중 Realtime/로컬 upsert 가 와도 재시도 판정(미완전)이 유지되고, 성공하면 정상 빈 목록도 완전으로 인정", () => {
    ensureEntityCacheUser("u1");
    upsertCustomerInCache(c("a")); // 부분 캐시
    assert.equal(isEntityListComplete("customers"), false); // 재시도 대상
    markEntityFetched("customers"); // 재시도 성공(서버 전체 조회)
    setCustomersCache([]); // 정상 빈 결과
    assert.equal(isEntityListComplete("customers"), true);
    assert.equal(isEntityFresh("customers", "u1"), true);
  });

  it("계정 정리 뒤에는 이전 완전 상태가 남지 않는다", () => {
    ensureEntityCacheUser("u1");
    markEntityFetched("customers");
    setCustomersCache([c("a")]);
    clearEntityCache();
    assert.equal(isEntityListComplete("customers"), false);
  });
});

describe("전체 목록 완전성·공유 세대 해석(storage.ts 가 사용)", () => {
  it("정확한 전체 건수(count=exact)보다 적게 받았거나 건수를 모르면 완전한 응답이 아니다", () => {
    assert.equal(isFullResponse(3, 3), true);
    assert.equal(isFullResponse(0, 0), true, "정상 빈 목록");
    assert.equal(isFullResponse(1000, 1000), true);
    assert.equal(isFullResponse(1200, 1000), false, "최대 행 수에서 잘림");
    assert.equal(isFullResponse(null, 5), false, "건수를 모르면 완전하다고 보지 않는다");
    assert.equal(isFullResponse(undefined, 0), false);
    assert.equal(isFullResponse(-1, 0), false);
    assert.equal(isFullResponse(Number.NaN, 0), false);
  });

  it("공유 세대 0 은 유효한 값, 필드 없음·형식 오류는 미확정(undefined)", () => {
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: 0 }), 0);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: "0" }), 0);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: 3 }), 3);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: "7" }), 7);
    assert.equal(rowShareGenerationOrUndefined({}), undefined);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: null }), undefined);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: "" }), undefined);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: "x" }), undefined);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: -1 }), undefined);
    assert.equal(rowShareGenerationOrUndefined({ workspace_share_generation: 1.5 }), undefined);
  });

  it("storage.ts 전체 목록은 팀 확인 오류·공유 결과 절단을 complete=false 로 표시하되 목록은 기존대로 반환하고 캐시 커밋에 넘긴다", () => {
    const src = readFileSync("src/lib/storage.ts", "utf8");
    assert.match(src, /getWorkspaceId\(userId, true\)/);
    assert.match(src, /\{ count: "exact" \}/);
    assert.match(src, /isFullResponse\(shared\.count, shared\.data\.length\)/);
    assert.match(src, /return \{ ok: true, items: visible\.map\(mapRow\), complete \}/);
    for (const bucket of ["customers", "properties", "schedules"]) {
      assert.match(src, new RegExp(`commitEntityServerList\\("${bucket}", next, undefined, result\\.complete\\)`));
    }
    // 목록 동작은 그대로 — 팀 조회 오류가 목록 실패로 바뀌지 않는다(complete 만 낮춘다)
    assert.match(src, /\} catch \{\s*complete = false;\s*\}/);
  });
});
