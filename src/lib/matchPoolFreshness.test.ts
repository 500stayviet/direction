import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  availableIdSet,
  checkCardAvailability,
  createLatestGuard,
  createPoolRefresher,
  startPoolPolling,
  verifyCardFresh,
  type PoolLoadResult,
  dropIds,
  emitMatchPoolEvent,
  isRemovalChange,
  judgeAlertTarget,
  subscribeMatchPoolEvents,
  type MatchPoolEvent,
} from "./matchPoolFreshness.ts";
import { deepLinkForMatchPair } from "./alertMessaging.ts";
import { groupedMatchesForCustomer } from "./matchDisplay.ts";
import {
  canEnterMatchPool,
  loadMatchPoolCustomersForUser,
  loadMatchPoolPropertiesForUser,
  MatchPoolLoadError,
} from "./serverWorkspaceEntities.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-01-01T00:00:00.000Z";
const cust = (id: string, extra: Partial<Customer> = {}) =>
  ({ id, name: id, phone: "010", dealType: "전세", deposit: 10000, roomType: "원룸", preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"], loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무", createdBy: "u1", createdByName: "t", createdAt: T, updatedAt: T, ...extra }) as Customer;
const prop = (id: string, extra: Partial<ListedProperty> = {}) =>
  ({ id, address: "서울 강동구 성내동 123-4", dealType: "전세", deposit: 10000, roomType: "원룸", loanAvailable: "유", insuranceType: "유", parkingType: "유", elevator: true, createdBy: "u1", createdByName: "t", createdAt: T, updatedAt: T, ...extra }) as ListedProperty;

describe("4번: 상태 변경 감지", () => {
  it("삭제·deleted_at·계약완료만 즉시 제거 대상", () => {
    assert.equal(isRemovalChange({ eventType: "DELETE" }), true);
    assert.equal(isRemovalChange({ eventType: "UPDATE", deletedAt: "2026-02-01" }), true);
    assert.equal(isRemovalChange({ eventType: "UPDATE", payload: { contractCompleted: true } }), true);
    assert.equal(isRemovalChange({ eventType: "UPDATE", payload: { contractCompleted: false } }), false);
    assert.equal(isRemovalChange({ eventType: "INSERT", payload: {} }), false);
  });

  it("이벤트 구독·해제", () => {
    const got: MatchPoolEvent[] = [];
    const off = subscribeMatchPoolEvents((e) => got.push(e));
    emitMatchPoolEvent({ type: "changed" });
    emitMatchPoolEvent({ type: "removed", table: "listed_properties", id: "p1" });
    off();
    emitMatchPoolEvent({ type: "changed" });
    assert.deepEqual(got, [{ type: "changed" }, { type: "removed", table: "listed_properties", id: "p1" }]);
  });

  it("오래된 응답이 이미 제거된 카드를 되살리지 못한다", () => {
    const guard = createLatestGuard();
    let list = [prop("a"), prop("x")];
    const apply = (token: number, next: ListedProperty[]) => {
      if (guard.isLatest(token)) list = next;
    };
    const stale = guard.next(); // x 포함 응답이 아직 오는 중
    // 실시간으로 x 계약완료 → 즉시 제거 + 토큰 갱신
    guard.next();
    list = dropIds(list, "x");
    apply(stale, [prop("a"), prop("x")]); // 늦게 도착한 오래된 응답
    assert.deepEqual(list.map((p) => p.id), ["a"]);
    const fresh = guard.next();
    apply(fresh, [prop("a")]);
    assert.deepEqual(list.map((p) => p.id), ["a"]);
  });

  it("가용 ID 집합과 카드 확인: 철회·계약완료는 gone, 조회 실패는 error", () => {
    const items = [prop("ok"), prop("done", { contractCompleted: true })];
    assert.deepEqual([...availableIdSet(items)!], ["ok"]);
    assert.equal(availableIdSet(null), undefined);
    assert.equal(checkCardAvailability({ ok: true, items }, "ok"), "ok");
    assert.equal(checkCardAvailability({ ok: true, items }, "done"), "gone");
    assert.equal(checkCardAvailability({ ok: true, items }, "removed"), "gone");
    assert.equal(checkCardAvailability({ ok: false }, "ok"), "error");
  });
});

describe("4번: 목록 반영과 이전 알림 안내", () => {
  const c = cust("c1");

  it("계약완료·삭제된 매물은 기본·금액 조정 목록과 적격 ID에서 모두 빠진다", () => {
    const pool = [prop("p1"), prop("p2", { contractCompleted: true })];
    for (const filter of [null, { deposit: { max: 20000 } }]) {
      const g = groupedMatchesForCustomer(c, pool, "u1", filter);
      assert.deepEqual(g.own.map((p) => p.id), ["p1"]);
      assert.deepEqual(g.eligibleIds, ["p1"]);
    }
    // 삭제는 풀에서 사라진 것
    assert.deepEqual(groupedMatchesForCustomer(c, [pool[0]], "u1", null).eligibleIds, ["p1"]);
    assert.deepEqual(groupedMatchesForCustomer(c, [], "u1", null).eligibleIds, []);
  });

  it("10개를 넘는 후보도 ownAll에는 남는다(알림 대상 확인용)", () => {
    const pool = Array.from({ length: 12 }, (_, i) => prop(`p${String(i).padStart(2, "0")}`, { deposit: 10000 + i * 100 }));
    const g = groupedMatchesForCustomer(c, pool, "u1", null, new Set(["c1::p00"]));
    assert.equal(g.own.length, 10);
    assert.equal(g.ownAll.length, 11);
    assert.ok(g.ownAll.some((p) => p.id === "p11"));
    assert.ok(!g.ownAll.some((p) => p.id === "p00"));
  });

  it("새 알림 링크는 대상 ID를 싣고 옛 링크 형식도 유지된다", () => {
    assert.equal(deepLinkForMatchPair("c1", "p1", "customer"), "/customers/c1?scrollMatch=1&match=p1");
    assert.equal(deepLinkForMatchPair("c1", "p1", "property"), "/properties/p1?scrollMatch=1&match=c1");
    assert.equal(deepLinkForMatchPair("c 1", "p/1", "customer"), "/customers/c 1?scrollMatch=1&match=p%2F1");
  });

  it("대상 판정: 조회 가능, 철회, 풀 미준비(일시 오류), 내가 제외한 쌍, 옛 링크", () => {
    const pool = [prop("p1")];
    const g = (excluded: string[] = []) =>
      groupedMatchesForCustomer(c, pool, "u1", null, new Set(excluded));
    const base = { wantScroll: true };
    assert.equal(judgeAlertTarget({ ...base, poolReady: true, targetId: "p1", eligibleIds: g().eligibleIds }), "ok");
    // 대상이 삭제·계약완료로 풀에서 사라짐 → 조회 불가
    assert.equal(judgeAlertTarget({ ...base, poolReady: true, targetId: "gone", eligibleIds: g().eligibleIds }), "unavailable");
    // 풀을 아직 못 읽었거나 조회 오류 → 철회로 단정하지 않는다
    assert.equal(judgeAlertTarget({ ...base, poolReady: false, targetId: "gone", eligibleIds: [] }), "unknown");
    // 내가 제외한 쌍은 적격 ID에 남아 조회 불가로 오인하지 않는다
    assert.equal(judgeAlertTarget({ ...base, poolReady: true, targetId: "p1", eligibleIds: g(["c1::p1"]).eligibleIds }), "ok");
    // 옛 링크(scrollMatch만): 목록이 있으면 그대로, 비었을 때만 안내
    assert.equal(judgeAlertTarget({ ...base, poolReady: true, targetId: null, eligibleIds: ["p1"] }), "ok");
    assert.equal(judgeAlertTarget({ ...base, poolReady: true, targetId: null, eligibleIds: [] }), "unavailable");
    assert.equal(judgeAlertTarget({ wantScroll: false, poolReady: true, targetId: null, eligibleIds: [] }), "none");
  });
});

describe("4-보완: 오류 구별과 이벤트 없는 변경 감지", () => {
  type Pool = { properties: ListedProperty[] };
  const deferred = <T,>() => {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  };

  it("서버 오류는 error — 목록을 바꾸지 않아 카드가 유지된다", async () => {
    let shown: ListedProperty[] = [prop("a"), prop("b")];
    const refresher = createPoolRefresher<Pool>(
      async () => ({ ok: false }),
      (d) => (shown = d.properties)
    );
    assert.deepEqual(await refresher.refresh(), { status: "error" });
    assert.deepEqual(shown.map((p) => p.id), ["a", "b"]);
    // 예외를 던져도 마찬가지
    const throwing = createPoolRefresher<Pool>(
      async () => {
        throw new Error("network");
      },
      (d) => (shown = d.properties)
    );
    assert.deepEqual(await throwing.refresh(), { status: "error" });
    assert.equal(shown.length, 2);
    // 카드 확인도 오류면 error(철회로 단정하지 않음)
    assert.equal(await verifyCardFresh(refresher, (d) => d.properties, "a"), "error");
  });

  it("세대가 무효화된 응답은 반영하지 않고 카드 탭 확인에도 쓰지 않는다", async () => {
    let shown: ListedProperty[] = [prop("a"), prop("x")];
    const first = deferred<PoolLoadResult<Pool>>();
    let call = 0;
    const refresher = createPoolRefresher<Pool>(
      () => {
        call += 1;
        if (call === 1) return first.promise; // 오래 걸리는 첫 응답(x 포함)
        return Promise.resolve({ ok: true, data: { properties: [prop("a")] } }); // x는 이미 삭제
      },
      (d) => (shown = d.properties)
    );
    const verifying = verifyCardFresh(refresher, (d) => d.properties, "x");
    refresher.invalidate(); // 제거 이벤트로 세대 무효화
    first.resolve({ ok: true, data: { properties: [prop("a"), prop("x")] } });
    // 오래된 응답으로 "ok"가 되어 미리보기가 열리면 안 된다 → 다시 읽어 gone
    assert.equal(await verifying, "gone");
    assert.deepEqual(shown.map((p) => p.id), ["a"]);
  });

  it("끝내 최신 응답을 못 받으면 error(미리보기를 열지 않는다)", async () => {
    const refresher = {
      refresh: async () => ({ status: "stale" as const }),
    };
    assert.equal(await verifyCardFresh(refresher, (d: Pool) => d.properties, "a"), "error");
  });

  it("이벤트 없이도 주기 확인으로 상대 삭제·계약완료를 감지한다", async () => {
    let remote: ListedProperty[] = [prop("a"), prop("x")];
    let shown: ListedProperty[] = [...remote];
    const refresher = createPoolRefresher<Pool>(
      async () => ({ ok: true, data: { properties: [...remote] } }),
      (d) => (shown = d.properties)
    );
    let tickFn: (() => void) | null = null;
    let resumeFn: (() => void) | null = null;
    let active = true;
    let t = 0;
    let refreshes = 0;
    const stop = startPoolPolling({
      refresh: () => {
        refreshes += 1;
        void refresher.refresh({ force: true });
      },
      intervalMs: 30_000,
      minGapMs: 5_000,
      now: () => t,
      isActive: () => active,
      setTimer: (fn) => {
        tickFn = fn;
        return () => (tickFn = null);
      },
      onResume: (fn) => {
        resumeFn = fn;
        return () => (resumeFn = null);
      },
    });
    // 상대가 x를 계약완료 처리(원본 이벤트는 오지 않음)
    remote = [prop("a"), prop("x", { contractCompleted: true })];
    t = 30_000;
    tickFn!();
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual([...availableIdSet(shown)!], ["a"]);
    // 비활성(숨김)일 땐 확인하지 않고, 최소 간격 안의 재포커스는 건너뛰고, 이후 재포커스는 갱신
    active = false;
    tickFn!();
    assert.equal(refreshes, 1);
    active = true;
    t = 32_000;
    resumeFn!();
    assert.equal(refreshes, 1);
    t = 40_000;
    resumeFn!();
    assert.equal(refreshes, 2);
    stop();
    assert.equal(tickFn, null);
    assert.equal(resumeFn, null);
  });

  // 서버: 필수 DB 조회 실패를 성공한 빈·부분 응답과 구별한다
  const fakeAdmin = (cfg: {
    members?: { data: unknown; error: unknown };
    own?: { data: unknown; error: unknown };
    workspace?: { data: unknown; error: unknown };
  }) => {
    const row = { id: "p1", user_id: "u1", workspace_id: "w1", created_by: "u1", created_by_name: "t", deleted_at: null, workspace_shared: true, payload: { id: "p1" } };
    const members = cfg.members ?? { data: { workspace_id: "w1" }, error: null };
    const own = cfg.own ?? { data: [row], error: null };
    const workspace = cfg.workspace ?? { data: [row, { ...row, id: "p2", user_id: "u2", payload: { id: "p2" } }], error: null };
    return {
      from(table: string) {
        let eqCol = "";
        const q: Record<string, unknown> = {
          select: () => q,
          eq: (col: string) => {
            eqCol = col;
            return q;
          },
          is: () => q,
          maybeSingle: async () => members,
          then: (res: (v: unknown) => unknown) =>
            res(table === "workspace_members" ? members : eqCol === "user_id" ? own : workspace),
        };
        return q;
      },
    } as never;
  };

  it("strict 풀 조회: 워크스페이스·본인·공유 행 조회 실패를 오류로 던진다", async () => {
    const err = { message: "db down" };
    await assert.rejects(loadMatchPoolPropertiesForUser(fakeAdmin({ members: { data: null, error: err } }), "u1", { strict: true }), MatchPoolLoadError);
    await assert.rejects(loadMatchPoolPropertiesForUser(fakeAdmin({ own: { data: null, error: err } }), "u1", { strict: true }), MatchPoolLoadError);
    await assert.rejects(loadMatchPoolCustomersForUser(fakeAdmin({ workspace: { data: null, error: err } }), "u1", { strict: true }), MatchPoolLoadError);
  });

  it("strict 풀 조회: 정상이면 전체, 비strict(알림 경로)는 기존 동작 유지", async () => {
    const ok = await loadMatchPoolPropertiesForUser(fakeAdmin({}), "u1", { strict: true });
    assert.deepEqual(ok.map((p) => p.id).sort(), ["p1", "p2"]);
    // 기존 경로는 오류 시 빈·부분 결과(알림 스캔 동작 불변)
    const err = { message: "db down" };
    assert.deepEqual(await loadMatchPoolPropertiesForUser(fakeAdmin({ own: { data: null, error: err } }), "u1"), []);
    const partial = await loadMatchPoolPropertiesForUser(fakeAdmin({ workspace: { data: null, error: err } }), "u1");
    assert.deepEqual(partial.map((p) => p.id), ["p1"]);
  });

  describe("7-4 보완: 공유 권한 서버 반영", () => {
    const mk = (over: Record<string, unknown> = {}, payload: Record<string, unknown> = {}) => ({
      id: "x", user_id: "u2", workspace_id: "w1", created_by: "u2", created_by_name: "t",
      deleted_at: null, workspace_shared: false, payload: { id: "x", ...payload }, ...over,
    });

    it("타인 비공유·삭제·계약완료는 제외, 본인 진행·팀 공유만 통과", () => {
      assert.equal(canEnterMatchPool(mk(), "u1"), false); // 타인 두 공유 OFF
      assert.equal(canEnterMatchPool(mk({ workspace_shared: true }), "u1"), true);
      assert.equal(canEnterMatchPool(mk({ user_id: "u1" }), "u1"), true); // 본인 비공유 진행
      assert.equal(canEnterMatchPool(mk({ user_id: "u1", deleted_at: "2026-02-01" }), "u1"), false);
      assert.equal(canEnterMatchPool(mk({ workspace_shared: true }, { contractCompleted: true }), "u1"), false);
      assert.equal(canEnterMatchPool(mk({ user_id: "u1" }, { contractCompleted: true }), "u1"), false);
    });

    const adminWith = (own: unknown[], workspace: unknown[]) =>
      ({
        from(table: string) {
          let col = "";
          const q: Record<string, unknown> = {
            select: () => q,
            eq: (c: string) => ((col = c), q),
            is: () => q,
            maybeSingle: async () => ({ data: { workspace_id: "w1" }, error: null }),
            then: (res: (v: unknown) => unknown) =>
              res(table === "workspace_members" ? { data: { workspace_id: "w1" }, error: null } : { data: col === "user_id" ? own : workspace, error: null }),
          };
          return q;
        },
      }) as never;

    it("기본·수동(strict) 조회가 같은 권한 결과를 낸다", async () => {
      const mine = mk({ id: "m", user_id: "u1" }, { id: "m" });
      const priv = mk({ id: "priv" }, { id: "priv" });
      const shared = mk({ id: "sh", workspace_shared: true }, { id: "sh" });
      const done = mk({ id: "dn", workspace_shared: true }, { id: "dn", contractCompleted: true });
      const admin = adminWith([mine], [mine, priv, shared, done]);
      const a = await loadMatchPoolPropertiesForUser(admin, "u1");
      const b = await loadMatchPoolPropertiesForUser(admin, "u1", { strict: true });
      assert.deepEqual(a.map((p) => p.id).sort(), ["m", "sh"]);
      assert.deepEqual(b.map((p) => p.id).sort(), ["m", "sh"]);
    });

    it("공유 철회 후 풀을 다시 읽으면 해당 항목이 빠진다", async () => {
      const before = mk({ id: "sh", workspace_shared: true }, { id: "sh" });
      const after = { ...before, workspace_shared: false };
      assert.equal((await loadMatchPoolCustomersForUser(adminWith([], [before]), "u1")).length, 1);
      assert.equal((await loadMatchPoolCustomersForUser(adminWith([], [after]), "u1")).length, 0);
    });
  });
});

describe("8-2 보완: 실패 응답도 세대 판정을 받는다", () => {
  type Pool = { properties: ListedProperty[] };
  const deferred = <T,>() => {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  };

  it("세대가 지난 실패 응답은 error 가 아니라 stale 이다", async () => {
    const first = deferred<PoolLoadResult<Pool>>();
    let call = 0;
    const refresher = createPoolRefresher<Pool>(
      () => {
        call += 1;
        return call === 1
          ? first.promise
          : Promise.resolve({ ok: true, data: { properties: [prop("a")] } });
      },
      () => {}
    );
    const slow = refresher.refresh();
    const fast = await refresher.refresh();
    first.resolve({ ok: false, reason: "gone" });
    assert.equal(fast.status, "applied");
    assert.deepEqual(await slow, { status: "stale" });
  });

  it("취소(invalidate)된 요청의 예외도 상태를 바꾸지 않는다", async () => {
    const gate = deferred<PoolLoadResult<Pool>>();
    const refresher = createPoolRefresher<Pool>(
      () => gate.promise.then(() => Promise.reject(new Error("net"))),
      () => {}
    );
    const pending = refresher.refresh();
    refresher.invalidate();
    gate.resolve({ ok: false });
    assert.deepEqual(await pending, { status: "stale" });
  });

  it("최신 세대의 실패는 reason 과 함께 error 로 전달한다", async () => {
    const refresher = createPoolRefresher<Pool>(
      async () => ({ ok: false, reason: "auth" }),
      () => {}
    );
    assert.deepEqual(await refresher.refresh(), { status: "error", reason: "auth" });
  });

  it("폐기된 세션의 카드 확인은 새 요청을 시작하지 않는다", async () => {
    let calls = 0;
    const refresher = {
      refresh: async () => {
        calls += 1;
        return { status: "stale" } as const;
      },
    };
    let closed = false;
    const r = await verifyCardFresh(
      refresher as never,
      (d: { properties: { id: string }[] }) => d.properties,
      "a",
      3,
      () => {
        const was = closed;
        closed = true; // 첫 확인 뒤에는 폐기된 것으로 본다
        return was;
      }
    );
    assert.equal(r, "error");
    assert.ok(calls <= 1);
    assert.equal(
      await verifyCardFresh(refresher as never, (d: { properties: { id: string }[] }) => d.properties, "a", 3, () => true),
      "error"
    );
  });
});
