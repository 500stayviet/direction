import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isExternalCandidate,
  loadCustomerExternalMatchIds,
  loadNetworkAlertPairs,
  loadNetworkMatchesIfChanged,
  loadPropertyExternalMatchIds,
  loadPublicNetworkMatches,
  publicIdFor,
  resolveInquiryTarget,
  type NetworkRow,
} from "./publicNetworkMatch";
import { readNetworkMatchSnapshot, saveNetworkMatchSnapshot } from "./networkMatchSnapshot";
import { networkChatOpen } from "./networkMatchClient";
import { TEAM_PRIVATE_CHAT_ENABLED } from "./teamPrivateChatGate";
import { loadThreadMatchData } from "./serverInquiryOwnCard";
import { canEnterMatchPool } from "./matchPoolEligibility";

/**
 * 팀원이 두 공유를 모두 끈 매물·고객의 매칭 — 요약만 보이고 민감 정보와 다른 팀 노출은 없어야 한다.
 */
const SECRET = "0123456789abcdef0123";
const ME = "me";
const MATE = "mate";
const OTHER = "stranger";
const TEAM = "team-1";

type Row = Record<string, unknown> & { id: string; user_id: string; payload: Record<string, unknown> };

const customerPayload = {
  name: "비밀고객", phone: "010-1111-2222", notes: "고객메모", createdByName: "담당자실명", createdByPhone: "010-9999-0000",
  dealType: "월세", roomType: "원룸", deposit: 1000, depositSingle: true, monthlyRent: 50, monthlyRentSingle: true,
  preferredGus: ["강동구"], preferredDongs: ["강동구|천호동"],
  loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", petAllowed: "무", elevatorNeeded: "무",
  createdAt: "2026-02-01T00:00:00.000Z",
};
const propertyPayload = {
  address: "서울 강동구 천호동 777-8 비밀빌라", roomNo: "비밀호502", buildingName: "비밀빌라",
  unitAddress: { building: "비밀동", unit: "비밀호502" }, tenantPhone: "010-3333-4444", landlordPhone: "010-5555-6666",
  floorPassword: "비번1234", roomPassword: "비번5678", notes: "매물메모", lat: 37.5123, lng: 127.1234,
  hasPartnerAgency: true, partnerAgency: { name: "비밀협력", phone: "02-777-8888", dong: "암사동" },
  createdByName: "담당자실명", createdByPhone: "010-9999-0000",
  dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50, maintenanceFee: 0,
  loanAvailable: "무", insuranceType: "무", parkingType: "무", petAllowed: "무", elevator: false,
  createdAt: "2026-02-01T00:00:00.000Z",
};
const LEAKS = [
  "비밀", "담당자실명", "고객메모", "매물메모", "비번", "777-8", "암사동", "37.5123", "127.1234", MATE, "raw-",
  "010-1111-2222", "01011112222", "010-3333-4444", "01033334444", "010-5555-6666", "02-777-8888", "010-9999-0000",
];

function rec(id: string, user: string, payload: Record<string, unknown>, over: Record<string, unknown> = {}): Row {
  return {
    id, user_id: user, workspace_id: TEAM, workspace_shared: false, network_shared: false, deleted_at: null,
    updated_at: "t1", payload: { id, ...payload }, ...over,
  };
}
const cust = (id: string, user: string, over = {}, more = {}) => rec(id, user, { ...customerPayload, ...more }, over);
const prop = (id: string, user: string, over = {}, more = {}) => rec(id, user, { ...propertyPayload, ...more }, over);

/** 조건을 실제로 적용하는 가짜 DB */
function db(tables: { customers?: Row[]; listed_properties?: Row[]; members?: Record<string, string>; links?: Record<string, unknown>[] }, failMembers = false) {
  const members = tables.members ?? { [ME]: TEAM, [MATE]: TEAM };
  const source = (t: string): Record<string, unknown>[] => {
    if (t === "workspace_members") return Object.entries(members).map(([user_id, workspace_id]) => ({ user_id, workspace_id }));
    if (t === "property_inquiry_thread_links") return tables.links ?? [];
    if (t === "profiles") return [ME, MATE, OTHER].map((id) => ({ id, shop_name: "강동공인", phone: "0212345678" }));
    return (t === "customers" ? tables.customers : tables.listed_properties) ?? [];
  };
  const admin = {
    from(table: string) {
      const tests: ((r: Record<string, unknown>) => boolean)[] = [];
      let range: [number, number] | null = null;
      let max = Infinity;
      const rows = () => {
        const all = source(table).filter((r) => tests.every((f) => f(r)))
          .sort((a, b) => String(a.id ?? a.user_id).localeCompare(String(b.id ?? b.user_id)))
          .map((r) => ({ ...r, done: (r.payload as Record<string, unknown> | undefined)?.contractCompleted ?? null }));
        return (range ? all.slice(range[0], range[1] + 1) : all).slice(0, max);
      };
      const q = {
        select: () => q, order: () => q,
        eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
        neq: (c: string, v: unknown) => { tests.push((r) => r[c] !== v); return q; },
        is: (c: string, v: unknown) => { tests.push((r) => (r[c] ?? null) === v); return q; },
        in: (c: string, v: unknown[]) => { tests.push((r) => v.includes(r[c])); return q; },
        range: (a: number, b: number) => { range = [a, b]; return q; },
        limit: (n: number) => { max = n; return q; },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) =>
          ok(failMembers && table === "workspace_members" ? { data: null, error: new Error("x") } : { data: rows(), error: null }),
      };
      return q;
    },
    rpc: async (name: string) => name === "network_match_revision"
      ? { data: [{ candidates: 1, agencies: 1 }], error: null }
      // 소유자가 업체 번호 공개에 동의한 상황
      : { data: [{ user_id: MATE, phone: "0212345678" }], error: null },
  };
  return admin as never;
}
const byCustomer = (admin: never) => loadPublicNetworkMatches(admin, ME, { kind: "customer", id: "raw-c" });
const byProperty = (admin: never) => loadPublicNetworkMatches(admin, ME, { kind: "property", id: "raw-p" });
const count = async (r: ReturnType<typeof byCustomer>) => (await r)?.matches.length;

describe("팀원 비공유 매칭", () => {
  const prev = process.env.NETWORK_MATCH_ID_SECRET;
  before(() => { process.env.NETWORK_MATCH_ID_SECRET = SECRET; });
  after(() => { if (prev === undefined) delete process.env.NETWORK_MATCH_ID_SECRET; else process.env.NETWORK_MATCH_ID_SECRET = prev; });

  it("내 고객에 팀원 비공유 매물이 요약으로 매칭되고 민감 정보는 없다", async () => {
    const r = await byCustomer(db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE)] }));
    assert.equal(r?.matches.length, 1);
    const m = r!.matches[0];
    assert.equal(m.teamPrivate, true);
    // 다른 협업과 같이 공개에 동의한 업체 번호는 보인다
    assert.deepEqual(m.agency, { name: "강동공인", phone: "0212345678" });
    assert.equal("region" in m && m.region, "서울 강동구 천호동");
    const text = JSON.stringify(r);
    for (const leak of LEAKS) assert.ok(!text.includes(leak), leak);
  });

  it("내 매물에 팀원 비공유 고객이 요약으로 매칭되고 이름·번호는 없다", async () => {
    const r = await byProperty(db({ customers: [cust("raw-c", MATE)], listed_properties: [prop("raw-p", ME)] }));
    assert.equal(r?.matches.length, 1);
    assert.equal(r!.matches[0].teamPrivate, true);
    const text = JSON.stringify(r);
    for (const leak of LEAKS) assert.ok(!text.includes(leak), leak);
  });

  it("다른 팀·탈퇴한 팀원·팀 없는 요청자에게는 매칭되지 않는다", async () => {
    const customers = [cust("raw-c", ME)];
    const load = (user: string, members: Record<string, string>, over = {}) =>
      count(byCustomer(db({ customers, listed_properties: [prop("raw-p", user, over)], members })));
    assert.equal(await load(OTHER, { [ME]: TEAM, [OTHER]: "team-2" }, { workspace_id: "team-2" }), 0);
    // 탈퇴해도 기록에는 예전 팀 번호가 남는다
    assert.equal(await load(MATE, { [ME]: TEAM }), 0);
    assert.equal(await load(MATE, { [ME]: TEAM, [MATE]: "team-2" }), 0);
    assert.equal(await load(MATE, { [MATE]: TEAM }), 0);
    assert.equal(await load(MATE, { [ME]: TEAM, [MATE]: TEAM }, { workspace_id: "team-old" }), 0);
    // 팀 참여 전에 등록해 팀 번호가 없는 기록은 지금 팀원의 것이므로 포함한다
    assert.equal(await load(MATE, { [ME]: TEAM, [MATE]: TEAM }, { workspace_id: null }), 1);
  });

  it("완료·삭제·본인 기록은 후보가 아니고, 팀 공유 건은 기존 팀 매칭에만 나온다", async () => {
    const customers = [cust("raw-c", ME)];
    const listed_properties = [
      prop("raw-done", MATE, {}, { contractCompleted: true }),
      prop("raw-del", MATE, { deleted_at: "t" }),
      prop("raw-mine", ME),
      prop("raw-team", MATE, { workspace_shared: true }),
    ];
    assert.equal(await count(byCustomer(db({ customers, listed_properties }))), 0);
  });

  it("협업 공유 건은 지금처럼 번호가 보이고 비공유 표시가 붙지 않는다", async () => {
    const r = await byCustomer(db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE, { network_shared: true })] }));
    assert.equal(r?.matches.length, 1);
    assert.equal(r!.matches[0].teamPrivate, undefined);
    assert.equal(r!.matches[0].agency.phone, "0212345678");
  });

  it("목록 건수와 알림도 상세와 같은 건을 센다", async () => {
    const mineC = db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE)] });
    const pid = publicIdFor("property", "raw-p", SECRET);
    assert.deepEqual([...(await loadCustomerExternalMatchIds(mineC, ME, [{ id: "raw-c" }]))], [["raw-c", [pid]]]);
    assert.deepEqual((await loadNetworkAlertPairs(mineC, ME)).map((p) => [p.baseKind, p.baseId, p.publicId]), [["customer", "raw-c", pid]]);
    const mineP = db({ customers: [cust("raw-c", MATE)], listed_properties: [prop("raw-p", ME)] });
    const cid = publicIdFor("customer", "raw-c", SECRET);
    assert.deepEqual([...(await loadPropertyExternalMatchIds(mineP, ME, [{ id: "raw-p" }]))], [["raw-p", [cid]]]);
    assert.deepEqual((await loadNetworkAlertPairs(mineP, ME)).map((p) => p.publicId), [cid]);
  });

  it("원본을 보내는 팀 매칭 풀에는 들어가지 않는다", () => {
    const row = prop("raw-p", MATE);
    assert.equal(isExternalCandidate(row as unknown as NetworkRow<{ contractCompleted?: boolean }>, ME, TEAM), false);
    assert.equal(canEnterMatchPool(row as never, ME), false);
  });

  it("채팅 문의는 스위치를 켠 경우에만, 지금 같은 팀원의 건에만 열린다", async () => {
    const ask = (members: Record<string, string>, on: boolean, over = {}) => resolveInquiryTarget(
      db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE, over)], members }), ME,
      { baseKind: "customer", baseId: "raw-c", targetPublicId: publicIdFor("property", "raw-p", SECRET) }, on
    );
    const team = { [ME]: TEAM, [MATE]: TEAM };
    const denied = { ok: false, reason: "target_unavailable" };
    assert.deepEqual(await ask(team, false), denied);
    const ok = await ask(team, true);
    assert.ok(ok.ok && ok.target.ownerId === MATE && ok.target.targetState.network_shared === false);
    assert.deepEqual(await ask({ [ME]: TEAM }, true), denied);
    assert.deepEqual(await ask({ [ME]: TEAM, [MATE]: "team-2" }, true), denied);
    assert.deepEqual(await ask(team, true, { workspace_shared: true }), denied);
    assert.equal(networkChatOpen({ teamPrivate: true }), TEAM_PRIVATE_CHAT_ENABLED);
    assert.equal(networkChatOpen({}), true);
  });

  it("채팅방의 상대 카드도 지금 같은 팀원의 비공유 건만 요약으로 보인다", async () => {
    const thread = { id: "t1", customer_owner_id: ME, property_owner_id: MATE } as never;
    const links = [{ thread_id: "t1", customer_owner_id: ME, property_owner_id: MATE, customer_id: "raw-c", property_id: "raw-p" }];
    const card = async (members?: Record<string, string>) => (await loadThreadMatchData(
      db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE)], members, links }), [thread], ME)).get("t1")?.matchCards.other;
    const text = JSON.stringify(await card());
    assert.match(text, /천호동/);
    for (const leak of LEAKS) assert.ok(!text.includes(leak), leak);
    assert.equal(await card({ [ME]: TEAM }), null);
  });

  it("비공유 건의 수정·공유 전환·팀원 변동이 있으면 다시 조회한다", async () => {
    const customers = [cust("raw-c", ME)];
    const check = (admin: never, version = "") => loadNetworkMatchesIfChanged(admin, ME, { kind: "customer", id: "raw-c" }, version);
    const base = await check(db({ customers, listed_properties: [prop("raw-p", MATE)] }));
    assert.ok(base && !base.unchanged && base.version);
    const version = base.version;
    assert.equal((await check(db({ customers, listed_properties: [prop("raw-p", MATE)] }), version))?.unchanged, true);
    for (const next of [
      { listed_properties: [prop("raw-p", MATE, { updated_at: "t2" })] },
      { listed_properties: [prop("raw-p", MATE, { workspace_shared: true })] },
      { listed_properties: [prop("raw-p", MATE, {}, { contractCompleted: true })] },
      { listed_properties: [] },
      { listed_properties: [prop("raw-p", MATE)], members: { [ME]: TEAM } },
    ]) assert.equal((await check(db({ customers, ...next }), version))?.unchanged, false);
  });

  it("팀원 조회가 실패하면 0건으로 숨기지 않고 오류를 낸다", async () => {
    await assert.rejects(byCustomer(db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE)] }, true)));
  });

  it("화면 임시 저장에서도 팀원 비공유 표시가 유지된다", async () => {
    const r = await byCustomer(db({ customers: [cust("raw-c", ME)], listed_properties: [prop("raw-p", MATE)] }));
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    saveNetworkMatchSnapshot(storage, "k", r!.matches, 1000);
    assert.equal(readNetworkMatchSnapshot(storage, "k", 1001)?.[0].teamPrivate, true);
  });
});
