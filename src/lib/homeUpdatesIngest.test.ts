import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LAW_NAMES,
  LAW_SEARCH_URL,
  LAW_SERVICE_URL,
  lawRows,
  lawSince,
  MOLIT_RSS_URL,
  parseFeedDate,
  parseLawSearch,
  parseMolitRss,
  runHomeUpdatesIngest,
  selectNews,
  type FeedRow,
  type FeedStore,
} from "./homeUpdatesIngest";
import { updatesFromRows } from "./homeUpdates";

const TODAY = "2026-12-14";
const NOW = new Date("2026-12-14T07:00:00+09:00");

const rssItem = (title: string, id: string, pubDate = "Mon, 14 Dec 2026 06:00:00 +0900") =>
  `<item><title><![CDATA[${title}]]></title><link>https://www.molit.go.kr/USR/NEWS/dtl.jsp?id=${id}&amp;utm_source=rss</link><pubDate>${pubDate}</pubDate></item>`;
const rss = (...items: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>${items.join("")}</channel></rss>`;

const lawBody = (name: string) => ({
  LawSearch: {
    totalCnt: "1",
    law: {
      법령명한글: name,
      법령일련번호: "999001",
      시행일자: "20261201",
      공포일자: "20261101",
      공포번호: "12345",
      법령구분명: "법률",
    },
  },
});

const BROKER_REASON = "◇ 개정이유 개업공인중개사의 확인·설명 의무를 정비하려는 것임.";
const reasonResponse = (reason = BROKER_REASON) =>
  Response.json({ 법령: { 제개정이유: { 제개정이유내용: [[reason]] } } });

function memoryStore(): FeedStore & { rows: Map<string, FeedRow>; success: Map<string, string> } {
  const rows = new Map<string, FeedRow>();
  const success = new Map<string, string>();
  return {
    rows,
    success,
    async deleteExpiredNews(before) {
      for (const row of rows.values()) {
        if (row.category === "news" && row.published_on < before) rows.delete(row.slug);
      }
    },
    async recordSuccess(source, at) {
      success.set(source, at);
    },
    async listNews(since) {
      return [...rows.values()]
        .filter((row) => row.category === "news" && row.published_on >= since)
        .map((row) => row.payload);
    },
    async insertNew(next) {
      const fresh = next.filter((row) => !rows.has(row.slug));
      for (const row of fresh) rows.set(row.slug, row);
      return fresh.length;
    },
  };
}

/** 뉴스는 rssBody, 법령은 lawResponse(법령명)로 답하는 모의 fetch */
function mockFetch(rssBody: string, lawResponse: (name: string) => Response) {
  const urls: string[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (url === MOLIT_RSS_URL) return new Response(rssBody);
    if (url.startsWith(`${LAW_SERVICE_URL}?`)) return reasonResponse();
    return lawResponse(new URL(url).searchParams.get("query") ?? "");
  }) as typeof fetch;
  return { fetcher, urls };
}

describe("홈 소식 수집", () => {
  it("RSS 의 제목·원문·발행일만 읽고 외부 링크·HTML·잘못된 날짜는 버린다", () => {
    const items = parseMolitRss(
      rss(
        rssItem("주택 거래 &amp; 임대차", "1"),
        rssItem("<b>주택</b>", "2"),
        rssItem("주택 공급", "3", "어제"),
        "<item><title>주택</title><link>https://evil.example/a</link><pubDate>2026-12-14</pubDate></item>"
      )
    );
    assert.equal(items.length, 1);
    assert.equal(items[0].sourceUrl, "https://www.molit.go.kr/USR/NEWS/dtl.jsp?id=1");
    assert.equal(items[0].publishedAt, TODAY);
  });

  it("DTD·entity 선언과 RSS 가 아닌 응답은 거부한다", () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss></rss>`;
    assert.throws(() => parseMolitRss(xxe), /rss-dtd/);
    assert.throws(() => parseMolitRss("<html>점검 중</html>"), /rss-format/);
    assert.throws(() => parseMolitRss(rss(rssItem("주택", "1", "?"))), /rss-format/);
  });

  it("발행일은 KST 날짜로 바꾼다", () => {
    assert.equal(parseFeedDate("Sun, 13 Dec 2026 15:00:00 GMT"), TODAY);
    assert.equal(parseFeedDate("Sun, 13 Dec 2026 14:59:59 +0000"), "2026-12-13");
    assert.equal(parseFeedDate("2026-12-14 09:00:00.0"), TODAY);
    assert.equal(parseFeedDate("2026-02-30"), null);
    assert.equal(parseFeedDate("12/14/2026"), null);
  });

  it("무관·오래된·중복 소식을 빼고 발행일별 10건까지 고른다", () => {
    const item = (title: string, id: number, publishedAt = TODAY) => ({
      title,
      publishedAt,
      sourceUrl: `https://www.molit.go.kr/a?id=${id}`,
    });
    const many = Array.from({ length: 12 }, (_, i) => item(`주택 정책 ${i}`, i));
    const picked = selectNews(
      [
        ...many,
        item("전세사기 피해 지원", 100),
        item("전세사기 피해지원!", 101),
        item("항공 안전 점검", 102),
        item("주택 옛 소식", 103, "2026-11-01"),
      ],
      [item("주택 기존 저장", 200)],
      TODAY
    );
    assert.equal(picked.length, 9);
    assert.equal(picked[0].title, "전세사기 피해 지원");
    assert.equal(picked.some((entry) => /지원!|항공|옛/.test(entry.title)), false);
  });

  it("홍보·의견·정쟁과 한미일보는 빼고, 언론 보도와 같은 제목의 공식 자료는 남긴다", () => {
    const item = (title: string, sourceUrl: string, source?: string) => ({
      title,
      sourceUrl,
      publishedAt: TODAY,
      source,
    });
    const molit = (title: string, id: number) =>
      item(title, `https://www.molit.go.kr/a?id=${id}`);
    const picked = selectNews(
      [
        molit("[기고] 주택 정책의 길", 1),
        molit("아파트 견본주택 개관", 2),
        molit("부동산 대책 여야 공방", 3),
        item("주택 소식", "https://hanmiilbo.kr/a"),
        molit("전세사기 예방 대책", 4),
      ],
      [item("전세사기 예방 대책", "https://example.com/press", "언론사")],
      TODAY
    );
    assert.deepEqual(picked.map((entry) => entry.title), ["전세사기 예방 대책"]);
  });

  it("403·부분 실패는 직전 성공 시각과 기존 저장분을 유지한다", async () => {
    const store = memoryStore();
    const good = mockFetch(rss(rssItem("주택 임대차 안내", "1")), (name) =>
      Response.json(lawBody(name))
    );
    await runHomeUpdatesIngest({ fetcher: good.fetcher, store, lawOc: "test-oc", now: NOW });
    assert.deepEqual([...store.success], [
      ["molit-news", NOW.toISOString()],
      ["law-eflaw", NOW.toISOString()],
    ]);
    const before = [...store.rows.keys()];

    const forbidden = (async (input: string | URL | Request) =>
      String(input) === MOLIT_RSS_URL || String(input).includes("target=eflaw")
        ? new Response("forbidden", { status: 403 })
        : new Response()) as typeof fetch;
    const later = new Date(NOW.getTime() + 3_600_000);
    const result = await runHomeUpdatesIngest({
      fetcher: forbidden,
      store,
      lawOc: "test-oc",
      now: later,
    });
    assert.equal(result.news.status, "failed");
    assert.equal(result.legal.status, "failed");
    assert.deepEqual([...store.success.values()], [NOW.toISOString(), NOW.toISOString()]);
    assert.deepEqual([...store.rows.keys()], before);
  });

  it("뉴스만 발행일 14일 경과 후 정리하며 RSS가 실패해도 정리한다", async () => {
    const store = memoryStore();
    const first = mockFetch(rss(rssItem("주택 임대차 안내", "1")), (name) =>
      Response.json(lawBody(name))
    );
    await runHomeUpdatesIngest({ fetcher: first.fetcher, store, lawOc: "test-oc", now: NOW });
    const retry = mockFetch("<html></html>", () => new Response());
    const runAfter = (days: number) => runHomeUpdatesIngest({
      fetcher: retry.fetcher,
      store,
      now: new Date(NOW.getTime() + days * 86_400_000),
    });
    await runAfter(13);
    assert.equal([...store.rows.values()].some((row) => row.category === "news"), true);
    await runAfter(14);
    assert.ok(store.rows.size > 0 && [...store.rows.values()].every((row) => row.category === "legal"));
  });

  it("법령은 정확한 법령명의 공포분만 읽고 타법개정은 뺀다", () => {
    const versions = parseLawSearch(lawBody("공인중개사법"), "공인중개사법", TODAY);
    assert.deepEqual(versions.map((v) => [v.mst, v.effectiveAt]), [["999001", "2026-12-01"]]);
    assert.deepEqual(parseLawSearch(lawBody("다른 법"), "공인중개사법", TODAY), []);
    assert.deepEqual(parseLawSearch(lawBody("공인중개사법"), "공인중개사법", "2026-10-31"), []);
    assert.deepEqual(parseLawSearch({ LawSearch: { totalCnt: "0" } }, "공인중개사법", TODAY), []);
    assert.throws(() => parseLawSearch({ result: "인증 실패" }, "공인중개사법", TODAY));
    const law = lawBody("공인중개사법").LawSearch.law;
    const search = (laws: object[]) => ({ LawSearch: { totalCnt: String(laws.length), law: laws } });
    assert.deepEqual(parseLawSearch(search([{ ...law, 제개정구분명: "타법개정" }]), "공인중개사법", TODAY), []);
    // 같은 공포분의 여러 시행일은 가장 이른 날 하나
    const two = parseLawSearch(search([{ ...law, 시행일자: "20280101" }, law]), "공인중개사법", TODAY);
    assert.deepEqual(two.map((v) => v.effectiveAt), ["2026-12-01"]);
    assert.deepEqual(two[0].effectiveDates, ["2026-12-01", "2028-01-01"]);
    const [row] = lawRows(two[0], BROKER_REASON, TODAY);
    assert.match((row.payload as { appliesFrom?: string }).appliesFrom!, /2026\.12\.01, 2028\.01\.01/);
  });

  it("중개사 관련은 바로 공개하고 나머지는 승인 전으로 만든다", () => {
    const [version] = parseLawSearch(lawBody("공인중개사법"), "공인중개사법", TODAY);
    const [row] = lawRows(version, BROKER_REASON, TODAY);
    assert.equal(row.approved, true);
    // 승인된 행은 저장 그대로 공개 검증을 통과해야 한다
    assert.equal(updatesFromRows([row]).length, 1);
    const [review] = lawRows({ ...version, lawName: "소득세법" }, "가. 양도소득세 1세대 1주택 비과세 요건 강화", TODAY);
    assert.equal(review.approved, false);
    assert.match(row.slug, /^law-999001-t[0-9a-f]{8}$/);
    const payload = row.payload as unknown as Record<string, unknown>;
    assert.deepEqual([payload.tier, payload.group, payload.selection], ["candidate", "중개", "auto"]);
    assert.equal(payload.quote, "개업공인중개사의 확인·설명 의무를 정비하려는 것임.");
    assert.deepEqual(lawRows(version, "", TODAY), []);
    assert.deepEqual(lawRows({ ...version, lawName: "농지법" }, BROKER_REASON, TODAY), []);
  });

  it("읽은 버전은 저장한 뒤 표시해 다시 내려받지 않는다", async () => {
    const store = memoryStore();
    store.readSuccess = async (keys) =>
      Object.fromEntries(keys.flatMap((key) => (store.success.has(key) ? [[key, store.success.get(key)!]] : [])));
    store.recordLawCheckpoints = async (keys, at) => { for (const key of keys) store.success.set(key, at); };
    const run = (now: Date) => {
      const mock = mockFetch(rss(), (name) =>
        name === "공인중개사법" ? Response.json(lawBody(name)) : Response.json({ LawSearch: { totalCnt: "0" } }));
      return runHomeUpdatesIngest({ fetcher: mock.fetcher, store, lawOc: "test-oc", now })
        .then(() => mock.urls.filter((url) => url.startsWith(LAW_SERVICE_URL)).length);
    };
    assert.equal(await run(NOW), 1);
    assert.ok(store.success.has("law-mst-999001"));
    assert.equal(await run(new Date(NOW.getTime() + 8 * 86_400_000)), 0);
  });

  it("개정 이유 조회에 실패하면 읽음·완료로 기록하지 않는다", async () => {
    const store = memoryStore();
    const fetcher = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url === MOLIT_RSS_URL) return new Response(rss());
      if (url.startsWith(LAW_SERVICE_URL)) return new Response("x", { status: 500 });
      return new URL(url).searchParams.get("query") === "공인중개사법"
        ? Response.json(lawBody("공인중개사법"))
        : Response.json({ LawSearch: { totalCnt: "0" } });
    }) as typeof fetch;
    const result = await runHomeUpdatesIngest({ fetcher, store, lawOc: "test-oc", now: NOW });
    assert.deepEqual(result.legal, { status: "partial", inserted: 0, failed: 1, reasons: { server: 1 } });
    assert.equal(store.success.has("law-mst-999001"), false);
    assert.equal(store.success.has("law-eflaw"), false);
  });

  it("재시도는 기존 행을 덮어쓰지 않고, 한 공급자의 실패는 다른 결과를 버리지 않는다", async () => {
    const store = memoryStore();
    const { fetcher, urls } = mockFetch(rss(rssItem("주택 임대차 안내", "1")), (name) =>
      name === "공인중개사법"
        ? Response.json(lawBody(name))
        : new Response("error", { status: 500 })
    );
    const first = await runHomeUpdatesIngest({ fetcher, store, lawOc: "test-oc", now: NOW });
    assert.deepEqual(first.news, { status: "ok", inserted: 1 });
    assert.deepEqual(first.legal, { status: "partial", inserted: 1, failed: LAW_NAMES.length - 1, reasons: { server: LAW_NAMES.length - 1 } });
    assert.equal(JSON.stringify(first).includes("test-oc"), false);
    assert.equal(JSON.stringify([...store.rows.values()]).includes("test-oc"), false);
    // 실패한 법령명은 한 번씩 재시도한다
    assert.equal(urls.filter((url) => url.startsWith(LAW_SEARCH_URL)).length, LAW_NAMES.length * 2 - 1);
    assert.equal(store.success.has("law-eflaw"), false);
    assert.equal(first.legalCoverage?.reduce((n, entry) => n + entry.failed, 0), LAW_NAMES.length - 1);
    assert.equal(first.legalCoverage?.reduce((n, entry) => n + entry.candidates, 0), 1);

    const again = await runHomeUpdatesIngest({ fetcher, store, lawOc: "test-oc", now: NOW });
    assert.equal(again.news.inserted + again.legal.inserted, 0);
  });

  it("법제처 고정 주소에만 Referer 를 전달한다", async () => {
    const calls: Array<{ url: string; referer: string | null }> = [];
    const fetcher = (async (input, options) => {
      const url = String(input);
      calls.push({ url, referer: new Headers(options?.headers).get("Referer") });
      return url === MOLIT_RSS_URL
        ? new Response(rss(rssItem("주택 임대차 안내", "1")))
        : Response.json({ LawSearch: { totalCnt: "0" } });
    }) as typeof fetch;
    await runHomeUpdatesIngest({ fetcher, store: memoryStore(), lawOc: "test-oc", now: NOW });
    const laws = calls.filter((call) => call.url.startsWith(`${LAW_SEARCH_URL}?`));
    assert.equal(laws.length, LAW_NAMES.length);
    assert.ok(laws.every((call) => call.referer === "https://dongseon.com/"));
    assert.deepEqual(
      calls.filter((call) => call.url === MOLIT_RSS_URL).map((call) => call.referer),
      [null]
    );
  });

  const lawPage = (name: string, from: number, count: number, total: number) =>
    Response.json({
      LawSearch: {
        totalCnt: String(total),
        law: Array.from({ length: count }, (_, i) => ({
          ...lawBody(name).LawSearch.law,
          법령일련번호: String(from + i),
          소관부처명: "국토교통부",
        })),
      },
    });

  /** 공인중개사법만 page 별 응답, 나머지는 0건 */
  const pagedFetch = (respond: (page: number) => Response) =>
    (async (input: string | URL | Request) => {
      const url = String(input);
      if (url === MOLIT_RSS_URL) return new Response(rss(rssItem("주택 임대차 안내", "1")));
      if (url.startsWith(LAW_SERVICE_URL)) return reasonResponse();
      const params = new URL(url).searchParams;
      return params.get("query") === "공인중개사법"
        ? respond(Number(params.get("page")))
        : Response.json({ LawSearch: { totalCnt: "0" } });
    }) as typeof fetch;

  it("같은 법령명의 모든 페이지를 건수 제한 없이 저장한다", async () => {
    const store = memoryStore();
    const fetcher = pagedFetch((page) =>
      lawPage("공인중개사법", page * 1000, page < 3 ? 100 : 11, 211)
    );
    const result = await runHomeUpdatesIngest({ fetcher, store, lawOc: "test-oc", now: NOW });
    assert.deepEqual(result.legal, { status: "ok", inserted: 211, failed: 0 });
    const payload = [...store.rows.values()].find((row) => row.category === "legal")!.payload;
    assert.equal(payload.category === "legal" && payload.agency, "국토교통부");
    assert.equal(payload.category === "legal" && payload.topic, "공인중개사법");
  });

  it("중간 페이지가 실패하면 저장하지 않고, 다음 실행에서 시행일까지 모두 읽는다", async () => {
    const store = memoryStore();
    const broken = pagedFetch((page) =>
      page === 1 ? lawPage("공인중개사법", 1000, 100, 111) : new Response("x", { status: 500 })
    );
    const first = await runHomeUpdatesIngest({ fetcher: broken, store, lawOc: "test-oc", now: NOW });
    assert.deepEqual(first.legal, { status: "partial", inserted: 0, failed: 1, reasons: { server: 1 } });
    assert.equal(store.success.has("law-eflaw"), false);

    const good = pagedFetch((page) =>
      lawPage("공인중개사법", page * 1000, page === 1 ? 100 : 11, 111)
    );
    const second = await runHomeUpdatesIngest({ fetcher: good, store, lawOc: "test-oc", now: NOW });
    assert.deepEqual(second.legal, { status: "ok", inserted: 111, failed: 0 });
    assert.equal(store.success.has("law-eflaw"), true);
  });

  it("두 페이지에 나뉜 시행일은 검색이 끝난 뒤 함께 저장한다", async () => {
    const store = memoryStore();
    const row = (date: string) => ({ ...lawBody("공인중개사법").LawSearch.law, 시행일자: date });
    const page = (date: string) => Response.json({ LawSearch: { totalCnt: "2", law: [row(date)] } });
    const broken = pagedFetch((n) => (n === 1 ? page("20261201") : new Response("x", { status: 500 })));
    await runHomeUpdatesIngest({ fetcher: broken, store, lawOc: "test-oc", now: NOW });
    assert.ok(![...store.rows.values()].some((entry) => entry.category === "legal"));
    const good = pagedFetch((n) => page(n === 1 ? "20261201" : "20270601"));
    await runHomeUpdatesIngest({ fetcher: good, store, lawOc: "test-oc", now: NOW });
    const saved = [...store.rows.values()].filter((entry) => entry.category === "legal");
    assert.equal(saved.length, 1);
    assert.match((saved[0].payload as { appliesFrom?: string }).appliesFrom!, /2026\.12\.01, 2027\.06\.01/);
  });

  it("같은 페이지가 반복되거나 시간이 다 되면 성공으로 기록하지 않는다", async () => {
    const store = memoryStore();
    const repeated = pagedFetch(() => lawPage("공인중개사법", 1000, 100, 300));
    const result = await runHomeUpdatesIngest({ fetcher: repeated, store, lawOc: "test-oc", now: NOW });
    assert.equal(result.legal.status, "partial");

    const late = await runHomeUpdatesIngest({
      fetcher: repeated,
      store,
      lawOc: "test-oc",
      now: NOW,
      lawBudgetMs: 0,
    });
    assert.deepEqual(late.legal, { status: "failed", inserted: 0, failed: LAW_NAMES.length, reasons: { deadline: LAW_NAMES.length } });
    assert.equal(store.success.has("law-eflaw"), false);
  });

  it("후보는 달력 기준 2년 안의 공포분이며 윤일은 말일로 맞춘다", () => {
    assert.equal(lawSince(TODAY), "2024-12-14");
    assert.equal(lawSince("2028-02-29"), "2026-02-28");
    const at = (date: string) => ({
      LawSearch: {
        totalCnt: "1",
        law: { ...lawBody("지방세법").LawSearch.law, 시행일자: "20260101", 공포일자: date },
      },
    });
    assert.equal(parseLawSearch(at("20241214"), "지방세법", TODAY).length, 1);
    assert.equal(parseLawSearch(at("20241213"), "지방세법", TODAY).length, 0);
  });

  it("법제처 인증값이 없으면 뉴스만 수집하고, 피드 실패는 상태로만 알린다", async () => {
    const { fetcher, urls } = mockFetch("<html></html>", () => new Response());
    const result = await runHomeUpdatesIngest({ fetcher, store: memoryStore(), now: NOW });
    assert.equal(result.news.status, "failed");
    assert.equal(result.legal.status, "skipped");
    assert.deepEqual(result.legal.reasons, { "not-configured": 1 });
    assert.deepEqual(urls, [MOLIT_RSS_URL]);
  });

  it("RSS가 같은 주소로 재요청하면 해당 세션 쿠키로 한 번만 다시 호출한다", async () => {
    const calls: Array<{ url: string; cookie: string | null }> = [];
    const fetcher = (async (input, options) => {
      const cookie = new Headers(options?.headers).get("Cookie");
      calls.push({ url: String(input), cookie });
      return cookie
        ? new Response(rss(rssItem("주택 임대차 안내", "1")))
        : new Response(null, {
            status: 307,
            headers: {
              Location: MOLIT_RSS_URL,
              "Set-Cookie": "TMOSHCooKie=mock; Secure; Path=/",
            },
          });
    }) as typeof fetch;
    const result = await runHomeUpdatesIngest({ fetcher, store: memoryStore(), now: NOW });
    assert.deepEqual(result.news, { status: "ok", inserted: 1 });
    assert.deepEqual(calls, [
      { url: MOLIT_RSS_URL, cookie: null },
      { url: MOLIT_RSS_URL, cookie: "TMOSHCooKie=mock" },
    ]);
  });
});

describe("등록임대 및 확정 공포 후보", () => {
  it("등록임대법 및 하위법령을 조회한다", () => {
    for (const suffix of ["", " 시행령", " 시행규칙"]) {
      assert.ok(LAW_NAMES.includes("민간임대주택에 관한 특별법" + suffix));
    }
    assert.ok(LAW_NAMES.includes("농지법 시행규칙"));
    assert.ok(LAW_NAMES.includes("상속세 및 증여세법 시행령"));
    assert.equal(LAW_NAMES.length, 46);
    const name = "민간임대주택에 관한 특별법";
    const body = lawBody(name);
    const law = {...body.LawSearch.law, 시행일자: "20270309"};
    const versions = parseLawSearch({LawSearch: {totalCnt: "2", law: [law, law]}}, name, TODAY);
    assert.equal(versions.length, 1);
    const [row] = lawRows(versions[0], "가. 임대보증금 보증 가입 요건 개선", TODAY);
    assert.equal((row.payload as {topic?: string}).topic, "등록임대주택");
    for (const invalid of [{공포일자: ""}, {공포일자: "20261215"}, {법령구분명: "입법예고"}, {시행일자: "20370101"}]) {
      assert.deepEqual(parseLawSearch({LawSearch: {totalCnt: "1", law: {...law, ...invalid}}}, name, TODAY), []);
    }
  });
});

describe("법령 증분 수집 및 개별 체크포인트", () => {
  it("첫 회 전수, 당일 실패분 우선, 다음 날 공포일 증분, 주간 전체 대조", async () => {
    const store = memoryStore();
    store.readSuccess = async () => Object.fromEntries(store.success);
    const name = LAW_NAMES[0];
    const failed = mockFetch(rss(), law => law === name ? new Response("error", {status: 503}) : Response.json({LawSearch: {totalCnt: "0"}}));
    const first = await runHomeUpdatesIngest({fetcher: failed.fetcher, store, lawOc: "test", now: NOW});
    assert.equal(first.legal.status, "partial");
    const good = mockFetch(rss(), law => Response.json(lawBody(law)));
    await runHomeUpdatesIngest({fetcher: good.fetcher, store, lawOc: "test", now: NOW});
    assert.equal(good.urls.filter(url => url.startsWith(LAW_SEARCH_URL)).length, 1);
    assert.equal(store.success.has("law-eflaw"), true);
    const tomorrow = mockFetch(rss(), () => Response.json({LawSearch: {totalCnt: "0"}}));
    await runHomeUpdatesIngest({fetcher: tomorrow.fetcher, store, lawOc: "test", now: new Date(NOW.getTime()+86_400_000)});
    assert.equal(tomorrow.urls.filter(url=>url.includes("target=eflaw")).length, LAW_NAMES.length);
    assert.ok(tomorrow.urls.filter(url=>url.includes("target=eflaw")).every(url=>new URL(url).searchParams.has("ancYd")));
    const week = mockFetch(rss(), () => Response.json({LawSearch: {totalCnt: "0"}}));
    await runHomeUpdatesIngest({fetcher: week.fetcher, store, lawOc: "test", now: new Date(NOW.getTime()+7*86_400_000)});
    assert.ok(week.urls.filter(url=>url.includes("target=eflaw")).every(url=>!new URL(url).searchParams.has("ancYd")));
  });
});

describe("법령 수집 실패 원인 코드", () => {
  const SECRET = "secret-oc-value";
  const run = async (law: (url: string) => Response | Promise<Response>, store = memoryStore()) => {
    const fetcher = (async (input) =>
      String(input) === MOLIT_RSS_URL ? new Response(rss()) : law(String(input))) as typeof fetch;
    return (await runHomeUpdatesIngest({ fetcher, store, lawOc: SECRET, now: NOW })).legal;
  };

  it("HTTP·통신·시간초과·형식·크기를 구분하고 비밀값·주소를 남기지 않는다", async () => {
    const thrown = (error: Error) => () => Promise.reject(error);
    const cases: Array<[string, () => Response | Promise<Response>]> = [
      ["auth", () => new Response("", { status: 401 })],
      ["auth", () => new Response("", { status: 403 })],
      ["rate-limit", () => new Response("", { status: 429 })],
      ["server", () => new Response("", { status: 503 })],
      ["http", () => new Response("", { status: 404 })],
      ["network", thrown(new TypeError(`fetch failed ${SECRET}`))],
      ["timeout", thrown(new DOMException("timeout", "TimeoutError"))],
      ["format", () => new Response("<html>")],
      ["format", () => Response.json({ result: SECRET })],
      ["size", () => new Response("x".repeat(2_000_001))],
      ["unknown", thrown(new Error(SECRET))],
    ];
    for (const [code, law] of cases) {
      const legal = await run(law);
      assert.deepEqual(legal.reasons, { [code]: LAW_NAMES.length }, code);
      assert.equal(legal.status, "failed", code);
      assert.ok(!/secret-oc-value|law\.go\.kr|DRF/.test(JSON.stringify(legal)), code);
    }
  });

  it("후보 저장·진척 기록 실패를 따로 세고, 저장에 실패하면 진척을 남기지 않는다", async () => {
    const ok = () => Response.json({ LawSearch: { totalCnt: "0" } });
    const one = (url: string) =>
      url.startsWith(LAW_SERVICE_URL) ? reasonResponse() : Response.json(lawBody("공인중개사법"));
    const broken = memoryStore();
    broken.insertNew = async () => { throw new Error("feed-write"); };
    broken.readSuccess = async () => ({});
    const failed = await run(one, broken);
    assert.equal(failed.status, "failed");
    assert.equal(failed.reasons?.store, 1);
    assert.equal([...broken.success.keys()].some((key) => key.startsWith("law-")), false);

    const noCheckpoint = memoryStore();
    noCheckpoint.readSuccess = async () => ({});
    noCheckpoint.recordLawCheckpoints = async () => { throw new Error("checkpoint-write"); };
    const legal = await run(ok, noCheckpoint);
    assert.equal(legal.status, "ok");
    assert.deepEqual(legal.reasons, { checkpoint: 1 });
  });
});
