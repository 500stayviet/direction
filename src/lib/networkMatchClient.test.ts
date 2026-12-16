import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildNetworkMatchUrl,
  networkDetailKey,
  networkPairArgs,
  networkPairKey,
  splitExcluded,
  summarizeNetworkItem,
  compactPublicRegions,
  verifyNetworkCard,
  fetchNetworkMatches,
  splitFreshKeepOrder,
  fetchPropertyExternalMatchIds,
  checkNetworkMatches,
  startNetworkCheckScheduler,
  createNetworkRequestGate,
  type NetworkCheckOutcome,
} from "@/lib/networkMatchClient";
import { createPoolRefresher, type PoolLoadResult } from "@/lib/matchPoolFreshness";
import {
  excludedPairSet,
  filterSignature,
  reconcileSeen,
  sanitizeSeenPrefs,
  splitNewMatches,
} from "@/lib/matchNewMatch";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import {
  clearNetworkMatchSnapshots,
  NETWORK_SNAPSHOT_MAX_AGE_MS,
  networkMatchSnapshotKey,
  readNetworkMatchSnapshot,
  readNetworkMatchSnapshotVersion,
  reconcileNetworkMatchSnapshot,
  removeNetworkMatchSnapshot,
  saveNetworkMatchSnapshot,
} from "@/lib/networkMatchSnapshot";

function prop(over: Partial<PublicNetworkProperty> = {}): PublicNetworkProperty {
  return {
    publicId: "nm_p_a",
    roomType: "원룸",
    buildingKind: null,
    dealType: "월세",
    deposit: 0,
    monthlyRent: 50,
    maintenanceFee: null,
    areaBand: "20평대",
    roomCount: null,
    bathroomCount: null,
    moveInLabel: "3월 입주 가능",
    region: "서울 강동구 성내동",
    options: ["에어컨"],
    maintenanceIncludes: [],
    parking: null,
    elevator: null,
    petAllowed: null,
    agency: { name: "옆동네부동산", phone: null },
    registeredDate: "2026-02-02",
    ...over,
  };
}

describe("매칭 카드 스냅샷", () => {
  it("같은 계정·상세·조건에서만 복원하고 연락처와 추가 필드는 저장하지 않는다", () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => { saved.set(key, value); },
      removeItem: (key: string) => { saved.delete(key); },
    };
    const key = networkMatchSnapshotKey("owner", "customer", "c1", "auto");
    const item = { ...prop({ agency: { name: "부동산", phone: "01012345678" } }), privateMemo: "비공개" };
    saveNetworkMatchSnapshot(storage, key, [item], 100);
    assert.deepEqual(readNetworkMatchSnapshot(storage, key, 200), [
      { ...prop({ agency: { name: "부동산", phone: null } }), cachedPhoneAvailable: true },
    ]);
    for (const other of [
      networkMatchSnapshotKey("owner2", "customer", "c1", "auto"),
      networkMatchSnapshotKey("owner", "property", "c1", "auto"),
      networkMatchSnapshotKey("owner", "customer", "c1", "manual"),
    ]) assert.equal(readNetworkMatchSnapshot(storage, other, 200), null);
    assert.equal(readNetworkMatchSnapshot(storage, key, 100 + NETWORK_SNAPSHOT_MAX_AGE_MS), null);
    removeNetworkMatchSnapshot(storage, key, 200);
    assert.equal(readNetworkMatchSnapshot(storage, key, 200), null);
    saveNetworkMatchSnapshot(storage, key, [], 200);
    assert.deepEqual(readNetworkMatchSnapshot(storage, key, 210), []);
    clearNetworkMatchSnapshots(storage);
    assert.equal(readNetworkMatchSnapshot(storage, key, 210), null);
  });

  it("대출·보증보험 공개값은 유/무/null 만 저장하고 이전 버전 저장소는 읽지 않는다", () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => { saved.set(key, value); },
      removeItem: (key: string) => { saved.delete(key); },
    };
    saved.set("direction.network-match-snapshots.v2", JSON.stringify([{ key: "k", savedAt: 100, matches: [prop()] }]));
    assert.equal(readNetworkMatchSnapshot(storage, "k", 110), null);
    const key = networkMatchSnapshotKey("owner", "customer", "c1", "auto");
    const bad = { ...prop({ loan: "HUG대출" as never, insurance: "무" }) };
    saveNetworkMatchSnapshot(storage, key, [bad], 200);
    const [p] = readNetworkMatchSnapshot(storage, key, 210) as PublicNetworkProperty[];
    assert.equal(p.loan, null);
    assert.equal(p.insurance, "무");
    const customerKey = networkMatchSnapshotKey("owner", "property", "p1", "auto");
    const cust = { publicId: "nm_c_a", roomType: "원룸", buildingKind: null, dealType: "전세", areaBand: null, roomCount: null, bathroomCount: null,
      moveInLabel: null, agency: { name: "고객업체", phone: null }, registeredDate: null, deposit: { from: 1, to: 2 }, monthlyRent: { from: null, to: null },
      preferredRegions: [], wantsParking: null, wantsElevator: "무", hasPet: null, wantsLoan: "유", wantsInsurance: "무" } as PublicNetworkCustomer;
    saveNetworkMatchSnapshot(storage, customerKey, [cust], 300);
    const [c] = readNetworkMatchSnapshot(storage, customerKey, 310) as PublicNetworkCustomer[];
    assert.equal(c.wantsLoan, "유");
    assert.equal(c.wantsInsurance, "무");
    clearNetworkMatchSnapshots(storage);
    assert.equal(saved.has("direction.network-match-snapshots.v2"), false);
  });

  it("목록과 같은 조회 버전을 보관하고, 확정 버전이 없으면 이전 버전을 남기지 않는다", () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => { saved.set(key, value); },
      removeItem: (key: string) => { saved.delete(key); },
    };
    const key = networkMatchSnapshotKey("owner", "customer", "c1", "auto");
    saveNetworkMatchSnapshot(storage, key, [prop()], 100);
    assert.equal(readNetworkMatchSnapshotVersion(storage, key, 110), null);
    saveNetworkMatchSnapshot(storage, key, [prop()], 120, "v1"); // 목록이 같아도 버전은 갱신
    assert.equal(readNetworkMatchSnapshotVersion(storage, key, 130), "v1");
    saveNetworkMatchSnapshot(storage, key, [prop()], 140, null);
    assert.equal(readNetworkMatchSnapshotVersion(storage, key, 150), null);
    assert.equal(readNetworkMatchSnapshotVersion(storage, key, 140 + NETWORK_SNAPSHOT_MAX_AGE_MS), null);
  });

  it("같은 결과와 바뀌지 않은 카드는 참조를 유지한다", () => {
    const old = [prop(), prop({ publicId: "nm_p_b" })];
    assert.equal(reconcileNetworkMatchSnapshot(old, old.map((item) => ({ ...item }))), old);
    const updated = reconcileNetworkMatchSnapshot(old, [
      prop({ monthlyRent: 65 }), prop({ publicId: "nm_p_b" }),
    ]);
    assert.notEqual(updated[0], old[0]);
    assert.equal(updated[1], old[1]);
    assert.deepEqual(reconcileNetworkMatchSnapshot(updated, [prop({ publicId: "nm_p_b" })]), [old[1]]);
  });
});

describe("조회 URL", () => {
  it("공란은 보내지 않고 0은 보낸다", () => {
    assert.equal(buildNetworkMatchUrl("customer", "c1", null), "/api/network-matches?customerId=c1");
    const url = buildNetworkMatchUrl("property", "p1", {
      deposit: { min: 0 },
      monthlyRent: { max: 70 },
    });
    const q = new URL(url, "http://x").searchParams;
    assert.equal(q.get("propertyId"), "p1");
    assert.equal(q.get("depositMin"), "0");
    assert.equal(q.get("depositMax"), null);
    assert.equal(q.get("rentMin"), null);
    assert.equal(q.get("rentMax"), "70");
  });
});

describe("외부 전용 키", () => {
  it("신규 기록 키와 제외 쌍이 내부 영역과 겹치지 않는다", () => {
    assert.equal(networkDetailKey("customer", "c1"), "network-customer:c1");
    assert.notEqual(networkDetailKey("customer", "c1"), "customer:c1");
    assert.deepEqual(networkPairArgs("customer", "c1", "nm_p_a"), { customerId: "c1", propertyId: "nm_p_a" });
    assert.deepEqual(networkPairArgs("property", "p1", "nm_c_a"), { customerId: "nm_c_a", propertyId: "p1" });
    assert.equal(networkPairKey("customer", "c1", "nm_p_a"), "c1::nm_p_a");
  });

  it("신규 기록 키를 저장소 정리 단계에서 버리지 않는다", () => {
    const out = sanitizeSeenPrefs({
      "network-customer:c1": { sig: "auto", known: ["nm_p_a"], unseen: ["nm_p_a"], updatedAt: 1 },
      "customer:c1": { sig: "auto", known: [], unseen: [], updatedAt: 1 },
    });
    assert.deepEqual(Object.keys(out).sort(), ["customer:c1", "network-customer:c1"]);
  });
});

describe("신규 매칭(외부 공개 ID 기준)", () => {
  const sig = filterSignature(null);

  it("첫 성공 조회는 기준 기록이라 신규가 없다", () => {
    const { entry } = reconcileSeen(undefined, sig, ["nm_p_a", "nm_p_b"], 1);
    assert.deepEqual(entry.unseen, []);
  });

  it("같은 조건에서 새로 들어온 항목만 신규가 되고 같은 응답은 중복하지 않는다", () => {
    const first = reconcileSeen(undefined, sig, ["nm_p_a"], 1).entry;
    const next = reconcileSeen(first, sig, ["nm_p_a", "nm_p_b"], 2);
    assert.deepEqual(next.entry.unseen, ["nm_p_b"]);
    const again = reconcileSeen(next.entry, sig, ["nm_p_a", "nm_p_b"], 3);
    assert.equal(again.changed, false);
  });

  it("조회 오류 때는 기록을 호출하지 않으므로 기준이 바뀌지 않는다(응답 없음 = 기록 그대로)", () => {
    const first = reconcileSeen(undefined, sig, ["nm_p_a"], 1).entry;
    // 오류 응답은 reconcile 대상이 아님 — 같은 기록이 유지된다.
    assert.deepEqual(first.known, ["nm_p_a"]);
  });

  it("금액 조건이 바뀌면 현재 결과를 새 기준으로 삼는다", () => {
    const a = reconcileSeen(undefined, sig, ["nm_p_a"], 1).entry;
    const sig2 = filterSignature({ deposit: { max: 13000 } });
    assert.notEqual(sig, sig2);
    const b = reconcileSeen(a, sig2, ["nm_p_a", "nm_p_z"], 2).entry;
    assert.deepEqual(b.unseen, []);
    assert.deepEqual(b.known, ["nm_p_a", "nm_p_z"]);
  });

  it("제외했다가 실행 취소한 항목은 신규로 표시하지 않는다", () => {
    const a = reconcileSeen(undefined, sig, ["nm_p_a"], 1).entry;
    // nm_p_b 가 제외된 상태로 처음 도착 → suppress
    const b = reconcileSeen(a, sig, ["nm_p_a", "nm_p_b"], 2, ["nm_p_b"]).entry;
    assert.deepEqual(b.unseen, []);
    // 실행 취소로 제외 해제 후에도 known 에 있으므로 신규가 아니다
    const c = reconcileSeen(b, sig, ["nm_p_a", "nm_p_b"], 3, []);
    assert.deepEqual(c.entry.unseen, []);
  });

  it("신규는 상단 그룹으로 올리고 최근 등록순으로 정렬한다", () => {
    const items = [
      { id: "nm_p_a", createdAt: "2026-01-01" },
      { id: "nm_p_b", createdAt: "2026-03-01" },
      { id: "nm_p_c", createdAt: "2026-02-01" },
    ];
    const entry = { sig, known: ["nm_p_a", "nm_p_b", "nm_p_c"], unseen: ["nm_p_b", "nm_p_c"], updatedAt: 1 };
    const r = splitNewMatches(items, [], entry, sig, () => 0);
    assert.deepEqual(r.fresh.map((i) => i.id), ["nm_p_b", "nm_p_c"]);
    assert.deepEqual(r.own.map((i) => i.id), ["nm_p_a"]);
  });
});

describe("제외", () => {
  it("제외한 공개 ID만 표시에서 빼고 전체 ID는 신규 판정용으로 남긴다", () => {
    const items = [{ publicId: "nm_p_a" }, { publicId: "nm_p_b" }];
    const excluded = excludedPairSet({ "c1::nm_p_b": { excluded: true, updatedAt: 1 } });
    const r = splitExcluded(items, (id) => excluded.has(networkPairKey("customer", "c1", id)));
    assert.deepEqual(r.visible.map((i) => i.publicId), ["nm_p_a"]);
    assert.deepEqual(r.eligibleIds, ["nm_p_a", "nm_p_b"]);
    assert.deepEqual(r.excludedIds, ["nm_p_b"]);
    // 다른 고객 기준의 같은 공개 ID는 제외되지 않는다
    const other = splitExcluded(items, (id) => excluded.has(networkPairKey("customer", "c2", id)));
    assert.equal(other.visible.length, 2);
    // 실행 취소 기록(excluded=false)은 제외 집합에 없다
    const undone = excludedPairSet({ "c1::nm_p_b": { excluded: false, updatedAt: 2 } });
    assert.equal(undone.size, 0);
  });
});

describe("카드 문구", () => {
  it("매물 카드는 공개 요약만 쓰고 번호가 없으면 전화번호를 만들지 않는다", () => {
    const s = summarizeNetworkItem("customer", prop());
    assert.equal(s.title, "월세 보증금 없음 / 월 50만원");
    assert.equal(s.phone, null);
    assert.ok(s.lines.includes("서울 강동구 성내동"));
    assert.equal(s.agencyName, "옆동네부동산");
  });

  it("고객 카드는 희망 범위를 요약한다", () => {
    const c: PublicNetworkCustomer = {
      publicId: "nm_c_a",
      roomType: "원룸",
      buildingKind: null,
      dealType: "전세",
      deposit: { from: 8000, to: 12000 },
      monthlyRent: { from: null, to: null },
      areaBand: null,
      roomCount: null,
      bathroomCount: null,
      moveInLabel: null,
      preferredRegions: ["서울 강동구 성내동"],
      wantsParking: null,
      wantsElevator: null,
      hasPet: null,
      agency: { name: "우리팀부동산", phone: null },
      registeredDate: "2026-02-02",
    };
    const s = summarizeNetworkItem("property", c);
    assert.equal(s.title, "전세 8000만원 ~ 1억 2000만원");
    assert.deepEqual(s.lines, ["원룸", "서울 강동구 성내동"]);
  });
});

describe("금액 미입력 표시", () => {
  it("월세 매물: 미입력과 명시적 무보증을 구별한다", () => {
    assert.equal(
      summarizeNetworkItem("customer", prop({ deposit: null, monthlyRent: 50 })).title,
      "월세 보증금 미입력 / 월 50만원"
    );
    assert.equal(
      summarizeNetworkItem("customer", prop({ deposit: 0, monthlyRent: null })).title,
      "월세 보증금 없음 / 월세 미입력"
    );
    assert.equal(
      summarizeNetworkItem("customer", prop({ deposit: 1000, monthlyRent: 50 })).title,
      "월세 1000만원 / 월 50만원"
    );
  });

  it("매매·전세 매물의 금액 미입력은 빈 문구가 아니다", () => {
    assert.equal(
      summarizeNetworkItem("customer", prop({ dealType: "전세", deposit: null })).title,
      "전세 금액 미입력"
    );
  });

  it("월세 고객: 양쪽 미입력·0·범위를 구별한다", () => {
    const base = {
      publicId: "nm_c_a",
      roomType: "원룸",
      buildingKind: null,
      dealType: "월세",
      areaBand: null,
      roomCount: null,
      bathroomCount: null,
      moveInLabel: null,
      preferredRegions: [],
      wantsParking: null,
      wantsElevator: null,
      hasPet: null,
      agency: { name: "x", phone: null },
      registeredDate: null,
    };
    const mk = (deposit: { from: number | null; to: number | null }, rent: { from: number | null; to: number | null }) =>
      summarizeNetworkItem("property", { ...base, deposit, monthlyRent: rent } as PublicNetworkCustomer).title;
    assert.equal(mk({ from: null, to: null }, { from: 40, to: 70 }), "월세 보증금 미입력 / 월 40만원 ~ 70만원");
    assert.equal(mk({ from: 0, to: 0 }, { from: null, to: null }), "월세 보증금 없음 / 월세 미입력");
    assert.equal(mk({ from: 0, to: 1000 }, { from: 50, to: 50 }), "월세 0원 ~ 1000만원 / 월 50만원");
  });
});

describe("외부 카드 탭 확인(최신 조회)", () => {
  type L = PoolLoadResult<PublicNetworkProperty[]>;
  const refresherOf = (loads: (() => Promise<L>)[]) => {
    let i = 0;
    const applied: PublicNetworkProperty[][] = [];
    const r = createPoolRefresher<PublicNetworkProperty[]>(
      () => loads[Math.min(i++, loads.length - 1)](),
      (d) => applied.push(d)
    );
    return { r, applied };
  };

  it("최신 조회에 공개 ID가 있을 때만 ok", async () => {
    const { r } = refresherOf([async () => ({ ok: true, data: [prop({ publicId: "nm_p_a" })] })]);
    assert.equal(await verifyNetworkCard(r, "nm_p_a"), "ok");
  });

  it("철회돼 목록에서 빠졌으면 gone", async () => {
    const { r, applied } = refresherOf([async () => ({ ok: true, data: [prop({ publicId: "nm_p_b" })] })]);
    assert.equal(await verifyNetworkCard(r, "nm_p_a"), "gone");
    assert.equal(applied.length, 1); // 최신 목록은 화면에도 반영
  });

  it("404·인증 실패는 gone, 일시 오류는 error", async () => {
    assert.equal(
      await verifyNetworkCard(refresherOf([async () => ({ ok: false, reason: "gone" })]).r, "nm_p_a"),
      "gone"
    );
    assert.equal(
      await verifyNetworkCard(refresherOf([async () => ({ ok: false, reason: "auth" })]).r, "nm_p_a"),
      "gone"
    );
    assert.equal(
      await verifyNetworkCard(refresherOf([async () => ({ ok: false, reason: "error" })]).r, "nm_p_a"),
      "error"
    );
  });

  it("세대가 지난 이전 응답으로는 열지 않고 다시 읽는다", async () => {
    let release!: (v: L) => void;
    const slow = new Promise<L>((res) => (release = res));
    let n = 0;
    const r = createPoolRefresher<PublicNetworkProperty[]>(
      () => (++n === 1 ? slow : Promise.resolve({ ok: true, data: [] })),
      () => {}
    );
    const verifying = verifyNetworkCard(r, "nm_p_a");
    r.invalidate();
    release({ ok: true, data: [prop({ publicId: "nm_p_a" })] });
    assert.equal(await verifying, "gone"); // 오래된 응답의 ok 를 쓰지 않는다
  });

  it("끝내 최신 응답을 못 받으면 error", async () => {
    const stale = { refresh: async () => ({ status: "stale" as const }) };
    assert.equal(await verifyNetworkCard(stale, "nm_p_a"), "error");
  });
});

describe("8-2 최종 보완: 조회 세션 종료", () => {
  it("정리된 세션에서는 재시도 요청을 시작하지 않는다", async () => {
    let closed = false;
    let calls = 0;
    const refresher = {
      refresh: async () => {
        calls += 1;
        closed = true; // 첫 요청 중 효과 정리(계정·금액 변경 등)
        return { status: "stale" as const };
      },
    };
    const result = await verifyNetworkCard(refresher, "nm_p_a", 3, () => closed);
    assert.equal(result, "error");
    assert.equal(calls, 1); // stale 이어도 정리 뒤 두 번째 요청은 없다
  });

  it("정리 전에 이미 닫힌 세션이면 요청 자체를 하지 않는다", async () => {
    let calls = 0;
    const refresher = {
      refresh: async () => {
        calls += 1;
        return { status: "applied" as const, data: [prop({ publicId: "nm_p_a" })] };
      },
    };
    assert.equal(await verifyNetworkCard(refresher, "nm_p_a", 3, () => true), "error");
    assert.equal(calls, 0);
  });

  it("정리 뒤 도착한 성공 응답으로 ok 를 내지 않는다", async () => {
    let closed = false;
    const refresher = {
      refresh: async () => {
        closed = true;
        return { status: "applied" as const, data: [prop({ publicId: "nm_p_a" })] };
      },
    };
    assert.equal(await verifyNetworkCard(refresher, "nm_p_a", 3, () => closed), "error");
  });

  it("중단된 신호로는 네트워크 요청을 보내지 않는다", async () => {
    const original = globalThis.fetch;
    let fetched = 0;
    globalThis.fetch = (async () => {
      fetched += 1;
      return new Response("{}");
    }) as typeof fetch;
    try {
      const ac = new AbortController();
      ac.abort();
      const r = await fetchNetworkMatches("customer", "c1", null, ac.signal);
      assert.deepEqual(r, { ok: false, reason: "error" });
      assert.equal(fetched, 0);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("8-2 최종 보완: 서버 순서 보존", () => {
  it("신규를 나눠도 같은 날 등록 건의 서버 순서를 바꾸지 않는다", () => {
    const items = ["nm_p_c", "nm_p_a", "nm_p_d", "nm_p_b"].map((publicId) => ({
      publicId,
      registeredDate: "2026-02-02", // 모두 같은 날
    }));
    const { fresh, rest } = splitFreshKeepOrder(items, new Set(["nm_p_b", "nm_p_c"]));
    assert.deepEqual(fresh.map((i) => i.publicId), ["nm_p_c", "nm_p_b"]); // ID 순(b,c)이 아닌 서버 순
    assert.deepEqual(rest.map((i) => i.publicId), ["nm_p_a", "nm_p_d"]);
  });

  it("신규가 없으면 전체가 일반 목록이다", () => {
    const items = [{ publicId: "x" }, { publicId: "y" }];
    const r = splitFreshKeepOrder(items, new Set());
    assert.deepEqual(r.fresh, []);
    assert.deepEqual(r.rest, items);
  });
});

describe("매물 목록 외부 집계 클라이언트(fetchPropertyExternalMatchIds)", () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const jwt = (expSec: number) =>
    `h.${Buffer.from(JSON.stringify({ exp: expSec })).toString("base64url")}.s`;

  const withEnv = async (
    token: string | null,
    respond: (init: RequestInit) => Response | Promise<Response>,
    run: (calls: { init: RequestInit }[]) => Promise<void>
  ) => {
    const prevWindow = g.window;
    const prevFetch = g.fetch;
    const calls: { init: RequestInit }[] = [];
    const store = new Map<string, string>();
    if (token) {
      store.set(
        "realty_app_auth_v1",
        JSON.stringify({ access_token: token, refresh_token: "r", user: { id: "u1" }, savedAt: 0 })
      );
    }
    g.window = {
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem() {}, removeItem() {} },
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    };
    g.fetch = async (_url: string, init: RequestInit) => {
      calls.push({ init });
      return respond(init);
    };
    try {
      await run(calls);
    } finally {
      g.window = prevWindow;
      g.fetch = prevFetch;
    }
  };

  const fresh = () => jwt(Math.floor(Date.now() / 1000) + 3600);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("토큰이 없으면 요청 없이 auth", async () => {
    await withEnv(null, () => json({}), async (calls) => {
      const r = await fetchPropertyExternalMatchIds([{ id: "a" }]);
      assert.deepEqual(r, { ok: false, reason: "auth" });
      assert.equal(calls.length, 0);
    });
  });

  it("401은 auth, 그 밖의 실패 상태·형식 오류는 error(부분 성공으로 취급하지 않음)", async () => {
    await withEnv(fresh(), () => json({ ok: false }, 401), async () => {
      assert.deepEqual(await fetchPropertyExternalMatchIds([{ id: "a" }]), { ok: false, reason: "auth" });
    });
    await withEnv(fresh(), () => json({ ok: false }, 500), async () => {
      assert.deepEqual(await fetchPropertyExternalMatchIds([{ id: "a" }]), { ok: false, reason: "error" });
    });
    await withEnv(fresh(), () => json({ ok: true, matches: { a: ["nm_c_1"], b: [1] } }), async () => {
      assert.deepEqual(await fetchPropertyExternalMatchIds([{ id: "a" }, { id: "b" }]), {
        ok: false,
        reason: "error",
      });
    });
    await withEnv(fresh(), () => json({ ok: true }), async () => {
      assert.deepEqual(await fetchPropertyExternalMatchIds([{ id: "a" }]), { ok: false, reason: "error" });
    });
  });

  it("응답 키 순서가 요청과 달라도 매물 ID로 매칭하고, 인증 헤더·본문을 보낸다", async () => {
    await withEnv(
      fresh(),
      () => json({ ok: true, matches: { c: ["nm_c_3"], a: ["nm_c_1", "nm_c_2"], b: [] } }),
      async (calls) => {
        const r = await fetchPropertyExternalMatchIds([{ id: "a" }, { id: "b", depositMin: 100 }, { id: "c" }]);
        assert.equal(r.ok, true);
        if (r.ok) {
          assert.deepEqual(r.matches, { c: ["nm_c_3"], a: ["nm_c_1", "nm_c_2"], b: [] });
          assert.deepEqual(r.matches.a, ["nm_c_1", "nm_c_2"]);
        }
        const init = calls[0].init;
        assert.match(String((init.headers as Record<string, string>).Authorization), /^Bearer /);
        assert.equal(
          (JSON.parse(String(init.body)) as { properties: { id: string }[] }).properties.length,
          3
        );
      }
    );
  });

  it("이미 중단된 신호나 네트워크 예외는 error", async () => {
    const ac = new AbortController();
    ac.abort();
    await withEnv(fresh(), () => json({ ok: true, matches: {} }), async (calls) => {
      assert.deepEqual(await fetchPropertyExternalMatchIds([{ id: "a" }], ac.signal), {
        ok: false,
        reason: "error",
      });
      assert.equal(calls.length, 0);
    });
    await withEnv(
      fresh(),
      () => {
        throw new Error("offline");
      },
      async () => {
        assert.deepEqual(await fetchPropertyExternalMatchIds([{ id: "a" }]), { ok: false, reason: "error" });
      }
    );
  });

  it("상세 변경 확인: 같은 버전의 변경 없음만 인정하고 404·401을 구별한다", async () => {
    const check = (known: string) => checkNetworkMatches("customer", "c1", null, known);
    await withEnv(fresh(), () => json({ ok: true, unchanged: true, version: "v1" }), async () => {
      assert.deepEqual(await check("v1"), { ok: true, matches: null, version: "v1" });
      assert.deepEqual(await check("v0"), { ok: false, reason: "error" });
      assert.deepEqual(await check(""), { ok: false, reason: "error" });
    });
    await withEnv(fresh(), () => json({ ok: true, matches: [], version: "v2" }), async () => {
      assert.deepEqual(await check("v1"), { ok: true, matches: [], version: "v2" });
    });
    // 버전을 모르는 서버·확정하지 못한 응답은 null
    await withEnv(fresh(), () => json({ ok: true, matches: [] }), async () => {
      assert.deepEqual(await check("v1"), { ok: true, matches: [], version: null });
    });
    await withEnv(fresh(), () => json({ ok: false }, 404), async () => {
      assert.deepEqual(await check("v1"), { ok: false, reason: "gone" });
    });
    await withEnv(fresh(), () => json({ ok: false }, 401), async () => {
      assert.deepEqual(await check("v1"), { ok: false, reason: "auth" });
    });
  });
});

describe("상세 변경 확인 주기", () => {
  function harness(random = 0) {
    const env = { active: true, now: 0, calls: 0, delay: undefined as number | undefined };
    const results: NetworkCheckOutcome[] = [];
    let release: (() => void) | undefined;
    let fire: (() => void) | undefined;
    let hold = false;
    const scheduler = startNetworkCheckScheduler({
      check: async () => {
        env.calls += 1;
        if (hold) await new Promise<void>((r) => { release = r; });
        return results.shift() ?? "unchanged";
      },
      isActive: () => env.active,
      now: () => env.now,
      random: () => random,
      setTimer: (fn, ms) => {
        env.delay = ms;
        fire = fn;
        return () => { env.delay = undefined; fire = undefined; };
      },
    });
    const flush = () => new Promise<void>((r) => setImmediate(r));
    return {
      env,
      results,
      scheduler,
      flush,
      hold: (v: boolean) => { hold = v; },
      release: async () => { release?.(); await flush(); },
      tick: async () => { fire?.(); await flush(); },
    };
  }

  it("30초에서 시작해 변경이 없으면 60초까지, 변경 시 30초로 돌아온다", async () => {
    const h = harness();
    h.results.push("changed");
    h.scheduler.start();
    await h.flush();
    assert.equal(h.env.delay, 30_000);
    await h.tick();
    assert.equal(h.env.delay, 45_000);
    await h.tick();
    assert.equal(h.env.delay, 60_000);
    await h.tick();
    assert.equal(h.env.delay, 60_000);
    h.results.push("changed");
    await h.tick();
    assert.equal(h.env.delay, 30_000);
  });

  it("오류는 120초까지 늘리고, 분산은 간격을 앞당기기만 한다", async () => {
    const h = harness();
    h.results.push("error", "error", "error");
    h.scheduler.start();
    await h.flush();
    assert.equal(h.env.delay, 60_000);
    await h.tick();
    assert.equal(h.env.delay, 120_000);
    await h.tick();
    assert.equal(h.env.delay, 120_000);

    const jittered = harness(1);
    jittered.results.push("changed");
    jittered.scheduler.start();
    await jittered.flush();
    assert.equal(jittered.env.delay, 27_000);
  });

  it("진행 중 신호는 겹치지 않고 후속 확인 한 번으로 묶는다", async () => {
    const h = harness();
    h.hold(true);
    h.scheduler.start();
    h.scheduler.checkNow();
    h.scheduler.checkNow();
    h.scheduler.resume();
    assert.equal(h.env.calls, 1);
    h.hold(false);
    await h.release();
    assert.equal(h.env.calls, 2);
  });

  it("숨김·오프라인에서 시작하면 조회하지 않고 복귀하면 확인한다", async () => {
    const h = harness();
    h.env.active = false;
    h.env.now = 10_000;
    h.scheduler.start();
    await h.flush();
    assert.equal(h.env.calls, 0);
    assert.equal(h.env.delay, undefined);
    h.env.active = true;
    h.scheduler.resume();
    await h.flush();
    assert.equal(h.env.calls, 1);
  });

  it("숨김·오프라인에서는 쉬고 복귀하면 확인하며, 정리 뒤에는 호출하지 않는다", async () => {
    const h = harness();
    h.scheduler.start();
    await h.flush();
    h.env.active = false;
    h.scheduler.pause();
    h.scheduler.checkNow();
    assert.equal(h.env.delay, undefined);
    assert.equal(h.env.calls, 1);

    h.env.active = true;
    h.env.now = 1_000;
    h.scheduler.resume(); // 직전 확인 직후 — 남은 간격 뒤
    assert.equal(h.env.delay, 4_000);
    h.env.now = 10_000;
    h.scheduler.resume();
    await h.flush();
    assert.equal(h.env.calls, 2);

    h.scheduler.stop();
    h.scheduler.checkNow();
    assert.equal(h.env.calls, 2);
    assert.equal(h.env.delay, undefined);
  });
});

describe("자동 확인과 카드 강제 확인의 요청 공유", () => {
  type D = { matches: string[] | null };
  function harness() {
    const forces: boolean[] = [];
    const releases: ((matches: string[] | null) => void)[] = [];
    const gate = createNetworkRequestGate<string, D>((force) => {
      forces.push(force);
      return new Promise((resolve) => {
        releases.push((matches) => resolve({ status: "applied", data: { matches } }));
      });
    });
    return { gate, forces, releases };
  }
  const flush = () => new Promise<void>((r) => setImmediate(r));

  it("진행 중 자동 조회가 전체 목록이면 추가 요청 없이 그 결과를 쓴다", async () => {
    const h = harness();
    const auto = h.gate.auto();
    const card = h.gate.forCard();
    h.releases[0](["a"]);
    await auto;
    assert.deepEqual(await card, { status: "applied", data: ["a"] });
    assert.deepEqual(h.forces, [false]);
  });

  it("변경 없음이면 끝난 뒤 전체 최신 조회를 한 번 한다", async () => {
    const h = harness();
    const auto = h.gate.auto();
    const card = h.gate.forCard();
    assert.deepEqual(h.forces, [false]); // 겹쳐 보내지 않는다
    h.releases[0](null);
    await auto;
    await flush();
    assert.deepEqual(h.forces, [false, true]);
    h.releases[1](["b"]);
    assert.deepEqual(await card, { status: "applied", data: ["b"] });
  });

  it("끝난 자동 조회의 결과는 카드 확인에 다시 쓰지 않는다", async () => {
    const h = harness();
    const auto = h.gate.auto();
    h.releases[0](["a"]);
    await auto;
    const card = h.gate.forCard();
    assert.deepEqual(h.forces, [false, true]);
    h.releases[1]([]);
    assert.deepEqual(await card, { status: "applied", data: [] });
  });
});

describe("공개 희망지역 카드 압축", () => {
  it("구를 반복하지 않고 모든 동 및 다른 구를 유지한다", () => {
    assert.equal(compactPublicRegions(["서울 강동구 성내동", "서울 강동구 천호동", "서울 강동구 길동", "서울 송파구 잠실동"]), "강동구 · 성내동, 천호동, 길동 / 송파구 · 잠실동");
    assert.equal(compactPublicRegions(["서울 강동구", "서울"]), "강동구 / 서울");
    assert.equal(compactPublicRegions(["서울 강동구", "서울 강동구 성내동"]), "강동구 / 강동구 · 성내동");
  });
});
