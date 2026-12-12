import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { intakeGuideHitsFromText } from "./intakeGuideHits.ts";

describe("intakeGuideHitsFromText", () => {
  it("원룸이 오면 매물유형만 초록 값으로 남긴다", () => {
    const hits = intakeGuideHitsFromText("원룸", "customer");
    assert.equal(hits.roomType, "원룸");
    assert.equal(hits.dealType, undefined);
    assert.equal(hits.notes, undefined);
  });

  it("고객 대화에서 유형·거래·위치·금액을 가이드에 넣는다", () => {
    const hits = intakeGuideHitsFromText(
      "원룸 전세 2억 암사동",
      "customer"
    );
    assert.equal(hits.roomType, "원룸");
    assert.equal(hits.dealType, "전세");
    assert.equal(hits.location, "강동구 암사동");
    assert.equal(hits.money, "보증금 2억");
  });

  it("고객 메시지에서 이름·라벨 없이도 고객명 칸에 넣는다", () => {
    const unlabeled = intakeGuideHitsFromText(
      "홍길동 010-1234-5678 원룸",
      "customer"
    );
    assert.equal(unlabeled.name, "홍길동");
    assert.equal(unlabeled.phone, "010-1234-5678");
    assert.equal(unlabeled.roomType, "원룸");

    const alone = intakeGuideHitsFromText("홍길동", "customer");
    assert.equal(alone.name, "홍길동");

    const labeled = intakeGuideHitsFromText(
      "고객명 홍길동 010-1234-5678 원룸",
      "customer"
    );
    assert.equal(labeled.name, "홍길동");
  });

  it("매물 주소와 전화를 가이드에 넣는다", () => {
    const hits = intakeGuideHitsFromText(
      "원룸 전세 암사동 101동 102호 임차인 010-1111-1111",
      "property"
    );
    assert.equal(hits.roomType, "원룸");
    assert.match(hits.location ?? "", /암사동/);
    assert.match(hits.restAddress ?? "", /101동 102호/);
    assert.match(hits.tenantPhone ?? "", /010-1111-1111/);
  });

  it("매물 공실 표현은 가이드에 공실로 넣는다", () => {
    const hits = intakeGuideHitsFromText("원룸 월세 암사동 공실", "property");
    assert.equal(hits.dates, "공실");
    const customerHits = intakeGuideHitsFromText(
      "원룸 월세 암사동 바로입주",
      "customer"
    );
    assert.equal(customerHits.dates, "바로입주");
  });
});

describe("옵션 가이드 표시(8-21-1)", () => {
  it("매물: 고른 옵션·명시적 없음만 표시하고 미확인은 표시하지 않는다", async () => {
    const { intakeGuideHits } = await import("./intakeGuideHits.ts");
    const base = { notes: "" };
    assert.equal(intakeGuideHits({ ...base, options: ["에어컨", "침대"] }, "property").options, "옵션 에어컨 · 침대");
    assert.equal(intakeGuideHits({ ...base, options: [], optionsNone: true }, "property").options, "옵션 없음");
    assert.equal(intakeGuideHits({ ...base, options: [] }, "property").options, undefined);
    assert.equal(intakeGuideHits({ ...base, options: ["에어컨"] }, "customer").options, undefined);
  });
});

describe("11-b 매매 고객 flags 요약", () => {
  it("매매 고객 요약에는 주차를 넣지 않는다", () => {
    const hits = intakeGuideHitsFromText("아파트 매매 3억 대출 필요 주차 필요", "customer");
    assert.ok(!(hits.flags ?? "").includes("주차"));
  });
  it("월세 고객과 매물은 그대로 주차를 요약한다", () => {
    assert.match(intakeGuideHitsFromText("원룸 월세 1000/50 주차 필요", "customer").flags ?? "", /주차/);
    assert.match(intakeGuideHitsFromText("원룸 매매 3억 주차 가능", "property").flags ?? "", /주차/);
  });
});
