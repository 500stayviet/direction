import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_COUNT_PROPERTIES,
  loadPropertyExternalMatchIds,
} from "@/lib/publicNetworkMatch";

const ME = "user-me";
const OTHER = "owner-other";

type Row = Record<string, unknown>;

const customerPayload = {
  id: "c-ext",
  name: "외부고객",
  phone: "010-1111-2222",
  dealType: "전세",
  roomType: "원룸",
  preferredGus: ["강동구"],
  preferredDongs: ["강동구|성내동"],
  deposit: 10000,
  depositSingle: true,
  budget: "",
  moveInFrom: "",
  moveInTo: "",
  moveInDate: "",
  parkingType: "무",
  loanNeeded: "무",
  insuranceNeeded: "무",
  elevatorNeeded: "무",
  petAllowed: "무",
  createdAt: "2026-01-10T00:00:00.000Z",
  updatedAt: "2026-01-10T00:00:00.000Z",
};

function propertyPayload(id: string, over: Row = {}): Row {
  return {
    id,
    address: "서울 강동구 성내동 123-4",
    dealType: "전세",
    roomType: "원룸",
    deposit: 10000,
    loanAvailable: "유",
    insuranceType: "유",
    parkingType: "유",
    elevator: true,
    createdAt: "2026-02-01T15:30:00.000Z",
    updatedAt: "2026-02-02T00:00:00.000Z",
    ...over,
  };
}

function baseRow(id: string, over: Row = {}): Row {
  return {
    id,
    user_id: ME,
    workspace_id: "ws-me",
    workspace_shared: false,
    network_shared: false,
    deleted_at: null,
    payload: propertyPayload(id),
    ...over,
  };
}

/** 본인 매물 조회(`in`)·외부 고객 후보 조회(`range`)·소속 조회를 흉내 내는 최소 admin */
function fakeAdmin(opts: {
  bases: Row[];
  candidates?: Row[];
  failCandidates?: boolean;
  failBases?: boolean;
}) {
  const calls = { baseIn: [] as string[][], candidatePages: 0 };
  const admin = {
    from(table: string) {
      const st: { ids?: string[]; range?: boolean } = {};
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "neq", "order", "limit"]) chain[m] = () => chain;
      chain.in = (_c: string, ids: string[]) => {
        st.ids = ids;
        return chain;
      };
      chain.range = () => {
        st.range = true;
        return chain;
      };
      chain.maybeSingle = () => Promise.resolve({ data: { workspace_id: "ws-me" }, error: null });
      chain.then = (f: (r: unknown) => unknown, r?: (e: unknown) => unknown) => {
        let res: { data: unknown; error: unknown };
        if (table === "listed_properties" && st.ids) {
          calls.baseIn.push(st.ids);
          res = opts.failBases
            ? { data: null, error: { message: "x" } }
            : { data: opts.bases, error: null };
        } else if (table === "customers" && st.range) {
          calls.candidatePages += 1;
          res = opts.failCandidates
            ? { data: null, error: { message: "x" } }
            : { data: opts.candidates ?? [], error: null };
        } else {
          res = { data: [], error: null };
        }
        return Promise.resolve(res).then(f, r);
      };
      return chain;
    },
  };
  return { admin: admin as never, calls };
}

describe("loadPropertyExternalMatchIds (매물 목록 외부 집계 배치)", () => {
  const prev = process.env.NETWORK_MATCH_ID_SECRET;
  process.env.NETWORK_MATCH_ID_SECRET = "0123456789abcdef0123";

  const extCustomer = {
    id: "c-ext",
    user_id: OTHER,
    workspace_id: "ws-other",
    workspace_shared: false,
    network_shared: true,
    deleted_at: null,
    payload: customerPayload,
  };

  it("본인 소유·진행 중인 매물만 결과에 담고 공개 ID만 돌려준다", async () => {
    const { admin } = fakeAdmin({
      bases: [
        baseRow("mine"),
        baseRow("not-mine", { user_id: OTHER }),
        baseRow("deleted", { deleted_at: "2026-03-01T00:00:00.000Z" }),
        baseRow("done", { payload: propertyPayload("done", { contractCompleted: true }) }),
      ],
      candidates: [extCustomer],
    });
    const out = await loadPropertyExternalMatchIds(admin, ME, [
      { id: "mine" },
      { id: "not-mine" },
      { id: "deleted" },
      { id: "done" },
    ]);
    assert.deepEqual([...out.keys()], ["mine"]);
    const ids = out.get("mine") ?? [];
    assert.equal(ids.length, 1);
    assert.ok(!ids.includes("c-ext") && !ids.includes(OTHER), "원본 ID·소유자는 노출되지 않는다");
  });

  it("후보 고객은 요청 매물 수와 무관하게 한 번만 읽고 중복 ID는 합친다", async () => {
    const { admin, calls } = fakeAdmin({
      bases: [baseRow("a"), baseRow("b"), baseRow("c")],
      candidates: [extCustomer],
    });
    const out = await loadPropertyExternalMatchIds(admin, ME, [
      { id: "a" },
      { id: "b" },
      { id: "c" },
      { id: "a" },
    ]);
    assert.equal(out.size, 3);
    assert.equal(calls.candidatePages, 1);
    assert.deepEqual(calls.baseIn[0], ["a", "b", "c"]);
  });

  it("요청이 비어 있거나 본인 진행 매물이 없으면 DB 후보 조회 없이 빈 결과", async () => {
    const empty = fakeAdmin({ bases: [], candidates: [extCustomer] });
    assert.equal((await loadPropertyExternalMatchIds(empty.admin, ME, [])).size, 0);
    assert.equal(empty.calls.baseIn.length, 0);
    const none = fakeAdmin({ bases: [baseRow("x", { user_id: OTHER })], candidates: [extCustomer] });
    assert.equal((await loadPropertyExternalMatchIds(none.admin, ME, [{ id: "x" }])).size, 0);
    assert.equal(none.calls.candidatePages, 0);
  });

  it("부분 실패는 빈·부분 성공이 아니라 오류로 전달한다", async () => {
    await assert.rejects(() =>
      loadPropertyExternalMatchIds(
        fakeAdmin({ bases: [baseRow("a")], failCandidates: true }).admin,
        ME,
        [{ id: "a" }]
      )
    );
    await assert.rejects(() =>
      loadPropertyExternalMatchIds(fakeAdmin({ bases: [], failBases: true }).admin, ME, [{ id: "a" }])
    );
  });

  it("요청 상한을 넘기면 DB를 읽기 전에 거부한다", async () => {
    const { admin, calls } = fakeAdmin({ bases: [] });
    const requests = Array.from({ length: MAX_COUNT_PROPERTIES + 1 }, (_, i) => ({ id: `p${i}` }));
    await assert.rejects(() => loadPropertyExternalMatchIds(admin, ME, requests));
    assert.equal(calls.baseIn.length, 0);
  });

  it("끝나면 환경변수를 되돌린다", () => {
    if (prev === undefined) delete process.env.NETWORK_MATCH_ID_SECRET;
    else process.env.NETWORK_MATCH_ID_SECRET = prev;
  });
});
