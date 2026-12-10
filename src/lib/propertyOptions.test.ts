import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePropertyOptionsText } from "./propertyOptions.ts";
import { applyIntakeToProperty, parseIntakeText } from "./intakeParse.ts";
import { createEmptyProperty } from "./constants.ts";

describe("parsePropertyOptionsText(8-21-1 보완)", () => {
  it("명시 긍정 옵션 여러 개를 모은다", () => {
    const r = parsePropertyOptionsText("옵션 에어컨 세탁기 냉장고");
    assert.deepEqual(r.options, ["에어컨", "냉장고", "세탁기"]); // PROPERTY_OPTIONS 순서
    assert.equal(r.optionsNone, false);
  });

  it("특정 옵션 부정은 추가하지 않고 나머지만 긍정한다", () => {
    const r = parsePropertyOptionsText("옵션: 에어컨 없음, 세탁기 있음");
    assert.deepEqual(r.options, ["세탁기"]);
    assert.deepEqual(r.negated, ["에어컨"]);
    assert.equal(r.optionsNone, false);
  });

  it("옵션 전체 없음만 optionsNone 이다", () => {
    for (const t of ["옵션 없음", "옵션은 없어요", "옵션 전혀 없음", "옵션 무"]) {
      const r = parsePropertyOptionsText(t);
      assert.equal(r.optionsNone, true, t);
      assert.deepEqual(r.options, [], t);
    }
  });

  it("라벨 뒤 콜론(공백·전각 포함)이 있어도 전체 없음이다", () => {
    for (const t of ["옵션: 없음", "옵션 : 없음", "옵션：없음", "옵션 ： 없음", "옵션:없어요"]) {
      const r = parsePropertyOptionsText(t);
      assert.equal(r.optionsNone, true, t);
      assert.deepEqual(r.options, [], t);
    }
  });

  it("콜론 뒤 특정 옵션 부정과 콜론 표기의 무관한 없음은 전체 없음이 아니다", () => {
    for (const t of ["옵션: 에어컨 없음", "옵션：세탁기 없음", "주차: 없음", "엘리베이터 : 없음", "보증금：없음"]) {
      const r = parsePropertyOptionsText(t);
      assert.equal(r.optionsNone, false, t);
      assert.deepEqual(r.options, [], t);
    }
  });

  it("특정 옵션만 부정한 경우는 전체 없음도 긍정도 아니다(미확인)", () => {
    const r = parsePropertyOptionsText("옵션 에어컨 없음");
    assert.deepEqual(r.options, []);
    assert.equal(r.optionsNone, false);
  });

  it("옵션과 무관한 없음(주차·보증금·엘리베이터)은 옵션 없음이 아니다", () => {
    for (const t of ["주차 없음", "보증금 없음 월세 50", "엘베 무", "대출 불가 주차 없음", "없음"]) {
      const r = parsePropertyOptionsText(t);
      assert.equal(r.optionsNone, false, t);
      assert.deepEqual(r.options, [], t);
    }
  });

  it("옵션 칸 안의 단독 없음만 bareNone 일 때 전체 없음이다", () => {
    assert.equal(parsePropertyOptionsText("없음").optionsNone, false);
    assert.equal(parsePropertyOptionsText("없음", { bareNone: true }).optionsNone, true);
    assert.equal(parsePropertyOptionsText("주차 없음", { bareNone: true }).optionsNone, false);
  });

  it("미입력·무관한 문장은 미확인이다", () => {
    for (const t of ["", "남향 저층", "월세 50"]) {
      const r = parsePropertyOptionsText(t, { bareNone: true });
      assert.deepEqual(r, { options: [], negated: [], optionsNone: false }, t);
    }
  });
});

describe("메시지·사진 규칙 옵션 결과", () => {
  it("'옵션 없음' → optionsNone, 옵션 비움", () => {
    const parsed = parseIntakeText("옵션 없음", "property");
    assert.equal(parsed.optionsNone, true);
    assert.deepEqual(parsed.options, []);
  });

  it("'옵션: 에어컨 없음, 세탁기 있음' → 세탁기만", () => {
    const parsed = parseIntakeText("옵션: 에어컨 없음, 세탁기 있음", "property");
    assert.deepEqual(parsed.options, ["세탁기"]);
    assert.equal(parsed.optionsNone, undefined);
  });

  it("'옵션: 없음'·'옵션 : 없음'·전각 콜론도 실제 파서에서 optionsNone 이다", () => {
    for (const t of ["옵션: 없음", "옵션 : 없음", "옵션：없음"]) {
      const parsed = parseIntakeText(t, "property");
      assert.equal(parsed.optionsNone, true, t);
      assert.deepEqual(parsed.options, [], t);
    }
    const specific = parseIntakeText("옵션: 에어컨 없음", "property");
    assert.equal(specific.optionsNone, undefined);
    assert.deepEqual(specific.options, []);
  });

  it("무관한 없음은 옵션 없음으로 읽지 않는다", () => {
    const parsed = parseIntakeText("주차 없음 엘리베이터 없음", "property");
    assert.equal(parsed.optionsNone, undefined);
    assert.deepEqual(parsed.options, []);
  });

  it("미확인은 기존 옵션을 지우지 않고, 명시적 없음은 정리한다", () => {
    const base = { ...createEmptyProperty(), roomType: "원룸" as const, options: ["인덕션"] };
    const silent = applyIntakeToProperty(base, parseIntakeText("월세 50", "property"));
    assert.deepEqual(silent.options, ["인덕션"]);
    const none = applyIntakeToProperty(base, parseIntakeText("옵션 없음", "property"));
    assert.deepEqual(none.options, []);
  });

  it("고객 입력은 기존처럼 옵션 이름만 인식하고 optionsNone 을 쓰지 않는다", () => {
    const parsed = parseIntakeText("옵션 없음", "customer");
    assert.equal(parsed.optionsNone, undefined);
  });
});
