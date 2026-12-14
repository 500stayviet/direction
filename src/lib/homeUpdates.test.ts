import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  effectiveDateLabel,
  findUpdate,
  getLegal,
  getNewLegal,
  getNews,
  HOME_UPDATES,
  isSimilarTitle,
  isTodayNews,
  isUpdateCategory,
  kstDate,
  legalStatus,
  mergeHomeUpdates,
  parseHomeUpdate,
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
  ...news(slug, "2026-01-01"),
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
    assert.deepEqual(HOME_UPDATES.map((item) => item.sourceUrl).sort(), [
      "https://www.law.go.kr/lsInfoP.do?lsiSeq=283339",
      "https://www.law.go.kr/LSW/flDownload.do?flSeq=168170455",
      "https://mobile.newsis.com/view_amp.html?ar_id=NISX20261209_0003902003",
      "https://www.newsis.com/view/NISX20261126_0003884343",
      "https://www.youtube.com/watch?v=8QYAQ_rN1W4",
      "https://www.yna.co.kr/view/AKR20261214021600003",
      "https://www.law.go.kr/admRulInfoP.do?admRulSeq=2100000250356",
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

  it("뉴스는 발행일별 10건까지만, 초기 자료를 우선해 병합한다", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      ...news(`n${i}`, "2026-12-14"),
      title: `소식 ${i}`,
      sourceUrl: `https://example.com/${i}`,
    }));
    assert.equal(getNews(many).length, 10);
    const merged = mergeHomeUpdates(many.slice(0, 2), many);
    assert.equal(merged.length, 10);
    assert.deepEqual(merged.slice(0, 2), many.slice(0, 2));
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
