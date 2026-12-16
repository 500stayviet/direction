import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { getLegalPage, getPublicHomePreview, createFeedStore } from "./serverHomeUpdates";
import { createAdminClient } from "./supabase/admin";
import { HOME_UPDATES, getLegal, kstDate, filterByAgency, publicLegal, LEGAL_PAGE_SIZE, parseLegalCursor, shiftDate, type LegalUpdate } from "./homeUpdates";

test("격리 PostgREST 모의: 홈 미리보기, 법령 20건 커서, 숨김·미승인·영구보존", async (t) => {
  // 테스트 프로세스에서만 사용하는 가짜 설정. 실제 DB/환경 파일에 접근하지 않는다.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-home-updates.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-local-unit-test";
  // 실행 날짜와 무관하게 같은 우선순위를 검증하도록 Date만 2026-12-16 한국 시간 낮(03:00Z)으로 고정
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-16T03:00:00Z") });
  const today = kstDate(new Date());
  assert.equal(today, "2026-12-16");
  const template = HOME_UPDATES.find((item): item is LegalUpdate => item.category === "legal")!;
  // 기본 법령은 모의 숨김 응답으로 격리해 모의 데이터만 검사한다
  const hiddenKeys = [...HOME_UPDATES.filter(item => item.category === "legal").map(item => item.slug), "mock-law-000"];
  const old = shiftDate(today, -400);
  const published = shiftDate(today, -401);
  const recent = shiftDate(today, -2);
  const rows = Array.from({length: 53}, (_, i) => {
    const slug = `mock-law-${String(i).padStart(3, "0")}`;
    const effectiveAt = i === 52 ? old : recent;
    return {
      slug, category:"legal", approved: i !== 51, published_on: published, added_on: i === 52 ? today : old,
      payload: {...template, slug, lawId: slug, title: slug, publishedAt: published, effectiveAt, agency: "테스트기관"},
    };
  });
  const calls: {url: URL; method: string}[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const method = init?.method ?? "GET";
    assert.equal(url.hostname, "mock-home-updates.invalid");
    calls.push({url, method});
    if (url.pathname.endsWith("/home_update_hidden")) {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? hiddenKeys.length);
      return Response.json(hiddenKeys.slice(offset, offset + limit).map(key => ({ key })));
    }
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
    return Response.json(page);
  });

  const preview = await getPublicHomePreview();
  assert.ok(preview.length <= 11);
  assert.ok(preview.some(item => item.slug === "mock-law-052"), "오늘 처음 공개한 오래된 법령 안내");
  assert.ok(!preview.some(item => item.slug === "mock-law-000" || item.slug === "mock-law-051"));
  let cursor: ReturnType<typeof parseLegalCursor>;
  const all: LegalUpdate[] = [];
  const sizes: number[] = [];
  do {
    const page = await getLegalPage("시행 중", "테스트기관", cursor, !cursor);
    assert.equal(page.unavailable, undefined);
    // 커서와 무관한 조건 전체 건수는 첫 화면에서만 센다(숨김·미승인 제외)
    assert.equal(page.total, cursor ? null : 51);
    sizes.push(page.items.length);
    assert.ok(page.items.length <= LEGAL_PAGE_SIZE);
    all.push(...page.items);
    cursor = parseLegalCursor(page.nextCursor);
  } while (cursor);
  assert.equal(all.length, 51);
  assert.deepEqual(sizes, [LEGAL_PAGE_SIZE, LEGAL_PAGE_SIZE, 51 - 2 * LEGAL_PAGE_SIZE]);
  // 기관은 쉼표 단위 정확 일치
  assert.equal((await getLegalPage("시행 중", "테스트")).total, 0);
  assert.equal((await getLegalPage("시행 예정", "테스트기관")).total, 0);
  assert.equal(new Set(all.map(x=>x.slug)).size, 51);
  assert.deepEqual(getLegal(today, "시행 중", all), all);
  assert.ok(all.some(item=>item.effectiveAt===old), "오래된 법령도 삭제/누락하지 않음");
    await createFeedStore(createAdminClient()).deleteExpiredNews(today);
  assert.equal(calls.filter(call=>call.method==="DELETE").length, 1);
});

/** 모의 PostgREST 한 벌. 테스트 프로세스의 가짜 설정만 사용한다 */
function mockLegalDb(
  t: TestContext,
  rows: unknown[],
  options: { failFeed?: boolean; failHidden?: boolean } = {},
) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-home-updates.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-local-unit-test";
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "mock-home-updates.invalid");
    const failed = url.pathname.endsWith("/home_update_hidden") ? options.failHidden : options.failFeed;
    if (failed) return Response.json({ message: "mock" }, { status: 500 });
    if (!url.pathname.endsWith("/home_update_feed")) return Response.json([]);
    const from = Number(url.searchParams.get("offset") ?? 0);
    // 조회 쪽이 DB에서 기관으로 좁히면 실제처럼 반영해 회귀를 드러낸다
    const narrowed = url.searchParams.get("payload->>agency")?.replace(/^ilike\.|%/g, "");
    const selected = (rows as { payload: { agency: string } }[]).filter((row) => !narrowed || row.payload.agency.includes(narrowed));
    return Response.json(selected.slice(from, from + Number(url.searchParams.get("limit") ?? 1000)));
  });
}

const initialInForce = () => {
  const today = kstDate(new Date());
  return getLegal(today, "시행 중", publicLegal(today, HOME_UPDATES));
};

test("같은 법령·시행일의 중복은 기관을 골라도 건수와 목록이 같다", async (t) => {
  const template = HOME_UPDATES.find((item): item is LegalUpdate => item.category === "legal")!;
  const row = (slug: string, agency: string) => ({
    slug, category: "legal", approved: true, published_on: shiftDate(kstDate(new Date()), -40), added_on: shiftDate(kstDate(new Date()), -40),
    payload: { ...template, slug, lawId: "same-law", title: slug, publishedAt: shiftDate(kstDate(new Date()), -40), effectiveAt: shiftDate(kstDate(new Date()), -30), agency },
  });
  mockLegalDb(t, [row("mock-dup-a", "첫기관"), row("mock-dup-b", "둘기관")]);
  for (const [agency, expected] of [["첫기관", 1], ["둘기관", 0]] as const) {
    const page = await getLegalPage("시행 중", agency);
    assert.equal(page.items.length, expected, agency);
    assert.equal(page.total, expected, agency);
  }
  assert.ok(!(await getLegalPage("시행 중", "")).agencies.includes("둘기관"));
});

test("조회 실패·숨김 확인 불가·DB 미설정의 건수", async (t) => {
  await t.test("법령 조회 실패: 초기 목록만, 건수는 생략", async (t) => {
    mockLegalDb(t, [], { failFeed: true });
    const page = await getLegalPage("시행 중", "");
    assert.equal(page.unavailable, true);
    assert.equal(page.total, null);
    assert.equal(page.items.length, Math.min(LEGAL_PAGE_SIZE, initialInForce().length));
  });
  await t.test("숨김 확인 불가: 목록도 비운다", async (t) => {
    mockLegalDb(t, [], { failHidden: true });
    const page = await getLegalPage("시행 중", "");
    assert.deepEqual([page.items.length, page.total, page.unavailable], [0, null, true]);
  });
  await t.test("DB 미설정: 초기 목록 건수, 없으면 0", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const page = await getLegalPage("시행 중", "국토교통부");
    assert.equal(page.total, filterByAgency(initialInForce(), "국토교통부").length);
    assert.equal((await getLegalPage("시행 중", "없는기관")).total, 0);
  });
});
