import { test } from "node:test";
import assert from "node:assert/strict";
import { adminListUrl, adminPages, validAdminSince } from "./adminPagination";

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
