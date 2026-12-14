import assert from "node:assert/strict";
import { test } from "node:test";
import { getLegalPage, getPublicHomePreview, createFeedStore } from "./serverHomeUpdates";
import { createAdminClient } from "./supabase/admin";
import { HOME_UPDATES, getLegal, kstDate, parseLegalCursor, shiftDate, type LegalUpdate } from "./homeUpdates";

test("격리 PostgREST 모의: 홈 미리보기, 법령 20건 커서, 숨김·미승인·영구보존", async (t) => {
  // 테스트 프로세스에서만 사용하는 가짜 설정. 실제 DB/환경 파일에 접근하지 않는다.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-home-updates.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-local-unit-test";
  const today = kstDate(new Date());
  const template = HOME_UPDATES.find((item): item is LegalUpdate => item.category === "legal")!;
  const old = "2020-01-01";
  const recent = shiftDate(today, -2);
  const rows = Array.from({length: 53}, (_, i) => {
    const slug = `mock-law-${String(i).padStart(3, "0")}`;
    const effectiveAt = i === 52 ? old : recent;
    return {
      slug, category:"legal", approved: i !== 51, published_on: old, added_on: i === 52 ? today : old,
      payload: {...template, slug, lawId: slug, title: slug, publishedAt: old, effectiveAt, agency: "테스트기관"},
    };
  });
  const calls: {url: URL; method: string}[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const method = init?.method ?? "GET";
    assert.equal(url.hostname, "mock-home-updates.invalid");
    calls.push({url, method});
    if (url.pathname.endsWith("/home_update_hidden")) return Response.json([{key:"mock-law-000"}]);
    if (url.pathname.endsWith("/home_update_source_status")) return Response.json([]);
    assert.ok(url.pathname.endsWith("/home_update_feed"));
    const p = url.searchParams;
    if (method === "DELETE") {
      assert.equal(p.get("category"), "eq.news");
      return new Response(null, {status:204});
    }
    let selected = rows.filter(row => p.get("category") === "eq.legal" && row.approved);
    const dates = p.getAll("payload->>effectiveAt");
    for (const filter of dates) {
      const [op, date] = [filter.slice(0, filter.indexOf(".")), filter.slice(filter.indexOf(".")+1)];
      selected = selected.filter(row => op === "gt" ? row.payload.effectiveAt > date : op === "gte" ? row.payload.effectiveAt >= date : op === "lte" ? row.payload.effectiveAt <= date : row.payload.effectiveAt === date);
    }
    if (p.has("added_on")) selected = selected.filter(row => p.get("added_on") === `eq.${row.added_on}`);
    const order = p.get("order") ?? "";
    const asc = order.includes("effectiveAt.asc");
    selected.sort((a,b) => (asc ? a.payload.effectiveAt.localeCompare(b.payload.effectiveAt) : b.payload.effectiveAt.localeCompare(a.payload.effectiveAt)) || a.slug.localeCompare(b.slug));
    const from = Number(p.get("offset") ?? 0);
    const limit = Number(p.get("limit") ?? 1000);
    const page = selected.slice(from, from+limit);
    return Response.json(p.get("select")?.includes("agency:") ? page.map(row=>({slug:row.slug,agency:row.payload.agency})) : page);
  });

  const preview = await getPublicHomePreview();
  assert.ok(preview.length <= 11);
  assert.ok(preview.some(item => item.slug === "mock-law-052"), "오늘 처음 공개한 오래된 법령 안내");
  assert.ok(!preview.some(item => item.slug === "mock-law-000" || item.slug === "mock-law-051"));
  let cursor: ReturnType<typeof parseLegalCursor>;
  const all: LegalUpdate[] = [];
  do {
    const page = await getLegalPage("시행 중", "테스트기관", cursor, !cursor);
    assert.equal(page.unavailable, undefined);
    assert.ok(page.items.length <= 20);
    all.push(...page.items);
    cursor = parseLegalCursor(page.nextCursor);
  } while (cursor);
  assert.equal(all.length, 51);
  assert.equal(new Set(all.map(x=>x.slug)).size, 51);
  assert.deepEqual(getLegal(today, "시행 중", all), all);
  assert.ok(all.some(item=>item.effectiveAt===old), "오래된 법령도 삭제/누락하지 않음");
  assert.ok(calls.some(call=>call.url.searchParams.get("select")?.includes("agency:")));
  await createFeedStore(createAdminClient()).deleteExpiredNews(today);
  assert.equal(calls.filter(call=>call.method==="DELETE").length, 1);
});
