import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  effectiveDateLabel,
  excludeHidden,
  filterByAgency,
  findUpdate,
  formatKstDateTime,
  getHomeNews,
  getLegal,
  getLegalAgencies,
  getNewLegal,
  getNews,
  HOME_UPDATES,
  REVIEWED_LAW_IDS,
  publicLegal,
  isFileDownloadUrl,
  isRecentlyEffective,
  isSimilarTitle,
  isTodayNews,
  isUpdateCategory,
  kstDate,
  legalStatus,
  legalDisplayStatus,
  legalBadges,
  mergeHomeUpdates,
  newsAge,
  paginateNews,
  parseHomeUpdate,
  readHomeUpdateTab,
  rememberHomeUpdateTab,
  selectHomePreview,
  selectHomeLegal,
  newLegalLabel,
  LEGAL_PAGE_SIZE,
  afterLegalCursor,
  legalCursor,
  parseLegalCursor,
  relatedOfficialNews,
  retainCurrentUpdates,
  shiftDate,
  updatesFromRows,
  type LegalUpdate,
  type NewsUpdate,
} from "./homeUpdates";

const news = (slug: string, publishedAt: string): NewsUpdate => ({
  category: "news",
  slug,
  title: slug,
  summary: "요약",
  publishedAt,
  source: "테스트",
  sourceUrl: "https://example.com",
  checkedAt: "2030-01-01",
});

const legal = (slug: string, effectiveAt: string): LegalUpdate => ({
  ...news(slug, "2024-01-01"),
  category: "legal",
  lawName: "법령",
  lawNumber: "번호",
  lawId: "1",
  article: "제1조",
  appliesTo: "대상",
  changes: "변경",
  preparation: "준비",
  effectiveAt,
});

describe("홈 뉴스·시행 법령", () => {
  it("허용 카테고리와 상세 조회만 통과한다", () => {
    assert.equal(isUpdateCategory("news"), true);
    assert.equal(isUpdateCategory("legal"), true);
    assert.equal(isUpdateCategory("shortcuts"), false);
    for (const item of HOME_UPDATES) {
      assert.equal(findUpdate(item.category, item.slug), item);
      const other = item.category === "news" ? "legal" : "news";
      assert.equal(findUpdate(other, item.slug), undefined);
    }
    assert.equal(findUpdate("news", "none"), undefined);
  });

  it("게시 항목은 검증된 원문 링크만 사용한다", () => {
    // 자동 선별 초기분은 아래 별도 테스트에서 확인한다
    assert.deepEqual(HOME_UPDATES.filter((item) => !("selection" in item)).map((item) => item.sourceUrl).sort(), [
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=271477&efYd=20250604",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=291499&efYd=20270428",
      "https://www.law.go.kr/lsInfoP.do?lsiSeq=291515&efYd=20270428",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=268183&efYd=20250604",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=279651&efYd=20260512",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=285771&efYd=20260512",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=280211&efYd=20260210",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=266847&efYd=20250131",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=282551&efYd=20260101",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=290815&efYd=20261001",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=286987&efYd=20261217",
      "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=285631&efYd=20260423",
      "https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092711&kw=000004&src=text",
      "https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092725&kw=000004&src=text",
      "https://www.law.go.kr/lsInfoP.do?lsiSeq=288753&efYd=20260828",
      "https://mobile.newsis.com/view_amp.html?ar_id=NISX20261209_0003902003",
      "https://www.youtube.com/watch?v=8QYAQ_rN1W4",
      "https://www.yna.co.kr/view/AKR20261214021600003",
    ].sort());
    assert.equal(new Set(HOME_UPDATES.map((item) => item.slug)).size, HOME_UPDATES.length);
  });

  it("뉴스는 최근 발행순이고 비어 있으면 빈 목록이다", () => {
    const items = [news("old", "2026-01-01"), news("new", "2026-02-01")];
    assert.deepEqual(getNews(items).map((i) => i.slug), ["new", "old"]);
    assert.deepEqual(getNews([]), []);
    assert.deepEqual(getLegal("2026-01-01", "전체", []), []);
  });

  it("법령은 가까운 시행 예정, 최근 시행순으로 구분한다", () => {
    const items = [
      legal("past-old", "2026-01-01"),
      legal("future-far", "2026-12-01"),
      legal("past-new", "2026-05-01"),
      legal("future-near", "2026-07-01"),
    ];
    const slugs = (filter?: "전체" | "시행 예정" | "시행 중") =>
      getLegal("2026-06-01", filter, items).map((i) => i.slug);
    assert.deepEqual(slugs(), ["future-near", "future-far", "past-new", "past-old"]);
    assert.deepEqual(slugs("시행 예정"), ["future-near", "future-far"]);
    assert.deepEqual(slugs("시행 중"), ["past-new", "past-old"]);
  });

  it("기관 필터는 상태와 함께 적용하고 기관 없는 자료는 전체에만 나온다", () => {
    const items = [
      { ...legal("molit", "2026-01-01"), agency: "국토교통부" },
      { ...legal("both", "2026-02-01"), agency: "행정안전부, 국토교통부" },
      { ...legal("future", "2026-07-01"), agency: "법무부" },
      legal("unknown", "2026-03-01"),
    ];
    const slugs = (status: "시행 중" | "시행 예정", agency: string) =>
      filterByAgency(getLegal("2026-06-01", status, items), agency).map((i) => i.slug);
    assert.deepEqual(getLegalAgencies(items), ["국토교통부", "법무부", "행정안전부"]);
    assert.deepEqual(slugs("시행 중", ""), ["unknown", "both", "molit"]);
    assert.deepEqual(slugs("시행 중", "국토교통부"), ["both", "molit"]);
    assert.deepEqual(slugs("시행 예정", "국토교통부"), []);
    assert.deepEqual(slugs("시행 예정", "법무부"), ["future"]);
  });

  it("주제·기관·적용 기준은 선택 필드이며 형식이 다르면 값만 버린다", () => {
    const base = legal("a", "2026-01-01");
    const filled = { ...base, topic: "거래신고", agency: "국토교통부", appliesFrom: "계약분부터" };
    assert.deepEqual(parseHomeUpdate(filled), filled);
    assert.deepEqual(parseHomeUpdate({ ...base, topic: "기타", agency: " ", appliesFrom: 1 }), base);
  });

  const FORM = "https://www.law.go.kr/LSW/flDownload.do?flSeq=168170455";
  const BODY = "https://www.law.go.kr/lsInfoP.do?lsiSeq=288753&efYd=20260828";

  it("법령 원문은 본문 페이지이고 서식 PDF 는 따로 둔다", () => {
    for (const item of HOME_UPDATES) {
      if (item.category === "legal") assert.equal(isFileDownloadUrl(item.sourceUrl), false);
    }
    const withForm = HOME_UPDATES.filter((item) => item.category === "legal" && item.formUrl);
    assert.equal(withForm.length, 1);
    const [item] = withForm as LegalUpdate[];
    assert.equal(item.sourceUrl, BODY);
    assert.equal(item.formUrl, FORM);
  });

  it("서식 주소가 없거나 잘못되면 값만 버리고 본문은 남긴다", () => {
    const base = { ...legal("a", "2026-01-01"), sourceUrl: BODY };
    assert.deepEqual(parseHomeUpdate(base), base);
    assert.deepEqual(parseHomeUpdate({ ...base, formUrl: FORM }), { ...base, formUrl: FORM });
    for (const formUrl of [
      1,
      "",
      "없음",
      "javascript:alert(1)",
      FORM.replace("https:", "http:"),
      FORM.replace("www.law.go.kr", "example.com"),
      FORM.replace("www.law.go.kr", "law.go.kr.example.com"),
      FORM.replace("www.law.go.kr", "user@www.law.go.kr"),
      FORM.replace("www.law.go.kr", "www.law.go.kr:8443"),
      `${FORM}&next=a`,
      "https://www.law.go.kr/LSW/flDownload.do?flSeq=abc",
      BODY,
    ]) {
      assert.deepEqual(parseHomeUpdate({ ...base, formUrl }), base, String(formUrl));
    }
  });

  it("서식 PDF 를 원문으로 공개했던 자료는 본문과 서식으로 바로잡는다", () => {
    const old = { ...legal("old", "2026-08-28"), lawId: "288753", sourceUrl: FORM };
    const fixed = { ...old, sourceUrl: BODY, formUrl: FORM };
    assert.deepEqual(parseHomeUpdate(old), fixed);
    assert.deepEqual(parseHomeUpdate({ ...old, formUrl: "없음" }), fixed);
    const row = { slug: "old", category: "legal", approved: true, payload: old };
    assert.deepEqual(updatesFromRows([row]), [fixed]);
    // 다른 법령의 파일 주소는 본문을 추정하지 않는다
    const other = { ...old, lawId: "1" };
    assert.deepEqual(parseHomeUpdate(other), other);
    assert.equal(isFileDownloadUrl(other.sourceUrl), true);
    assert.equal(isFileDownloadUrl(BODY), false);
    // 뉴스는 그대로 둔다
    const article = { ...news("n", "2026-12-14"), sourceUrl: FORM };
    assert.deepEqual(parseHomeUpdate(article), article);
  });

  it("같은 시행일 법령이 11건 이상이어도 모두 남는다", () => {
    const items = Array.from({ length: 23 }, (_, i) => ({
      ...legal(`law-${i}`, "2026-01-01"),
      lawId: String(i),
    }));
    assert.equal(getLegal("2026-06-01", "시행 중", mergeHomeUpdates([], items)).length, 23);
  });

  it("시행일은 KST 자정에 바뀐다", () => {
    const item = legal("rule", "2026-08-28");
    const before = kstDate(new Date("2026-08-27T14:59:59.999Z"));
    const after = kstDate(new Date("2026-08-27T15:00:00.000Z"));
    assert.equal(before, "2026-08-27");
    assert.equal(after, "2026-08-28");
    assert.equal(legalStatus(item, before), "시행 예정");
    assert.equal(legalStatus(item, after), "시행 중");
    assert.equal(effectiveDateLabel(item, before), "2026.08.28 시행 예정");
    assert.equal(effectiveDateLabel(item, after), "2026.08.28 시행");
  });

  it("오늘 뉴스는 발행일만 보고 KST 자정 이후 사라진다", () => {
    const item = { ...news("today", "2026-12-14"), checkedAt: "2026-12-15" };
    assert.equal(isTodayNews(item, kstDate(new Date("2026-12-13T14:59:59Z"))), false);
    assert.equal(isTodayNews(item, kstDate(new Date("2026-12-13T15:00:00Z"))), true);
    assert.equal(isTodayNews(item, kstDate(new Date("2026-12-14T15:00:00Z"))), false);
    assert.equal(isTodayNews(legal("rule", "2026-12-14"), "2026-01-01"), false);
  });

  it("저장소의 초기 항목은 모두 공개 형식 검사를 통과한다", () => {
    for (const item of HOME_UPDATES) {
      assert.deepEqual(parseHomeUpdate(item), item);
      assert.equal(item.addedAt, undefined);
    }
  });

  it("뉴스 목록은 발행일별 10건까지, 병합은 상세 링크를 위해 모두 남긴다", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      ...news(`n${i}`, "2026-12-14"),
      title: `소식 ${i}`,
      sourceUrl: `https://example.com/${i}`,
    }));
    assert.equal(getNews(many).length, 10);
    const merged = mergeHomeUpdates(many.slice(0, 2), many);
    assert.equal(merged.length, 14);
    assert.equal(getNews(merged).length, 10);
    assert.deepEqual(merged.slice(0, 2), many.slice(0, 2));
  });

  const article = (slug: string, publishedAt: string, extra: Partial<NewsUpdate> = {}) => ({
    ...news(slug, publishedAt),
    title: `${slug} 소식`,
    source: slug,
    sourceUrl: `https://example.com/${slug}`,
    ...extra,
  });
  const slugs = (items: readonly { slug: string }[]) => items.map((item) => item.slug);

  it("오늘·어제는 KST 날짜로 구분한다", () => {
    const item = article("a", "2026-12-14");
    assert.equal(newsAge(item, "2026-12-14"), "today");
    assert.equal(newsAge(item, "2026-12-15"), "yesterday");
    assert.equal(newsAge(item, "2026-12-16"), "older");
    assert.equal(newsAge(item, ""), null);
    assert.equal(newsAge(article("b", "2026-12-31"), "2027-01-01"), "yesterday");
  });

  it("한국 시간 발행일 14일을 보관하고 법령은 보관 기간을 적용하지 않는다", () => {
    const recent = article("recent", "2026-12-01");
    const expired = article("expired", "2026-11-30");
    const oldLaw = legal("old-law", "2025-01-01");
    assert.deepEqual(retainCurrentUpdates([recent, expired, oldLaw], "2026-12-14"), [recent, oldLaw]);
    assert.deepEqual(getHomeNews([recent, expired], "2026-12-14"), [recent]);
  });

  it("시행일 기준 최근 3개월에 오늘이 포함되고 예정 법령은 제외된다", () => {
    const today = "2026-12-14";
    for (const effectiveAt of ["2026-12-14", "2026-09-14"]) {
      assert.equal(isRecentlyEffective(legal("recent", effectiveAt), today), true);
    }
    for (const effectiveAt of ["2026-09-13", "2026-12-15"]) {
      assert.equal(isRecentlyEffective(legal("other", effectiveAt), today), false);
    }
    // 2월에는 31일이 없으므로 말일부터 센다
    assert.equal(isRecentlyEffective(legal("end", "2026-02-28"), "2026-05-31"), true);
    assert.equal(isRecentlyEffective(legal("end", "2026-02-27"), "2026-05-31"), false);
  });

  it("홈은 최대 5건, 같은 출처는 3건까지이며 모자라면 실제 건수다", () => {
    const same = [1, 2, 3, 4].map((i) => article(`s${i}`, "2026-12-14", { source: "한곳" }));
    assert.equal(getHomeNews(same, "2026-12-14").length, 3);
    const others = [1, 2, 3].map((i) => article(`o${i}`, "2026-12-13"));
    assert.equal(getHomeNews([...same, ...others], "2026-12-14").length, 5);
    assert.deepEqual(getHomeNews([], "2026-12-14"), []);
    const initial = getHomeNews(HOME_UPDATES, "2026-12-14");
    assert.equal(initial.length, 5);
    assert.ok(initial.every((item) => item.publishedAt >= "2026-12-08"));
  });

  it("홈은 최신 발행일을 우선하고 같은 날 공식 정책 발표를 앞세운다", () => {
    const today = "2026-12-14";
    const items = [
      article("old", "2026-12-07", { title: "공인중개사 전세사기 임대차" }),
      article("plain", "2026-12-14"),
      article("same-day", "2026-12-12"),
      article("policy", "2026-12-12", {
        title: "주택 공급 대책",
        sourceUrl: "https://www.molit.go.kr/policy",
      }),
      article("expired", "2026-12-11", { title: "주택 공급 방안" }),
    ];
    assert.deepEqual(slugs(getHomeNews(items, today)), ["plain", "policy", "same-day", "expired", "old"]);
  });

  it("3일 안의 유사 제목은 대표 1건으로 묶고 복수 출처를 앞세운다", () => {
    const issue = (slug: string, date: string) =>
      article(slug, date, { title: "전세 보증 가입 기준 변경" });
    const items = [
      article("solo", "2026-12-14"),
      issue("first", "2026-12-14"),
      issue("second", "2026-12-12"),
      issue("later", "2026-12-09"),
    ];
    assert.deepEqual(slugs(getNews(items)), ["solo", "first", "later"]);
    assert.equal(getHomeNews(items, "2026-12-14")[0].slug, "first");
  });

  it("같은 이슈의 공식 자료만 상세에 연결한다", () => {
    const title = "전세 보증 가입 기준 변경";
    const press = article("press", "2026-12-14", { title });
    const official = article("official", "2026-12-13", {
      title,
      sourceUrl: "https://www.molit.go.kr/a",
    });
    const items = [press, official, article("other-press", "2026-12-14", { title })];
    assert.deepEqual(slugs(relatedOfficialNews(press, mergeHomeUpdates([], items))), ["official"]);
  });

  it("더보기는 발행일 7개씩이며 다음 화면에서 빠지는 날이 없다", () => {
    const items = Array.from({ length: 10 }, (_, i) =>
      article(`d${i}`, shiftDate("2026-12-14", -i))
    );
    const first = paginateNews(items);
    assert.equal(first.items.length, 7);
    assert.equal(first.nextBefore, "2026-12-08");
    const second = paginateNews(items, first.nextBefore!);
    assert.deepEqual(slugs(second.items), ["d7", "d8", "d9"]);
    assert.equal(second.nextBefore, null);
    const duplicate = article("duplicate", "2026-12-07", { title: items[6].title });
    assert.deepEqual(slugs(paginateNews([...items, duplicate], "2026-12-08").items), ["d7", "d8", "d9"]);
  });

  it("숨긴 원문은 slug 가 달라져도 나오지 않는다", () => {
    const manual = HOME_UPDATES[0];
    const recollected = { ...manual, slug: "molit-again", sourceUrl: `${manual.sourceUrl}?utm_source=a` };
    for (const key of [manual.slug, manual.sourceUrl]) {
      assert.deepEqual(excludeHidden([manual, recollected], [key]), []);
    }
    const law = legal("law-a", "2026-01-01");
    assert.deepEqual(excludeHidden([law, legal("law-b", "2026-02-01")], ["law-a"]).length, 1);
  });

  it("한미일보와 하위 도메인은 공개 형식 검사에서 거른다", () => {
    for (const sourceUrl of ["https://hanmiilbo.kr/a", "https://m.hanmiilbo.kr/a"]) {
      assert.equal(parseHomeUpdate(article("x", "2026-12-14", { sourceUrl })), null);
    }
    assert.equal(parseHomeUpdate(article("x", "2026-12-14", { source: "한미일보" })), null);
    assert.notEqual(
      parseHomeUpdate(article("x", "2026-12-14", { sourceUrl: "https://nothanmiilbo.kr/a" })),
      null
    );
  });

  it("마지막 성공 시각은 한국 시간으로 표시한다", () => {
    assert.equal(formatKstDateTime("2026-12-13T20:30:00+00:00"), "2026.12.14 05:30");
    assert.equal(formatKstDateTime("없음"), "");
  });

  it("같은 원문·유사 제목·같은 법령 버전은 한 번만 남긴다", () => {
    const base = { ...news("a", "2026-12-14"), title: "전세사기 예방 대책 발표" };
    const sameUrl = { ...news("b", "2026-12-13"), title: "다른 제목" };
    const sameTitle = {
      ...news("c", "2026-12-14"),
      title: "전세사기 예방대책 발표!",
      sourceUrl: "https://example.com/c",
    };
    assert.deepEqual(mergeHomeUpdates([base], [sameUrl, sameTitle]), [base]);
    assert.equal(isSimilarTitle("2026년 10월 주택 통계", "2026년 11월 주택 통계"), false);
    const law = legal("law-a", "2026-08-28");
    assert.deepEqual(mergeHomeUpdates([law], [legal("law-b", "2026-08-28")]), [law]);
  });

  it("승인 전 행과 검토 내용이 빈 법령은 공개하지 않는다", () => {
    const row = (approved: boolean, payload: object) => ({
      slug: "law-1",
      category: "legal",
      approved,
      added_on: "2026-12-14",
      payload,
    });
    const filled = { ...legal("law-1", "2026-12-20"), internalNote: "비공개" };
    assert.deepEqual(updatesFromRows([row(false, filled)]), []);
    assert.deepEqual(updatesFromRows([row(true, { ...filled, changes: "" })]), []);
    assert.deepEqual(updatesFromRows([row(true, { ...filled, sourceUrl: "javascript:1" })]), []);
    const [item] = updatesFromRows([row(true, filled)]);
    assert.equal(item.addedAt, "2026-12-14");
    assert.equal("internalNote" in item, false);
  });

  it("신규 안내는 오늘 처음 공개했거나 오늘 시행하는 법령만", () => {
    const items = [
      { ...legal("added", "2026-01-01"), addedAt: "2026-12-14" },
      legal("effective", "2026-12-14"),
      { ...legal("old", "2026-02-01"), addedAt: "2026-12-13" },
    ];
    assert.deepEqual(
      getNewLegal("2026-12-14", items).map((i) => i.slug),
      ["effective", "added"]
    );
    assert.deepEqual(getNewLegal("", items), []);
    assert.deepEqual(getNewLegal("2026-12-15", items), []);
    assert.deepEqual(getNewLegal("2026-12-14"), []);
  });
});

describe("법령 아침 안내와 이력", () => {
  it("시행일, 최초 공개일, 확인일을 혼동하지 않는다", () => {
    const today = "2026-12-14";
    const current = legal("today", today);
    assert.deepEqual(legalBadges(current, today), ["오늘 시행"]);
    assert.deepEqual(legalBadges({...current, addedAt: today}, today), ["오늘 시행", "새로 추가"]);
    assert.deepEqual(legalBadges({...current, effectiveAt: "2027-01-01", addedAt: today}, today), ["새로 추가"]);
    assert.deepEqual(legalBadges({...current, effectiveAt: "2026-01-01", checkedAt: today}, today), []);
  });
  it("기간 종료 및 후속 갱신을 이력으로 보존하고 현재 적용으로 표시하지 않는다", () => {
    const item = {...legal("history", "2026-01-01"), endsAt: "2026-12-14", historyNote: "종료", successorUrl: "https://www.law.go.kr/"};
    assert.equal(legalDisplayStatus(item, "2026-12-14"), "시행 중");
    assert.equal(legalDisplayStatus(item, "2026-12-15"), "기간 종료");
    assert.equal(getLegal("2027-01-01", "시행 중", [item]).length, 1);
    assert.equal(legalDisplayStatus({...item, supersededAt: "2026-11-01"}, "2026-11-01"), "시행 이력");
    assert.deepEqual(parseHomeUpdate(item), item);
    assert.equal(parseHomeUpdate({...item, endsAt: "2025-12-31"}), null);
  });
  it("중개 계약과 무관한 보관 자료는 공개 목록에 없고, 다시 수집하지 않는다", () => {
    for (const slug of ["foreigner-home-purchase-report-form", "jeonse-fraud-act-extension-2025", "farmland-temporary-use-2026",
      "listing-ad-standard-2025", "foreign-land-permit-extension-2026", "foreign-land-permit-original-2025",
      "law-290841-s29", "law-283625-s42", "law-279951-s38"]) {
      assert.ok(!HOME_UPDATES.some((item) => item.slug === slug), slug);
    }
    assert.ok(REVIEWED_LAW_IDS.has("283339") && REVIEWED_LAW_IDS.has("286901"));
  });
});

describe("자동 선별 공개 기준", () => {
  const seed = HOME_UPDATES.filter((item): item is LegalUpdate => item.category === "legal" && item.selection === "auto");
  const auto = seed[0];

  it("초기분은 인용·공식 링크가 있고 저장소 행과 같은 검증을 통과한다", () => {
    assert.ok(seed.length >= 20);
    for (const item of seed) {
      assert.deepEqual(parseHomeUpdate(item), item, item.slug);
      assert.match(item.sourceUrl, /^https:\/\/www\.law\.go\.kr\//);
    }
    assert.equal(parseHomeUpdate({ ...auto, quote: "" }), null);
    for (const sourceUrl of ["https://example.com/", "https://www.law.go.kr/", `https://www.law.go.kr/lsInfoP.do?lsiSeq=1&efYd=20260101`]) {
      assert.equal(parseHomeUpdate({ ...auto, sourceUrl }), null, sourceUrl);
    }
    // 수기형은 네 항목을 비워 둘 수 없다
    assert.equal(parseHomeUpdate({ ...auto, selection: undefined }), null);
  });

  it("최근 2년 공포분만, 같은 주제는 최신 공포 1건", () => {
    const make = (slug: string, publishedAt: string, effectiveAt: string): LegalUpdate =>
      ({ ...auto, slug, publishedAt, effectiveAt, topicKey: "t" });
    const items = [
      make("old", "2024-12-13", "2025-01-01"),
      make("first", "2025-01-01", "2025-02-01"),
      make("latest", "2026-01-01", "2026-02-01"),
      make("next", "2026-12-01", "2027-02-01"),
    ];
    assert.deepEqual(publicLegal("2026-12-14", items).map((item) => item.slug), ["next"]);
    // 고시·공고는 공포일 제한을 받지 않는다
    assert.equal(publicLegal("2026-12-14", [{ ...items[0], issueLabel: "공고" }]).length, 1);
  });

  it("같은 법령·시행일이라도 주제가 다르면 합치지 않는다", () => {
    const other = { ...auto, slug: "other-topic", topicKey: "다른 주제" };
    assert.equal(mergeHomeUpdates([auto], [other]).length, 2);
  });
});

describe("홈 소식 상세 복귀 기록", () => {
  it("뉴스·법령 탭은 현재 기록에 저장하고 Next와 다른 기능 기록을 보존한다", () => {
    const original = { __NA: true, regStepper: true, other: "keep" };
    const history = {
      state: original as unknown,
      replaceState(state: unknown) { this.state = state; },
    };
    assert.equal(readHomeUpdateTab(history.state), "shortcuts");
    rememberHomeUpdateTab(history, "news");
    assert.equal(readHomeUpdateTab(history.state), "news");
    assert.deepEqual(history.state, {...original, directionHomeUpdateTab: "news"});
    rememberHomeUpdateTab(history, "legal");
    assert.equal(readHomeUpdateTab(history.state), "legal");
    rememberHomeUpdateTab(history, "shortcuts");
    assert.equal(readHomeUpdateTab(history.state), "shortcuts");
    assert.equal(readHomeUpdateTab(null), "shortcuts");
    assert.equal(readHomeUpdateTab({directionHomeUpdateTab: "invalid"}), "shortcuts");
  });
  it("기록 저장 제한시에도 상세 이동을 차단하지 않는다", () => {
    assert.doesNotThrow(() => rememberHomeUpdateTab({state: null, replaceState() { throw new Error("blocked"); }}, "news"));
  });
});

describe("누적 법령 최적화", () => {
  it("미리보기는 전체 과거 법령을 전송하지 않고 새로 공개한 오래된 항목도 안내한다", () => {
    const today = "2026-12-14";
    const items = Array.from({length: 500}, (_, i) => ({...legal(`law-${i}`, "2026-01-01"), lawId: String(i)}));
    const notice = {...legal("old-notice", "2025-01-01"), lawId: "notice", addedAt: today};
    const preview = selectHomePreview([...items, notice], today);
    assert.equal(preview.length, 6);
    assert.equal(getNewLegal(today, preview)[0].slug, notice.slug);
    assert.equal(retainCurrentUpdates([...items, notice], "2030-01-01").length, 501);
  });
  it("날짜 경계가 같은 법령 53건도 커서로 전체 탐색, 중복 및 누락 없음", () => {
    const today = "2026-12-14";
    const items = Array.from({length: 53}, (_, i) => ({...legal(`law-${i}`, "2026-01-01"), lawId: String(i)}));
    const sorted = getLegal(today, "시행 중", items);
    const result: LegalUpdate[] = [];
    let cursor: ReturnType<typeof parseLegalCursor>;
    while (true) {
      const page = sorted.filter(item => afterLegalCursor(item, "시행 중", cursor)).slice(0, LEGAL_PAGE_SIZE);
      if (!page.length) break;
      result.push(...page);
      cursor = parseLegalCursor(legalCursor(page[page.length-1]));
    }
    assert.deepEqual(result, sorted);
    assert.equal(parseLegalCursor("2026-01-01|bad,slug"), undefined);
    assert.equal(mergeHomeUpdates(items, items).length, 53);
  });
});

describe("홈 법령 칸: 14일 안의 예정 2 + 최근 시행 3", () => {
  const template = HOME_UPDATES.find((item): item is LegalUpdate => item.category === "legal")!;
  const law = (slug: string, effectiveAt: string, addedAt?: string): LegalUpdate =>
    ({ ...template, slug, lawId: slug, effectiveAt, addedAt });
  const picked = (items: LegalUpdate[]) => selectHomeLegal("2026-12-14", items).map((item) => item.slug);
  const upcoming = ["2026-12-15", "2026-12-18", "2026-12-21", "2026-12-24", "2026-12-27", "2026-12-28"]
    .map((date, i) => law(`u${i}`, date));
  const past = ["2026-12-14", "2026-12-01", "2026-11-01", "2026-10-01", "2026-09-01", "2026-08-01"]
    .map((date, i) => law(`p${i}`, date));

  it("가까운 예정 2건과 오늘을 포함한 최근 시행 3건을 시행일 최신순으로", () => {
    assert.deepEqual(picked([...past, ...upcoming].reverse()), ["u1", "u0", "p0", "p1", "p2"]);
  });

  it("시행 예정은 14일 뒤까지만 올린다", () => {
    assert.deepEqual(picked([law("in", "2026-12-28"), law("out", "2026-12-29"), past[0]]), ["in", "p0"]);
  });

  it("한쪽이 모자라면 반대편으로 채우고, 모두 모자라면 있는 만큼", () => {
    assert.deepEqual(picked([upcoming[0], ...past]), ["u0", "p0", "p1", "p2", "p3"]);
    assert.deepEqual(picked([...upcoming, past[0]]), ["u3", "u2", "u1", "u0", "p0"]);
    assert.deepEqual(picked(upcoming), ["u4", "u3", "u2", "u1", "u0"]);
    assert.deepEqual(picked(past), ["p0", "p1", "p2", "p3", "p4"]);
    assert.deepEqual(picked([upcoming[0], past[0]]), ["u0", "p0"]);
  });

  it("홈 안내 윗줄은 남은 날수·오늘 시행·오늘 등록", () => {
    const label = (date: string) => newLegalLabel(law("x", date), "2026-12-14");
    assert.deepEqual(["2026-12-15", "2026-12-14", "2025-02-28"].map(label), ["시행 예정 D-1", "오늘부터 시행하는 법령", "오늘 새로 등록한 시행 법령"]);
  });

  it("홈 안내 대상은 시행 하루 전과 당일, 오늘 등록분", () => {
    const items = [law("d2", "2026-12-16"), law("d1", "2026-12-15"), law("d0", "2026-12-14"), law("old", "2026-12-13"), law("new", "2026-01-01", "2026-12-14")];
    assert.deepEqual(getNewLegal("2026-12-14", items).map((item) => item.slug), ["d1", "d0", "new"]);
  });

  it("홈 법령 5칸이 차면 내일 시행, 오늘 시행, 오늘 등록한 과거 법령 순으로 한 건만 안내한다", () => {
    const today = "2026-12-14";
    const d1 = law("d1", "2026-12-15");
    const d0 = law("d0", "2026-12-14");
    const added = law("added", "2026-01-01", today);
    // 오늘 등록한 과거 법령은 기본 5칸 밖에 있어 별도 안내로만 들어갈 수 있다.
    const previewFor = (priority: LegalUpdate[]) => {
      const preview = selectHomePreview([added, ...past.slice(1), ...priority], today);
      const slugs = preview.map(item => item.slug);
      assert.equal(new Set(slugs).size, preview.length);
      const first = getNewLegal(today, preview)[0]?.slug;
      return { first, includesAdded: slugs.includes(added.slug), count: preview.length };
    };
    assert.deepEqual(previewFor([d0, d1]), { first: "d1", includesAdded: false, count: 5 });
    assert.deepEqual(previewFor([d0]), { first: "d0", includesAdded: false, count: 5 });
    assert.deepEqual(previewFor([]), { first: "added", includesAdded: true, count: 6 });
  });

  it("같은 날짜는 slug 순", () => {
    assert.deepEqual(picked([law("b", "2026-12-20"), law("a", "2026-12-20")]), ["a", "b"]);
  });

  it("오늘 안내는 칸 밖에서 한 건만 따로 싣는다", () => {
    const fresh = law("z-new", "2027-09-01", "2026-12-14");
    const items = [...upcoming.slice(1), ...past.slice(1), fresh];
    const preview = selectHomePreview(items, "2026-12-14").filter((item) => item.category === "legal");
    assert.equal(preview.length, 6);
    assert.ok(preview.some((item) => item.slug === "z-new"));
    assert.ok(!picked(preview as LegalUpdate[]).includes("z-new"));
  });
});
