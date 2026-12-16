import { todayISO } from "./date";
import { addDaysISO } from "./deadline";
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
  resolveInquiryTarget,
  loadPublicNetworkMatches,
  loadNetworkMatchesIfChanged,
  loadNetworkAlertPairs,
  buildNetworkAlertPairs,
  isExternalCandidate,
  MAX_ALERT_PAIRS,
  MAX_ALERT_OWN_ROWS,
  toPublicCustomer,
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
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|성내동"],
    // T5: 적용 조건은 고객·매물 양쪽이 명시해야 매칭된다(고객 무관 = 무)
    loanNeeded: "무",
    insuranceNeeded: "무",
    elevatorNeeded: "무",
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
    loanAvailable: "유",
    insuranceType: "유",
    parkingType: "유",
    elevator: true,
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

  it("협업 공유 OFF·삭제·완료는 제외한다", () => {
    const r = runCustomerBase([
      row(property({ id: "off" }), { network_shared: false }),
      row(property({ id: "del" }), { deleted_at: "2026-02-03T00:00:00Z" }),
      row(property({ id: "done", contractCompleted: true })),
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

  it("고객 기준: 금액 적합도가 등록일보다 우선하고 동점은 최신·ID 순이다", () => {
    const r = runCustomerBase([
      row(property({ id: "far", deposit: 11000, createdAt: "2026-05-01T00:00:00Z" })),
      row(property({ id: "near", deposit: 10500, createdAt: "2026-01-01T00:00:00Z" })),
      row(property({ id: "exact-old", deposit: 10000, createdAt: "2026-01-01T00:00:00Z" })),
      row(property({ id: "exact-new", deposit: 10000, createdAt: "2026-02-01T00:00:00Z" })),
    ]);
    assert.deepEqual(
      r.matches.map((m) => m.publicId),
      ["exact-new", "exact-old", "near", "far"].map((id) => publicIdFor("property", id, SECRET))
    );
  });

  it("매물 기준: 금액 적합도가 등록일보다 우선하고 동점은 최신·ID 순이다", () => {
    const r = runPropertyBase([
      row(customer({ id: "far", deposit: 11000, depositTo: 11000, createdAt: "2026-05-01T00:00:00Z" })),
      row(customer({ id: "near", deposit: 10500, depositTo: 10500, createdAt: "2026-01-01T00:00:00Z" })),
      row(customer({ id: "exact-b", createdAt: "2026-02-01T00:00:00Z" })),
      row(customer({ id: "exact-a", createdAt: "2026-02-01T00:00:00Z" })),
    ]);
    assert.deepEqual(
      r.matches.map((m) => m.publicId),
      ["exact-a", "exact-b", "near", "far"].map((id) => publicIdFor("customer", id, SECRET))
    );
  });
});

describe("T6 희망 지역 필수", () => {
  const ids = (preferredDongs: string[] | undefined, address?: string) => {
    const base = customer({ preferredDongs } as Partial<Customer>);
    const over = address === undefined ? {} : { address };
    return runCustomerBase([row(property(over))], base).matches.length;
  };
  it("같은 구·동만 통과하고 복수·전체 선택은 OR이다", () => {
    assert.equal(ids(["강동구|성내동"]), 1);
    assert.equal(ids(["강남구|역삼동", "강동구|성내동"]), 1);
    assert.equal(ids(["강동구|성내동", "강동구|둔촌동", "강동구|천호동"]), 1);
  });
  it("같은 구 다른 동·다른 구·동명 다른 구·누락·서울 외는 제외한다", () => {
    assert.equal(ids(["강동구|둔촌동"]), 0);
    assert.equal(ids(["강남구|역삼동"]), 0);
    assert.equal(ids(["강남구|성내동"]), 0);
    assert.equal(ids(undefined), 0);
    assert.equal(ids([]), 0);
    assert.equal(ids(["잘못된값"]), 0);
    assert.equal(ids(["강동구|성내동"], ""), 0);
    assert.equal(ids(["강동구|성내동"], "123번지"), 0);
    assert.equal(ids(["강동구|성내동"], "경기 강동구 성내동 1"), 0);
    assert.equal(ids(["강동구|성내동"], "부산 강동구 성내동 1"), 0);
  });
  it("수동 금액 조정에서도 지역은 필수다", () => {
    const filter = { deposit: { min: 9000, max: 12000 } };
    const pass = buildNetworkMatches({
      manualFilter: filter,
      base: { kind: "customer", row: row(customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }) },
      viewerUserId: ME, viewerWorkspaceId: TEAM, candidateCustomers: [],
      candidateProperties: [row(property())], agencies, secret: SECRET,
    });
    const fail = buildNetworkMatches({
      manualFilter: filter,
      base: { kind: "customer", row: row(customer({ preferredDongs: ["강남구|역삼동"] }), { user_id: ME, workspace_id: TEAM, network_shared: false }) },
      viewerUserId: ME, viewerWorkspaceId: TEAM, candidateCustomers: [],
      candidateProperties: [row(property())], agencies, secret: SECRET,
    });
    assert.equal(pass.matches.length, 1);
    assert.equal(fail.matches.length, 0);
  });
});

describe("공개 DTO", () => {
  it("공개 항목을 변환해 보존한다", () => {
    const r = runCustomerBase([row(property())]);
    assert.equal(r.kind, "customer");
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkProperty;
    assert.equal(m.region, "서울 강동구 성내동");
    assert.equal(m.areaBand, "23.5평");
    assert.equal(m.moveInLabel, "3월 5일");
    assert.equal(m.registeredDate, "2026-02-02"); // KST 기준 날짜
    assert.deepEqual(m.options, ["에어컨"]);
    assert.deepEqual(m.maintenanceIncludes, ["인터넷"]);
    assert.equal(m.agency.name, "옆동네부동산");
    assert.equal(m.deposit, 10000);
  });

  it("협업 카드에는 시작일 기준 일수만 전달하고 공실·협의·비입주는 제외한다", () => {
    const agency = {name: "등록 업체", phone: null};
    const today = todayISO();
    const dates = {moveInFrom: addDaysISO(today, 41)!, moveInTo: addDaysISO(today, 55)!};
    const available = (over: Partial<ListedProperty>) => toPublicProperty(row(property({...dates, ...over})), agency, SECRET);
    const wanted = (over: Partial<Customer>) => toPublicCustomer(row(customer({...dates, ...over})), agency, SECRET);
    assert.equal(available({}).moveInDays, 41);
    assert.equal(wanted({}).moveInDays, 41);
    assert.equal(available({moveInVacant: true}).moveInDays, null);
    assert.equal(available({moveInNegotiable: true}).moveInDays, null);
    assert.equal(wanted({dealType: "매매", nonOccupancy: true}).moveInDays, null);
    assert.ok(!("moveInFrom" in available({})));
  });

  it("고객·매물의 단일 입주일과 같은 달·연말을 넘기는 기간을 월·일로 표시한다", () => {
    const agency = { name: "등록 업체", phone: null };
    const dates = { moveInFrom: "2026-12-15", moveInTo: "2026-12-25" };
    const wanted = (over: Partial<Customer>) =>
      toPublicCustomer(row(customer({ ...dates, ...over })), agency, SECRET).moveInLabel;
    const available = (over: Partial<ListedProperty>) =>
      toPublicProperty(row(property({ ...dates, ...over })), agency, SECRET).moveInLabel;
    for (const label of [wanted, available]) {
      assert.equal(label({}), "12월 15일 ~ 12월 25일");
      assert.equal(label({ moveInSingle: true }), "12월 15일");
      assert.equal(label({ moveInTo: dates.moveInFrom }), "12월 15일");
      assert.equal(label({ moveInTo: "2027-01-10" }), "12월 15일 ~ 1월 10일");
      assert.equal(label({ moveInFrom: "2026-02-30" }), null);
      assert.equal(label({ moveInFrom: "", moveInDate: "비공개 메모" }), null);
      assert.equal(label({ moveInFrom: "", moveInTo: "", moveInDate: "2028-02-29" }), "2월 29일");
    }
    assert.equal(available({ moveInVacant: true }), "공실");
    assert.equal(available({ moveInNegotiable: true }), "협의 가능");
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
    ]) {
      assert.ok(!json.includes(forbidden), `노출됨: ${forbidden}`);
    }
  });

  it("정확한 평수는 areaBand 문자열로만 공개하고 usableArea 원본 필드는 공개하지 않는다", () => {
    const r = runCustomerBase([row(property({ usableArea: 13 } as Partial<ListedProperty>))]);
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkProperty;
    assert.equal(m.areaBand, "13평");
    const json = JSON.stringify(r);
    assert.ok(!json.includes("usableArea"), "usableArea 필드 노출");
    assert.ok(!("usableArea" in (m as unknown as Record<string, unknown>)));
    assert.ok(!("propertyArea" in (m as unknown as Record<string, unknown>)));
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

  it("대출·보증보험은 적용 대상만 유/무로 정규화하고 종류·원문은 내보내지 않는다", () => {
    const agency = { name: "x", phone: null };
    const p = toPublicProperty(row(property({ insuranceType: "HUG" as never })), agency, SECRET);
    assert.equal(p.loan, "유");
    assert.equal(p.insurance, "유");
    assert.ok(!JSON.stringify(p).includes("HUG"));
    // 매매·상가는 보증보험 비대상, 상가 대출은 가능일 때만
    assert.equal(toPublicProperty(row(property({ dealType: "매매" })), agency, SECRET).insurance, null);
    assert.equal(toPublicProperty(row(property({ roomType: "상가", loanAvailable: undefined })), agency, SECRET).loan, null);
    assert.equal(toPublicProperty(row(property({ roomType: "상가", loanAvailable: "유" })), agency, SECRET).loan, "유");
    assert.equal(toPublicProperty(row(property({ roomType: "상가", loanAvailable: "무" })), agency, SECRET).loan, "무");
    assert.equal(toPublicProperty(row(property({ loanAvailable: "무", insuranceType: "미가입" as never })), agency, SECRET).insurance, "무");
    // 미입력은 null (비대상과 같은 null — 적용 여부는 화면이 유형으로 판단)
    assert.equal(toPublicProperty(row(property({ loanAvailable: undefined })), agency, SECRET).loan, null);
  });

  it("고객 대출·보증보험 공개값은 필요=유, 무관=무이며 대출 종류는 없다", () => {
    const agency = { name: "x", phone: null };
    const c = toPublicCustomer(row(customer({ loanNeeded: "유", loanType: "디딤돌", insuranceNeeded: "유" })), agency, SECRET);
    assert.equal(c.wantsLoan, "유");
    assert.equal(c.wantsInsurance, "유");
    assert.ok(!JSON.stringify(c).includes("디딤돌"));
    const any = toPublicCustomer(row(customer({ loanNeeded: "무", insuranceNeeded: "무" })), agency, SECRET);
    assert.equal(any.wantsLoan, "무");
    assert.equal(any.wantsInsurance, "무");
    assert.equal(toPublicCustomer(row(customer({ dealType: "매매" })), agency, SECRET).wantsInsurance, null);
    assert.equal(toPublicCustomer(row(customer({ roomType: "상가" })), agency, SECRET).wantsLoan, null);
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

  it("면적은 등록한 정확한 평수로 표시한다", () => {
    assert.equal(areaBandOf(23.5), "23.5평");
    assert.equal(areaBandOf(13), "13평");
    assert.equal(areaBandOf(8), "8평");
    assert.equal(areaBandOf(0), null);
    assert.equal(areaBandOf(-3), null);
    assert.equal(areaBandOf(Infinity), null);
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
  contacts?: FakeRow[];
  failContacts?: boolean;
  /** 046 network_match_revision — null 을 돌려주면 미적용(오류) */
  revisions?: () => { candidates: number; agencies: number } | null;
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
          if (table === "profile_public_contacts") {
            if (opts.failContacts) return resolve({ data: null, error: new Error("x") });
            return resolve({
              data: (opts.contacts ?? []).filter((c) => (q.inIds ?? []).includes(String(c.user_id))),
              error: null,
            });
          }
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
  // public_agency_phones(): DB 한 문장 스냅샷(동의 ON + 동의 번호 = 현재 프로필 번호)을 흉내 낸다
  (admin as unknown as { rpc: unknown }).rpc = async (name: string, args: { p_user_ids: string[] }) => {
    if (name === "network_match_revision") {
      const revision = opts.revisions?.();
      return revision ? { data: [revision], error: null } : { data: null, error: new Error("missing") };
    }
    if (name !== "public_agency_phones") return { data: null, error: new Error("unknown rpc") };
    if (opts.failContacts) return { data: null, error: new Error("x") };
    const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
    const rows = (opts.contacts ?? [])
      .filter((c) => args.p_user_ids.includes(String(c.user_id)) && c.consent === true)
      .flatMap((c) => {
        const prof = opts.profiles.find((x) => String(x.id) === String(c.user_id));
        return prof && digits(prof.phone) === c.consented_phone
          ? [{ user_id: c.user_id, phone: c.consented_phone }]
          : [];
      });
    return { data: rows, error: null };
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

  it("같은 고객을 다시 조회하면 협업 매물의 수정과 공유 철회를 반영한다", async () => {
    const candidate = dbRow("listed_properties", property({ id: "p1", deposit: 10000 }));
    const { admin } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates: [candidate],
      profiles: [],
    });
    const load = () => loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" });
    const before = await load();
    assert.equal(before?.matches[0]?.deposit, 10000);

    candidate.payload = property({ id: "p1", deposit: 10500 });
    const updated = await load();
    assert.equal(updated?.matches[0]?.publicId, before?.matches[0]?.publicId);
    assert.equal(updated?.matches[0]?.deposit, 10500);

    candidate.network_shared = false;
    assert.deepEqual((await load())?.matches, []);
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

  it("전화번호는 최신 공개 동의가 있는 업체에만 붙는다", async () => {
    const candidates = [
      dbRow("listed_properties", property({ id: "p1" }), { user_id: "owner-a" }),
      dbRow("listed_properties", property({ id: "p2" }), { user_id: "owner-b" }),
      dbRow("listed_properties", property({ id: "p3" }), { user_id: "owner-c" }),
    ];
    const on = (id: string, consented = "0212345678") => ({
      user_id: id, consent: true, consented_phone: consented,
    });
    const { admin } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates,
      profiles: [
        { id: "owner-a", shop_name: "A", phone: "02-1234-5678" }, // 동의 번호와 서식만 다름 → 공개
        { id: "owner-b", shop_name: "B", phone: "0211112222" }, // 미동의
        { id: "owner-c", shop_name: "C", phone: "0288887777" }, // 동의 후 번호 변경(재동의 없음)
      ],
      contacts: [
        on("owner-a"),
        { user_id: "owner-b", consent: false, consented_phone: null },
        on("owner-c", "0299999999"),
      ],
    });
    const r = await loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "c1" });
    assert.ok(r);
    const phones = JSON.stringify(r.matches);
    assert.ok(phones.includes("0212345678"));
    assert.equal(phones.includes("0211112222"), false);
    assert.equal(phones.includes("0299999999"), false);
    assert.equal(phones.includes("0288887777"), false); // 번호가 바뀌면 새 번호를 묵시적으로 공개하지 않는다
    assert.equal(phones.includes("02-1234-5678"), false); // 공개 값은 정규화된 숫자만
  });

  it("공개 연락처 조회 오류는 번호 없이 성공시키지 않고 오류로 전달한다", async () => {
    const { admin } = fakeAdmin({
      baseTable: "customers",
      base: dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false }),
      candidates: [dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" })],
      profiles: [{ id: "owner-a", shop_name: "A" }],
      failContacts: true,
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

describe("조건부 조회(046 버전)", () => {
  process.env.NETWORK_MATCH_ID_SECRET = "0123456789abcdef0123";
  const target = { kind: "customer" as const, id: "c1" };

  function setup(revisions?: () => { candidates: number; agencies: number } | null) {
    const state = { candidates: 1, agencies: 1 };
    const base = dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false });
    const fake = fakeAdmin({
      baseTable: "customers",
      base,
      candidates: [dbRow("listed_properties", property({ id: "p1" }), { user_id: "owner-a" })],
      profiles: [{ id: "owner-a", shop_name: "A부동산" }],
      revisions: revisions ?? (() => ({ ...state })),
    });
    const load = (known: string, filter?: { deposit: { min: number } }) =>
      loadNetworkMatchesIfChanged(fake.admin, ME, { ...target, filter }, known);
    return { ...fake, state, base, load };
  }

  it("변경이 없으면 후보·업체를 읽지 않는다", async () => {
    const { calls, load } = setup();
    const first = await load("");
    assert.ok(first && !first.unchanged && first.version);
    assert.equal(first.matches.length, 1);
    const pages = calls.candidatePages.length;
    const agencies = calls.profileIn.length;

    assert.deepEqual(await load(first.version), { unchanged: true, version: first.version });
    assert.equal(calls.candidatePages.length, pages);
    assert.equal(calls.profileIn.length, agencies);
  });

  it("후보·업체 버전, 기준 내용, 금액 조건이 바뀌면 다시 조회한다(updatedAt 만은 제외)", async () => {
    const { state, base, load } = setup();
    const first = await load("");
    assert.ok(first?.version);
    let known = first.version;
    const expectChanged = async () => {
      const r = await load(known);
      assert.ok(r && !r.unchanged && r.version && r.version !== known);
      known = r.version;
    };
    state.candidates += 1;
    await expectChanged();
    state.agencies += 1;
    await expectChanged();
    base.payload = customer({ deposit: 9000 });
    await expectChanged();
    base.payload = customer({ deposit: 9000, updatedAt: "2026-05-05T00:00:00.000Z" });
    assert.equal((await load(known))?.unchanged, true);
    assert.equal((await load(known, { deposit: { min: 1 } }))?.unchanged, false);
  });

  it("조회 도중 버전이 바뀌면 새 버전을 확정하지 않는다", async () => {
    let n = 0;
    const { load } = setup(() => ({ candidates: ++n, agencies: 0 }));
    const r = await load("");
    assert.ok(r && !r.unchanged);
    assert.equal(r.version, null);
  });

  it("046 미적용이면 변경 없음으로 단정하지 않고 전체 조회한다", async () => {
    const { load } = setup(() => null);
    for (const known of ["", "nv_old"]) {
      const r = await load(known);
      assert.ok(r && !r.unchanged);
      assert.equal(r.version, null);
      assert.equal(r.matches.length, 1);
    }
  });

  it("기준 기록이 삭제·완료되면 이전 버전을 보내도 null 이다", async () => {
    const { base, load } = setup();
    const first = await load("");
    assert.ok(first?.version);
    base.payload = customer({ contractCompleted: true });
    assert.equal(await load(first.version), null);
  });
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

describe("문의 대상 재검증(8-3)", () => {
  process.env.NETWORK_MATCH_ID_SECRET = "0123456789abcdef0123";
  const SEC = "0123456789abcdef0123";
  const baseRow = () =>
    dbRow("customers", customer(), { user_id: ME, workspace_id: TEAM, network_shared: false });
  const admin = (candidates: FakeRow[], base: FakeRow | null = baseRow()) =>
    fakeAdmin({
      baseTable: "customers",
      base: base as never,
      candidates,
      profiles: [{ id: "owner-a", shop_name: "A부동산" }],
    }).admin;
  const input = (id = "ok") => ({
    baseKind: "customer" as const,
    baseId: "c1",
    targetPublicId: publicIdFor("property", id, SEC),
  });

  it("매칭되는 협업 공유 건은 상대 계정을 서버가 정해 돌려준다", async () => {
    const a = admin([dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" })]);
    const r = await resolveInquiryTarget(a, ME, input());
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.target.ownerId, "owner-a");
      assert.equal(r.target.targetId, "ok");
      assert.equal(r.target.summary.publicId, publicIdFor("property", "ok", SEC));
      const json = JSON.stringify(r.target.summary);
      for (const forbidden of ["햇살빌라", "123-4", "010-3333-4444", "협력부동산", "임대인 사정으로 급매"]) {
        assert.ok(!json.includes(forbidden), `노출됨: ${forbidden}`);
      }
      assert.equal(r.target.summary.agency.phone, null);
    }
  });

  it("판정에 쓴 기준·대상 행 상태를 서버 내부 값으로 함께 돌려준다", async () => {
    const a = admin([
      dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a", workspace_id: "ws-a" }),
    ]);
    const r = await resolveInquiryTarget(a, ME, input());
    assert.equal(r.ok, true);
    if (!r.ok) return;
    const { baseState, targetState } = r.target;
    assert.equal(baseState.network_shared, false);
    assert.equal(baseState.workspace_id, TEAM);
    assert.equal((baseState.payload as { deposit: number }).deposit, 10000);
    assert.equal(targetState.network_shared, true);
    assert.equal(targetState.workspace_id, "ws-a");
    assert.equal(targetState.deleted_at, null);
    // 금액·유형·조건·기간 등 payload 전체가 비교 대상이다
    const tp = targetState.payload as { deposit: number; dealType: string; moveInFrom: string };
    assert.deepEqual([tp.deposit, tp.dealType, tp.moveInFrom], [10000, "전세", "2026-03-05"]);
    // 공개 DTO 에는 이 상태가 들어가지 않는다
    const json = JSON.stringify(r.target.summary);
    assert.ok(!json.includes("payload") && !json.includes("workspace_id") && !json.includes("network_shared"));
  });

  it("공유 해제·삭제·완료·데모는 새 문의 대상이 아니다", async () => {
    for (const over of [
      { network_shared: false },
      { deleted_at: "2026-02-03T00:00:00Z" },
    ]) {
      const a = admin([dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a", ...over })]);
      assert.deepEqual(await resolveInquiryTarget(a, ME, input()), { ok: false, reason: "target_unavailable" });
    }
    const done = admin([dbRow("listed_properties", property({ id: "ok", contractCompleted: true }), { user_id: "owner-a" })]);
    assert.deepEqual(await resolveInquiryTarget(done, ME, input()), { ok: false, reason: "target_unavailable" });
  });

  it("조건이 맞지 않거나 없는 공개 ID는 거부하고, 팀 공유 중복 건도 제외한다", async () => {
    const far = admin([dbRow("listed_properties", property({ id: "ok", deposit: 90000 }), { user_id: "owner-a" })]);
    assert.equal((await resolveInquiryTarget(far, ME, input())).ok, false);
    const unknown = admin([dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" })]);
    assert.equal((await resolveInquiryTarget(unknown, ME, input("nope"))).ok, false);
    const team = admin([
      dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a", workspace_id: "ws-x", workspace_shared: true }),
    ]);
    // 같은 팀 workspace 가 아니면 외부 후보 — 같은 팀(workspace) 팀 공유 ON 만 제외
    assert.equal((await resolveInquiryTarget(team, ME, input())).ok, true);
  });

  it("기준 기록이 본인 소유가 아니거나 없으면 base_not_found", async () => {
    const a = admin([dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" })], null);
    assert.deepEqual(await resolveInquiryTarget(a, ME, input()), { ok: false, reason: "base_not_found" });
    const done = admin(
      [dbRow("listed_properties", property({ id: "ok" }), { user_id: "owner-a" })],
      dbRow("customers", customer({ contractCompleted: true }), { user_id: ME })
    );
    assert.deepEqual(await resolveInquiryTarget(done, ME, input()), { ok: false, reason: "base_not_found" });
  });

  it("수동 금액 범위도 같은 판정으로 다시 확인한다", async () => {
    const cand = [dbRow("listed_properties", property({ id: "ok", deposit: 13000 }), { user_id: "owner-a" })];
    assert.equal((await resolveInquiryTarget(admin(cand), ME, input())).ok, false);
    const r = await resolveInquiryTarget(admin(cand), ME, {
      ...input(),
      filter: { deposit: { min: 12000, max: 13000 } },
    });
    assert.equal(r.ok, true);
  });
});

describe("외부 매칭 알림 스냅샷(8-8)", () => {
  const mine = <T extends { id: string }>(payload: T, over: Partial<NetworkRow<T>> = {}) =>
    row(payload, { user_id: ME, workspace_id: TEAM, network_shared: false, ...over });
  const base = (over: Partial<Parameters<typeof buildNetworkAlertPairs>[0]> = {}) => ({
    viewerUserId: ME,
    viewerWorkspaceId: TEAM as string | null,
    ownCustomers: [] as NetworkRow<Customer>[],
    ownProperties: [] as NetworkRow<ListedProperty>[],
    candidateCustomers: [] as NetworkRow<Customer>[],
    candidateProperties: [] as NetworkRow<ListedProperty>[],
    secret: SECRET,
    ...over,
  });

  it("양방향 기준 모두에서 같은 판정으로 쌍을 만들고 공개 ID 만 담는다", () => {
    const pairs = buildNetworkAlertPairs(
      base({
        ownCustomers: [mine(customer({ id: "c-mine" }))],
        ownProperties: [mine(property({ id: "p-mine" }))],
        candidateProperties: [row(property({ id: "p-ext" }))],
        candidateCustomers: [row(customer({ id: "c-ext" }))],
      })
    );
    assert.deepEqual(pairs, [
      { baseKind: "customer", baseId: "c-mine", publicId: publicIdFor("property", "p-ext", SECRET) },
      { baseKind: "property", baseId: "p-mine", publicId: publicIdFor("customer", "c-ext", SECRET) },
    ]);
    const json = JSON.stringify(pairs);
    for (const leak of ["p-ext", "c-ext", "owner-other", "010-", "햇살빌라", "메모", "비공개고객"]) {
      assert.ok(!json.includes(leak), `leak: ${leak}`);
    }
    // 상세 API 와 같은 기본 판정
    assert.equal(propertyMatchesCustomer(customer(), property()), true);
  });

  it("T6 지역이 일치할 때만 양방향 알림 쌍을 만든다", () => {
    const run = (customerDongs: string[], propertyAddress: string) =>
      buildNetworkAlertPairs(
        base({
          ownCustomers: [mine(customer({ id: "c-mine", preferredDongs: customerDongs }))],
          ownProperties: [mine(property({ id: "p-mine", address: propertyAddress }))],
          candidateProperties: [row(property({ id: "p-ext", address: propertyAddress }))],
          candidateCustomers: [row(customer({ id: "c-ext", preferredDongs: customerDongs }))],
        })
      );
    const ok = run(["강동구|성내동"], "서울 강동구 성내동 123-4");
    assert.deepEqual(ok.map((p) => p.baseKind).sort(), ["customer", "property"]);
    // 같은 구 다른 동, 다른 구, 도로명(성내동로)은 두 방향 모두 제외
    assert.deepEqual(run(["강동구|둔촌동"], "서울 강동구 성내동 123-4"), []);
    assert.deepEqual(run(["강남구|성내동"], "서울 강동구 성내동 123-4"), []);
    assert.deepEqual(run(["강동구|성내동"], "서울 송파구 성내동 1"), []);
    assert.deepEqual(run(["강동구|성내동"], "서울 강동구 성내동로 1"), []);
    assert.deepEqual(run([], "서울 강동구 성내동 123-4"), []);
  });

  it("조건이 맞지 않으면 제외한다", () => {
    const pairs = buildNetworkAlertPairs(
      base({
        ownCustomers: [mine(customer({ id: "c-mine" }))],
        candidateProperties: [row(property({ id: "far", deposit: 90000 }))],
      })
    );
    assert.deepEqual(pairs, []);
  });

  it("비공유·삭제·완료·본인·내부 우선 후보와 비적격 기준 기록은 제외한다", () => {
    const pairs = buildNetworkAlertPairs(
      base({
        ownCustomers: [
          mine(customer({ id: "c-ok" })),
          mine(customer({ id: "c-done", contractCompleted: true })),
          mine(customer({ id: "c-del" }), { deleted_at: "2026-01-01T00:00:00Z" }),
          row(customer({ id: "c-other" })), // 타인 소유 기준
        ],
        candidateProperties: [
          row(property({ id: "off" }), { network_shared: false }),
          row(property({ id: "deleted" }), { deleted_at: "2026-01-01T00:00:00Z" }),
          row(property({ id: "done", contractCompleted: true })),
          row(property({ id: "self" }), { user_id: ME }),
          row(property({ id: "team-on" }), { workspace_id: TEAM, workspace_shared: true }),
          row(property({ id: "team-off-net-on" }), { workspace_id: TEAM, workspace_shared: false }),
        ],
      })
    );
    assert.deepEqual(
      pairs.map((p) => [p.baseId, p.publicId]),
      [["c-ok", publicIdFor("property", "team-off-net-on", SECRET)]]
    );
  });

  it("정렬은 안정적이다", () => {
    const input = base({
      ownCustomers: [mine(customer({ id: "c2" })), mine(customer({ id: "c1" }))],
      candidateProperties: [row(property({ id: "pb" })), row(property({ id: "pa" }))],
    });
    const a = buildNetworkAlertPairs(input);
    const b = buildNetworkAlertPairs({ ...input, ownCustomers: [...input.ownCustomers].reverse() });
    assert.deepEqual(a, b);
    assert.equal(a[0].baseId, "c1");
  });

  // 표 이름과 필터를 구분하는 가짜 admin
  function tableAdmin(tables: Record<string, FakeRow[]>, opts: { failTable?: string; failPage?: number } = {}) {
    const calls: Record<string, number> = {};
    const admin = {
      from(table: string) {
        calls[table] = (calls[table] ?? 0) + 1;
        const eqs: Record<string, unknown> = {};
        const neqs: Record<string, unknown> = {};
        let range: [number, number] = [0, 0];
        let inIds: string[] | undefined;
        const q = {
          select() { return q; },
          in(_c: string, ids: string[]) { inIds = ids; return q; },
          eq(c: string, v: unknown) { eqs[c] = v; return q; },
          neq(c: string, v: unknown) { neqs[c] = v; return q; },
          is() { return q; },
          order() { return q; },
          range(a: number, b: number) { range = [a, b]; return q; },
          async maybeSingle() {
            return { data: null, error: null }; // workspace_members
          },
          then(resolve: (v: unknown) => unknown) {
            if (opts.failTable === table) return resolve({ data: null, error: new Error("x") });
            if (opts.failPage !== undefined && Math.floor(range[0] / (range[1] - range[0] + 1)) === opts.failPage) {
              return resolve({ data: null, error: new Error("x") });
            }
            if (table === "profiles") {
              // 알림 제목용 상호 일괄 조회
              return resolve({
                data: (tables.profiles ?? []).filter((p) => (inIds ?? []).includes(String(p.id))),
                error: null,
              });
            }
            let rows = (tables[table] ?? []).filter((r) => r.deleted_at == null);
            for (const [c, v] of Object.entries(eqs)) rows = rows.filter((r) => r[c] === v);
            for (const [c, v] of Object.entries(neqs)) rows = rows.filter((r) => r[c] !== v);
            rows = [...rows].sort((x, y) => String(x.id).localeCompare(String(y.id)));
            return resolve({ data: rows.slice(range[0], range[1] + 1), error: null });
          },
        };
        return q;
      },
    };
    return { admin: admin as never, calls };
  }

  process.env.NETWORK_MATCH_ID_SECRET = "0123456789abcdef0123";

  it("종류별로 한 번씩 조회하고(상세별 반복 없음) 본인·후보를 구분한다", async () => {
    const { admin, calls } = tableAdmin({
      customers: [
        dbRow("customers", customer({ id: "c-mine" }), { user_id: ME, network_shared: false }),
        dbRow("customers", customer({ id: "c-ext" })),
      ],
      listed_properties: [
        dbRow("listed_properties", property({ id: "p-mine" }), { user_id: ME, network_shared: false }),
        dbRow("listed_properties", property({ id: "p-ext" })),
      ],
    });
    const pairs = await loadNetworkAlertPairs(admin, ME);
    assert.equal(pairs.length, 2);
    assert.deepEqual(pairs.map((p) => p.baseKind).sort(), ["customer", "property"]);
    // 고객·매물 각각 본인 1회 + 후보 1회 = 2회, 워크스페이스 1회
    assert.equal(calls.customers, 2);
    assert.equal(calls.listed_properties, 2);
    assert.equal(calls.workspace_members, 1);
  });

  it("상대 업체명은 일괄 조회로 붙고 원본 계정 ID·전화는 응답에 없다(8-23-2)", async () => {
    const { admin, calls } = tableAdmin({
      customers: [dbRow("customers", customer({ id: "c-mine" }), { user_id: ME, network_shared: false })],
      listed_properties: [
        dbRow("listed_properties", property({ id: "p-a" }), { user_id: "owner-a" }),
        dbRow("listed_properties", property({ id: "p-b" }), { user_id: "owner-b" }),
        dbRow("listed_properties", property({ id: "p-c" }), { user_id: "owner-a" }),
      ],
      profiles: [
        { id: "owner-a", shop_name: "행복부동산", phone: "010-0000-0000" },
        { id: "owner-b", shop_name: "현장동선" }, // 기본 상호는 업체명으로 쓰지 않는다
      ],
    });
    const pairs = await loadNetworkAlertPairs(admin, ME);
    assert.equal(pairs.length, 3);
    assert.equal(calls.profiles, 1); // 쌍·후보 수와 무관하게 한 번에 일괄 조회
    const named = pairs.filter((p) => p.counterpartShopName);
    assert.equal(named.length, 2);
    assert.ok(named.every((p) => p.counterpartShopName === "행복부동산"));
    const json = JSON.stringify(pairs);
    assert.doesNotMatch(json, /owner-a|owner-b|010-0000|user_id|phone/);
    assert.deepEqual(
      Object.keys(pairs[0]).sort().filter((k) => k !== "counterpartShopName"),
      ["baseId", "baseKind", "publicId"]
    );
  });

  it("상호 조회가 실패해도 매칭 결과는 그대로이고 이름만 생략한다(8-23-2)", async () => {
    const { admin } = tableAdmin({
      customers: [dbRow("customers", customer({ id: "c-mine" }), { user_id: ME, network_shared: false })],
      listed_properties: [dbRow("listed_properties", property({ id: "p-a" }), { user_id: "owner-a" })],
      profiles: [{ id: "owner-a", shop_name: "행복부동산" }],
    }, { failTable: "profiles" });
    const pairs = await loadNetworkAlertPairs(admin, ME);
    assert.equal(pairs.length, 1);
    assert.equal(pairs[0].counterpartShopName, undefined);
  });

  it("500건을 넘는 본인 기록도 끝까지 읽는다", async () => {
    const customers: FakeRow[] = [];
    for (let i = 0; i < 1100; i += 1) {
      customers.push(dbRow("customers", customer({ id: `c${String(i).padStart(5, "0")}` }), { user_id: ME, network_shared: false }));
    }
    const { admin } = tableAdmin({
      customers,
      listed_properties: [dbRow("listed_properties", property({ id: "p-ext" }))],
    });
    const pairs = await loadNetworkAlertPairs(admin, ME);
    assert.equal(pairs.length, 1100);
  });

  it("조회 오류는 빈 성공이 아니라 오류로 전달한다", async () => {
    const { admin } = tableAdmin({ customers: [], listed_properties: [] }, { failTable: "listed_properties" });
    await assert.rejects(() => loadNetworkAlertPairs(admin, ME));
    const second = tableAdmin(
      {
        customers: Array.from({ length: 600 }, (_, i) =>
          dbRow("customers", customer({ id: `c${String(i).padStart(4, "0")}` }), { user_id: ME, network_shared: false })
        ),
        listed_properties: [],
      },
      { failPage: 1 }
    );
    await assert.rejects(() => loadNetworkAlertPairs(second.admin, ME)); // 두 번째 페이지 실패 — 부분 성공 금지
  });

  it("고정 서버 비밀이 없으면 거부한다", async () => {
    const saved = process.env.NETWORK_MATCH_ID_SECRET;
    process.env.NETWORK_MATCH_ID_SECRET = "";
    try {
      const { admin } = tableAdmin({ customers: [], listed_properties: [] });
      await assert.rejects(() => loadNetworkAlertPairs(admin, ME));
    } finally {
      process.env.NETWORK_MATCH_ID_SECRET = saved;
    }
  });

  it("쌍 수가 상한을 넘으면 일부만 성공시키지 않고 오류로 처리한다", async () => {
    const props: FakeRow[] = [];
    for (let i = 0; i < MAX_ALERT_PAIRS + 1; i += 1) {
      props.push(dbRow("listed_properties", property({ id: `p${String(i).padStart(6, "0")}` })));
    }
    const { admin } = tableAdmin({
      customers: [dbRow("customers", customer({ id: "c-mine" }), { user_id: ME, network_shared: false })],
      listed_properties: props,
    });
    await assert.rejects(() => loadNetworkAlertPairs(admin, ME));
  });

  it("본인 기준 기록이 없는 방향은 외부 후보 조회를 생략한다", async () => {
    const { admin, calls } = tableAdmin({
      customers: [dbRow("customers", customer({ id: "c-mine" }), { user_id: ME, network_shared: false })],
      listed_properties: [dbRow("listed_properties", property({ id: "p-ext" }))],
    });
    const pairs = await loadNetworkAlertPairs(admin, ME);
    assert.equal(pairs.length, 1);
    assert.equal(calls.customers, 1); // 본인 고객만 — 외부 고객 후보 조회 없음
    assert.equal(calls.listed_properties, 2); // 본인 매물 + 외부 매물 후보
    // 본인 기록이 전혀 없으면 후보 조회도 없다
    const none = tableAdmin({ customers: [dbRow("customers", customer({ id: "c-ext" }))], listed_properties: [] });
    assert.deepEqual(await loadNetworkAlertPairs(none.admin, ME), []);
    assert.equal(none.calls.customers, 1);
    assert.equal(none.calls.listed_properties, 1);
  });

  it("완료·데모뿐인 방향도 후보 조회를 생략한다", async () => {
    const { admin, calls } = tableAdmin({
      customers: [dbRow("customers", customer({ id: "c-done", contractCompleted: true }), { user_id: ME, network_shared: false })],
      listed_properties: [dbRow("listed_properties", property({ id: "p-ext" }))],
    });
    assert.deepEqual(await loadNetworkAlertPairs(admin, ME), []);
    assert.equal(calls.listed_properties, 1);
  });

  it("거래 종류별 묶음 결과는 전체 비교(brute force)와 같다", () => {
    const deals = ["전세", "월세", "매매"] as const;
    const ownCustomers = deals.map((d, i) => mine(customer({ id: `c${i}`, dealType: d })));
    const candidateProperties = Array.from({ length: 12 }, (_, i) =>
      row(property({ id: `p${String(i).padStart(2, "0")}`, dealType: deals[i % 3], deposit: 10000 }))
    );
    const got = buildNetworkAlertPairs(base({ ownCustomers, candidateProperties }));
    const expected = ownCustomers.flatMap((b) =>
      candidateProperties
        .filter((r) => isExternalCandidate(r, ME, TEAM) && propertyMatchesCustomer(b.payload, r.payload))
        .map((r) => ({ baseKind: "customer", baseId: b.id, publicId: publicIdFor("property", r.id, SECRET) }))
    );
    expected.sort((a, b) => (a.baseId + a.publicId < b.baseId + b.publicId ? -1 : 1));
    assert.deepEqual(got.map((p) => [p.baseId, p.publicId]), expected.map((p) => [p.baseId, p.publicId]));
  });

  it("비교 횟수 상한은 계산 전에 거래 종류별 묶음 크기로 검사한다", () => {
    const ownCustomers = [mine(customer({ id: "c1", dealType: "전세" }))];
    const candidateProperties = [
      ...Array.from({ length: 10 }, (_, i) => row(property({ id: `j${i}`, dealType: "전세" }))),
      ...Array.from({ length: 1000 }, (_, i) => row(property({ id: `w${i}`, dealType: "월세" }))),
    ];
    // 월세 1000건은 비교 대상이 아니므로 상한 10 에서 통과, 9 에서는 초과
    assert.doesNotThrow(() =>
      buildNetworkAlertPairs(base({ ownCustomers, candidateProperties, limits: { maxComparisons: 10 } }))
    );
    assert.throws(() =>
      buildNetworkAlertPairs(base({ ownCustomers, candidateProperties, limits: { maxComparisons: 9 } }))
    );
  });

  it("쌍 수 상한은 계산 중에도 적용하고 부분 결과를 돌려주지 않는다", () => {
    const candidateProperties = Array.from({ length: 5 }, (_, i) => row(property({ id: `p${i}` })));
    const ownCustomers = [mine(customer({ id: "c1" }))];
    assert.equal(buildNetworkAlertPairs(base({ ownCustomers, candidateProperties, limits: { maxPairs: 5 } })).length, 5);
    assert.throws(() =>
      buildNetworkAlertPairs(base({ ownCustomers, candidateProperties, limits: { maxPairs: 4 } }))
    );
  });

  it("본인 기록 수 상한을 넘으면 읽는 도중 오류로 끝낸다", async () => {
    const customers: FakeRow[] = [];
    for (let i = 0; i < MAX_ALERT_OWN_ROWS + 1; i += 1) {
      customers.push(dbRow("customers", customer({ id: `c${String(i).padStart(5, "0")}` }), { user_id: ME, network_shared: false }));
    }
    const { admin } = tableAdmin({ customers, listed_properties: [] });
    await assert.rejects(() => loadNetworkAlertPairs(admin, ME));
  });
});

describe("11-c 매매 고객 주차 — 공개값·양방향", () => {
  const saleCustomer = (parkingType: "유" | "무") =>
    customer({ id: `cs-${parkingType}`, dealType: "매매", roomType: "아파트", deposit: 30000, parkingType });
  const saleProperty = (over: Partial<ListedProperty> = {}) =>
    property({ id: "ps", dealType: "매매", roomType: "아파트", deposit: 30000, ...over });

  it("매매 고객의 공개 wantsParking은 null이고 매물 parking은 유지한다", () => {
    const r = runPropertyBase([row(saleCustomer("유"))], saleProperty({ parkingType: "유" } as Partial<ListedProperty>));
    assert.equal(r.matches.length, 1);
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkCustomer;
    assert.equal(m.wantsParking, null);
    const fromCustomer = runCustomerBase([row(saleProperty({ parkingType: "유" } as Partial<ListedProperty>))], saleCustomer("유"));
    const pm = fromCustomer.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkProperty;
    assert.equal(pm.parking, "유");
  });
  it("임대 고객의 공개 wantsParking은 그대로", () => {
    const r = runPropertyBase([row(customer({ parkingType: "유" }))], property({ parkingType: "유" } as Partial<ListedProperty>));
    const m = r.matches[0] as import("@/lib/publicNetworkMatch").PublicNetworkCustomer;
    assert.equal(m.wantsParking, "유");
  });
  it("주차 유 매매 고객 × 주차 무 매물도 양방향 매칭·알림 쌍이 같다", () => {
    const c = saleCustomer("유");
    const p = saleProperty({ parkingType: "무" } as Partial<ListedProperty>);
    assert.equal(runCustomerBase([row(p)], c).matches.length, 1);
    assert.equal(runPropertyBase([row(c)], p).matches.length, 1);
    const pairs = buildNetworkAlertPairs({
      viewerUserId: ME,
      viewerWorkspaceId: TEAM,
      ownCustomers: [row(c, { user_id: ME, workspace_id: TEAM, network_shared: false })],
      ownProperties: [row({ ...p, id: "p-mine" }, { user_id: ME, workspace_id: TEAM, network_shared: false })],
      candidateCustomers: [row({ ...c, id: "c-ext" })],
      candidateProperties: [row({ ...p, id: "p-ext" })],
      secret: SECRET,
    });
    assert.ok(pairs.some((x) => x.baseKind === "customer" && x.publicId === publicIdFor("property", "p-ext", SECRET)));
    assert.ok(pairs.some((x) => x.baseKind === "property" && x.publicId === publicIdFor("customer", "c-ext", SECRET)));
  });
  it("T5 엘리베이터: 고객 필요 × 매물 불가·미입력은 양방향·알림 모두 제외하고 무관은 통과한다", () => {
    const need = customer({ id: "c-need", elevatorNeeded: "유" });
    const anyElev = customer({ id: "c-any", elevatorNeeded: "무" });
    const unset = customer({ id: "c-unset", elevatorNeeded: undefined } as Partial<Customer>);
    const none = property({ id: "p-none", elevator: false } as Partial<ListedProperty>);
    const blank = property({ id: "p-blank", elevator: undefined } as Partial<ListedProperty>);
    const has = property({ id: "p-has", elevator: true } as Partial<ListedProperty>);
    const cases: [Customer, ListedProperty, boolean][] = [
      [need, has, true], [need, none, false], [need, blank, false],
      [anyElev, has, true], [anyElev, none, true], [anyElev, blank, false],
      [unset, has, false], [unset, none, false],
    ];
    for (const [c, p, expected] of cases) {
      assert.equal(runCustomerBase([row(p)], c).matches.length === 1, expected, `고객기준 ${c.id}×${p.id}`);
      assert.equal(runPropertyBase([row(c)], p).matches.length === 1, expected, `매물기준 ${c.id}×${p.id}`);
      const pairs = buildNetworkAlertPairs({
        viewerUserId: ME,
        viewerWorkspaceId: TEAM,
        ownCustomers: [row({ ...c, id: "c-mine" }, { user_id: ME, workspace_id: TEAM, network_shared: false })],
        ownProperties: [row({ ...p, id: "p-mine" }, { user_id: ME, workspace_id: TEAM, network_shared: false })],
        candidateCustomers: [row({ ...c, id: "c-ext" })],
        candidateProperties: [row({ ...p, id: "p-ext" })],
        secret: SECRET,
      });
      assert.equal(
        pairs.some((x) => x.baseKind === "customer" && x.publicId === publicIdFor("property", "p-ext", SECRET)),
        expected,
        `알림(고객기준) ${c.id}×${p.id}`
      );
      assert.equal(
        pairs.some((x) => x.baseKind === "property" && x.publicId === publicIdFor("customer", "c-ext", SECRET)),
        expected,
        `알림(매물기준) ${c.id}×${p.id}`
      );
    }
  });
});
