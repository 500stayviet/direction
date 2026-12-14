import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  effectiveDateLabel,
  findUpdate,
  getLegal,
  getNews,
  HOME_UPDATES,
  isTodayNews,
  isUpdateCategory,
  kstDate,
  legalStatus,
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
      "https://mobile.newsis.com/view_amp.html?ar_id=NISX20261209_0003902003",
      "https://www.newsis.com/view/NISX20261126_0003884343",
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
});
