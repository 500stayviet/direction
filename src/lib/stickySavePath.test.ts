import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { needsStickySavePadding } from "./stickySavePath.ts";

describe("needsStickySavePadding", () => {
  it("단계형 신규 등록은 고정 버튼 여백을 쓰지 않는다", () => {
    assert.equal(needsStickySavePadding("/customers/new", true), false);
    assert.equal(needsStickySavePadding("/properties/new", true), false);
  });

  it("복구한 한 화면 폼은 고정 버튼 여백을 쓴다", () => {
    assert.equal(needsStickySavePadding("/customers/new", false), true);
    assert.equal(needsStickySavePadding("/properties/new", false), true);
  });

  it("실제 상세 경로는 단계형 설정과 무관하게 고정 버튼 여백을 쓴다", () => {
    for (const useStep of [true, false]) {
      assert.equal(needsStickySavePadding("/customers/abc123", useStep), true);
      assert.equal(needsStickySavePadding("/properties/abc123", useStep), true);
      assert.equal(needsStickySavePadding("/schedules/abc123", useStep), true);
    }
  });

  it("new가 포함된 다른 상세 ID와 하위 경로를 구분한다", () => {
    assert.equal(needsStickySavePadding("/customers/newton", true), true);
    assert.equal(needsStickySavePadding("/customers/new/extra", true), false);
  });

  it("목록·기타 고정 CTA 경로는 기존대로 여백을 쓴다", () => {
    for (const p of ["/schedules/new", "/account/edit"]) {
      assert.equal(needsStickySavePadding(p, true), true, p);
    }
    // 고객·매물 목록은 등록 버튼이 헤더에 있어 하단 고정 여백이 필요 없다
    assert.equal(needsStickySavePadding("/customers", true), false);
    assert.equal(needsStickySavePadding("/navi", true), false);
    assert.equal(needsStickySavePadding("/properties", true), false);
    assert.equal(needsStickySavePadding("/properties", false), false);
    assert.equal(needsStickySavePadding("/", true), false);
    assert.equal(needsStickySavePadding("/navi/route", true), false);
  });

  it("가입 동의·입력 화면은 고정 버튼 여백을 쓰지 않는다", () => {
    assert.equal(needsStickySavePadding("/signup", false), false);
    assert.equal(needsStickySavePadding("/signup/input", false), false);
  });
});
