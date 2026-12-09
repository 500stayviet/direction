import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildNetworkMatches,
  publicAgencyFromProfile,
  publicIdFor,
  publicRegionOf,
  areaBandOf,
  toKstDate,
  type NetworkRow,
  type PublicAgency,
  parseNetworkMatchFilter,
  loadPublicNetworkMatches,
  toPublicProperty,
} from "@/lib/publicNetworkMatch";
import { propertyMatchesCustomer } from "@/lib/matchCustomerProperty";
import type { Customer, ListedProperty } from "@/lib/types";

const SECRET = "test-secret";
const ME = "user-me";
const TEAM = "ws-1";

function customer(over: Partial<Customer> = {}): Customer {
  return {
    id: "c1",
    name: "비공개고객",
    phone: "010-1111-2222",
    dealType: "전세",
    roomType: "원룸",
    deposit: 10000,
    depositSingle: true,
    budget: "",
    moveInFrom: "",
    moveInTo: "",
    moveInDate: "",
    parkingType: "무",
    petAllowed: "무",
    notes: "고객 개인 메모",
    createdAt: "2026-01-10T00:00:00.000Z",
    updatedAt: "2026-01-10T00:00:00.000Z",
    ...over,
  } as Customer;
}

function property(over: Partial<ListedProperty> = {}): ListedProperty {
  return {
    id: "p1",
    address: "서울 강동구 성내동 123-4 햇살빌라 101동 502호",
    roomNo: "502",
    buildingName: "햇살빌라",
    floorPassword: "1234*",
    roomPassword: "9999",
    tenantPhone: "010-3333-4444",
    landlordPhone: "010-5555-6666",
    hasPartnerAgency: true,
    partnerAgency: { name: "협력부동산", phone: "02-777-8888", dong: "성내동" },
    dealType: "전세",
    roomType: "원룸",
    deposit: 10000,
    maintenanceFee: 5,
    maintenanceIncludes: ["인터넷", "임의메모"],
    parkingFeeType: "포함",
    petAllowed: "무",
    options: ["에어컨", "벽에 곰팡이 있음"],
    moveInFrom: "2026-03-05",
    moveInDate: "",
    usableArea: 23.5,
    notes: "임대인 사정으로 급매",
    lat: 37.5,
    lng: 127.1,
    createdAt: "2026-02-01T15:30:00.000Z",
    updatedAt: "2026-02-02T00:00:00.000Z",
    ...over,
  } as unknown as ListedProperty;
}

function row<T extends { id: string }>(
  payload: T,
  over: Partial<NetworkRow<T>> = {}
): NetworkRow<T> {
  return {
    id: payload.id,
    user_id: "owner-other",
    workspace_id: "ws-other",
    workspace_shared: false,
    network_shared: true,
    deleted_at: null,
    payload,
    ...over,
  };
}

const agencies = new Map<string, PublicAgency>([
  ["owner-other", { name: "옆동네부동산", phone: null }],
  ["owner-team", { name: "우리팀부동산", phone: "0212345678" }],
]);

function runCustomerBase(
  properties: NetworkRow<ListedProperty>[],
  base = customer()
) {
  return buildNetworkMatches({
    base: { kind: "customer", row: row(base, { user_id: ME, workspace_id: TEAM, network_shared: false }) },
    viewerUserId: ME,
    viewerWorkspaceId: TEAM,
    candidateCustomers: [],
    candidateProperties: properties,
    agencies,
    secret: SECRET,
  });
}

function runPropertyBase(
  customers: NetworkRow<Customer>[],
  base = property()
) {
  return buildNetworkMatches({
    base: { kind: "property", row: row(base, { user_id: ME, workspace_id: TEAM, network_shared: false }) },
    viewerUserId: ME,
    viewerWorkspaceId: TEAM,
    candidateCustomers: customers,
    candidateProperties: [],
    agencies,
    secret: SECRET,
  });
}

describe("외부 후보 자격", () => {
  it("타 팀 협업 공유 ON 매물은 후보가 된다", () => {
    const r = runCustomerBase([row(property())]);
    assert.equal(r.matches.length, 1);
  });

  it("협업 공유 OFF·삭제·완료·데모는 제외한다", () => {
    const r = runCustomerBase([
      row(property({ id: "off" }), { network_shared: false }),
      row(property({ id: "del" }), { deleted_at: "2026-02-03T00:00:00Z" }),
      row(property({ id: "done", contractCompleted: true })),
      row(property({ id: "demo_1" })),
    ]);
    assert.equal(r.matches.length, 0);
  });

  it("동일 팀이어도 팀 공유 OFF·협업 ON 건은 외부 요약으로 매칭한다", () => {
    const r = runCustomerBase([
      row(property({ id: "teamoff" }), {
        user_id: "owner-team",
        workspace_id: TEAM,
        workspace_shared: false,
      }),
    ]);
    assert.equal(r.matches.length, 1);
  });

  it("동일 팀의 팀 공유 ON 건은 내부 매칭 우선으로 제외한다", () => {
    const r = runCustomerBase([
      row(property({ id: "teamon" }), {
        user_id: "owner-team",
        workspace_id: TEAM,
        workspace_shared: true,
      }),
    ]);
    assert.equal(r.matches.length, 0);
  });

  it("본인 소유 후보는 제외한다", () => {
    const r = runCustomerBase([row(property({ id: "mine" }), { user_id: ME })]);
    assert.equal(r.matches.length, 0);
  });

  it("타인 소유·삭제·완료 기준 기록은 결과가 없다", () => {
    const candidates = [row(property())];
    const other = buildNetworkMatches({
      base: { kind: "customer", row: row(customer(), { user_id: "someone-else" }) },
      viewerUserId: ME,
      viewerWorkspaceId: TEAM,
      candidateCustomers: [],
      candidateProperties: candidates,
      agencies,
      secret: SECRET,
    });
    assert.equal(other.matches.length, 0);
    const done = runCustomerBase(candidates, customer({ contractCompleted: true }));
    assert.equal(done.matches.length, 0);
  });
});

describe("양방향 일치", () => {
  it("고객→매물과 매물→고객이 propertyMatchesCustomer 와 같은 쌍을 낸다", () => {
    const props = [
      property({ id: "pa", deposit: 10000 }),
      property({ id: "pb", deposit: 30000 }),
      property({ id: "pc", dealType: "월세" }),
    ];
    const c = customer({ id: "cx", deposit: 10000 });
    const fromCustomer = runCustomerBase(props.map((p) => row(p)), c);
    const expectedProps = props
      .filter((p) => propertyMatchesCustomer(c, p))
      .map((p) => publicIdFor("property", p.id, SECRET))
      .sort();
    assert.deepEqual(fromCustomer.matches.map((m) => m.publicId).sort(), expectedProps);
    assert.ok(expectedProps.length >= 1 && expectedProps.length < props.length);

    const base = property({ id: "pa", deposit: 10000 });
    const custs = [
      customer({ id: "c-ok", deposit: 10000 }),
      customer({ id: "c-far", deposit: 90000 }),
      customer({ id: "c-deal", dealType: "매매" }),
    ];
    const fromProperty = runPropertyBase(custs.map((x) => row(x)), base);
    const expectedCusts = custs
      .filter((x) => propertyMatchesCustomer(x, base))
      .map((x) => publicIdFor("customer", x.id, SECRET))
      .sort();
    assert.deepEqual(fromProperty.matches.map((m) => m.publicId).sort(), expectedCusts);
    assert.ok(expectedCusts.length >= 1 && expectedCusts.length < custs.length);
  });

  it("최초 등록일 최신순, 동시각은 ID 순으로 정렬한다", () => {
    const r = runCustomerBase([
      row(property({ id: "old", createdAt: "2026-01-01T00:00:00Z" })),
      row(property({ id: "b", createdAt: "2026-03-01T00:00:00Z" })),
      row(property({ id: "a", createdAt: "2026-03-01T00:00:00Z" })),
    ]);
    assert.deepEqual(
      r.matches.map((m) => m.publicId),
      ["a", "b", "old"].map((id) => publicIdFor("property", id, SECRET))
    );
  });
});

describe("공개 DTO", () => {
  it("공개 항목을 변환해 보존한다", () => {
    const r = runCustomerBase([row(property())]);
    assert.equal(r.kind, "customer");
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkProperty;
    assert.equal(m.region, "서울 강동구 성내동");
    assert.equal(m.areaBand, "20평대");
    assert.equal(m.moveInLabel, "3월 입주 가능");
    assert.equal(m.registeredDate, "2026-02-02"); // KST 기준 날짜
    assert.deepEqual(m.options, ["에어컨"]);
    assert.deepEqual(m.maintenanceIncludes, ["인터넷"]);
    assert.equal(m.agency.name, "옆동네부동산");
    assert.equal(m.deposit, 10000);
  });

  it("금지 항목이 직렬화된 응답에 들어가지 않는다", () => {
    const json = JSON.stringify(runCustomerBase([row(property())]));
    for (const forbidden of [
      "123-4",
      "햇살빌라",
      "101동",
      "502",
      "1234*",
      "9999",
      "010-3333-4444",
      "010-5555-6666",
      "협력부동산",
      "02-777-8888",
      "임대인 사정으로 급매",
      "곰팡이",
      "임의메모",
      "37.5",
      "127.1",
      "lat",
      "lng",
      "owner-other",
      '"p1"',
      "unitAddress",
      "23.5",
    ]) {
      assert.ok(!json.includes(forbidden), `노출됨: ${forbidden}`);
    }
  });

  it("고객 요약에 이름·연락처·메모·원본 ID가 없다", () => {
    const base = property();
    const r = runPropertyBase(
      [row(customer({ preferredDongs: ["강동구|성내동"] }), { user_id: "owner-team" })],
      base
    );
    assert.equal(r.kind, "property");
    assert.equal(r.matches.length, 1);
    const json = JSON.stringify(r);
    for (const forbidden of ["비공개고객", "010-1111-2222", "고객 개인 메모", '"c1"', "owner-team"]) {
      assert.ok(!json.includes(forbidden), `노출됨: ${forbidden}`);
    }
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkCustomer;
    assert.deepEqual(m.preferredRegions, ["서울 강동구 성내동"]);
    assert.equal(m.agency.name, "우리팀부동산");
  });

  it("공개 업무 번호 설정이 있어도 번호는 내지 않는다", () => {
    const profile = {
      shop_name: " 가게 ",
      phone: "010-9999-0000",
      ui_prefs: { publicBusinessPhone: { number: "02-123-4567", public: true } },
    };
    assert.deepEqual(publicAgencyFromProfile(profile), { name: "가게", phone: null });
    assert.deepEqual(publicAgencyFromProfile(null), { name: "등록 업체", phone: null });
    const json = JSON.stringify(runCustomerBase([row(property())]));
    assert.ok(!json.includes("010-9999-0000"));
  });

  it("유형·거래·건물 종류는 기존 허용값만 전달한다", () => {
    const r = runCustomerBase(
      [row(property({ buildingKind: "임의종류" as never }))],
      customer({ roomType: "원룸" })
    );
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkProperty;
    assert.equal(m.roomType, "원룸");
    assert.equal(m.dealType, "전세");
    assert.equal(m.buildingKind, null);
    const bad = toPublicProperty(
      row(property({ roomType: "비밀방" as never, dealType: "임의" as never })),
      { name: "x", phone: null },
      SECRET
    );
    assert.equal(bad.roomType, null);
    assert.equal(bad.dealType, null);
  });
});

describe("유틸", () => {
  it("주소는 확인된 서울 시·구·행정동까지만 추출한다", () => {
    assert.equal(publicRegionOf("서울 강동구 성내동 123-4"), "서울 강동구 성내동");
    assert.equal(publicRegionOf("서울특별시 강동구 암사1동 3"), "서울 강동구 암사동");
    assert.equal(publicRegionOf("서울 강동구 올림픽로 10"), "서울 강동구");
    assert.equal(publicRegionOf("서울 강동구 101동 502호"), "서울 강동구");
    assert.equal(publicRegionOf("서울 강동구 가짜동 1"), "서울 강동구");
    assert.equal(publicRegionOf("서울 올림픽로 10"), "서울");
    assert.equal(publicRegionOf("부산 해운대구 우동 1"), null);
    assert.equal(publicRegionOf("123번지"), null);
    assert.equal(publicRegionOf(undefined), null);
  });

  it("면적은 구간으로만 표현한다", () => {
    assert.equal(areaBandOf(23.5), "20평대");
    assert.equal(areaBandOf(8), "10평 미만");
    assert.equal(areaBandOf(undefined), null);
  });

  it("날짜는 한국 시간 기준이다", () => {
    assert.equal(toKstDate("2026-02-01T15:30:00.000Z"), "2026-02-02");
    assert.equal(toKstDate("bad"), null);
  });

  it("불투명 식별자는 원본 ID를 포함하지 않고 결정적이다", () => {
    const id = publicIdFor("property", "p-secret-id", SECRET);
    assert.ok(!id.includes("p-secret-id"));
    assert.equal(id, publicIdFor("property", "p-secret-id", SECRET));
    assert.notEqual(id, publicIdFor("customer", "p-secret-id", SECRET));
  });
});

// ---------------------------------------------------------------------------
// 서버 조회 — 가짜 admin 클라이언트
// ---------------------------------------------------------------------------

type FakeRow = Record<string, unknown>;

function fakeAdmin(opts: {
  workspaceId?: string | null;
  base: FakeRow;
  baseTable: "customers" | "listed_properties";
  candidates: FakeRow[];
  profiles: FakeRow[];
  failCandidatePage?: number;
  failProfiles?: boolean;
}) {
  const calls = { candidatePages: [] as [number, number][], profileIn: [] as string[][] };
  const admin = {
    from(table: string) {
      const q = {
        filters: [] as string[],
        inIds: undefined as string[] | undefined,
        range: undefined as [number, number] | undefined,
        select() { return q; },
        eq(col: string) { q.filters.push(col); return q; },
        neq() { return q; },
        is() { return q; },
        order() { return q; },
        in(_c: string, ids: string[]) { q.inIds = ids; return q; },
        rangeFn(a: number, b: number) { q.range = [a, b]; return q; },
        async maybeSingle() {
          if (table === "workspace_members") {
            return { data: opts.workspaceId ? { workspace_id: opts.workspaceId } : null, error: null };
          }
          return { data: opts.base, error: null };
        },
        then(resolve: (v: unknown) => unknown) {
          if (table === "profiles") {
            calls.profileIn.push(q.inIds ?? []);
            if (opts.failProfiles) return resolve({ data: null, error: new Error("x") });
            return resolve({
              data: opts.profiles.filter((p) => (q.inIds ?? []).includes(String(p.id))),
              error: null,
            });
          }
          const [a, b] = q.range ?? [0, 0];
          calls.candidatePages.push([a, b]);
          const pageIndex = Math.floor(a / (b - a + 1));
          if (opts.failCandidatePage === pageIndex) {
            return resolve({ data: null, error: new Error("x") });
          }
          const sorted = [...opts.candidates].sort((x, y) => String(x.id).localeCompare(String(y.id)));
          return resolve({ data: sorted.slice(a, b + 1), error: null });
        },
      };
      (q as unknown as { range: (a: number, b: number) => unknown }).range = q.rangeFn;
      return q;
    },
  };
  return { admin: admin as never, calls };
}

function dbRow(table: "customers" | "listed_properties", payload: { id: string }, over: FakeRow = {}): FakeRow {
  return {
    id: payload.id,
    user_id: "owner-other",
    workspace_id: "ws-other",
    workspace_shared: false,
    network_shared: true,
    deleted_at: null,
    payload,
    ...over,
    _t: table,
  };
}

describe("서버 조회", () => {
  const prev = process.env.NETWORK_MATCH_ID_SECRET;
  process.env.NETWORK_MATCH_ID_SECRET = "0123456789abcdef0123";

  it("500건을 넘는 후보도 끝까지 읽어 누락하지 않는다", async () => {
    const candidates: FakeRow[] = [];
    for (let i = 0; i < 1203; i += 1) {
      const id = `p${String(i).padStart(5, "0")}`;
      candidates.push(dbRow("listed_properties", property({ id }), { user_id: i % 2 ? "owner-a" : "owner-b" }));
    }
    const { admin, calls } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates,
      profiles: [
        { id: "owner-a", shop_name: "A부동산" },
        { id: "owner-b", shop_name: "B부동산" },
      ],
    });
    const r = await loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" });
    assert.ok(r);
    assert.equal(r.matches.length, 1203);
    assert.equal(calls.candidatePages.length, 3);
    assert.deepEqual(calls.candidatePages.map(([a]) => a), [0, 500, 1000]);
  });

  it("조건에 맞는 업체만 묶음으로 조회한다", async () => {
    const candidates = [
      dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" }),
      dbRow("listed_properties", property({ id: "far", deposit: 90000 }), { user_id: "owner-b" }),
    ];
    const { admin, calls } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates,
      profiles: [
        { id: "owner-a", shop_name: "A부동산" },
        { id: "owner-b", shop_name: "B부동산" },
      ],
    });
    const r = await loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" });
    assert.ok(r);
    assert.equal(r.matches.length, 1);
    assert.deepEqual(calls.profileIn, [["owner-a"]]);
  });

  it("후보 조회 오류는 빈 성공 응답이 아니라 오류로 전달한다", async () => {
    const candidates = Array.from({ length: 600 }, (_, i) =>
      dbRow("listed_properties", property({ id: `p${String(i).padStart(4, "0")}` }))
    );
    const { admin } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates,
      profiles: [],
      failCandidatePage: 1,
    });
    await assert.rejects(() => loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" }));
  });

  it("업체 조회 오류도 오류로 전달한다", async () => {
    const { admin } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates: [dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" })],
      profiles: [],
      failProfiles: true,
    });
    await assert.rejects(() => loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" }));
  });

  it("고정 서버 비밀이 없으면 서비스 키로 대체하지 않고 거부한다", async () => {
    const saved = process.env.NETWORK_MATCH_ID_SECRET;
    const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NETWORK_MATCH_ID_SECRET;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key-should-not-be-used-0000";
    try {
      const { admin } = fakeAdmin({
        baseTable: "customers",
        base: dbRow("customers", customer(), { user_id: ME }),
        candidates: [],
        profiles: [],
      });
      await assert.rejects(() => loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" }));
    } finally {
      process.env.NETWORK_MATCH_ID_SECRET = saved;
      if (savedKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey;
    }
  });

  it("기준 기록이 없으면 null 이다", async () => {
    const { admin } = fakeAdmin({
      baseTable: "customers",
      base: null as never,
      candidates: [],
      profiles: [],
    });
    assert.equal(await loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "x" }), null);
  });

  void prev;
});

describe("수동 금액 조회(서버 판정)", () => {
  it("쿼리를 네 경계로 독립 파싱하고 공란과 0을 구분한다", () => {
    const q = (o: Record<string, string>) => new URLSearchParams(o);
    assert.deepEqual(parseNetworkMatchFilter(q({})), { ok: true, filter: null });
    assert.deepEqual(parseNetworkMatchFilter(q({ depositMin: "0" })), {
      ok: true,
      filter: { deposit: { min: 0 } },
    });
    assert.deepEqual(
      parseNetworkMatchFilter(q({ depositMax: "13000", rentMin: "30", rentMax: "70" })),
      { ok: true, filter: { deposit: { max: 13000 }, monthlyRent: { min: 30, max: 70 } } }
    );
    const badCases: Record<string, string>[] = [
      { depositMin: "-1" },
      { depositMin: "1.5" },
      { rentMax: "abc" },
      { depositMin: "500", depositMax: "100" },
    ];
    for (const bad of badCases) {
      assert.equal(parseNetworkMatchFilter(q(bad)).ok, false);
    }
  });

  it("고객 기준: 자동 범위 밖 후보도 수동 범위로 서버가 찾는다", () => {
    const far = row(property({ id: "far", deposit: 13000 }));
    assert.equal(runCustomerBase([far]).matches.length, 0);
    const r = buildNetworkMatches({
      base: { kind: "customer", row: row(customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }) },
      viewerUserId: ME,
      viewerWorkspaceId: TEAM,
      candidateCustomers: [],
      candidateProperties: [far, row(property({ id: "farther", deposit: 20000 }))],
      manualFilter: { deposit: { min: 12000, max: 13000 } },
      agencies,
      secret: SECRET,
    });
    assert.deepEqual(
      r.matches.map((m) => m.publicId),
      [publicIdFor("property", "far", SECRET)]
    );
  });

  it("매물 기준: 입력 범위와 고객 희망 범위가 겹칠 때만 찾는다", () => {
    const base = property({ id: "mine", deposit: 13000 });
    const cust = row(customer({ id: "cx", deposit: 10000 }));
    assert.equal(runPropertyBase([cust], base).matches.length, 0);
    const run = (manualFilter: { deposit: { min?: number; max?: number } }) =>
      buildNetworkMatches({
        base: { kind: "property", row: row(base, { user_id: ME, workspace_id: TEAM, network_shared: false }) },
        viewerUserId: ME,
        viewerWorkspaceId: TEAM,
        candidateCustomers: [cust],
        candidateProperties: [],
        manualFilter,
        agencies,
        secret: SECRET,
      });
    assert.equal(run({ deposit: { min: 10000, max: 13000 } }).matches.length, 1);
    assert.equal(run({ deposit: { min: 13000, max: 13000 } }).matches.length, 0);
  });
});
