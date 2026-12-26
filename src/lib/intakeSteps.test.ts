import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  INTAKE_GUIDE_STEPS,
  allGuideStepsComplete,
  buildIntakeFromSteps,
  moneyFieldsComplete,
  parseIntakeStep,
  parseIntakeStepChain,
  firstIncompleteGuideIndex,
  flagsStepComplete,
  firstUnansweredTalkKey,
  missingTalkFlagLabels,
  guideStepComplete,
  splitIntakeStepCancel,
  talkDasiIsHyphen,
  moneyStepExample,
  dealTypeStepExample,
  inferDealTypeFromMoney,
  resolveTalkDealType,
  flagsGuideCopy,
  datesStepNeedsHold,
  locationStepNeedsHold,
  locationStepReadyToAdvance,
  restAddressStepNeedsHold,
  restAddressStepReadyToAdvance,
  roomBathStepNeedsHold,
  roomBathStepReadyToAdvance,
  formatTalkRoomBathLivePreview,
  talkNormalizeModeForStep,
  talkGuideSteps,
  talkCardLeaveCheck,
  talkCardRecognitionDone,
  talkInsuranceDepositOf,
  roomBathCountsValid,
  talkNeedsRoomBathStep,
  stepPartialsFromRecords,
  parseTalkOptionsStep,
  optionsStepComplete,
  type IntakeStepKey,
} from "./intakeSteps.ts";
import {
  propertyTalkCardMissing,
  propertyTalkCardOfVoiceKey,
  propertyTalkCards,
  propertyTalkExample,
  propertyTalkFirstBlockedCard,
  resolvePropertyTalkIndexAfterGuideChange,
} from "./propertyTalkCards.ts";
import { applyIntakeToProperty, parseAllYesNoFields, parseIntakeText } from "./intakeParse.ts";
import { createEmptyProperty } from "./constants.ts";

describe("intakeSteps", () => {
  it("매물·고객 가이드 순서와 아파트 방·화·매도인 줄을 맞춘다", () => {
    assert.deepEqual(
      talkGuideSteps("property").map((l) => l.key).slice(0, 6),
      ["roomType", "dealType", "money", "location", "restAddress", "dates"]
    );
    const propKeys = talkGuideSteps("property").map((l) => l.key);
    assert.equal(propKeys.at(-3), "tenantPhone");
    assert.equal(propKeys.at(-2), "landlordPhone");
    assert.equal(propKeys.at(-1), "notes");
    assert.equal(
      talkGuideSteps("property", "원룸", "매매").some((l) => l.key === "tenantPhone"),
      false
    );
    assert.equal(
      talkGuideSteps("property", "원룸", "매매").find((l) => l.key === "landlordPhone")
        ?.name,
      "매도인 전화번호"
    );
    assert.equal(talkGuideSteps("property", "아파트")[1]?.key, "roomBath");
    assert.equal(talkGuideSteps("property", "원룸")[1]?.key, "usableArea");
    assert.equal(talkGuideSteps("property", "원룸")[2]?.key, "dealType");
    const landKeys = talkGuideSteps("property", "토지").map((l) => l.key);
    assert.deepEqual(landKeys.slice(0, 5), [
      "roomType",
      "landCategory",
      "landArea",
      "money",
      "location",
    ]);
    assert.equal(landKeys.includes("dates"), false);
    assert.equal(landKeys.includes("elevator"), false);
    assert.equal(landKeys.includes("restAddress"), false);
    const bldg = talkGuideSteps("property", "건물").map((l) => l.key);
    assert.equal(bldg[1], "buildingKind");
    assert.equal(bldg.includes("flags"), true);
    assert.equal(bldg.includes("elevator"), true);
    assert.equal(bldg.includes("dates"), false);
    const customerKeys = talkGuideSteps("customer").map((l) => l.key);
    assert.deepEqual(customerKeys.slice(0, 6), [
      "name",
      "phone",
      "dealType",
      "roomType",
      "money",
      "location",
    ]);
  });

  it("고객·매물 거래종류 예시는 실제 선택 항목인 매매, 전세, 월세와 같다", () => {
    for (const kind of ["customer", "property"] as const) {
      assert.equal(
        talkGuideSteps(kind).find((line) => line.key === "dealType")?.example,
        "매매, 전세, 월세"
      );
    }
  });

  it("고객·매물 날짜 예시는 단일일과 기간을 모두 안내하고 실제로 인식한다", () => {
    const today = new Date(2026, 11, 12);
    for (const kind of ["customer", "property"] as const) {
      assert.equal(talkGuideSteps(kind).find((l) => l.key === "dates")?.example,
        kind === "customer" ? "단일 1월 5일 · 기간 1월 5일부터 1월 10일까지" : "1월 5일 또는 1월 5일부터 1월 10일까지");
      const single = parseIntakeStep("1월 5일", "dates", kind, {}, today);
      assert.equal(single.partial.moveInFrom, "2027-01-05");
      assert.equal(single.partial.moveInTo, "2027-01-05");
      const range = parseIntakeStep("1월 5일부터 1월 10일까지", "dates", kind, {}, today);
      assert.equal(range.partial.moveInFrom, "2027-01-05");
      assert.equal(range.partial.moveInTo, "2027-01-10");
    }
  });

  it("신규 전세 원룸 음성 입력은 조건을 하나씩 받고 함께 말한 응답도 이어서 기록한다", () => {
    const opts = { splitConditions: true };
    const steps = {
      roomType: { roomType: "원룸" as const },
      dealType: { dealType: "전세" as const },
      money: { deposit: 10000 },
    };
    const guide = talkGuideSteps("customer", "원룸", "전세", opts);
    const start = guide.findIndex((line) => line.key === "loan");
    assert.deepEqual(guide.slice(start, start + 5).map((line) => line.key), ["loan", "insurance", "parking", "elevator", "options"]);
    const result = parseIntakeStepChain("대출 필요 보증보험 불필요 주차 필요", start, "customer", steps, new Date(), opts);
    assert.deepEqual(result.commits.map((commit) => commit.key), ["loan", "insurance", "parking"]);
    assert.deepEqual(parseIntakeStep("에어컨 세탁기", "options", "customer").partial.options, ["에어컨", "세탁기"]);
  });

  it("마이크 칸별 정규화 모드를 고른다", () => {
    assert.equal(talkNormalizeModeForStep("location"), "talk-location");
    assert.equal(talkNormalizeModeForStep("restAddress"), "talk-location");
    assert.equal(talkNormalizeModeForStep("money"), "talk-money");
    assert.equal(talkNormalizeModeForStep("dates"), "talk-dates");
    assert.equal(talkNormalizeModeForStep("phone"), "talk-phone");
    assert.equal(talkNormalizeModeForStep("roomType"), "talk-plain");
  });

  it("단계별로 매물유형만 넣고 뒤 유형은 메모로 보내지 않는다", () => {
    const step = parseIntakeStep("원룸 아파트", "roomType", "property");
    assert.equal(step.ok, true);
    assert.equal(step.partial.roomType, "원룸");
    assert.equal(step.partial.notes, undefined);

    const built = buildIntakeFromSteps({ roomType: step.partial }, "property");
    assert.equal(built.roomType, "원룸");
    assert.equal(built.notes, "");
  });

  it("유형·거래 칸은 주소·금액·날짜를 칸 값에 넣지 않는다", () => {
    const room = parseIntakeStep(
      "원룸 성내동 1억 8월 1일",
      "roomType",
      "property"
    );
    assert.equal(room.ok, true);
    assert.equal(room.partial.roomType, "원룸");
    assert.equal(room.partial.dong, undefined);
    assert.equal(room.partial.deposit, undefined);
    assert.equal(room.partial.moveInFrom, undefined);

    const deal = parseIntakeStep(
      "전세 성내동 2억 9월 1일",
      "dealType",
      "property"
    );
    assert.equal(deal.ok, true);
    assert.equal(deal.partial.dealType, "전세");
    assert.equal(deal.partial.dong, undefined);
    assert.equal(deal.partial.deposit, undefined);
    assert.equal(deal.partial.moveInFrom, undefined);

    const loc = parseIntakeStep("성내동 원룸 1억", "location", "property");
    assert.equal(loc.ok, true);
    assert.equal(loc.partial.dong, "성내동");
    assert.equal(loc.partial.roomType, undefined);
    assert.equal(loc.partial.deposit, undefined);
  });

  it("단계 취소 키워드를 분리한다", () => {
    assert.equal(splitIntakeStepCancel("삭제").cancel, true);
    assert.equal(splitIntakeStepCancel("아니 투룸").remainder, "투룸");
    assert.equal(splitIntakeStepCancel("다시").cancel, true);
    assert.equal(splitIntakeStepCancel("다시 일").cancel, true);
    assert.equal(splitIntakeStepCancel("다시 일").remainder, "일");
    assert.equal(talkDasiIsHyphen("property", "location"), true);
    assert.equal(talkDasiIsHyphen("property", "restAddress"), true);
    assert.equal(talkDasiIsHyphen("customer", "location"), false);
    const locDasi = { dasiIsHyphen: true };
    assert.equal(splitIntakeStepCancel("다시", locDasi).cancel, false);
    assert.equal(splitIntakeStepCancel("다시", locDasi).remainder, "다시");
    assert.equal(splitIntakeStepCancel("다시 일", locDasi).cancel, false);
    assert.equal(splitIntakeStepCancel("다시 일", locDasi).remainder, "다시 일");
    assert.equal(splitIntakeStepCancel("삭제", locDasi).cancel, true);
  });

  it("단계별 확정값을 조립한다", () => {
    const room = parseIntakeStep("원룸", "roomType", "property");
    const deal = parseIntakeStep("매매", "dealType", "property");
    const money = parseIntakeStep("1억", "money", "property", {
      ...room.partial,
      ...deal.partial,
      dealType: "매매",
    });
    const built = buildIntakeFromSteps(
      {
        roomType: room.partial,
        dealType: deal.partial,
        money: money.partial,
      },
      "property"
    );
    assert.equal(built.roomType, "원룸");
    assert.equal(built.dealType, "매매");
    assert.equal(built.deposit, 10000);
    assert.equal(built.notes, "");
  });

  it("메모 단계는 입력 그대로 받는다", () => {
    const step = parseIntakeStep("아니 9월 15일", "notes", "property");
    assert.equal(step.ok, true);
    assert.equal(step.partial.notes, "아니 9월 15일");
  });

  it("전체 문장을 다시 말해도 거래가액·일정·플래그를 파싱한다", () => {
    const prior = {
      roomType: "원룸" as const,
      dealType: "매매" as const,
      dong: "성내동",
      gu: "강동구",
      options: [] as string[],
    };
    const full =
      "원룸 매매 강동구 성내동 매매가 2억 9월 15일 대출 무 보증보험 무 주차 유 엘베 무";

    const money = parseIntakeStep(full, "money", "customer", prior);
    assert.equal(money.ok, true);
    assert.equal(money.partial.deposit, 20000);

    const dates = parseIntakeStep(full, "dates", "customer", prior);
    assert.equal(dates.ok, true);
    assert.match(dates.partial.moveInFrom ?? "", /^\d{4}-09-15$/);

    const flags = parseIntakeStep(full, "flags", "customer", prior);
    assert.equal(flags.ok, true);
    assert.equal(flags.partial.loan, "무");
    assert.equal(flags.partial.insurance, undefined);
    // 11-b: 매매 고객은 주차를 받지 않는다
    assert.equal(flags.partial.parking, undefined);
    assert.equal(flags.partial.elevator, undefined);

    const elevator = parseIntakeStep(full, "elevator", "customer");
    assert.equal(elevator.partial.elevator, "무");
  });

  it("주차안되요는 무, 주차필요는 유로 받는다", () => {
    assert.equal(
      parseIntakeStep("주차안되요", "flags", "property").partial.parking,
      "무"
    );
    assert.equal(
      parseIntakeStep("주차 안되요", "flags", "property").partial.parking,
      "무"
    );
    assert.equal(
      parseIntakeStep("주차필요", "flags", "property").partial.parking,
      "유"
    );
    assert.equal(
      parseIntakeStep("주차 필요", "flags", "property").partial.parking,
      "유"
    );
  });

  it("필·불 축약도 필요·불필요로 받는다", () => {
    assert.equal(parseIntakeStep("대출 필", "flags", "customer").partial.loan, "유");
    assert.equal(
      parseIntakeStep("주차 불", "flags", "customer").partial.parking,
      "무"
    );
    assert.equal(
      parseIntakeStep("엘베 필", "elevator", "customer").partial.elevator,
      "유"
    );
    assert.equal(
      parseIntakeText("대출 필 보증 불 주차 필", "customer").loan,
      "유"
    );
    assert.equal(
      parseIntakeText("대출 필 보증 불 주차 필", "customer").insurance,
      "무"
    );
    assert.equal(
      parseIntakeText("대출 필 보증 불 주차 필", "customer").parking,
      "유"
    );
  });

  it("필요·불필요는 대출·보증·주차·엘베 모두 받는다", () => {
    assert.equal(parseIntakeStep("대출필요", "flags", "property").partial.loan, "유");
    assert.equal(
      parseIntakeStep("대출불필요", "flags", "property").partial.loan,
      "무"
    );
    assert.equal(
      parseIntakeStep("보증 필요", "flags", "property").partial.insurance,
      "유"
    );
    assert.equal(
      parseIntakeStep("보증 불필요", "flags", "property").partial.insurance,
      "무"
    );
    assert.equal(
      parseIntakeStep("주차 필요", "flags", "property").partial.parking,
      "유"
    );
    assert.equal(
      parseIntakeStep("주차 불필요", "flags", "property").partial.parking,
      "무"
    );
    assert.equal(
      parseIntakeStep("엘베필요", "elevator", "property").partial.elevator,
      "유"
    );
    assert.equal(
      parseIntakeStep("엘베 불필요", "elevator", "property").partial.elevator,
      "무"
    );
  });

  it("불가·불가능은 띄어쓰기 없어도 무로 받는다", () => {
    assert.equal(
      parseIntakeStep("주차불가", "flags", "property").partial.parking,
      "무"
    );
    assert.equal(
      parseIntakeStep("주차불가능", "flags", "property").partial.parking,
      "무"
    );
    assert.equal(
      parseIntakeStep("보증불가", "flags", "property").partial.insurance,
      "무"
    );
    assert.equal(
      parseIntakeStep("보증보험 불가능", "flags", "property").partial.insurance,
      "무"
    );
    assert.equal(
      parseIntakeStep("대출불가", "flags", "property").partial.loan,
      "무"
    );
    assert.equal(
      parseIntakeStep("엘베불가능", "elevator", "property").partial.elevator,
      "무"
    );
  });

  it("엘베·엘리베이터 있음·없음도 받는다", () => {
    assert.equal(
      parseIntakeStep("엘베 있음", "elevator", "property").partial.elevator,
      "유"
    );
    assert.equal(
      parseIntakeStep("엘베없음", "elevator", "property").partial.elevator,
      "무"
    );
    assert.equal(
      parseIntakeStep("엘리베이터 있음", "elevator", "property").partial.elevator,
      "유"
    );
    assert.equal(
      parseIntakeStep("엘리베이터없음", "elevator", "property").partial.elevator,
      "무"
    );
  });

  it("대출 가·대출 가능도 유로 받는다", () => {
    assert.equal(parseIntakeStep("대출 가", "flags", "property").partial.loan, "유");
    assert.equal(parseIntakeStep("대출 가능", "flags", "property").partial.loan, "유");
    assert.equal(
      parseIntakeStep("보증보험 불", "flags", "property", {
        loan: "유",
        options: [],
      }).partial.insurance,
      "무"
    );
  });

  it("고객 조건: 대출과 엘베를 한 발화에서 각각의 행에 넣고 미입력 주차를 유지한다", () => {
    const steps = { roomType: { roomType: "아파트" as const }, dealType: { dealType: "월세" as const } };
    const index = talkGuideSteps("customer", "아파트", "월세").findIndex(l => l.key === "flags");
    for (const text of ["대출필요 엘베필요", "엘리베이터 필요 대출 필요"]) {
      const chain = parseIntakeStepChain(text, index, "customer", steps);
      const flags = chain.commits.find(c => c.key === "flags");
      const elevator = chain.commits.find(c => c.key === "elevator");
      assert.equal(flags?.partial.loan, "유");
      assert.equal(flags?.partial.parking, undefined);
      assert.equal(flags?.partial.elevator, undefined);
      assert.equal(flags?.display, "대출필요");
      assert.equal(elevator?.partial.elevator, "유");
      assert.equal(elevator?.display, "엘리베이터 필요");
      assert.equal(chain.nextIndex, index);
    }
    const previouslyEntered = { ...steps, flags: { loan: "유" as const } };
    const elevatorOnly = parseIntakeStepChain("엘베 필요", index, "customer", previouslyEntered);
    assert.equal(elevatorOnly.commits[0]?.key, "elevator");
    assert.equal(elevatorOnly.commits[0]?.display, "엘리베이터 필요");
    assert.equal(talkGuideSteps("customer").find((l) => l.key === "elevator")?.example, "엘리베이터 필요 또는 무관");
  });

  it("미답 우선: 이미 답한 엘리베이터 대신 주차를 먼저, 매매 주거 매물은 옵션을 먼저 묻는다", () => {
    const customerRows = {
      roomType: { partial: { roomType: "아파트" as const }, display: "아파트" },
      dealType: { partial: { dealType: "월세" as const }, display: "월세" },
      money: { partial: { deposit: 1000, monthlyRent: 50 }, display: "1000/50" },
      flags: { partial: { loan: "유" as const, insurance: "유" as const }, display: "대출필요 - 보증보험필요" },
      elevator: { partial: { elevator: "유" as const }, display: "엘리베이터 필요" },
    };
    assert.equal(firstUnansweredTalkKey("customer", ["flags", "elevator"], customerRows, true), "flags");
    assert.deepEqual(missingTalkFlagLabels(customerRows.flags.partial, "월세", "아파트", "customer", 1000), ["주차"]);
    assert.deepEqual(missingTalkFlagLabels(customerRows.flags.partial, "매매", "아파트", "customer"), []);
    const propertyRows = { ...customerRows,
      dealType: { partial: { dealType: "매매" as const }, display: "매매" },
    };
    assert.deepEqual(missingTalkFlagLabels(propertyRows.flags.partial, "매매", "아파트", "property"), []);
    assert.equal(firstUnansweredTalkKey("property", ["flags", "options"], propertyRows, true), "options");
    assert.equal(firstUnansweredTalkKey("property", ["flags", "options"], {
      ...propertyRows, options: { partial: { options: [], optionsNone: true }, display: "옵션 없음" }
    }, true), undefined);
    const saleFlags = parseIntakeStep("대출 필요 주차 불필요", "flags", "customer", { roomType: "아파트", dealType: "매매" });
    assert.equal(saleFlags.partial.parking, undefined);
    assert.ok(talkGuideSteps("property", "아파트", "매매").some(l => l.key === "options"));
  });

  it("추가내용 명칭과 매매 고객 예시: 애완동물은 예시에서만 생략하고 구 메모 입력은 유지한다", () => {
    const sale = talkGuideSteps("customer", "아파트", "매매").find(l=>l.key === "notes");
    const rent = talkGuideSteps("customer", "아파트", "월세").find(l=>l.key === "notes");
    assert.equal(sale?.name, "추가내용");
    assert.ok(!sale?.example?.includes("애완동물"));
    assert.ok(rent?.example?.includes("애완동물"));
    for (const text of ["메모: 남향", "추가내용: 남향", "추가 내용: 남향"]) {
      assert.equal(parseIntakeStep(text, "notes", "customer").partial.notes, "남향");
    }
  });

  it("flags는 순서 상관없이 한 발화에서 여러 항목을 채운다", () => {
    const step = parseIntakeStep("주차 유 대출 무 보증 유", "flags", "property");
    assert.equal(step.ok, true);
    assert.equal(step.partial.parking, "유");
    assert.equal(step.partial.loan, "무");
    assert.equal(step.partial.insurance, "유");
  });

  it("보증 가·보증 가능·보증 유도 보증보험으로 받는다", () => {
    assert.equal(
      parseIntakeStep("보증 가", "flags", "property").partial.insurance,
      "유"
    );
    assert.equal(
      parseIntakeStep("보증 가능", "flags", "property").partial.insurance,
      "유"
    );
    assert.equal(
      parseIntakeStep("보증 유", "flags", "property").partial.insurance,
      "유"
    );
    assert.equal(parseIntakeStep("보증", "flags", "property").ok, false);
  });

  it("flags 칸은 여러 구절을 이어 붙여도 누적된다", () => {
    let prior: Partial<IntakeParseResult> = { options: [] };
    const first = parseIntakeStep("대출 가능", "flags", "property", prior);
    assert.equal(first.partial.loan, "유");
    prior = { ...prior, ...first.partial };
    const second = parseIntakeStep(
      "대출 가능 보증 불가",
      "flags",
      "property",
      prior
    );
    assert.equal(second.partial.loan, "유");
    assert.equal(second.partial.insurance, "무");
    prior = { ...prior, ...second.partial };
    const third = parseIntakeStep(
      "대출 가능 보증 불가 주차 가능 엘베 불가",
      "flags",
      "property",
      prior
    );
    assert.equal(flagsStepComplete(third.partial), true);
    assert.equal(third.partial.elevator, undefined);
    const elevator = parseIntakeStep("엘베 불가", "elevator", "property");
    assert.equal(elevator.partial.elevator, "무");
  });

  it("보증만 말해도 보증보험 유/무로 받는다", () => {
    assert.equal(
      parseIntakeStep("보증 무", "flags", "property").partial.insurance,
      "무"
    );
  });

  it("유/무 줄은 한 발화에 모두 있으면 한 번에 채운다", () => {
    const full = "대출 유 보증보험 무 주차 유 엘베 무";
    const priorSteps = {
      roomType: { roomType: "원룸", options: [] },
      dealType: { dealType: "매매", options: [] },
      location: { gu: "강동구", dong: "천호동", options: [] },
      money: { deposit: 20000, options: [] },
      dates: { moveInFrom: "2026-08-25", moveInTo: "2026-09-10", options: [] },
    };
    const flagsIndex = talkGuideSteps("property", "원룸", "매매").findIndex(
      (line) => line.key === "flags"
    );
    const chain = parseIntakeStepChain(full, flagsIndex, "property", {
      ...priorSteps,
      usableArea: { usableArea: 10, options: [] },
    });
    assert.equal(chain.commits.length, 2);
    assert.equal(chain.commits[0]?.key, "flags");
    assert.equal(chain.commits[0]?.partial.loan, "유");
    assert.equal(chain.commits[0]?.partial.insurance, undefined);
    assert.equal(chain.commits[0]?.partial.parking, undefined);
    assert.equal(chain.commits[1]?.key, "elevator");
    assert.equal(chain.commits[1]?.partial.elevator, "무");
    assert.match(chain.commits[1]?.display ?? "", /엘리베이터 무/);
  });

  it("flags remainder는 채운 항목만 순서와 상관없이 소비한다", () => {
    const priorSteps = {
      dates: { moveInFrom: "2026-08-25", moveInTo: "2026-09-10", options: [] },
      flags: { loan: "유", insurance: "무", options: [] },
    };
    const flagsIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "flags"
    );
    const chain = parseIntakeStepChain(
      "주차 가능",
      flagsIndex,
      "property",
      priorSteps
    );
    assert.equal(chain.commits.length, 1);
    assert.equal(chain.commits[0]?.partial.parking, "유");
    assert.equal(chain.commits[0]?.partial.loan, "유");
    assert.equal(chain.commits[0]?.partial.insurance, "무");
  });

  it("거래종류·거래가액 예시는 선택·금액에 맞춰 하나만 보여 준다", () => {
    assert.equal(moneyStepExample("월세"), "보증금 1억 · 월세 50");
    assert.equal(moneyStepExample("전세"), "보증금 1억");
    assert.equal(moneyStepExample("매매"), "매매가 3억 5천");
    const sale = parseIntakeStep(moneyStepExample("매매"), "money", "customer", { dealType: "매매" });
    assert.equal(sale.partial.deposit, 35000);
    assert.equal(dealTypeStepExample(undefined), "매매, 전세, 월세");
    assert.equal(dealTypeStepExample("전세"), "전세");
    assert.equal(inferDealTypeFromMoney({ monthlyRent: 50, options: [] }), "월세");
    assert.equal(inferDealTypeFromMoney({ deposit: 10000, options: [] }), "전세");
    assert.equal(
      inferDealTypeFromMoney({ deposit: 30000, dealType: "매매", options: [] }),
      "매매"
    );
    assert.equal(
      resolveTalkDealType(undefined, { deposit: 10000, monthlyRent: 50, options: [] }),
      "월세"
    );
    assert.equal(
      resolveTalkDealType({ dealType: "매매", options: [] }, { deposit: 10000, options: [] }),
      "매매"
    );
    assert.equal(
      INTAKE_GUIDE_STEPS.property.find((l) => l.key === "notes")?.example,
      "현관·호실 비밀번호, 남향 저층"
    );
    assert.equal(
      flagsGuideCopy("property", "전세").example,
      "대출가능 - 보증보험가능 - 주차불가"
    );
    assert.equal(flagsGuideCopy("property", "월세").name, "대출 · 보증보험 · 주차");
    assert.equal(
      flagsGuideCopy("property", "매매", "원룸").example,
      "대출가능"
    );
    assert.equal(flagsGuideCopy("property", "매매", "원룸").name, "대출");
    assert.equal(flagsGuideCopy("property", "매매", "원룸").valueInline, true);
    assert.equal(flagsGuideCopy("property", "매매", "건물").name, "대출");
    assert.equal(flagsGuideCopy("property", "매매", "건물").valueInline, true);
    assert.equal(flagsStepComplete({ loan: "유" }, "매매", "건물"), true);
    assert.equal(flagsGuideCopy("property", "전세").valueInline, false);
    assert.equal(flagsGuideCopy("property", "월세").valueInline, false);
    assert.equal(flagsGuideCopy("property", "전세", "상가").valueInline, true);
    assert.equal(flagsStepComplete({ loan: "유" }, "매매", "아파트"), true);
    assert.equal(flagsStepComplete({ loan: "유", parking: "무" }, "전세"), false);
    assert.equal(flagsGuideCopy("property", "전세", "상가").name, "주차");
    assert.equal(
      flagsGuideCopy("property", "전세", "사무실").example,
      "주차가능"
    );
    assert.equal(flagsGuideCopy("property", "전세", "사무실").valueInline, true);
    assert.equal(
      flagsGuideCopy("customer", "전세").example,
      "대출필요 - 보증보험필요 - 주차필요"
    );
    assert.equal(flagsStepComplete({ parking: "유" }, "전세", "상가"), true);
    assert.equal(
      parseIntakeStep("대출 유 보증 유 주차 가능", "flags", "property", {
        roomType: "상가",
        dealType: "전세",
        options: [],
      }).partial.loan,
      undefined
    );
    assert.equal(
      parseIntakeStep("대출 유 보증 유 주차 가능", "flags", "property", {
        roomType: "상가",
        dealType: "전세",
        options: [],
      }).partial.parking,
      "유"
    );
  });

  it("짧은 거래가액 답변에는 이전 맥락을 붙인다", () => {
    const prior = {
      roomType: "원룸" as const,
      dealType: "매매" as const,
      dong: "성내동",
      options: [] as string[],
    };
    const money = parseIntakeStep("매매가 2억", "money", "customer", prior);
    assert.equal(money.ok, true);
    assert.equal(money.partial.deposit, 20000);

    // 톡: 만 없이 「3억6500」→ 36500만원. 뒤 잔여에 6500이 남지 않는다
    const bareMan = parseIntakeStep("3억6500", "money", "customer", prior);
    assert.equal(bareMan.ok, true);
    assert.equal(bareMan.partial.deposit, 36500);
    const bareManProp = parseIntakeStep("3억 6500", "money", "property", {
      roomType: "아파트",
      dealType: "매매",
      options: [],
    });
    assert.equal(bareManProp.ok, true);
    assert.equal(bareManProp.partial.deposit, 36500);
  });

  it("거래가액만 있으면 다음 칸으로 넘기지 않고, 다음 내용이 있으면 넘긴다", () => {
    const moneyIndex = talkGuideSteps("property", "원룸", "전세").findIndex(
      (line) => line.key === "money"
    );
    const only = parseIntakeStepChain("보증금 2억9천2백10만", moneyIndex, "property", {
      roomType: { roomType: "원룸", options: [] },
      usableArea: { usableArea: 10, options: [] },
      dealType: { dealType: "전세", options: [] },
    });
    assert.equal(only.commits[0]?.key, "money");
    assert.equal(only.commits[0]?.partial.deposit, 29210);
    assert.equal(only.nextIndex, moneyIndex);

    const withDates = parseIntakeStepChain(
      "보증금 2억 강동구 성내동",
      moneyIndex,
      "property",
      {
        roomType: { roomType: "원룸", options: [] },
        usableArea: { usableArea: 10, options: [] },
        dealType: { dealType: "전세", options: [] },
      }
    );
    assert.ok(withDates.commits.some((row) => row.key === "money"));
    assert.ok(withDates.commits.some((row) => row.key === "location"));
    assert.ok(withDates.nextIndex > moneyIndex);
  });

  it("월세는 보증금과 월세가 둘 다 있어야 거래가액 칸을 넘긴다", () => {
    const moneyIndex = talkGuideSteps("property", "원룸", "월세").findIndex(
      (line) => line.key === "money"
    );
    const prior = {
      roomType: { roomType: "원룸" as const, options: [] as string[] },
      usableArea: { usableArea: 10, options: [] as string[] },
      dealType: { dealType: "월세" as const, options: [] as string[] },
    };

    const depositOnly = parseIntakeStepChain(
      "보증금 1억",
      moneyIndex,
      "property",
      prior
    );
    assert.equal(depositOnly.commits[0]?.partial.deposit, 10000);
    assert.equal(depositOnly.commits[0]?.partial.monthlyRent, undefined);
    assert.equal(depositOnly.nextIndex, moneyIndex);

    const rentOnly = parseIntakeStepChain("월세 50", moneyIndex, "property", {
      ...prior,
      money: { deposit: 10000, options: [] },
    });
    assert.equal(rentOnly.commits[0]?.partial.deposit, 10000);
    assert.equal(rentOnly.commits[0]?.partial.monthlyRent, 50);
    assert.equal(rentOnly.nextIndex, moneyIndex);

    const both = parseIntakeStepChain(
      "보증금 1억 월세 50",
      moneyIndex,
      "property",
      prior
    );
    assert.equal(both.commits[0]?.partial.deposit, 10000);
    assert.equal(both.commits[0]?.partial.monthlyRent, 50);
    assert.equal(both.nextIndex, moneyIndex);

    const bothWithDates = parseIntakeStepChain(
      "보증금 1억 월세 50 강동구 성내동",
      moneyIndex,
      "property",
      prior
    );
    assert.ok(bothWithDates.commits.some((row) => row.key === "money"));
    assert.ok(bothWithDates.commits.some((row) => row.key === "location"));
    assert.ok(bothWithDates.nextIndex > moneyIndex);
  });

  it("전체 문장의 매매 1억은 거래가액 칸에 넣는다", () => {
    const prior = {
      roomType: "원룸" as const,
      dealType: "매매" as const,
      dong: "성내동",
      gu: "강동구",
      options: [] as string[],
    };
    const full = "원룸 매매 강동구 성내동 매매 1억";
    const money = parseIntakeStep(full, "money", "property", prior);
    assert.equal(money.ok, true);
    assert.equal(money.partial.deposit, 10000);
  });

  it("유형·거래·금액 다음 주소까지 연속 반영한다", () => {
    const full = "원룸 10평 전세 보증금 2억 강동구 천호동";
    const chain = parseIntakeStepChain(full, 0, "property", {});
    assert.equal(chain.commits[0]?.key, "roomType");
    assert.equal(chain.commits[1]?.key, "usableArea");
    assert.equal(chain.commits[2]?.key, "dealType");
    assert.equal(chain.commits[3]?.key, "money");
    assert.equal(chain.commits[4]?.key, "location");
    assert.equal(chain.commits[3]?.partial.deposit, 20000);
    const built = buildIntakeFromSteps(
      Object.fromEntries(chain.commits.map((row) => [row.key, row.partial])),
      "property"
    );
    assert.equal(built.roomType, "원룸");
    assert.equal(built.dealType, "전세");
    assert.equal(built.dong, "천호동");
    assert.equal(built.deposit, 20000);
    assert.equal(built.notes, "");
  });

  it("월세 금액 다음 주소까지 연속 반영한다", () => {
    const full = "원룸 10평 월세 보증금 5억 월세 50 강동구 천호동";
    const chain = parseIntakeStepChain(full, 0, "property", {});
    assert.ok(chain.commits.some((row) => row.key === "money"));
    const built = buildIntakeFromSteps(
      Object.fromEntries(chain.commits.map((row) => [row.key, row.partial])),
      "property"
    );
    assert.equal(built.dealType, "월세");
    assert.equal(built.deposit, 50000);
    assert.equal(built.notes, "");
  });

  it("대화 고객명 줄은 첫 단어만 칸에 넣는다", () => {
    assert.equal(parseIntakeStep("홍길동", "name", "customer").partial.name, "홍길동");
    assert.equal(parseIntakeStep("명칭 성내", "name", "customer").partial.name, "성내");
    assert.equal(
      parseIntakeStep("고객명 홍길동 010-1234", "name", "customer").partial.name,
      "홍길동"
    );
    assert.equal(parseIntakeStep("홍길동입니다", "name", "customer").partial.name, "홍길동");
    assert.equal(parseIntakeStep("원룸", "name", "customer").partial.name, "원룸");
    assert.equal(parseIntakeStep("홍", "name", "customer").ok, false);
  });

  it("firstIncompleteGuideIndex는 미완료 flags에 머문다", () => {
    const idx = firstIncompleteGuideIndex("property", {
      roomType: { display: "원룸", partial: { roomType: "원룸", options: [] } },
      usableArea: { display: "10평", partial: { usableArea: 10, options: [] } },
      dealType: { display: "매매", partial: { dealType: "매매", options: [] } },
      location: { display: "강동구", partial: { gu: "강동구", options: [] } },
      money: { display: "2억", partial: { deposit: 20000, options: [] } },
      dates: { display: "8/25~9/15", partial: { moveInFrom: "2026-08-25" } },
      flags: {
        display: "대출가",
        partial: { loan: "유", options: [] },
      },
    });
    assert.equal(
      talkGuideSteps("property", "원룸", "매매")[idx]?.key,
      "elevator"
    );
  });

  it("메모는 말이 있어도 입력완료 전에는 미완료다", () => {
    assert.equal(guideStepComplete("notes", { display: "" }), false);
    assert.equal(
      guideStepComplete("notes", { display: "남향", complete: true }),
      true
    );
    assert.equal(
      guideStepComplete("notes", { display: "", complete: true }),
      true
    );
  });

  it("allGuideStepsComplete는 빈 메모 complete도 인정한다", () => {
    const filled = {
      roomType: { display: "원룸", partial: { roomType: "원룸" as const, options: [] } },
      usableArea: { display: "10평", partial: { usableArea: 10, options: [] as string[] } },
      dealType: { display: "매매", partial: { dealType: "매매" as const, options: [] } },
      location: { display: "성내동" },
      money: { display: "1억" },
      dates: { display: "8/25" },
      flags: {
        display: "대출가",
        partial: {
          loan: "유" as const,
          insurance: "무" as const,
          parking: "유" as const,
        },
      },
      elevator: {
        display: "엘베무",
        partial: { elevator: "무" as const },
      },
      options: { display: "옵션 없음", partial: { options: [] as string[], optionsNone: true } },
      landlordPhone: { display: "010-9876-5432" },
      notes: { display: "", complete: true },
    };
    assert.equal(allGuideStepsComplete("property", filled), true);
    // 옵션을 아직 묻지 않았거나 인식하지 못했으면 미완료
    assert.equal(allGuideStepsComplete("property", { ...filled, options: undefined as never }), false);
    assert.equal(
      allGuideStepsComplete("property", { ...filled, notes: { display: "" } }),
      false
    );
  });

  it("날짜는 시작일만 있으면 다음 칸으로 넘기지 않는다", () => {
    const datesIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "dates"
    );
    const open = parseIntakeStepChain("9월 15일부터", datesIndex, "property", {});
    assert.equal(open.commits[0]?.key, "dates");
    assert.equal(open.nextIndex, datesIndex);

    const fromWord = parseIntakeStepChain("9월 15일에서", datesIndex, "property", {});
    assert.equal(fromWord.nextIndex, datesIndex);

    const lone = parseIntakeStepChain("9월 15일", datesIndex, "property", {});
    assert.equal(lone.nextIndex, datesIndex);

    const range = parseIntakeStepChain(
      "9월 15일부터 10월 1일",
      datesIndex,
      "property",
      {}
    );
    assert.equal(range.nextIndex, datesIndex);
    assert.match(range.commits[0]?.partial.moveInFrom ?? "", /^\d{4}-09-15$/);
    assert.match(range.commits[0]?.partial.moveInTo ?? "", /^\d{4}-10-01$/);

    const eseoKkaji = parseIntakeStepChain(
      "9월 15일에서 10월 1일까지",
      datesIndex,
      "property",
      {}
    );
    assert.equal(eseoKkaji.nextIndex, datesIndex);
    assert.match(eseoKkaji.commits[0]?.partial.moveInFrom ?? "", /^\d{4}-09-15$/);
    assert.match(eseoKkaji.commits[0]?.partial.moveInTo ?? "", /^\d{4}-10-01$/);

    const bareRange = parseIntakeStepChain(
      "9월 15일 10월 1일",
      datesIndex,
      "property",
      {}
    );
    assert.equal(bareRange.nextIndex, datesIndex);
    assert.match(bareRange.commits[0]?.partial.moveInFrom ?? "", /^\d{4}-09-15$/);
    assert.match(bareRange.commits[0]?.partial.moveInTo ?? "", /^\d{4}-10-01$/);

    const spokenRange = parseIntakeStepChain(
      "구월 십오일 시월 일일",
      datesIndex,
      "property",
      {}
    );
    assert.equal(spokenRange.nextIndex, datesIndex);
    assert.match(spokenRange.commits[0]?.partial.moveInFrom ?? "", /^\d{4}-09-15$/);
    assert.match(spokenRange.commits[0]?.partial.moveInTo ?? "", /^\d{4}-10-01$/);

    const withFlags = parseIntakeStepChain(
      "9월 15일 대출 무",
      datesIndex,
      "property",
      {}
    );
    assert.ok(withFlags.commits.some((row) => row.key === "flags"));

    const secondDay = parseIntakeStepChain(
      "10월 1일",
      datesIndex,
      "property",
      { dates: lone.commits[0]!.partial }
    );
    assert.equal(secondDay.nextIndex, datesIndex);
    assert.match(secondDay.commits[0]?.partial.moveInFrom ?? "", /^\d{4}-09-15$/);
    assert.match(secondDay.commits[0]?.partial.moveInTo ?? "", /^\d{4}-10-01$/);

    assert.equal(
      INTAKE_GUIDE_STEPS.property.find((l) => l.key === "dates")?.example,
      "1월 5일 또는 1월 5일부터 1월 10일까지"
    );
    assert.equal(
      datesStepNeedsHold(lone.commits[0]?.partial),
      true
    );
    assert.equal(
      datesStepNeedsHold(bareRange.commits[0]?.partial),
      true
    );
  });

  it("고객 선호위치는 동이 있어야 하고 다른 구를 더 고를 수 있으면 넘기지 않는다", () => {
    const locationIndex = INTAKE_GUIDE_STEPS.customer.findIndex(
      (line) => line.key === "location"
    );

    const guOnly = parseIntakeStep("강동구", "location", "customer");
    assert.equal(guOnly.ok, false);

    const oneDong = parseIntakeStepChain(
      "성내동",
      locationIndex,
      "customer",
      {}
    );
    assert.equal(oneDong.commits[0]?.key, "location");
    assert.equal(oneDong.nextIndex, locationIndex);
    assert.ok((oneDong.commits[0]?.partial.places?.length ?? 0) >= 1);

    const twoDongs = parseIntakeStepChain(
      "성내동 천호동",
      locationIndex,
      "customer",
      {}
    );
    assert.equal(twoDongs.nextIndex, locationIndex);
    assert.equal(twoDongs.commits[0]?.partial.places?.length, 2);

    const otherGu = parseIntakeStepChain(
      "강동구 성내동 그리고 송파구 풍납동",
      locationIndex,
      "customer",
      {}
    );
    assert.equal(otherGu.nextIndex, locationIndex);
    assert.equal(otherGu.commits[0]?.partial.places?.length, 2);

    const trailing = parseIntakeStepChain(
      "성내동 또는",
      locationIndex,
      "customer",
      {}
    );
    assert.equal(trailing.nextIndex, locationIndex);

    const withNext = parseIntakeStepChain(
      "성내동 대출 유",
      locationIndex,
      "customer",
      {}
    );
    assert.ok(withNext.commits.some((row) => row.key === "location"));

    const secondDong = parseIntakeStepChain(
      "송파구 풍납동",
      locationIndex,
      "customer",
      {
        location: oneDong.commits[0]!.partial,
      }
    );
    assert.equal(secondDong.nextIndex, locationIndex);
    assert.equal(secondDong.commits[0]?.partial.places?.length, 2);

    const threeDongs = parseIntakeStepChain(
      "강동구 성내동 송파구 풍납동 강남구 역삼동",
      locationIndex,
      "customer",
      {}
    );
    assert.equal(threeDongs.commits[0]?.partial.places?.length, 3);
    assert.equal(threeDongs.nextIndex, locationIndex);
  });

  it("매물 주소지는 지번을 이어서 받을 수 있게 다음 칸으로 바로 넘기지 않는다", () => {
    const locLine = INTAKE_GUIDE_STEPS.property.find((l) => l.key === "location");
    assert.equal(locLine?.name, "주소지");
    assert.equal(locLine?.example, "강동구 성내동 111-1");

    const restLine = INTAKE_GUIDE_STEPS.property.find(
      (l) => l.key === "restAddress"
    );
    assert.equal(restLine?.name, "나머지 주소");
    assert.equal(restLine?.example, "힐스테이트 ooo동 ooo호");

    const flagsLine = INTAKE_GUIDE_STEPS.property.find((l) => l.key === "flags");
    assert.equal(flagsLine?.nameHint, "(가능/불가)");
    assert.equal(flagsLine?.example, "대출가능 - 보증보험가능 - 주차불가");

    const elevLine = INTAKE_GUIDE_STEPS.property.find((l) => l.key === "elevator");
    assert.equal(elevLine?.nameHint, "(유/무)");
    assert.equal(elevLine?.example, "엘리베이터 유");

    const locationIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "location"
    );

    const dongOnly = parseIntakeStepChain(
      "강동구 성내동",
      locationIndex,
      "property",
      {}
    );
    assert.equal(dongOnly.commits[0]?.key, "location");
    assert.equal(dongOnly.nextIndex, locationIndex);
    assert.equal(
      locationStepReadyToAdvance(
        "강동구 성내동",
        dongOnly.commits[0]!.partial,
        "property"
      ),
      false
    );

    const withJibun = parseIntakeStepChain(
      "강동구 성내동 111-1",
      locationIndex,
      "property",
      {}
    );
    assert.equal(withJibun.nextIndex, locationIndex + 1);
    assert.equal(withJibun.commits[0]?.partial.dong, "성내동");
    assert.equal(withJibun.commits[0]?.partial.jibun, "111-1");
    assert.equal(
      locationStepReadyToAdvance(
        "강동구 성내동 111-1",
        withJibun.commits[0]!.partial,
        "property"
      ),
      true
    );

    const addedJibun = parseIntakeStepChain(
      "111-1",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(addedJibun.nextIndex, locationIndex + 1);
    assert.equal(addedJibun.commits[0]?.partial.dong, "성내동");
    assert.equal(addedJibun.commits[0]?.partial.jibun, "111-1");

    const priorDong = dongOnly.commits[0]!.partial;
    const fullAfterDong = parseIntakeStep(
      "강동구 성내동 111-1",
      "location",
      "property",
      priorDong
    );
    assert.equal(fullAfterDong.ok, true);
    assert.equal(fullAfterDong.partial.jibun, "111-1");

    const fullChainAfterDong = parseIntakeStepChain(
      "강동구 성내동 111-1",
      locationIndex,
      "property",
      { location: priorDong }
    );
    assert.equal(fullChainAfterDong.commits[0]?.partial.jibun, "111-1");
    assert.equal(fullChainAfterDong.nextIndex, locationIndex + 1);

    const spacedAfterDong = parseIntakeStepChain(
      "강동구 성내동 111 1",
      locationIndex,
      "property",
      { location: priorDong }
    );
    assert.equal(spacedAfterDong.commits[0]?.partial.jibun, "111-1");

    const dongOnlyAfterJibun = parseIntakeStep(
      "강동구 성내동",
      "location",
      "property",
      {
        gu: "강동구",
        dong: "성내동",
        jibun: "111-1",
        options: [],
      }
    );
    assert.equal(dongOnlyAfterJibun.partial.jibun, "111-1");

    const spokenE = parseIntakeStepChain(
      "111에1",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(spokenE.commits[0]?.partial.jibun, "111-1");
    const spokenDasi = parseIntakeStepChain(
      "111다시 1",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(spokenDasi.commits[0]?.partial.jibun, "111-1");
    const hangulDasi = parseIntakeStepChain(
      "일일일다시일",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(hangulDasi.commits[0]?.partial.jibun, "111-1");
    assert.equal(hangulDasi.nextIndex, locationIndex + 1);
    const dasiOnlySub = parseIntakeStepChain(
      "111 다시 일",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(dasiOnlySub.commits[0]?.partial.jibun, "111-1");
    const dasiNotCancel = parseIntakeStepChain(
      "다시",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(dasiNotCancel.commits[0]?.partial.dong, "성내동");
    assert.equal(dasiNotCancel.commits[0]?.partial.jibun, undefined);

    const spokenSino = parseIntakeStepChain(
      "백오십일 다시 오",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(spokenSino.commits[0]?.partial.jibun, "151-5");
    const spokenSpacedDigits = parseIntakeStepChain(
      "일 오 일 다시 오",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(spokenSpacedDigits.commits[0]?.partial.jibun, "151-5");
    const arabicSpaced = parseIntakeStepChain(
      "111 5",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(arabicSpaced.commits[0]?.partial.jibun, "111-5");

    const sinoMain = parseIntakeStepChain(
      "백오십일",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(sinoMain.commits[0]?.partial.dong, "성내동");
    assert.equal(sinoMain.commits[0]?.partial.jibun, "151");

    const guDongSino = parseIntakeStepChain(
      "강동구 성내동 백오십일",
      locationIndex,
      "property",
      {}
    );
    assert.equal(guDongSino.commits[0]?.partial.jibun, "151");

    const spacedSinoMain = parseIntakeStepChain(
      "백 오십 일",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(spacedSinoMain.commits[0]?.partial.jibun, "151");

    const digitsOnly = parseIntakeStepChain(
      "151",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(digitsOnly.commits[0]?.partial.jibun, "151");
    assert.equal(digitsOnly.nextIndex, locationIndex);

    const nativeFollow = parseIntakeStepChain(
      "하나하나하나",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(nativeFollow.commits[0]?.partial.jibun, "111");

    const restIndexForJibun = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "restAddress"
    );
    const lateJibunKept = parseIntakeStepChain(
      "151",
      restIndexForJibun,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(lateJibunKept.commits[0]?.key, "location");
    assert.equal(lateJibunKept.commits[0]?.partial.jibun, "151");
    assert.equal(lateJibunKept.nextIndex, restIndexForJibun);

    const lateHangulMonth = parseIntakeStepChain(
      "일월 십일",
      restIndexForJibun,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(lateHangulMonth.commits[0]?.key, "location");
    assert.equal(lateHangulMonth.commits[0]?.partial.jibun, "111");

    const lateSttMonth = parseIntakeStepChain(
      "1월 11일",
      restIndexForJibun,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(lateSttMonth.commits[0]?.key, "location");
    assert.equal(lateSttMonth.commits[0]?.partial.jibun, "111");

    const locationHangulMonth = parseIntakeStepChain(
      "일월 십일",
      locationIndex,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(locationHangulMonth.commits[0]?.partial.jibun, "111");

    assert.equal(
      locationStepNeedsHold(dongOnly.commits[0]!.partial, "property"),
      true
    );
    assert.equal(
      locationStepNeedsHold(digitsOnly.commits[0]!.partial, "property"),
      true
    );
    assert.equal(
      locationStepNeedsHold(withJibun.commits[0]!.partial, "property"),
      false
    );

    const lateJibun = parseIntakeStepChain(
      "151다시5",
      restIndexForJibun,
      "property",
      { location: dongOnly.commits[0]!.partial }
    );
    assert.equal(lateJibun.commits[0]?.key, "location");
    assert.equal(lateJibun.commits[0]?.partial.jibun, "151-5");
    assert.equal(lateJibun.nextIndex, restIndexForJibun);

    const withMoney = parseIntakeStepChain(
      "강동구 성내동 111-1",
      locationIndex,
      "property",
      {}
    );
    assert.ok(withMoney.commits.some((row) => row.key === "location"));
    assert.equal(
      withMoney.commits.some((row) => row.key === "roomType"),
      false
    );
  });

  it("매물 주소지와 나머지주소는 칸을 나눠 받는다", () => {
    const locationIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "location"
    );
    const restIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "restAddress"
    );

    const full = parseIntakeStepChain(
      "강동구 성내동 111-1 힐스테이트 101동 102호",
      locationIndex,
      "property",
      {}
    );
    assert.equal(full.nextIndex, restIndex + 1);
    assert.equal(full.commits[0]?.partial.jibun, "111-1");
    assert.equal(full.commits[0]?.partial.buildingName, undefined);
    assert.equal(full.commits[0]?.partial.roomNo, undefined);
    assert.equal(full.commits[1]?.key, "restAddress");
    assert.equal(full.commits[1]?.partial.buildingName, "힐스테이트");
    assert.equal(full.commits[1]?.partial.roomNo, "101동 102호");

    const hoOnly = parseIntakeStep("302호", "restAddress", "property");
    assert.equal(hoOnly.ok, true);
    assert.equal(hoOnly.partial.roomNo, "302호");

    const spokenHo = parseIntakeStep("백일호", "restAddress", "property");
    assert.equal(spokenHo.ok, true);
    assert.equal(spokenHo.partial.roomNo, "101호");

    const nameOnly = parseIntakeStep("힐스테이트", "restAddress", "property");
    assert.equal(nameOnly.ok, true);
    assert.equal(nameOnly.partial.buildingName, "힐스테이트");
    assert.equal(nameOnly.partial.roomNo, undefined);

    const twoWord = parseIntakeStep(
      "힐스테이트 리버파크 101동 102호",
      "restAddress",
      "property"
    );
    assert.equal(twoWord.ok, true);
    assert.equal(twoWord.partial.buildingName, "힐스테이트 리버파크");
    assert.equal(twoWord.partial.roomNo, "101동 102호");

    const afterJibun = parseIntakeStepChain(
      "힐스테이트 101동 102호",
      restIndex,
      "property",
      {
        location: {
          gu: "강동구",
          dong: "성내동",
          jibun: "111-1",
          options: [],
        },
      }
    );
    assert.equal(afterJibun.nextIndex, restIndex + 1);
    assert.equal(afterJibun.commits[0]?.partial.buildingName, "힐스테이트");
    assert.equal(afterJibun.commits[0]?.partial.roomNo, "101동 102호");

    const dongOnlyChain = parseIntakeStepChain(
      "힐스테이트 101동",
      restIndex,
      "property",
      {
        location: {
          gu: "강동구",
          dong: "성내동",
          jibun: "111-1",
          options: [],
        },
      }
    );
    assert.equal(dongOnlyChain.nextIndex, restIndex);
    assert.equal(dongOnlyChain.commits[0]?.partial.roomNo, "101동");

    const nameOnlyChain = parseIntakeStepChain(
      "힐스테이트",
      restIndex,
      "property",
      {
        location: {
          gu: "강동구",
          dong: "성내동",
          jibun: "111-1",
          options: [],
        },
      }
    );
    assert.equal(nameOnlyChain.nextIndex, restIndex);
    assert.equal(nameOnlyChain.commits[0]?.partial.buildingName, "힐스테이트");

    assert.equal(
      restAddressStepReadyToAdvance("힐스테이트 101동 103호", {
        buildingName: "힐스테이트",
        roomNo: "101동 103호",
        options: [],
      }),
      true
    );
    assert.equal(
      restAddressStepReadyToAdvance("힐스테이트 101동", {
        buildingName: "힐스테이트",
        roomNo: "101동",
        options: [],
      }),
      false
    );
    assert.equal(
      restAddressStepReadyToAdvance("힐스테이트", {
        buildingName: "힐스테이트",
        options: [],
      }),
      false
    );
    assert.equal(
      restAddressStepNeedsHold({
        buildingName: "힐스테이트",
        roomNo: "101동",
        options: [],
      }),
      true
    );
    assert.equal(
      restAddressStepNeedsHold({
        buildingName: "힐스테이트",
        roomNo: "101동 103호",
        options: [],
      }),
      false
    );

    const hoAfterDong = parseIntakeStepChain(
      "302호",
      restIndex,
      "property",
      {
        location: { gu: "강동구", dong: "성내동", options: [] },
      }
    );
    assert.equal(hoAfterDong.nextIndex, restIndex + 1);
    assert.equal(hoAfterDong.commits[0]?.partial.roomNo, "302호");
  });

  it("방·화장실이 같은 수여도 숫자·한글·붙여쓰기를 모두 정상 인식한다", () => {
    for (const kind of ["customer", "property"] as const) {
      for (const [text, count] of [
        ["방1 화1", 1], ["방1화1", 1], ["방 하나 화 하나", 1],
        ["방하나 화하나", 1], ["방1개화1개", 1], ["방일화일", 1],
        ["방 두개 화 두개", 2], ["방3화3", 3], ["방 하나 화장실 하나", 1],
      ] as const) {
        const result = parseIntakeStep(text, "roomBath", kind, { roomType: "오피스텔", options: [] });
        assert.equal(result.partial.roomCount, count, text);
        assert.equal(result.partial.bathroomCount, count, text);
        assert.equal(result.display, `방 ${count}개 · 화장실 ${count}개`, text);
        assert.equal(roomBathStepReadyToAdvance(text, result.partial), true, text);
        assert.equal(roomBathStepNeedsHold(result.partial, text), false, text);
        assert.equal(formatTalkRoomBathLivePreview(text), result.display, text);
      }
      for (const text of ["화1", "화하나", "화 하나", "화장실 하나", "하나"]) {
        const result = parseIntakeStep(text, "roomBath", kind, { roomType: "오피스텔", roomCount: 1, options: [] });
        assert.equal(result.partial.bathroomCount, 1, text);
        assert.equal(roomBathStepReadyToAdvance(text, result.partial), true, text);
      }
      for (const text of ["방1", "방1 화", "방하나 화", "방1 화장실"]) {
        const result = parseIntakeStep(text, "roomBath", kind);
        assert.equal(result.partial.roomCount, 1, text);
        assert.equal(result.partial.bathroomCount, undefined, text);
        assert.equal(roomBathStepReadyToAdvance(text, result.partial), false, text);
      }
    }
    for (const text of ["오피스텔 방1 화1 12평", "오피스텔 방하나 화하나 12평", "오피스텔 방1 화하나 12평"]) {
      const chain = parseIntakeStepChain(text, 0, "property", {});
      assert.equal(chain.commits[0]?.partial.roomType, "오피스텔", text);
      assert.equal(chain.commits[1]?.partial.roomCount, 1, text);
      assert.equal(chain.commits[1]?.partial.bathroomCount, 1, text);
      assert.equal(chain.commits[2]?.partial.usableArea, 12, text);
    }
    const interrupted = parseIntakeStep("방1 화", "roomBath", "property", { roomCount: 1, bathroomCount: 2, options: [] });
    assert.equal(interrupted.partial.bathroomCount, undefined);
    assert.equal(parseIntakeStep("방1화1", "roomBath", "property", {roomType: "3룸+", options: []}).ok, false);
    assert.equal(parseIntakeStep("방1화1", "roomBath", "property", {roomType: "투룸", options: []}).partial.roomCount, 2);
  });

  it("아파트는 유형 다음 칸에서 방·화를 받는다", () => {
    const room = parseIntakeStep("아파트", "roomType", "property");
    assert.equal(room.partial.roomType, "아파트");
    assert.equal(room.partial.roomCount, undefined);
    assert.equal(formatTalkRoomBathLivePreview("아파트"), "");
    const chain = parseIntakeStepChain("아파트 방 3 화 2", 0, "property", {});
    assert.equal(chain.commits[0]?.key, "roomType");
    assert.equal(chain.commits[1]?.key, "roomBath");
    const sinoGlued = parseIntakeStep("방삼화일", "roomBath", "property");
    assert.equal(sinoGlued.partial.roomCount, 3);
    assert.equal(sinoGlued.partial.bathroomCount, 1);
    assert.equal(sinoGlued.display, "방 3개 · 화장실 1개");
    const gluedFull = parseIntakeStep("방3개화장실1개", "roomBath", "property");
    assert.equal(gluedFull.partial.roomCount, 3);
    assert.equal(gluedFull.partial.bathroomCount, 1);
    assert.equal(
      formatTalkRoomBathLivePreview("방3개 화3개"),
      "방 3개 · 화장실 3개"
    );
    assert.equal(
      formatTalkRoomBathLivePreview("방3개 화장실1개"),
      "방 3개 · 화장실 1개"
    );
    const compact = parseIntakeStep("방3개 화1개", "roomBath", "property");
    assert.equal(compact.partial.roomCount, 3);
    assert.equal(compact.partial.bathroomCount, 1);
    assert.equal(compact.display, "방 3개 · 화장실 1개");
    const toilet = parseIntakeStep("방3 화장실1", "roomBath", "property");
    assert.equal(toilet.partial.roomCount, 3);
    assert.equal(toilet.partial.bathroomCount, 1);
    assert.equal(toilet.display, "방 3개 · 화장실 1개");
    const glued = parseIntakeStep("방3개화장실1개", "roomBath", "property");
    assert.equal(glued.partial.roomCount, 3);
    assert.equal(glued.partial.bathroomCount, 1);
    assert.equal(glued.display, "방 3개 · 화장실 1개");
    const short = parseIntakeStep("방3화1", "roomBath", "property");
    assert.equal(short.partial.roomCount, 3);
    assert.equal(short.partial.bathroomCount, 1);
    assert.equal(short.display, "방 3개 · 화장실 1개");
    const equalCounts = parseIntakeStep("방3개 화3개", "roomBath", "property");
    assert.equal(equalCounts.partial.roomCount, 3);
    assert.equal(equalCounts.partial.bathroomCount, 3);
    assert.equal(equalCounts.display, "방 3개 · 화장실 3개");
    const explicitBath3 = parseIntakeStep(
      "방3개 화장실3개",
      "roomBath",
      "property"
    );
    assert.equal(explicitBath3.partial.roomCount, 3);
    assert.equal(explicitBath3.partial.bathroomCount, 3);
    assert.equal(
      roomBathStepNeedsHold({ roomCount: 3, bathroomCount: undefined }),
      true
    );
    assert.equal(
      roomBathStepReadyToAdvance("방3개 화3개", {
        roomCount: 3,
        bathroomCount: 3,
      }),
      true
    );
    assert.equal(
      roomBathStepReadyToAdvance("방3개 화장실1개", {
        roomCount: 3,
        bathroomCount: 1,
      }),
      true
    );
    const toiletGlued = parseIntakeStep(
      "방3개 화장실한개",
      "roomBath",
      "property"
    );
    assert.equal(toiletGlued.partial.roomCount, 3);
    assert.equal(toiletGlued.partial.bathroomCount, 1);
    const toiletGluedBare = parseIntakeStep(
      "방3화장실하나",
      "roomBath",
      "property"
    );
    assert.equal(toiletGluedBare.partial.roomCount, 3);
    assert.equal(toiletGluedBare.partial.bathroomCount, 1);
    for (const [text, bath] of [
      ["방3화장실일", 1],
      ["방3화장실이", 2],
      ["방3화장실삼", 3],
      ["방3화장실사", 4],
      ["방3화장실오", 5],
    ] as const) {
      const row = parseIntakeStep(text, "roomBath", "property");
      assert.equal(row.partial.roomCount, 3, text);
      assert.equal(row.partial.bathroomCount, bath, text);
    }
    const stalePrior = parseIntakeStep("방3화장실", "roomBath", "property", {
      roomCount: 3,
      bathroomCount: 3,
      options: [],
    });
    assert.equal(stalePrior.partial.roomCount, 3);
    assert.equal(stalePrior.partial.bathroomCount, undefined);
    const toiletMid = parseIntakeStep("방3화장실", "roomBath", "property");
    assert.equal(toiletMid.partial.roomCount, 3);
    assert.equal(toiletMid.partial.bathroomCount, undefined);
    assert.equal(
      roomBathStepNeedsHold(toiletMid.partial, "방3화장실"),
      true
    );
    const roomBathWord = parseIntakeStep(
      "방하나 화장실하나",
      "roomBath",
      "property"
    );
    assert.equal(roomBathWord.partial.roomCount, 1);
    assert.equal(roomBathWord.partial.bathroomCount, 1);
    const geOnly = parseIntakeStep("한개", "roomBath", "property", {
      roomCount: 3,
      options: [],
    });
    assert.equal(geOnly.partial.roomCount, 3);
    assert.equal(geOnly.partial.bathroomCount, 1);
    const roomWord = parseIntakeStep("방 두개", "roomBath", "property");
    assert.equal(roomWord.partial.roomCount, 2);
    const noGe = parseIntakeStep("방 3 화장실 1", "roomBath", "property");
    assert.equal(noGe.partial.roomCount, 3);
    assert.equal(noGe.partial.bathroomCount, 1);
    const hwaOnly = parseIntakeStep("방 3 화 1", "roomBath", "property");
    assert.equal(hwaOnly.partial.roomCount, 3);
    assert.equal(hwaOnly.partial.bathroomCount, 1);
    const toiletWord = parseIntakeStep("방 3개 화장실 하나", "roomBath", "property");
    assert.equal(toiletWord.partial.roomCount, 3);
    assert.equal(toiletWord.partial.bathroomCount, 1);
    const bareAfterRoom = parseIntakeStep("방 3개 1", "roomBath", "property");
    assert.equal(bareAfterRoom.partial.roomCount, 3);
    assert.equal(bareAfterRoom.partial.bathroomCount, 1);
    const bathOnly = parseIntakeStep("화장실 1", "roomBath", "property", {
      roomCount: 3,
      options: [],
    });
    assert.equal(bathOnly.partial.roomCount, 3);
    assert.equal(bathOnly.partial.bathroomCount, 1);
    const loneNumber = parseIntakeStep("1", "roomBath", "property", {
      roomCount: 3,
      options: [],
    });
    assert.equal(loneNumber.partial.roomCount, 3);
    assert.equal(loneNumber.partial.bathroomCount, 1);
    const loneWord = parseIntakeStep("하나", "roomBath", "property", {
      roomCount: 2,
      options: [],
    });
    assert.equal(loneWord.partial.roomCount, 2);
    assert.equal(loneWord.partial.bathroomCount, 1);
    assert.equal(
      talkGuideSteps("property", "아파트", "매매").some((l) => l.key === "elevator"),
      false
    );
    assert.ok(
      talkGuideSteps("property", "원룸", "매매").some((l) => l.key === "elevator")
    );
    assert.ok(
      talkGuideSteps("property", "건물", "매매").some((l) => l.key === "elevator")
    );
  });

  it("토지·건물은 지목·건물종류를 받고 매매로 둔다", () => {
    const land = parseIntakeStepChain("토지 대 80평", 0, "property", {});
    assert.equal(land.commits[0]?.partial.roomType, "토지");
    assert.equal(land.commits[0]?.partial.dealType, "매매");
    assert.equal(land.commits[1]?.key, "landCategory");
    assert.equal(land.commits[1]?.partial.landCategory, "대");
    assert.equal(land.commits[2]?.key, "landArea");
    assert.equal(land.commits[2]?.partial.landArea, 80);
    const bldg = parseIntakeStep("근생", "buildingKind", "property");
    assert.equal(bldg.partial.buildingKind, "근생건물");
  });

  it("매도인 번호는 임대인 칸에 넣는다", () => {
    const step = parseIntakeStep(
      "매도인 010-9876-5432",
      "landlordPhone",
      "property"
    );
    assert.equal(step.ok, true);
    assert.equal(step.partial.landlordPhone, "010-9876-5432");
  });

  it("임차인·임대인 번호는 칸을 나눠 받는다", () => {
    const tenantIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "tenantPhone"
    );
    const landlordIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "landlordPhone"
    );
    const tenantOnly = parseIntakeStepChain(
      "임차인 010-1234-5678",
      tenantIndex,
      "property",
      {}
    );
    assert.equal(tenantOnly.commits[0]?.key, "tenantPhone");
    assert.equal(tenantOnly.nextIndex, landlordIndex);
    assert.equal(tenantOnly.commits[0]?.partial.tenantPhone, "010-1234-5678");

    const both = parseIntakeStepChain(
      "임차인 010-1234-5678 임대인 010-9876-5432",
      tenantIndex,
      "property",
      {}
    );
    assert.equal(both.commits.length, 2);
    assert.equal(both.commits[0]?.key, "tenantPhone");
    assert.equal(both.commits[1]?.key, "landlordPhone");
    assert.equal(both.commits[0]?.partial.tenantPhone, "010-1234-5678");
    assert.equal(both.commits[1]?.partial.landlordPhone, "010-9876-5432");
    assert.equal(both.nextIndex, landlordIndex + 1);

    const landlordOnly = parseIntakeStepChain(
      "임대인 010-9876-5432",
      landlordIndex,
      "property",
      { tenantPhone: { tenantPhone: "010-1234-5678", options: [] } }
    );
    assert.equal(landlordOnly.commits[0]?.key, "landlordPhone");
    assert.equal(landlordOnly.nextIndex, landlordIndex + 1);
    assert.equal(
      landlordOnly.commits[0]?.partial.landlordPhone,
      "010-9876-5432"
    );
  });

  it("대화 전화 칸은 휴대폰 11자리가 아니면 확정하지 않는다", () => {
    const incomplete = parseIntakeStep("010100101", "phone", "customer");
    assert.equal(incomplete.ok, false);

    const partial = parseIntakeStep("010-1234", "phone", "customer");
    assert.equal(partial.ok, false);

    const complete = parseIntakeStep("01011111259", "phone", "customer");
    assert.equal(complete.ok, true);
    assert.equal(complete.partial.phone, "010-1111-1259");

    const tenantIndex = INTAKE_GUIDE_STEPS.property.findIndex(
      (line) => line.key === "tenantPhone"
    );
    const shortTenant = parseIntakeStepChain(
      "임차인 010-100-101",
      tenantIndex,
      "property",
      {}
    );
    assert.equal(shortTenant.commits.length, 0);
  });

  it("잘못 합쳐진 전화 조각 뒤에 올바른 11자리가 오면 뒤 번호를 쓴다", () => {
    const merged = parseIntakeStep(
      "010 0101 1010 01011111285",
      "phone",
      "customer"
    );
    assert.equal(merged.ok, true);
    assert.equal(merged.partial.phone, "010-1111-1285");
  });
  it("신규 등록: 대화 단계 결과도 메시지 결과와 같은 초안 반영 경로를 쓴다", () => {
    const chain = parseIntakeStepChain(
      "원룸 10평 전세 보증금 2억 강동구 천호동",
      0,
      "property",
      {}
    );
    // 한 문장에 여러 칸이 있어도 단계 결과는 모두 저장되고, 화면 이동은 별도(`다음`)다.
    assert.ok(chain.commits.length >= 4);
    const fromTalk = buildIntakeFromSteps(
      Object.fromEntries(chain.commits.map((row) => [row.key, row.partial])),
      "property"
    );
    const fromMessage = parseIntakeText(
      "원룸 10평 전세 보증금 2억 강동구 천호동",
      "property"
    );
    const base = createEmptyProperty();
    const a = applyIntakeToProperty(base, fromTalk);
    const b = applyIntakeToProperty(base, fromMessage);
    assert.equal(a.dealType, b.dealType);
    assert.equal(a.roomType, b.roomType);
    assert.equal(a.deposit, b.deposit);
    assert.equal(a.address, b.address);
  });

  it("대화 가이드는 마지막 단계까지 카드 순서가 유지되고 이전 입력을 보존한다", () => {
    const guide = talkGuideSteps("property", "원룸", "전세");
    assert.equal(guide[0]?.key, "roomType");
    assert.equal(guide[1]?.key, "usableArea");
    assert.equal(guide.at(-1)?.key, "notes");
    const steps = {
      roomType: { display: "원룸", partial: { roomType: "원룸" as const, options: [] as string[] } },
    };
    assert.equal(guideStepComplete("roomType", steps.roomType, steps, "property"), true);
    assert.equal(guideStepComplete("usableArea", undefined, steps, "property"), false);
  });
  it("음성 카드: 필수 카드의 불완전 응답은 이동을 막고 선택 카드만 비울 수 있다", () => {
    const room = {
      display: "원룸",
      partial: { roomType: "원룸" as const, options: [] as string[] },
    };
    // 필수: 미입력·월세 금액 일부만
    assert.equal(talkCardLeaveCheck("property", "usableArea", { roomType: room }).ok, false);
    const partialMoney = {
      roomType: room,
      dealType: { display: "월세", partial: { dealType: "월세" as const, options: [] as string[] } },
      money: { display: "보증금 1억", partial: { deposit: 10000, options: [] as string[] } },
    };
    assert.equal(talkCardLeaveCheck("property", "money", partialMoney).ok, false);
    assert.equal(talkCardRecognitionDone("property", "money", partialMoney), false);
    // 선택: 고객명·고객 엘리베이터·나머지 주소·메모
    assert.equal(talkCardLeaveCheck("customer", "name", {}).ok, true);
    assert.equal(talkCardLeaveCheck("customer", "elevator", {}).ok, false);
    assert.equal(talkCardLeaveCheck("customer", "options", {}).ok, true);
    assert.equal(talkCardLeaveCheck("customer", "phone", {}).ok, false);
    assert.equal(talkCardLeaveCheck("property", "restAddress", {}).ok, true);
    assert.equal(talkCardLeaveCheck("property", "notes", {}).ok, true);
    assert.equal(talkCardLeaveCheck("property", "elevator", {}).ok, false);
  });

  it("음성 카드: 매물 연락처는 임차인·임대인 중 하나만 있으면 된다", () => {
    assert.equal(talkCardLeaveCheck("property", "tenantPhone", {}).ok, true);
    assert.equal(talkCardLeaveCheck("property", "landlordPhone", {}).ok, false);
    assert.equal(
      talkCardLeaveCheck("property", "landlordPhone", {
        tenantPhone: { display: "010-1234-5678" },
      }).ok,
      true
    );
    assert.equal(
      talkCardLeaveCheck("property", "landlordPhone", {
        landlordPhone: { display: "010-9876-5432" },
      }).ok,
      true
    );
  });

  it("음성 카드: 값이 모두 확정된 카드만 자동 정지 대상이다", () => {
    assert.equal(
      talkCardRecognitionDone("property", "roomType", {
        roomType: { display: "원룸", partial: { roomType: "원룸", options: [] } },
      }),
      true
    );
    assert.equal(talkCardRecognitionDone("property", "roomType", {}), false);
    // 월세 금액은 보증금·월세가 모두 있어야 완료
    assert.equal(
      talkCardRecognitionDone("property", "money", {
        dealType: { display: "월세", partial: { dealType: "월세", options: [] } },
        money: {
          display: "보증금 1억 월세 50",
          partial: { deposit: 10000, monthlyRent: 50, options: [] },
        },
      }),
      true
    );
    // 메모·여러 선호지역은 자동 정지하지 않고 정지/발화 종료로 확정
    assert.equal(
      talkCardRecognitionDone("property", "notes", {
        notes: { display: "남향", complete: true },
      }),
      false
    );
    assert.equal(
      talkCardRecognitionDone("customer", "location", {
        location: { display: "강동구 천호동", partial: { gu: "강동구", dong: "천호동", options: [] } },
      }),
      false
    );
    // 입주일은 시작일만이면 계속 듣는다
    assert.equal(
      talkCardRecognitionDone("property", "dates", {
        dates: { display: "9/15~", partial: { moveInFrom: "2027-09-15", options: [] } },
      }),
      false
    );
    assert.equal(
      talkCardRecognitionDone("property", "dates", {
        dates: {
          display: "9/15~10/1",
          partial: { moveInFrom: "2027-09-15", moveInTo: "2027-10-01", options: [] },
        },
      }),
      true
    );
  });
  it("음성 필수 판정: 무보증 월세는 보험을 요구하지 않고 금액 미확정이면 보존한다", () => {
    const noDeposit = talkInsuranceDepositOf({ deposit: 0, monthlyRent: 50, options: [] });
    assert.equal(noDeposit, 0);
    assert.equal(talkInsuranceDepositOf(undefined), undefined);
    assert.equal(talkInsuranceDepositOf({ monthlyRent: 50, options: [] }), undefined);
    const flags = { loan: "유" as const, parking: "무" as const, options: [] as string[] };
    assert.equal(flagsStepComplete(flags, "월세", "원룸", "customer", 0), true);
    assert.equal(flagsGuideCopy("customer", "월세", "원룸", 0).name, "대출 · 주차");
    // 보증금이 양수이거나 미확정이면 보험까지 필요
    assert.equal(flagsStepComplete(flags, "월세", "원룸", "customer", 5000), false);
    assert.equal(flagsStepComplete(flags, "월세", "원룸", "customer", undefined), false);
    assert.equal(flagsStepComplete(flags, "전세", "원룸", "customer", 0), false);
    // guideStepComplete도 실제 금액을 사용한다
    const steps = {
      roomType: { display: "원룸", partial: { roomType: "원룸" as const, options: [] as string[] } },
      dealType: { display: "월세", partial: { dealType: "월세" as const, options: [] as string[] } },
      money: { display: "보증금 0 월세 50", partial: { deposit: 0, monthlyRent: 50, options: [] as string[] } },
      flags: { display: "대출필요 - 주차불필요", partial: flags },
    };
    assert.equal(guideStepComplete("flags", steps.flags, steps, "customer"), true);
  });

  it("음성 필수 판정: 건물 매수 고객에게 대출 질문을 강제하지 않는다", () => {
    const keys = talkGuideSteps("customer", "건물", "매매").map((l) => l.key);
    assert.equal(keys.includes("flags"), false);
    assert.equal(flagsStepComplete({ options: [] }, "매매", "건물", "customer"), true);
    // 매물(건물)은 기존처럼 대출만 묻는다
    assert.equal(flagsStepComplete({ options: [] }, "매매", "건물", "property"), false);
    assert.equal(flagsStepComplete({ loan: "유", options: [] }, "매매", "건물", "property"), true);
  });

  it("음성 필수 판정: 방·화장실 단계는 needsRoomBathCounts와 같은 유형에 적용한다", () => {
    for (const room of ["투룸", "3룸+", "오피스텔", "아파트"] as const) {
      assert.equal(talkNeedsRoomBathStep(room), true, room);
      assert.equal(
        talkGuideSteps("property", room, "매매").some((l) => l.key === "roomBath"),
        true,
        room
      );
    }
    for (const room of ["원룸", "상가", "토지"] as const) {
      assert.equal(talkNeedsRoomBathStep(room), false, room);
    }
    // 투룸은 방 수가 2로 정해져 화장실만 있으면 완료
    const two = {
      roomType: { display: "투룸", partial: { roomType: "투룸" as const, roomCount: 2, options: [] as string[] } },
      roomBath: { display: "화장실 1", partial: { bathroomCount: 1, options: [] as string[] } },
    };
    assert.equal(guideStepComplete("roomBath", two.roomBath, two, "property"), true);
    const apt = {
      roomType: { display: "아파트", partial: { roomType: "아파트" as const, options: [] as string[] } },
      roomBath: { display: "화장실 1", partial: { bathroomCount: 1, options: [] as string[] } },
    };
    assert.equal(guideStepComplete("roomBath", apt.roomBath, apt, "property"), false);
  });

  it("음성 필수 판정: 날짜는 시작일만으로 자동 정지하지 않고 범위·협의만 확정한다", () => {
    const only = {
      dates: { display: "9/15~", partial: { moveInFrom: "2027-09-15", moveInTo: "2027-09-15", options: [] as string[] } },
    };
    assert.equal(talkCardRecognitionDone("property", "dates", only), false);
    assert.equal(talkCardLeaveCheck("property", "dates", only).ok, true);
    assert.equal(
      talkCardRecognitionDone("property", "dates", {
        dates: { display: "협의", partial: { moveInNegotiable: true, options: [] as string[] } },
      }),
      true
    );
    assert.equal(
      talkCardRecognitionDone("property", "dates", {
        dates: {
          display: "9/15~10/1",
          partial: { moveInFrom: "2027-09-15", moveInTo: "2027-10-01", options: [] as string[] },
        },
      }),
      true
    );
  });

  it("음성 필수 판정: 정지 없이 반영해도 마지막 메모가 입력 결과에 들어간다", () => {
    // 모달은 메모 확정 시 stepsRef에 이 모양의 행을 동기적으로 넣고 같은 이벤트에서 읽는다.
    const built = buildIntakeFromSteps(
      stepPartialsFromRecords({
        roomType: { display: "원룸", partial: { roomType: "원룸", options: [] } },
        notes: { display: "남향 저층", partial: { notes: "남향 저층", options: [] } },
      }),
      "property"
    );
    assert.equal(built.notes, "남향 저층");
  });
  it("음성 방 수 검증: 투룸은 방 2 고정, 3룸+는 방 3 이상, 화장실은 양수", () => {
    const check = (
      roomType: "투룸" | "3룸+",
      text: string,
      priorRoomCount?: number
    ) => {
      const prior = { roomType, ...(priorRoomCount ? { roomCount: priorRoomCount } : {}), options: [] as string[] };
      const parsed = parseIntakeStep(text, "roomBath", "property", prior);
      const steps = {
        roomType: { display: roomType, partial: prior },
        roomBath: { display: parsed.display, partial: parsed.partial },
      };
      return {
        parsed,
        complete: guideStepComplete("roomBath", steps.roomBath, steps, "property"),
        done: talkCardRecognitionDone("property", "roomBath", steps),
      };
    };
    const two = check("투룸", "화장실 1개", 2);
    assert.equal(two.parsed.ok, true);
    assert.equal(two.parsed.partial.roomCount, 2);
    assert.equal(two.parsed.partial.bathroomCount, 1);
    assert.equal(two.complete && two.done, true);
    // 투룸에서 다른 방 수를 말해도 2로 고정
    assert.equal(check("투룸", "방 1 화장실 1", 2).parsed.partial.roomCount, 2);
    // 3룸+: 방 2 화 1 거부 → 방 3 화 1 허용
    const rejected = check("3룸+", "방 2 화장실 1");
    assert.equal(rejected.parsed.ok, false);
    assert.equal(rejected.complete, false);
    const accepted = check("3룸+", "방 3 화장실 1");
    assert.equal(accepted.parsed.ok, true);
    assert.equal(accepted.complete && accepted.done, true);
    // 화장실 0·미입력은 완료가 아니다
    assert.equal(roomBathCountsValid("투룸", 2, 0), false);
    assert.equal(roomBathCountsValid("투룸", undefined, 1), true);
    assert.equal(roomBathCountsValid("3룸+", 2, 1), false);
    assert.equal(roomBathCountsValid("3룸+", 3, undefined), false);
    assert.equal(roomBathCountsValid("아파트", 1, 1), true);
  });
});

describe("무보증 월세 음성·메시지 입력", () => {
  const prior = { roomType: "원룸" as const, dealType: "월세" as const, options: [] as string[] };

  it("명시한 보증금 없음과 양수 월세는 거래가액 완료, 월세액만은 미확정이다", () => {
    const none = parseIntakeStep("보증금 없음 월세 50", "money", "property", prior);
    assert.equal(none.ok, true);
    assert.equal(none.partial.depositNone, true);
    assert.equal(none.partial.deposit, 0);
    assert.equal(none.partial.monthlyRent, 50);
    assert.equal(moneyFieldsComplete(none.partial, "월세"), true);
    const rentOnly = parseIntakeStep("월세 50", "money", "property", prior);
    assert.equal(rentOnly.partial.depositNone, undefined);
    assert.equal(moneyFieldsComplete(rentOnly.partial, "월세"), false);
  });

  it("보증금 없음을 먼저 말하면 월세액이 올 때까지 완료가 아니고, 양수 보증금은 무보증을 취소한다", () => {
    const first = parseIntakeStep("보증금 없음", "money", "property", prior);
    assert.equal(first.ok, true);
    assert.equal(moneyFieldsComplete(first.partial, "월세"), false);
    const second = parseIntakeStep("월세 45", "money", "property", { ...prior, ...first.partial });
    assert.equal(second.partial.depositNone, true);
    assert.equal(moneyFieldsComplete(second.partial, "월세"), true);
    const positive = parseIntakeStep("보증금 1000 월세 45", "money", "property", { ...prior, ...first.partial });
    assert.equal(positive.partial.depositNone, undefined);
    assert.equal(positive.partial.deposit, 1000);
  });

  it("무보증이면 보증보험을 요구하지 않고 결과 병합에도 유지된다", () => {
    const money = parseIntakeStep("무보증 월세 50", "money", "property", prior);
    assert.equal(talkInsuranceDepositOf(money.partial), 0);
    const built = buildIntakeFromSteps({ money: money.partial }, "property");
    assert.equal(built.depositNone, true);
    assert.equal(built.deposit, 0);
    // 이전의 무보증이 양수 보증금으로 덮인다
    const overwritten = buildIntakeFromSteps(
      { money: money.partial, flags: { deposit: 3000, options: [] } },
      "property"
    );
    assert.equal(overwritten.depositNone, undefined);
  });
});

describe("음성 옵션 질문(8-21-1)", () => {
  const keys = (room: string, deal: "매매" | "전세" | "월세", kind: "property" | "customer" = "property") =>
    talkGuideSteps(kind, room, deal).map((l) => l.key);

  it("주거용은 유형×거래 3종 모두 엘리베이터 다음에 옵션을 묻는다", () => {
    for (const room of ["원룸", "투룸", "3룸+", "오피스텔"]) {
      for (const deal of ["매매", "전세", "월세"] as const) {
        const k = keys(room, deal);
        assert.ok(k.includes("options"), `${room}/${deal}`);
        // 엘리베이터를 묻는 유형은 바로 다음, 생략하는 유형(오피스텔 등)은 대출·보증·주차 다음
        const prev = k.includes("elevator") ? k.indexOf("elevator") : k.indexOf("flags");
        assert.equal(k.indexOf("options"), prev + 1, `${room}/${deal}`);
      }
    }
    // 엘리베이터를 생략하는 유형도 옵션은 묻는다
    for (const deal of ["매매", "전세", "월세"] as const) {
      assert.ok(keys("아파트", deal).includes("options"), `아파트/${deal}`);
    }
  });

  it("상가·사무실·토지·건물과 고객은 옵션 질문을 생략한다", () => {
    for (const room of ["상가", "사무실", "토지", "건물"]) {
      assert.ok(!keys(room, "매매").includes("options"), room);
    }
    assert.ok(!keys("원룸", "월세", "customer").includes("options"));
  });

  it("옵션을 말하면 있음, 없음이라고 하면 명시적 없음, 말하지 않으면 미인식이다", () => {
    const yes = parseIntakeStep("옵션 에어컨 세탁기", "options", "property");
    assert.equal(yes.ok, true);
    assert.deepEqual(yes.partial.options, ["에어컨", "세탁기"]);
    assert.equal(yes.partial.optionsNone, undefined);
    assert.equal(yes.display, "옵션 에어컨 · 세탁기");

    for (const none of ["옵션 없음", "없음", "없어요", "옵션 없어요", "무"]) {
      const r = parseIntakeStep(none, "options", "property");
      assert.equal(r.ok, true, none);
      assert.deepEqual(r.partial.options, [], none);
      assert.equal(r.partial.optionsNone, true, none);
      assert.equal(r.display, "옵션 없음");
    }
    // 있음만, 무관한 말, 빈 응답은 미인식 — 있음/없음을 임의로 확정하지 않는다
    for (const unknown of ["옵션 있음", "있어요", "남향 저층", "주차 불가"]) {
      assert.equal(parseIntakeStep(unknown, "options", "property").ok, false, unknown);
    }
  });

  it("고객 조건은 필요와 무관을 받고 희망 옵션도 무관으로 답할 수 있다", () => {
    for (const [key, label] of [
      ["loan", "대출"], ["insurance", "보증보험"], ["parking", "주차"], ["elevator", "엘리베이터"],
    ] as const) {
      assert.equal(parseIntakeStep(`${label} 필요`, key, "customer").partial[key], "유");
      assert.equal(parseIntakeStep(`${label} 무관`, key, "customer").partial[key], "무");
      assert.equal(parseIntakeStep(`${label} 불필요`, key, "customer").partial[key], "무");
      assert.equal(parseIntakeStep("필요해요.", key, "customer").partial[key], "유");
      assert.equal(parseIntakeStep("무관이요.", key, "customer").partial[key], "무");
      assert.equal(parseIntakeStep("가능.", key, "property").partial[key], "유");
      assert.equal(parseIntakeStep("불가.", key, "property").partial[key], "무");
    }
    const noOptions = parseIntakeStep("옵션 무관", "options", "customer");
    assert.equal(noOptions.partial.optionsNone, true);
    assert.equal(noOptions.display, "옵션 무관");
    assert.equal(parseIntakeStep("무관.", "options", "customer").partial.optionsNone, true);
    assert.equal(parseIntakeStep("무관.", "name", "customer").ok, false);
    assert.equal(parseIntakeStep("무관", "elevator", "property").ok, false);
  });

  it("앞 질문의 부정 응답을 다음 희망 옵션의 무관으로 확정하지 않는다", () => {
    const options = { splitConditions: true };
    const steps = {
      roomType: { roomType: "원룸" as const },
      dealType: { dealType: "전세" as const },
    };
    const guide = talkGuideSteps("customer", "원룸", "전세", options);
    const elevator = guide.findIndex((line) => line.key === "elevator");
    for (const speech of ["무관", "엘리베이터 무관 무관", "엘리베이터 필요 없음"]) {
      const result = parseIntakeStepChain(speech, elevator, "customer", steps, new Date(), options);
      assert.deepEqual(result.commits.map((row) => row.key), ["elevator"]);
    }
    const explicit = parseIntakeStepChain(
      "엘리베이터 무관 옵션 무관", elevator, "customer", steps, new Date(), options
    );
    assert.deepEqual(explicit.commits.map((row) => row.key), ["elevator", "options"]);
    assert.equal(explicit.commits[1]?.partial.optionsNone, true);
  });

  it("12월에 말한 2월 입주 희망일에 이듬해 연도까지 표시한다", () => {
    const today = new Date(2026, 11, 17);
    const single = parseIntakeStep("2월 3일", "dates", "customer", undefined, today);
    assert.equal(single.partial.moveInFrom, "2027-02-03");
    assert.equal(single.display, "2027년 2월 3일");
    const range = parseIntakeStep("12월 28일부터 1월 2일까지", "dates", "customer", undefined, today);
    assert.equal(range.display, "2026년 12월 28일 ~ 2027년 1월 2일");
  });

  it("바로 뒤에서 부정한 옵션은 제외하고 나머지는 인식한다", () => {
    assert.deepEqual(parseTalkOptionsStep("에어컨 없고 세탁기 있어요").options, ["세탁기"]);
    // 특정 옵션만 부정한 응답은 전체 없음이 아니다 — 옵션 없음으로 확정하지 않고 다시 묻는다
    const onlyNegated = parseTalkOptionsStep("옵션 에어컨 없음");
    assert.deepEqual(onlyNegated.options, []);
    assert.equal(onlyNegated.none, false);
    assert.equal(parseIntakeStep("에어컨 없음", "options", "property").ok, false);
  });

  it("음성 옵션 칸도 콜론 표기의 전체 없음은 인식하고 특정 옵션 부정·무관한 없음은 확정하지 않는다", () => {
    for (const t of ["옵션: 없음", "옵션 : 없음", "옵션：없음"]) {
      const r = parseIntakeStep(t, "options", "property");
      assert.equal(r.ok, true, t);
      assert.equal(r.partial.optionsNone, true, t);
    }
    for (const t of ["옵션: 에어컨 없음", "주차: 없음", "엘베 : 무"]) {
      assert.equal(parseIntakeStep(t, "options", "property").ok, false, t);
    }
  });

  it("옵션 칸은 옵션을 말했거나 명시적 없음일 때만 완료다", () => {
    assert.equal(optionsStepComplete(undefined), false);
    assert.equal(optionsStepComplete({ options: [] }), false);
    assert.equal(optionsStepComplete({ options: [], optionsNone: true }), true);
    assert.equal(optionsStepComplete({ options: ["침대"] }), true);
    assert.equal(guideStepComplete("options", { partial: { options: [] } }, {}, "property"), false);
    assert.equal(talkCardLeaveCheck("property", "options", {}).ok, false);
  });

  it("옵션을 말하면 이전 없음이 취소되고 없음은 이전 옵션을 비운다", () => {
    const built = buildIntakeFromSteps({ options: { options: ["침대"] } }, "property");
    assert.deepEqual(built.options, ["침대"]);
    assert.equal(built.optionsNone, undefined);
    const none = buildIntakeFromSteps({ options: { options: [], optionsNone: true } }, "property");
    assert.deepEqual(none.options, []);
    assert.equal(none.optionsNone, true);
  });

  it("PRG1: 임차인 번호 뒤 매매를 골라도 신규 매물 대화에서만 번호를 유지한다", () => {
    const steps = {
      tenantPhone: { tenantPhone: "010-1111-2222" },
      dealType: { dealType: "매매" as const },
    };
    const legacy = buildIntakeFromSteps(steps, "property");
    assert.equal(legacy.tenantPhone, undefined);
    const card = buildIntakeFromSteps(steps, "property", { keepTenantPhoneOnSale: true });
    assert.equal(card.tenantPhone, "010-1111-2222");
    assert.equal(card.dealType, "매매");
    const customer = buildIntakeFromSteps(steps, "customer", { keepTenantPhoneOnSale: true });
    assert.equal(customer.tenantPhone, undefined);
  });

  it("적용: 없음은 기존 선택을 정리하고, 말하지 않은 경우는 기존 값을 보존한다", () => {
    const base = { ...createEmptyProperty(), roomType: "원룸" as const, options: ["침대"] };
    const none = applyIntakeToProperty(base, { options: [], optionsNone: true, notes: "" });
    assert.deepEqual(none.options, []);
    const silent = applyIntakeToProperty(base, { options: [], notes: "" });
    assert.deepEqual(silent.options, ["침대"]);
    const more = applyIntakeToProperty(base, { options: ["세탁기"], notes: "" });
    assert.deepEqual(more.options, ["침대", "세탁기"]);
  });

  it("체인: 엘리베이터 뒤 같은 발화의 옵션을 이어서 채우고, 무관한 남은 말은 옵션을 확정하지 않는다", () => {
    const steps = {
      roomType: { roomType: "원룸" as const, options: [] as string[] },
      dealType: { dealType: "월세" as const, options: [] as string[] },
    };
    const guide = talkGuideSteps("property", "원룸", "월세");
    const elevIdx = guide.findIndex((l) => l.key === "elevator");
    const withOpt = parseIntakeStepChain("엘베 유 옵션 에어컨", elevIdx, "property", steps);
    assert.deepEqual(withOpt.commits.map((c) => c.key), ["elevator", "options"]);
    const noOpt = parseIntakeStepChain("엘베 유", elevIdx, "property", steps);
    assert.deepEqual(noOpt.commits.map((c) => c.key), ["elevator"]);
  });
});

describe("9-b 신규 고객 대화 카드 — 이름 없이 전화번호", () => {
  it("전화번호만 말하면 고객명 칸을 건너뛰고 전화번호로 받는다", () => {
    const chain = parseIntakeStepChain("010 1234 5678", 0, "customer", {}, new Date(), {
      skipNameForPhone: true,
    });
    assert.deepEqual(chain.commits.map((c) => c.key), ["phone"]);
    assert.equal(chain.commits[0].partial.phone, "010-1234-5678");
  });

  it("옵션을 켜지 않으면(기존 고객 편집 등) 기존 동작 그대로 — 고객명 칸에서 멈춘다", () => {
    const chain = parseIntakeStepChain("010 1234 5678", 0, "customer", {});
    assert.deepEqual(chain.commits.map((c) => c.key), []);
  });

  it("토지 지목은 선택 — 비워도 카드를 넘어갈 수 있다", () => {
    const steps = { roomType: { display: "토지", partial: { roomType: "토지" as const, options: [], notes: "" } } };
    assert.equal(talkCardLeaveCheck("customer", "landCategory", steps as never).ok, true);
  });

  it("이름+번호는 두 칸 모두, 이름만은 고객명만 받는다", () => {
    const both = parseIntakeStepChain("홍길동 010 1234 5678", 0, "customer", {}, new Date(), {
      skipNameForPhone: true,
    });
    assert.deepEqual(both.commits.map((c) => c.key), ["name", "phone"]);
    const nameOnly = parseIntakeStepChain("홍길동", 0, "customer", {});
    assert.deepEqual(nameOnly.commits.map((c) => c.key), ["name"]);
  });

  it("매물 입력에는 영향이 없다", () => {
    const chain = parseIntakeStepChain("010 1234 5678", 0, "property", {});
    assert.deepEqual(chain.commits, []);
  });

  it("유형·방·화장실·평형을 한 번에 말해도 한 카드 키로 나뉘어 받는다", () => {
    const chain = parseIntakeStepChain("아파트 방3 화장실2 25평", 3, "customer", { dealType: { dealType: "월세" } });
    assert.deepEqual(chain.commits.map((c) => c.key), ["roomType", "roomBath", "usableArea"]);
  });
});

describe("12-b 고객 대화 금액·평형", () => {
  const today = new Date("2026-12-12");
  const monthly: [string, number, number][] = [
    ["3000에50", 3000, 50],
    ["3000에 50", 3000, 50],
    ["3천에 50", 3000, 50],
    ["1억에 100", 10000, 100],
  ];
  for (const [text, deposit, rent] of monthly) {
    it(`월세 선택 뒤 금액 카드 "${text}" → ${deposit}/${rent}`, () => {
      const r = parseIntakeStep(text, "money", "customer", { dealType: "월세" }, today);
      assert.ok(r.ok);
      assert.equal(r.partial.deposit, deposit);
      assert.equal(r.partial.monthlyRent, rent);
    });
  }
  it("전세 선택 뒤 같은 문자열은 월액이 없다", () => {
    const r = parseIntakeStep("3000에 50", "money", "customer", { dealType: "전세" }, today);
    assert.ok(r.ok);
    assert.equal(r.partial.dealType, "전세");
    assert.equal(r.partial.monthlyRent, undefined);
  });
  for (const deal of ["전세", "매매"] as const) {
    for (const text of ["2억부터 3억까지", "2억~3억"]) {
      it(`${deal} 한 번에 말한 "${text}" → 20000~30000`, () => {
        const r = parseIntakeStep(text, "money", "customer", { dealType: deal }, today);
        assert.ok(r.ok);
        assert.equal(r.partial.deposit, 20000);
        assert.equal(r.partial.depositTo, 30000);
      });
    }
  }
  it("두 번 나눠 말한 전세 2억부터 → 3억까지도 그대로 합친다", () => {
    const a = parseIntakeStep("2억부터", "money", "customer", { dealType: "전세" }, today);
    const b = parseIntakeStep("3억까지", "money", "customer", { dealType: "전세", ...a.partial }, today);
    assert.equal(b.partial.deposit, 20000);
    assert.equal(b.partial.depositTo, 30000);
  });
  it("금액 뒤 지역은 지역 칸으로 이어지고 월액을 넘기지 않는다", () => {
    const g = talkGuideSteps("customer", "아파트", "월세").map((l) => l.key);
    const chain = parseIntakeStepChain(
      "3000에 50 역삼동",
      g.indexOf("money"),
      "customer",
      { roomType: { roomType: "아파트" }, dealType: { dealType: "월세" } },
      today
    );
    const money = chain.commits.find((c) => c.key === "money");
    assert.equal(money?.partial.deposit, 3000);
    assert.equal(money?.partial.monthlyRent, 50);
    const loc = chain.commits.find((c) => c.key === "location");
    assert.equal(loc?.partial.places?.[0]?.dong, "역삼동");
  });

  const areaIdx = () => talkGuideSteps("customer", "아파트", "월세").findIndex((l) => l.key === "usableArea");
  const typed = { roomType: { roomType: "아파트" as const }, roomBath: { roomCount: 3, bathroomCount: 2 } };
  for (const [text, want] of [["25", 25], ["25.5", 25.5], ["25평", 25], ["25 평형", 25]] as const) {
    it(`평형 칸 단독 "${text}" → ${want}평`, () => {
      const chain = parseIntakeStepChain(text, areaIdx(), "customer", typed, today);
      assert.equal(chain.commits[0]?.key, "usableArea");
      assert.equal(chain.commits[0]?.partial.usableArea, want);
    });
  }
  for (const kind of ["customer", "property"] as const) {
    for (const [text, want] of [["25", 25], ["25.", 25], ["25.5", 25.5], ["이십오", 25], ["이십 오", 25], ["스물다섯", 25], ["이십오평", 25], ["25요", 25], ["백이십", 120]] as const) {
      it(`${kind} 평형 칸 단독 "${text}" → ${want}평`, () => {
        const index = talkGuideSteps(kind, "아파트", "월세").findIndex((line) => line.key === "usableArea");
        const result = parseIntakeStepChain(text, index, kind, typed, today);
        assert.equal(result.commits[0]?.key, "usableArea");
        assert.equal(result.commits[0]?.partial.usableArea, want);
        assert.equal(result.commits.length, 1);
      });
    }
  }
  it("82㎡는 기존처럼 평으로 환산", () => {
    const chain = parseIntakeStepChain("82㎡", areaIdx(), "customer", typed, today);
    assert.ok(Math.abs((chain.commits[0]?.partial.usableArea ?? 0) - 24.8) < 0.1);
  });
  it("0·비정상 값·방화장실 발화는 평형으로 받지 않는다", () => {
    for (const text of ["0", "1500", "방 3 화장실 2"]) {
      const chain = parseIntakeStepChain(text, areaIdx(), "customer", typed, today);
      assert.equal(chain.commits.some((c) => c.key === "usableArea"), false, text);
    }
  });
  it("유형·방·화장실과 함께 말한 체인의 끝 숫자는 평형으로 받지 않는다", () => {
    const g = talkGuideSteps("customer", "아파트", "월세").map((l) => l.key);
    const chain = parseIntakeStepChain("아파트 방3 화2 25", g.indexOf("roomType"), "customer", {}, today);
    assert.equal(chain.commits.some((c) => c.key === "usableArea"), false);
  });
  it("평형 칸 밖(직접 호출)에서는 단위 없는 숫자를 받지 않는다", () => {
    assert.equal(parseIntakeStep("25", "usableArea", "customer", { roomType: "아파트" }, today).ok, false);
  });
});

describe("11-b 매매 고객 대화 flags", () => {
  it("주거 매매 flags는 대출만, 주차 포함 발화에서도 주차를 받지 않는다", () => {
    const r = parseIntakeStep("대출 필요 주차 필요", "flags", "customer", { roomType: "아파트", dealType: "매매" });
    assert.ok(r.ok);
    assert.equal(r.partial.loan, "유");
    assert.equal(r.partial.parking, undefined);
    assert.ok(flagsStepComplete({ loan: "유" }, "매매", "아파트", "customer"));
    assert.equal(flagsGuideCopy("customer", "매매", "아파트").name, "대출");
  });
  it("상가·사무실 매매는 flags 줄이 없고 엘리베이터는 남는다", () => {
    for (const room of ["상가", "사무실"] as const) {
      const keys = talkGuideSteps("customer", room, "매매").map((l) => l.key);
      assert.ok(!keys.includes("flags"));
      assert.ok(keys.includes("elevator"));
    }
  });
  it("임대는 기존처럼 주차를 묻고 받는다", () => {
    const keys = talkGuideSteps("customer", "상가", "월세").map((l) => l.key);
    assert.ok(keys.includes("flags"));
    const r = parseIntakeStep("주차 필요", "flags", "customer", { roomType: "상가", dealType: "월세" });
    assert.equal(r.partial.parking, "유");
  });
  it("사무실 매매 메모 예시에서 주차 대수를 뺀다", () => {
    const notes = talkGuideSteps("customer", "사무실", "매매").find((l) => l.key === "notes");
    assert.ok(!(notes?.example ?? "").includes("주차"));
    const rent = talkGuideSteps("customer", "사무실", "월세").find((l) => l.key === "notes");
    assert.match(rent?.example ?? "", /주차/);
  });
});

const prgCardIds = (steps: Parameters<typeof propertyTalkCards>[0]) =>
  propertyTalkCards(steps).map((c) => c.id);

describe("신규 매물 대화 — 관리비 질문", () => {
  const rent = {
    roomType: { roomType: "아파트" as const, options: [] },
    dealType: { dealType: "월세" as const, options: [] },
  };
  const opts = { splitConditions: true, keepSaleTenant: true, requireContactRole: true };
  const at = (steps: Parameters<typeof propertyTalkCards>[0], key: string) =>
    talkGuideSteps("property", steps.roomType?.roomType, steps.dealType?.dealType, opts).findIndex((l) => l.key === key);
  const say = (text: string, key: string, steps: Parameters<typeof propertyTalkCards>[0] = rent) =>
    parseIntakeStepChain(text, at(steps, key), "property", steps, new Date(), opts).commits;

  it("전세·월세만 금액 바로 뒤에 묻고 매매·토지·고객·구형 가이드는 묻지 않는다", () => {
    for (const deal of ["전세", "월세"] as const) {
      const card = propertyTalkCards({ ...rent, dealType: { dealType: deal, options: [] } }).find((c) => c.id === "money");
      assert.deepEqual(card?.voiceKeys, ["money", "maintenance"], deal);
    }
    const sale = propertyTalkCards({ ...rent, dealType: { dealType: "매매", options: [] } }).find((c) => c.id === "money");
    assert.deepEqual(sale?.voiceKeys, ["money"]);
    assert.ok(!talkGuideSteps("property", "토지", "월세", opts).some((l) => l.key === "maintenance"));
    assert.ok(!talkGuideSteps("customer", "아파트", "월세", opts).some((l) => l.key === "maintenance"));
    assert.ok(!talkGuideSteps("property", "아파트", "월세").some((l) => l.key === "maintenance"));
  });

  it("금액·없음을 만원 단위로 읽는다", () => {
    const cases: [string, number][] = [
      ["15만원", 15], ["15", 15], ["15만 원이요", 15], ["십오만원", 15], ["관리비 15만원", 15], ["관리비는 이십만 원입니다", 20],
      ["월 7만원", 7], ["한 달에 10만원", 10], ["150,000원", 15], ["150000원", 15], ["만원", 1], ["10만 5천원", 11], ["네 15만원", 15],
      ["없음", 0], ["없어요.", 0], ["관리비 없음", 0], ["관리비는 없습니다", 0], ["0원", 0], ["무료", 0],
    ];
    for (const [text, fee] of cases) {
      const row = say(text, "maintenance")[0];
      assert.equal(row?.key, "maintenance", text);
      assert.equal(row?.partial.maintenanceFee, fee, text);
    }
    assert.equal(say("15만원", "maintenance")[0]?.display, "관리비 15만원");
    assert.equal(say("없음", "maintenance")[0]?.display, "관리비 없음");
  });

  it("관리비로 볼 수 없는 말은 받지 않고 다시 묻는다", () => {
    for (const text of ["음", "모르겠어요", "3억", "1월 5일", "보증금", "5천원", "이천만원"]) {
      assert.deepEqual(say(text, "maintenance"), [], text);
    }
  });

  it("금액과 함께 말한 관리비는 관리비 답으로 옮기고 금액에는 남기지 않는다", () => {
    for (const [text, fee] of [["보증금 5000 월세 120 관리비 15만원", 15], ["보증금 5000 월세 120 관리비 없음", 0]] as const) {
      const rows = Object.fromEntries(say(text, "money").map((r) => [r.key, r]));
      assert.equal(rows.maintenance?.partial.maintenanceFee, fee, text);
      assert.equal(rows.money?.partial.maintenanceFee, undefined, text);
      assert.equal(rows.money?.partial.monthlyRent, 120, text);
      assert.ok(!rows.money?.display.includes("관리"), text);
    }
    assert.deepEqual(say("보증금 5000 월세 120", "money").map((r) => r.key), ["money"]);
  });

  it("관리비까지 답해야 금액 카드의 입력 필요가 사라지고 확인 화면으로 넘어간다", () => {
    const money = { ...rent, money: { deposit: 5000, monthlyRent: 120, dealType: "월세" as const, options: [] } };
    assert.deepEqual(propertyTalkCardMissing(money, "money"), ["maintenance"]);
    const done = { ...money, maintenance: { maintenanceFee: 0, options: [] } };
    assert.deepEqual(propertyTalkCardMissing(done, "money"), []);
    assert.equal(buildIntakeFromSteps(done, "property", { splitConditions: true }).maintenanceFee, 0);
    const sale = { ...done, dealType: { dealType: "매매" as const, options: [] } };
    assert.equal(buildIntakeFromSteps(sale, "property", { splitConditions: true }).maintenanceFee, undefined);
  });
});

describe("PRG1 신규 매물 대화 카드", () => {
  it("거래종류 → 유형 → 금액 → 주소 → 날짜 → 조건 → 연락처 → 추가내용 순서로 거친다", () => {
    const list = prgCardIds({
      roomType: { roomType: "원룸", options: [] },
      dealType: { dealType: "월세", options: [] },
    });
    assert.deepEqual(list, [
      "deal",
      "type",
      "money",
      "address",
      "moveIn",
      "conditions",
      "contact",
      "memo",
    ]);
  });

  it("토지·건물은 거래종류 카드를 생략하고 토지는 날짜·조건도 생략한다", () => {
    const land = prgCardIds({ roomType: { roomType: "토지", dealType: "매매", options: [] } });
    assert.ok(!land.includes("deal"));
    assert.ok(!land.includes("moveIn"));
    assert.ok(!land.includes("conditions"));
    assert.equal(land[0], "type");
    assert.deepEqual(land.slice(-2), ["contact", "memo"]);
    const building = prgCardIds({ roomType: { roomType: "건물", dealType: "매매", options: [] } });
    assert.ok(!building.includes("deal"));
    assert.ok(!building.includes("moveIn"));
    assert.ok(building.includes("conditions"));
  });

  it("각 카드가 받는 음성 키는 기존 파서 키이고 연락처는 임차인 → 임대인 순이다", () => {
    const cards = propertyTalkCards({
      roomType: { roomType: "원룸", options: [] },
      dealType: { dealType: "전세", options: [] },
    });
    const byId = Object.fromEntries(cards.map((c) => [c.id, c.voiceKeys]));
    assert.deepEqual(byId.contact, ["tenantPhone", "landlordPhone"]);
    assert.deepEqual(byId.deal, ["dealType"]);
    assert.deepEqual(byId.address, ["location", "restAddress"]);
    assert.deepEqual(byId.moveIn, ["dates"]);
    assert.deepEqual(byId.conditions, ["loan", "insurance", "parking", "elevator", "options"]);
    assert.deepEqual(byId.memo, ["notes"]);
    assert.equal(propertyTalkCardOfVoiceKey("money"), "money");
    assert.equal(propertyTalkCardOfVoiceKey("share" as IntakeStepKey), null);
  });

  it("신규 매매 카드는 연락처에서 임차인(선택)과 매도인을 모두 묻고 구형 가이드는 매도인만 묻는다", () => {
    const cards = propertyTalkCards({
      roomType: { roomType: "원룸", options: [] },
      dealType: { dealType: "매매", options: [] },
    });
    assert.deepEqual(cards.find((c) => c.id === "contact")?.voiceKeys, [
      "tenantPhone",
      "landlordPhone",
    ]);
    const legacy = talkGuideSteps("property", "원룸", "매매").map((l) => l.key);
    assert.ok(!legacy.includes("tenantPhone"));
    const fresh = talkGuideSteps("property", "원룸", "매매", { keepSaleTenant: true });
    assert.ok(fresh.some((l) => l.key === "tenantPhone"));
    assert.equal(fresh.find((l) => l.key === "landlordPhone")?.name, "매도인 전화번호");
  });

  it("매매 신규 카드: 역할을 말한 번호만 받고 숫자만으로 최초 역할을 추정하지 않는다", () => {
    const steps = {
      roomType: { roomType: "원룸" as const, options: [] },
      dealType: { dealType: "매매" as const, options: [] },
    };
    const guide = talkGuideSteps("property", "원룸", "매매", { keepSaleTenant: true });
    const idx = guide.findIndex((l) => l.key === "tenantPhone");
    const opts = { requireContactRole: true, keepSaleTenant: true };
    const tenant = parseIntakeStepChain("임차인 010-1234-5678", idx, "property", steps, new Date(), opts);
    assert.equal(tenant.commits[0]?.key, "tenantPhone");
    assert.equal(tenant.commits[0]?.partial.tenantPhone, "010-1234-5678");
    const bare = parseIntakeStepChain("010-1234-5678", idx, "property", steps, new Date(), opts);
    assert.equal(bare.commits.length, 0);
    const picked = parseIntakeStepChain("010-1234-5678", idx, "property", steps, new Date(), {
      ...opts,
      rolelessFor: "tenantPhone",
    });
    assert.equal(picked.commits[0]?.key, "tenantPhone");
    const seller = parseIntakeStepChain("매도인 010-9876-5432", idx, "property", steps, new Date(), opts);
    assert.equal(seller.commits[0]?.key, "landlordPhone");
  });

  it("매매 임차인 번호는 신규 인계에서만 보존한다", () => {
    const steps = {
      roomType: { roomType: "원룸" as const, options: [] },
      dealType: { dealType: "매매" as const, options: [] },
      tenantPhone: { tenantPhone: "010-1234-5678", options: [] },
      landlordPhone: { landlordPhone: "010-9876-5432", options: [] },
    };
    assert.equal(buildIntakeFromSteps(steps, "property").tenantPhone, undefined);
    const fresh = buildIntakeFromSteps(steps, "property", { keepTenantPhoneOnSale: true });
    assert.equal(fresh.tenantPhone, "010-1234-5678");
    assert.equal(fresh.landlordPhone, "010-9876-5432");
  });

  it("연락처는 한 개만 입력해도 카드가 막지 않는다", () => {
    const steps = {
      roomType: { roomType: "원룸" as const, options: [] },
      dealType: { dealType: "매매" as const, options: [] },
      landlordPhone: { landlordPhone: "010-9876-5432", options: [] },
    };
    assert.deepEqual(propertyTalkCardMissing(steps, "contact"), []);
  });

  it("연락처와 금액은 각각 필수이며 다른 카드의 누락과 분리한다", () => {
    const base = {
      roomType: { roomType: "원룸" as const, options: [] },
      dealType: { dealType: "전세" as const, options: [] },
    };
    assert.deepEqual(propertyTalkCardMissing(base, "contact"), ["contacts"]);
    assert.ok(propertyTalkCardMissing(base, "money").includes("deposit"));
    const withMoney = {
      ...base,
      money: { deposit: 10000, dealType: "전세" as const, options: [] },
    };
    assert.ok(!propertyTalkCardMissing(withMoney, "money").includes("deposit"));
    assert.equal(propertyTalkFirstBlockedCard(withMoney, "money")?.id === "money", false);
  });

  it("구조 주소 누락은 대화 카드에서 막지 않는다(확인 화면의 기존 검증이 표시)", () => {
    const steps = {
      roomType: { roomType: "원룸" as const, options: [] },
      dealType: { dealType: "전세" as const, options: [] },
      location: { gu: "강동구", dong: "성내동", jibun: "111-1", options: [] },
    };
    assert.ok(!propertyTalkCardMissing(steps, "address").includes("unitAddress"));
  });

  it("짧은 질문별 예시를 쓴다", () => {
    assert.equal(propertyTalkExample("dealType", "전세"), undefined);
    assert.equal(propertyTalkExample("roomType"), undefined);
    assert.equal(propertyTalkExample("money", "월세"), "보증금 3000 · 월세 50");
    assert.equal(propertyTalkExample("location"), "강동구 성내동 111-1");
    assert.equal(propertyTalkExample("restAddress"), "101동 1203호");
    assert.equal(propertyTalkExample("landlordPhone", "매매"), "010-9876-5432");
    assert.equal(propertyTalkExample("loan"), "대출 가능 또는 불가");
    assert.equal(propertyTalkExample("insurance"), "보증보험 가능 또는 불가");
    assert.equal(propertyTalkExample("parking"), "주차 가능 또는 불가");
    assert.equal(propertyTalkExample("elevator"), "엘리베이터 유 또는 무");
    assert.equal(propertyTalkExample("options"), "에어컨, 세탁기 또는 옵션 없음");
    assert.equal(propertyTalkExample("notes"), undefined);
  });

  it("고객·매물 대화에서 거래, 유형, 방·화장실, 평형의 예시를 각각 안내한다", () => {
    for (const kind of ["customer", "property"] as const) {
      const lines = talkGuideSteps(kind, "아파트", "전세");
      const example = (key: string) => lines.find((line) => line.key === key)?.example;
      assert.equal(example("dealType"), "매매, 전세, 월세");
      assert.match(example("roomType") ?? "", /아파트, 2룸, 3룸, 원룸/);
      assert.equal(example("roomBath"), "방 3개 화장실 1개 또는 방3 화1");
      assert.equal(example("usableArea"), "25 또는 25평");
      if (kind === "customer") assert.equal(example("location"), "강동구 성내동");
      assert.equal(talkGuideSteps(kind, "투룸", "전세").find((line) => line.key === "roomBath")?.example, "화장실 1개");
    }
  });

  it("유형·거래가 바뀌어 질문이 사라져도 같은 카드의 첫 질문에 머문다", () => {
    const keys = talkGuideSteps("property", "토지", "매매").map((l) => l.key);
    assert.equal(resolvePropertyTalkIndexAfterGuideChange(keys, "roomType"), keys.indexOf("roomType"));
    assert.equal(resolvePropertyTalkIndexAfterGuideChange(keys, "dealType"), null);
  });
});

describe("PRG1 연락처 역할 선택", () => {
  const tenantIndex = talkGuideSteps("property").findIndex((l) => l.key === "tenantPhone");
  const landlordIndex = talkGuideSteps("property").findIndex((l) => l.key === "landlordPhone");
  const run = (
    text: string,
    index: number,
    opts?: { requireContactRole?: boolean; rolelessFor?: IntakeStepKey }
  ) => parseIntakeStepChain(text, index, "property", {}, new Date(), opts);

  it("역할을 말하지 않은 번호는 임의로 배정하지 않는다", () => {
    assert.equal(run("010-1234-5678", tenantIndex, { requireContactRole: true }).commits.length, 0);
    assert.equal(run("010-1234-5678", landlordIndex, { requireContactRole: true }).commits.length, 0);
    assert.equal(run("번호는 010-1234-5678", tenantIndex, { requireContactRole: true }).commits.length, 0);
  });

  it("사용자가 직접 고른 칸에는 역할 없는 번호를 받는다", () => {
    const tenant = run("010-1234-5678", tenantIndex, {
      requireContactRole: true,
      rolelessFor: "tenantPhone",
    });
    assert.equal(tenant.commits[0]?.key, "tenantPhone");
    assert.equal(tenant.commits[0]?.partial.tenantPhone, "010-1234-5678");
    const landlord = run("010-9876-5432", landlordIndex, {
      requireContactRole: true,
      rolelessFor: "landlordPhone",
    });
    assert.equal(landlord.commits[0]?.key, "landlordPhone");
    assert.equal(landlord.commits[0]?.partial.landlordPhone, "010-9876-5432");
  });

  it("역할이 명시된 번호는 임차인·임대인 칸에 각각 반영한다", () => {
    const both = run("임차인 010-1234-5678 임대인 010-9876-5432", tenantIndex, {
      requireContactRole: true,
    });
    assert.equal(both.commits[0]?.partial.tenantPhone, "010-1234-5678");
    assert.equal(both.commits[1]?.partial.landlordPhone, "010-9876-5432");
  });

  it("임대인만 말하면 임차인 칸을 건너뛰고 임대인 칸으로 받는다", () => {
    const chain = run("임대인 010-9876-5432", tenantIndex, { requireContactRole: true });
    assert.equal(chain.commits.length, 1);
    assert.equal(chain.commits[0]?.key, "landlordPhone");
    assert.equal(chain.commits[0]?.partial.landlordPhone, "010-9876-5432");
  });

  it("옵션을 주지 않은 기존 호출(고객·구형 매물)은 그대로 동작한다", () => {
    assert.equal(run("010-1234-5678", tenantIndex).commits[0]?.key, "tenantPhone");
  });
});

describe("조건 필요/무관 답 인식", () => {
  /** 값이 정해진 항목만 비교한다 */
  const yesNo = (text: string, kind: "customer" | "property") =>
    Object.fromEntries(Object.entries(parseAllYesNoFields(text, kind)).filter(([, v]) => v !== undefined));
  const prior = { dealType: "전세" as const, roomType: "원룸" as const, deposit: 20000, options: [] };

  it("`필요 없어요`는 필요가 아니라 무관(고객)·불가(매물)로 읽는다", () => {
    for (const answer of ["필요 없어요", "필요없어요", "필요없음", "필요 없습니다"]) {
      const customer = parseIntakeStep(answer, "loan", "customer", prior);
      assert.equal(customer.ok, true, answer);
      assert.equal(customer.partial.loan, "무", answer);
      const property = parseIntakeStep(answer, "parking", "property", prior);
      assert.equal(property.ok, true, answer);
      assert.equal(property.partial.parking, "무", answer);
    }
    assert.deepEqual(yesNo("대출 필요 보증보험 필요 없어요", "customer"), { loan: "유", insurance: "무" });
    assert.deepEqual(yesNo("대출필요없음 주차필요", "customer"), { loan: "무", parking: "유" });
  });

  it("항목명 뒤 조사(은·는·이·가)가 있어도 값을 읽는다", () => {
    assert.deepEqual(yesNo("주차는 필요하고 엘베는 무관", "customer"), { parking: "유", elevator: "무" });
    assert.deepEqual(yesNo("엘베는 필요해요", "customer"), { elevator: "유" });
    assert.deepEqual(yesNo("대출은 불필요해요", "customer"), { loan: "무" });
    assert.deepEqual(yesNo("주차가 안 돼요", "property"), { parking: "무" });
    assert.equal(parseIntakeStep("보증보험은 가능해요", "insurance", "property", prior).partial.insurance, "유");
  });

  it("말끝 변형과 맞장구가 붙은 단독 답도 읽는다", () => {
    for (const answer of ["필요해", "필요하다", "네 필요해요", "예 필요"]) {
      assert.equal(parseIntakeStep(answer, "loan", "customer", prior).partial.loan, "유", answer);
      assert.equal(parseIntakeStep(answer, "elevator", "customer", prior).partial.elevator, "유", answer);
      assert.equal(parseIntakeStep(answer, "parking", "property", prior).partial.parking, "유", answer);
    }
    for (const answer of ["무관해", "상관없어", "상관 없어요"]) {
      assert.equal(parseIntakeStep(answer, "insurance", "customer", prior).partial.insurance, "무", answer);
    }
    for (const answer of ["무관이요", "무관해", "상관없어요", "필요 없어요", "네 무관"]) {
      const r = parseIntakeStep(answer, "options", "customer", prior);
      assert.equal(r.ok, true, answer);
      assert.equal(r.display, "옵션 무관", answer);
    }
    // 단독 `네`는 어느 값인지 알 수 없어 받지 않는다
    assert.equal(parseIntakeStep("네", "loan", "customer", prior).ok, false);
  });

  it("음성 엔진이 보낸 `피료`를 `필요`로 읽는다", () => {
    for (const answer of ["피료", "네 피료해요"]) {
      assert.equal(parseIntakeStep(answer, "loan", "customer", prior).partial.loan, "유", answer);
      assert.equal(parseIntakeStep(answer, "elevator", "customer", prior).partial.elevator, "유", answer);
      assert.equal(parseIntakeStep(answer, "parking", "property", prior).partial.parking, "유", answer);
    }
    assert.equal(parseIntakeStep("보증보험 피료", "insurance", "customer", prior).partial.insurance, "유");
    for (const answer of ["피료 없어요", "불피료"]) {
      assert.equal(parseIntakeStep(answer, "loan", "customer", prior).partial.loan, "무", answer);
      assert.equal(parseIntakeStep(answer, "parking", "property", prior).partial.parking, "무", answer);
    }
    const flags = parseIntakeStep("대출 피료 보증보험 피료 없어요 주차 피료", "flags", "customer", prior);
    assert.equal(flags.partial.loan, "유");
    assert.equal(flags.partial.insurance, "무");
    assert.equal(flags.partial.parking, "유");
    // 자유 입력(옵션명)은 바꾸지 않는다
    assert.equal(parseIntakeStep("피료", "notes", "customer", prior).partial.notes, "피료");
  });

  it("기존 단독 답·줄임말·희망 문장 처리는 그대로다", () => {
    assert.equal(parseIntakeStep("필요", "loan", "customer", prior).partial.loan, "유");
    assert.equal(parseIntakeStep("무관", "parking", "customer", prior).partial.parking, "무");
    assert.equal(parseIntakeStep("무관", "elevator", "customer", prior).partial.elevator, "무");
    assert.deepEqual(yesNo("주차가", "customer"), { parking: "유" });
    assert.deepEqual(yesNo("엘베는 없어도 되는데", "customer"), {});
    assert.deepEqual(yesNo("엘베는 있으면 좋고", "customer"), {});
  });
});
