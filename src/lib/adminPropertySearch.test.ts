import test from "node:test";
import assert from "node:assert/strict";
import { adminPropertyPage, mapPropertyRow, matchesQuery, propertySearchParams } from "./adminPropertySearch";

const rows = Array.from({ length: 1001 }, (_, i) => {
  const n = i + 1;
  return mapPropertyRow({
    id: String(n), user_id: "owner-" + n, created_at: "2026-12-19",
    created_by_name: "담당-" + n + "-끝", address: "주소-" + n + "-끝",
    dealType: "월세", roomType: "아파트", deposit: String(1000 + n), monthlyRent: "80",
  }, n === 1001 ? undefined : { username: "User-" + n + "-End", shop_name: "상호-" + n + "-끝" });
});

function search(q: string, offset = 0, input = rows) {
  const params = propertySearchParams(new URL("http://localhost/?" + new URLSearchParams({ q, offset: String(offset) })));
  return adminPropertyPage(params, async (start, size, needCount) => ({
    rows: input.slice(start, start + Math.min(203, size)),
    count: needCount ? input.length : null,
  }), row => matchesQuery(row, params.query));
}

test("짧은 DB 응답과 프로필 누락에도 1,001번째까지 주소와 등록자를 찾는다", async () => {
  for (const n of [1, 200, 201, 205, 500, 501, 1001]) {
    for (const key of ["주소", "담당"]) {
      const result = await search(key + "-" + n + "-끝");
      assert.deepEqual(result, { properties: [rows[n - 1]], total: 1, hasMore: false });
    }
  }
});

test("유형, 거래, 표시 금액, 소속, 아이디와 기존 검색어 정리를 보존한다", async () => {
  for (const q of ["아파트 월세", rows[500].money, "상호-501-끝", " %user-501-END,_ "]) {
    const result = await search(q);
    assert.deepEqual(result.properties, rows.filter(r => matchesQuery(r, q.includes("%") ? "user-501-end" : q)).slice(0, 20));
    assert.ok(result.total > 0);
  }
  assert.equal((await search("없음")).total, 0);
});

test("검색 후 ID 중복 제거, 전체 수 계산, 페이지 분할 순서를 지킨다", async () => {
  const input = [{ ...rows[0], address: "다른 주소", userId: "other" }, ...rows];
  assert.deepEqual((await search("주소-1-끝", 0, input)).properties, [rows[0]]);
  for (const q of ["", "월세", " %_,"]) {
    const ids: string[] = [];
    for (let start = 0; start <= 1020; start += 20) {
      const result = await search(q, start, input);
      assert.equal(result.total, 1001);
      assert.equal(result.hasMore, start < 1000);
      ids.push(...result.properties.map(r => r.id));
    }
    assert.deepEqual(ids, rows.map(r => r.id));
  }
});

test("건수 누락이나 중간 조회 실패를 검색 결과 0건으로 오인하지 않는다", async () => {
  for (const count of [null, 1]) {
    await assert.rejects(adminPropertyPage(propertySearchParams(new URL("http://localhost")),
      async () => ({ rows: [], count }), () => true));
  }
});
