import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MATCH_BANNER_MAX,
  bannerKeyOfAlertId,
  externalBannerKey,
  internalBannerKey,
  internalDeviceEventKey,
  legacyShownBannerKeys,
  mergeBannerShown,
  pairKeyOfBannerKey,
  pruneBannerShown,
  sanitizeBannerShown,
} from "./matchBannerHistory";

describe("배너 키(내부 매칭)", () => {
  it("같은 쌍은 종류·방향·발생 시각과 무관하게 같은 키다", () => {
    const k = internalBannerKey("c1::p1");
    assert.equal(k, "pair:c1::p1");
    assert.equal(bannerKeyOfAlertId("match:customer:c1::p1@100"), k);
    assert.equal(bannerKeyOfAlertId("match:property:c1::p1@900"), k);
    assert.equal(bannerKeyOfAlertId("newMatch:customer:c1::p1@5"), k);
    assert.notEqual(bannerKeyOfAlertId("match:customer:c1::p2@100"), k, "같은 고객의 다른 쌍은 다른 키");
  });

  it("공유·채팅 이력과 형식이 다른 ID 는 변환하지 않는다", () => {
    assert.equal(bannerKeyOfAlertId("share:customers:x@1"), null);
    assert.equal(bannerKeyOfAlertId("chat:t1@e#1|m"), null);
    assert.equal(internalBannerKey("no-separator"), null);
    assert.equal(externalBannerKey(""), null);
  });

  it("pairKeyOfBannerKey: 내부(pair:) 키에서 쌍 키만 꺼낸다 — 외부·형식 오류는 null", () => {
    assert.equal(pairKeyOfBannerKey("pair:c1::p1"), "c1::p1");
    assert.equal(pairKeyOfBannerKey("ext:customer:a:b"), null);
    assert.equal(pairKeyOfBannerKey("pair:"), null);
    assert.equal(pairKeyOfBannerKey("pair:nosep"), null);
    assert.equal(pairKeyOfBannerKey(undefined), null);
    assert.equal(pairKeyOfBannerKey(null), null);
  });

  it("기기 표시 이력 사건 키는 종류 접두 없이 pair:고객::매물 그대로다(종류·방향 무관 한 건)", () => {
    assert.equal(internalDeviceEventKey("pair:c1::p1"), "pair:c1::p1");
    assert.equal(internalDeviceEventKey(internalBannerKey("c1::p1")), "pair:c1::p1");
    // 같은 고객의 다른 매물·방향이 뒤집힌 쌍은 다른 키
    assert.notEqual(internalDeviceEventKey("pair:c1::p2"), internalDeviceEventKey("pair:c1::p1"));
    assert.notEqual(internalDeviceEventKey("pair:p1::c1"), internalDeviceEventKey("pair:c1::p1"));
    // 쌍 형식이 아니면 키를 만들지 않는다(외부·구형·빈 값)
    assert.equal(internalDeviceEventKey("ext:customer:a:b"), null);
    assert.equal(internalDeviceEventKey("match|pair:c1::p1"), null);
    assert.equal(internalDeviceEventKey(""), null);
    assert.equal(internalDeviceEventKey(undefined), null);
  });

  it("구 로컬 이력 변환은 같은 쌍의 가장 이른 시각을 쓴다", () => {
    const legacy = legacyShownBannerKeys({
      "match:customer:c1::p1@100": 300,
      "newMatch:property:c1::p1@200": 100,
      "match:customer:c1::p2@100": 50,
      "share:customers:z@1": 1,
    });
    assert.deepEqual(legacy, { "pair:c1::p1": 100, "pair:c1::p2": 50 });
  });
});

describe("배너 표시 기록 보존", () => {
  it("파싱·병합은 유효한 키만, 같은 키는 이른 시각을 유지한다", () => {
    assert.deepEqual(sanitizeBannerShown({ "pair:a::b": 5, bad: 1, "ext:x": -1, "pair:c::d": "1" }), { "pair:a::b": 5 });
    assert.deepEqual(mergeBannerShown({ "pair:a::b": 5 }, { "pair:a::b": 3, "ext:x": 9 }), { "pair:a::b": 3, "ext:x": 9 });
  });

  it("상한을 넘으면 보호하지 않은 오래된 기록만 지운다", () => {
    const shown: Record<string, number> = {};
    for (let i = 0; i < MATCH_BANNER_MAX + 3; i += 1) shown[`pair:c${i}::p${i}`] = i;
    const protectedKeys = new Set(["pair:c0::p0"]);
    const pruned = pruneBannerShown(shown, protectedKeys);
    assert.equal(Object.keys(pruned).length, MATCH_BANNER_MAX);
    assert.ok(pruned["pair:c0::p0"] !== undefined, "미확인 쌍은 상한을 넘어도 유지");
  });
});
