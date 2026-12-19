import { test } from "node:test";
import assert from "node:assert/strict";
import { auditLogsToCsv, fetchAdminAuditLogs } from "./adminAuditLogsQuery";
import { adminDateRange, adminExactCount, adminSampleStatus, adminTextFilter, countSampleProperties,
  adminBatches, adminFilteredPage, adminRange, isListedTeam, adminListUrl, adminPages, validAdminSince } from "./adminPagination";

test("0건과 단일 페이지에는 가짜 다음 페이지가 없다", () => {
  assert.deepEqual(adminPages(0, 0).pages, []);
  assert.deepEqual(adminPages(20, 0).pages, [1]);
  assert.deepEqual(adminPages(21, 20).pages, [1, 2]);
});

test("1,001건 페이지 구간은 앞·중간·끝에서 범위를 벗어나지 않는다", () => {
  assert.deepEqual(adminPages(1001, 0).pages, [1, 2, 3, 4, 5]);
  assert.deepEqual(adminPages(1001, 500).pages, [24, 25, 26, 27, 28]);
  assert.deepEqual(adminPages(1001, 1000), { page:51, count:51, pages:[47,48,49,50,51] });
});

test("검색어의 특수 문자가 페이지 인자를 덮어쓰지 않는다", () => {
  const url = new URL(adminListUrl("properties", " 천호동 &limit=500 ", 1000), "http://localhost");
  assert.deepEqual(Object.fromEntries(url.searchParams), { q:"천호동 &limit=500", limit:"20", offset:"1000" });
});

test("오류 확인 시각은 UTC로 변환하고 잘못된 값은 무시한다", () => {
  assert.equal(validAdminSince("2026-12-19T09:00:00+09:00"), "2026-12-19T00:00:00.000Z");
  assert.equal(validAdminSince(null), null);
  assert.equal(validAdminSince("잘못된 값"), null);
});

test("팀 페이지는 2인 이상만 전체에서 검색하고 같은 팀은 한 번만 센다", async () => {
  const teams = Array.from({ length: 1001 }, (_, i) => ({
    id: String(i + 1), memberCount: 2, name: "팀 " + (i + 1),
  }));
  const hits = new Map(["41", "121", "1001", "solo"].map(id => [id, " 멤버 상호 멤버"]));
  const data = [...teams, teams[40], { id: "solo", name: "팀", memberCount: 1 }];
  const source = () => adminBatches(async (start, end, first) => ({
    data: data.slice(start, Math.min(start + 70, end + 1)),
    error: null, count: first ? data.length : null,
  }));
  const find = (query: string, offset: number, limit: number) =>
    adminFilteredPage(source(), { offset, limit }, t => isListedTeam(t, query, hits));
  const page = await find("팀", 1000, 20);
  assert.deepEqual(page, { rows: [teams[1000]], total: 1001, hasMore: false });
  assert.deepEqual(await find("멤버", 1, 1), { rows: [teams[120]], total: 3, hasMore: true });
  assert.equal((await find("", 0, 20)).total, 1001);
  assert.equal((await find("팀 41 멤버 상호", 0, 20)).total, 1);
});

test("보유 자료 검색은 201번째 이후도 필터한 뒤 페이지를 나눈다", async () => {
  const source = adminBatches(async (start, end, first) => ({
    count: first ? 1201 : null, error: null,
    data: Array.from({ length: Math.min(1201, end + 1) - start }, (_, i) => ({ id: String(start + i + 1) })),
  }));
  const result = await adminFilteredPage(source, { offset: 100, limit: 2 }, r => Number(r.id) % 10 === 1);
  assert.equal(result.total, 121);
  assert.deepEqual(result.rows.map(x => x.id), ["1001", "1011"]);
  assert.equal(result.hasMore, true);
});

test("중간 배치 누락이나 실패를 정상 결과로 반환하지 않는다", async () => {
  for (const error of [null, { message: "실패" }]) {
    const source = adminBatches(async start => ({
      count: 2, data: start ? [] : [{ id: "1" }], error: start ? error : null,
    }));
    await assert.rejects(adminFilteredPage(source, { offset: 0, limit: 1 }, () => true));
  }
});

test("팀·계정 및 보유 자료 페이지 범위와 잘못된 숫자 처리", () => {
  const url = new URL(adminListUrl("teams", "서울", 20), "http://localhost");
  assert.deepEqual(adminRange(url), { offset: 20, limit: 20 });
  url.search = "?limit=500&offset=Infinity";
  assert.deepEqual(adminRange(url, 80, 200), { offset: 0, limit: 200 });
  url.search = "?limit=1.5&offset=-5";
  assert.deepEqual(adminRange(url), { offset: 0, limit: 20 });
});

test("파서 전체 통계와 상태 범위는 2,001건 이후도 세고 실패는 0으로 바꾸지 않는다", async () => {
  assert.equal(adminSampleStatus(null), "all");
  assert.equal(adminSampleStatus("bad"), null);
  for (const status of ["new", "exported", "reviewed"]) assert.equal(adminSampleStatus(status), status);
  const lengths = Array.from({ length: 2201 }, (_, i) => i % 4);
  const total = await countSampleProperties(async index => lengths.filter(n => n > index).length);
  assert.equal(total, lengths.reduce((sum, n) => sum + n, 0));
  await assert.rejects(adminExactCount(Promise.resolve({ count: null, error: null })));
  await assert.rejects(adminExactCount(Promise.resolve({ count: 0, error: { message: "실패" } })));
});

test("한국 시간 기간 양 끝과 잘못된 날짜를 구분한다", () => {
  assert.deepEqual(adminDateRange("2024-02-29", "2024-02-29"), {
    startIso: "2024-02-28T15:00:00.000Z", untilIso: "2024-02-29T15:00:00.000Z",
  });
  assert.equal(adminDateRange("2026-02-29", "2026-03-01"), null);
  assert.equal(adminDateRange("2026-04-01", "2026-03-31"), null);
  assert.equal(adminDateRange("", "2026-03-31"), null);
});

test("감사 작업 코드와 쉼표를 검색할 때 글자를 버리지 않는다", () => {
  assert.equal(adminTextFilter(["action"], "admin_lookup"), String.raw`action.ilike."%admin\\_lookup%"`);
  assert.equal(adminTextFilter(["actor_name"], "x,y"), 'actor_name.ilike."%x,y%"');
});

test("감사 목록과 CSV는 DB 응답 상한 뒤까지 같은 순서로 읽는다", async () => {
  const data = Array.from({ length: 2405 }, (_, i) => ({
    id: String(i), actor_name: '홍, "이름"', action: "admin_lookup", entity_type: "test",
    entity_id: "대상" + i, detail: { text: "첫줄\n다음줄" }, created_at: "2026-01-01",
  }));
  const query = {
    from() { return this; }, select() { return this; }, like() { return this; },
    order() { return this; },
    range(a: number, b: number) {
      return Promise.resolve({ data: data.slice(a, Math.min(a + 101, b + 1)), count: data.length, error: null });
    },
  } as unknown as Parameters<typeof fetchAdminAuditLogs>[0];
  const all = await fetchAdminAuditLogs(query, { limit: 10000 });
  const last = await fetchAdminAuditLogs(query, { offset: 2400, limit: 20 });
  assert.equal(all.total, 2405);
  assert.deepEqual(all.rows.map(r => r.id), data.map(r => r.id));
  assert.equal(last.total, 2405);
  assert.deepEqual(last.rows, all.rows.slice(2400));
  const csv = auditLogsToCsv(all.rows);
  assert.equal(csv.split("\r\n").length, 2406);
  assert.ok(csv.includes('"홍, ""이름"""'));
  assert.ok(csv.includes("대상2404,"));
});
