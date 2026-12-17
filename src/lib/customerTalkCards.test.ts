import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseIntakeStep } from "./intakeSteps.ts";
import {
  customerTalkCardMissing,
  customerTalkFirstBlockedCard,
  customerTalkCards,
  customerTalkDraft,
  customerTalkOverview,
  resolveTalkIndexAfterGuideChange,
  type TalkStepPartials,
} from "./customerTalkCards.ts";
import {
  customerMissingFields,
  customerSteps,
  stepFieldsOf,
  visibleCustomerConditions,
} from "./registrationReview.ts";
import { firstMissingInStep } from "./registrationFlow.ts";

const ids = (s: TalkStepPartials) => customerTalkCards(s).map((c) => c.id);
const place = { places: [{ gu: "강동구", dong: "성내동" }] };

const apartmentMonthly: TalkStepPartials = {
  name: { name: "홍길동" },
  phone: { phone: "01012345678" },
  roomType: { roomType: "아파트" },
  roomBath: { roomCount: 3, bathroomCount: 2 },
  usableArea: { usableArea: 25 },
  dealType: { dealType: "월세" },
  money: { deposit: 1000, monthlyRent: 50 },
  location: place,
  dates: { moveInFrom: "2027-03-05", moveInTo: "2027-03-10" },
  // 보증금이 있는 월세는 보증보험도 답해야 한다
  flags: { loan: "무", insurance: "무", parking: "유" },
  elevator: { elevator: "유" },
  notes: { notes: "남향" },
};

describe("customerTalkCards — 직접 입력 슬라이드와 같은 구성", () => {
  it("일반 주거는 최대 8장이며 직접 입력과 같은 id·순서", () => {
    const cards = customerTalkCards(apartmentMonthly);
    assert.deepEqual(
      cards.map((c) => c.id),
      ["deal", "type", "money", "location", "moveIn", "conditions", "contact", "memo"]
    );
    assert.ok(cards.length <= 8);
    const direct = customerSteps(customerTalkDraft(apartmentMonthly)).map((s) => s.id);
    assert.deepEqual(ids(apartmentMonthly), direct);
  });

  it("카드 안에서 받는 음성 키는 유형·거래에 맞게 적용되는 것만", () => {
    const byId = Object.fromEntries(customerTalkCards(apartmentMonthly).map((c) => [c.id, c.voiceKeys]));
    assert.deepEqual(byId.contact, ["name", "phone"]);
    assert.deepEqual(byId.type, ["roomType", "roomBath", "usableArea"]);
    assert.deepEqual(byId.deal, ["dealType"]);
    assert.deepEqual(byId.money, ["money"]);
    assert.deepEqual(byId.conditions, ["loan", "insurance", "parking", "elevator", "options"]);
    assert.deepEqual(byId.memo, ["notes"]);
  });

  it("유형 미정일 때도 카드 목록이 직접 입력과 같다", () => {
    const early: TalkStepPartials = { phone: { phone: "01012345678" } };
    assert.deepEqual(ids(early), customerSteps(customerTalkDraft(early)).map((s) => s.id));
  });

  it("토지: 거래종류 생략·입주일·조건 카드 생략", () => {
    const land: TalkStepPartials = {
      phone: { phone: "01012345678" },
      roomType: { roomType: "토지" },
      landCategory: { landCategory: "대" },
      money: { deposit: 50000 },
      location: place,
      notes: { notes: "" },
    };
    const cards = customerTalkCards(land);
    assert.deepEqual(
      cards.map((c) => c.id),
      customerSteps(customerTalkDraft(land)).map((s) => s.id)
    );
    assert.ok(!ids(land).includes("moveIn"));
    assert.ok(!ids(land).includes("conditions"));
    assert.ok(!cards.some((c) => c.id === "deal"));
    assert.deepEqual(cards.find((c) => c.id === "money")?.voiceKeys, ["money"]);
  });

  it("건물: 입주일 유지, 조건 카드는 엘리베이터만", () => {
    const building: TalkStepPartials = {
      phone: { phone: "01012345678" },
      roomType: { roomType: "건물" },
      buildingKind: { buildingKind: "상가주택" },
      money: { deposit: 100000 },
      location: place,
    };
    const cards = customerTalkCards(building);
    assert.deepEqual(cards.map((c) => c.id), customerSteps(customerTalkDraft(building)).map((s) => s.id));
    assert.ok(ids(building).includes("moveIn"));
    assert.deepEqual(cards.find((c) => c.id === "conditions")?.voiceKeys, ["elevator"]);
  });

  it("상가·사무실: 대출 생략, 단 카드 id는 직접 입력과 같다", () => {
    for (const roomType of ["상가", "사무실"] as const) {
      const s: TalkStepPartials = { ...apartmentMonthly, roomType: { roomType } };
      assert.deepEqual(ids(s), customerSteps(customerTalkDraft(s)).map((x) => x.id), roomType);
    }
  });
});

describe("customerTalkOverview — 필수 누락 판정", () => {
  it("모두 채우면 누락이 없다", () => {
    const o = customerTalkOverview(apartmentMonthly);
    assert.deepEqual(o.missing, []);
    for (const id of Object.keys(o.missingByCard)) assert.deepEqual(o.missingByCard[id], []);
  });

  it("연락처 카드는 이름이 선택이고 전화번호는 필수다", () => {
    const s: TalkStepPartials = { phone: { phone: "01012345678" } };
    assert.deepEqual(customerTalkCardMissing(s, "contact"), []);
    const nameOnly: TalkStepPartials = { name: { name: "홍길동" } };
    assert.deepEqual(customerTalkCardMissing(nameOnly, "contact"), ["phone"]);
    assert.ok(customerTalkOverview(nameOnly).missing.includes("phone"));
  });

  it("유형 적용 시 자동으로 채운 방·화장실 기본값이 미인식 값을 대신하지 않는다", () => {
    const noBath: TalkStepPartials = { phone: { phone: "01012345678" }, roomType: { roomType: "아파트" } };
    const m = customerTalkCardMissing(noBath, "type");
    assert.ok(m.includes("bathroomCount"), `누락: ${m.join(",")}`);
    assert.ok(m.includes("roomCount"));
    // 일부 응답: 방만 말했으면 화장실이 남는다
    const partial: TalkStepPartials = { ...noBath, roomBath: { roomCount: 2 } };
    const pm = customerTalkCardMissing(partial, "type");
    assert.ok(pm.includes("bathroomCount") && !pm.includes("roomCount"));
  });

  it("투룸은 방 수 2 고정 — 화장실만 말하면 방은 누락이 아니다", () => {
    const s: TalkStepPartials = {
      phone: { phone: "01012345678" },
      roomType: { roomType: "투룸" },
      roomBath: { bathroomCount: 1 },
      usableArea: { usableArea: 12 },
    };
    const m = customerTalkCardMissing(s, "type");
    assert.ok(!m.includes("roomCount") && !m.includes("bathroomCount"));
  });

  it("거래 미정이면 거래 카드가 막고, 월세는 월세액까지 필요", () => {
    const base: TalkStepPartials = { ...apartmentMonthly, dealType: undefined, money: undefined };
    assert.ok(customerTalkCardMissing(base, "deal").includes("dealType"));
    assert.ok(customerTalkCardMissing(base, "money").length > 0);
    const rentMissing: TalkStepPartials = {
      ...apartmentMonthly,
      money: { deposit: 1000 },
    };
    assert.ok(customerTalkCardMissing(rentMissing, "money").includes("monthlyRent"));
  });

  it("월세에서 명시적 무보증은 보증금 누락이 아니다", () => {
    const s: TalkStepPartials = {
      ...apartmentMonthly,
      money: { depositNone: true, monthlyRent: 50 },
    };
    assert.deepEqual(customerTalkCardMissing(s, "money"), []);
  });

  it("전세보증보험은 보증금 조건이 확정되면 조건 카드에서 필수", () => {
    const s: TalkStepPartials = {
      ...apartmentMonthly,
      dealType: { dealType: "전세" },
      money: { deposit: 20000 },
      flags: { loan: "무", parking: "유" },
    };
    const m = customerTalkCardMissing(s, "conditions");
    assert.ok(m.includes("insurance"), `누락: ${m.join(",")}`);
    const done: TalkStepPartials = { ...s, flags: { loan: "무", insurance: "유", parking: "유" } };
    assert.deepEqual(customerTalkCardMissing(done, "conditions"), []);
  });

  it("유형이 바뀌어 적용되지 않는 카드의 누락은 새 목록에서 사라진다(토지 전환)", () => {
    const before = customerTalkOverview(apartmentMonthly);
    assert.ok("conditions" in before.missingByCard);
    const toLand = customerTalkOverview({ ...apartmentMonthly, roomType: { roomType: "토지" } });
    assert.ok(!("conditions" in toLand.missingByCard));
    assert.ok(!("moveIn" in toLand.missingByCard));
  });
});

describe("customerTalkOverview — 직접 입력 함수와 대조", () => {
  const types = ["원룸", "투룸", "3룸+", "오피스텔", "아파트", "상가", "사무실", "건물", "토지"] as const;
  const deals: { dealType?: "월세" | "전세" | "매매"; money: Record<string, unknown> }[] = [
    { dealType: "월세", money: { deposit: 1000, monthlyRent: 50 } },
    { dealType: "월세", money: { depositNone: true, monthlyRent: 50 } },
    { dealType: "전세", money: { deposit: 20000 } },
    { dealType: "매매", money: { deposit: 50000 } },
    { money: {} },
  ];
  const baths = [undefined, { roomCount: 1 }, { bathroomCount: 1 }, { roomCount: 3, bathroomCount: 2 }];

  it("유형·거래·금액·방/화장실 응답 조합에서 전체 누락·카드별 첫 누락·조건 질문이 직접 입력과 같다", () => {
    let checked = 0;
    for (const roomType of types) {
      for (const d of deals) {
        for (const bath of baths) {
          const steps: TalkStepPartials = {
            phone: { phone: "01012345678" },
            roomType: { roomType },
            roomBath: bath,
            dealType: d.dealType ? { dealType: d.dealType } : undefined,
            money: d.money,
            flags: { loan: "무" },
          };
          const o = customerTalkOverview(steps);
          const label = `${roomType}/${d.dealType ?? "-"}/${JSON.stringify(d.money)}/${JSON.stringify(bath)}`;
          assert.deepEqual(o.missing, customerMissingFields(o.draft), label);
          assert.deepEqual(o.visibleConditions, visibleCustomerConditions(o.draft), label);
          const fields = stepFieldsOf(o.cards);
          for (const card of o.cards) {
            assert.equal(
              o.missingByCard[card.id][0] ?? null,
              firstMissingInStep(o.missing, fields, card.id),
              `${label}/${card.id}`
            );
          }
          checked += 1;
        }
      }
    }
    assert.equal(checked, types.length * deals.length * baths.length);
  });

  it("월세는 보증금이 있을 때만 보증보험 질문이 적용되고 무보증이면 빠진다", () => {
    const withDeposit = customerTalkOverview(apartmentMonthly);
    assert.ok(withDeposit.conditions.includes("insurance"));
    const none = customerTalkOverview({
      ...apartmentMonthly,
      money: { depositNone: true, monthlyRent: 50 },
      flags: { loan: "무", parking: "유" },
    });
    assert.ok(!none.conditions.includes("insurance"));
    assert.deepEqual(none.missingByCard.conditions, []);
  });

  it("상가·사무실은 대출 질문이 없고 건물은 엘리베이터만 표시한다", () => {
    for (const roomType of ["상가", "사무실"] as const) {
      const o = customerTalkOverview({ ...apartmentMonthly, roomType: { roomType }, flags: undefined, elevator: undefined });
      assert.ok(!o.conditions.includes("loan"), roomType);
    }
    const b = customerTalkOverview({
      phone: { phone: "01012345678" },
      roomType: { roomType: "건물" },
      buildingKind: { buildingKind: "상가주택" },
      money: { deposit: 100000 },
    });
    assert.deepEqual(b.cards.find((c) => c.id === "conditions")?.voiceKeys, ["elevator"]);
    assert.deepEqual(b.visibleConditions, visibleCustomerConditions(b.draft));
  });
});

describe("resolveTalkIndexAfterGuideChange — 유형 변경 시 보던 질문 유지", () => {
  const before = ["name", "phone", "roomType", "usableArea", "dealType", "money"] as const;
  // 아파트로 확정되면 방·화장실 질문이 끼어든다
  const after = ["name", "phone", "roomType", "roomBath", "usableArea", "dealType", "money"] as const;

  it("보던 질문이 남아 있으면 그 질문의 새 위치(분할 발화로 다음 질문으로 옮긴 뒤에도 되돌아가지 않는다)", () => {
    assert.equal(resolveTalkIndexAfterGuideChange(after, "usableArea"), 4);
    assert.equal(resolveTalkIndexAfterGuideChange(after, "roomBath"), 3);
    assert.equal(resolveTalkIndexAfterGuideChange(before, "usableArea"), 3);
  });

  it("질문이 없어졌으면 같은 카드의 첫 질문으로", () => {
    // 토지로 바뀌면 평형 질문이 사라지고 지목이 생긴다
    const land = ["name", "phone", "roomType", "landCategory", "money"] as const;
    assert.equal(resolveTalkIndexAfterGuideChange(land, "usableArea"), 2);
    assert.equal(resolveTalkIndexAfterGuideChange(land, "roomBath"), 2);
  });

  it("카드가 아예 사라졌거나 기준이 없으면 null(호출부 기본 처리)", () => {
    assert.equal(resolveTalkIndexAfterGuideChange(["name", "phone"], "money"), null);
    assert.equal(resolveTalkIndexAfterGuideChange(after, undefined), null);
  });
});

describe("12-a 수동 다음 — 필수·선택·보존", () => {
  const full: TalkStepPartials = { name: { name: "홍길동" }, phone: { phone: "01012345678" } };
  it("전화번호 없이 연락처 카드를 마칠 수 없다", () => {
    assert.deepEqual(customerTalkCardMissing({} as TalkStepPartials, "contact"), ["phone"]);
    assert.deepEqual(customerTalkCardMissing(full, "contact"), []);
    assert.ok(customerTalkOverview({} as TalkStepPartials).missing.includes("phone"));
  });
  it("앞 카드의 필수 누락이 있으면 그 카드에서 막는다(뒤 카드에서 다음을 눌러도)", () => {
    const noDeal: TalkStepPartials = { phone: { phone: "01012345678" } };
    assert.equal(customerTalkFirstBlockedCard(noDeal, "deal")?.id, "deal");
    assert.equal(customerTalkFirstBlockedCard(noDeal, "contact")?.id, "deal");
    assert.equal(customerTalkFirstBlockedCard(apartmentMonthly, "contact"), null);
  });
  it("메모는 선택이라 비어 있어도 마지막 카드를 막지 않는다", () => {
    assert.deepEqual(customerTalkCardMissing(apartmentMonthly, "memo"), []);
  });
  it("자동 이동 결정 함수를 더 이상 내보내지 않는다", async () => {
    const mod = await import("./customerTalkCards.ts");
    assert.equal("customerTalkMoveDecision" in mod, false);
  });
});

describe("9-c 분할 발화·유형 변경", () => {
  it("2억부터 → 3억까지는 하한을 유지하고 상한으로 합친다", () => {
    const a = parseIntakeStep("2억부터", "money", "customer", { dealType: "전세" }, new Date());
    assert.ok(a.ok);
    const b = parseIntakeStep("3억까지", "money", "customer", { dealType: "전세", ...a.partial }, new Date());
    assert.ok(b.ok);
    assert.equal(b.partial.deposit, 20000);
    assert.equal(b.partial.depositTo, 30000);
  });
  it("월세 입력 뒤 토지로 바꾸면 매매로 정리되고 월세액이 남지 않는다", () => {
    const s: TalkStepPartials = {
      phone: { phone: "01012345678" },
      roomType: { roomType: "토지" },
      dealType: { dealType: "월세" },
      money: { dealType: "월세", deposit: 1000, monthlyRent: 55 },
    };
    const d = customerTalkDraft(s);
    assert.equal(d.dealType, "매매");
    assert.ok(!d.monthlyRent && !d.monthlyRentTo);
  });
});

describe("10-b 거래종류 → 유형 → 금액 순서", () => {
  it("유형을 모르면 거래종류가 먼저이고 금액은 유형 뒤다", () => {
    const early: TalkStepPartials = { phone: { phone: "01012345678" } };
    assert.deepEqual(ids(early).slice(0, 4), ["deal", "type", "money", "location"]);
  });
  it("거래종류·금액 카드는 확정돼도 자동 이동 없이 같은 카드 필수 판정만 통과한다", () => {
    const withDeal: TalkStepPartials = { phone: { phone: "01012345678" }, dealType: { dealType: "월세" } };
    assert.deepEqual(customerTalkCardMissing(withDeal, "deal"), []);
    assert.deepEqual(customerTalkCardMissing(apartmentMonthly, "money"), []);
    // 값이 바뀌지 않고 그대로 보존된다
    assert.equal(customerTalkDraft(apartmentMonthly).deposit, apartmentMonthly.money?.deposit);
  });
  it("월세를 먼저 말한 뒤 토지로 바꾸면 거래종류 카드가 사라지고 매매로 확정된다", () => {
    const s: TalkStepPartials = {
      phone: { phone: "01012345678" },
      dealType: { dealType: "월세" },
      roomType: { roomType: "토지" },
    };
    assert.ok(!ids(s).includes("deal"));
    assert.equal(customerTalkDraft(s).dealType, "매매");
  });
});

describe("10 보완 — 임대 금액 정리·복귀·확인 행", () => {
  for (const deal of ["월세", "전세"] as const) {
    for (const room of ["토지", "건물"] as const) {
      it(`${deal} 기록 뒤 ${room}로 바뀌면 보증금 범위·월세가 매매가로 이어지지 않는다`, () => {
        const s: TalkStepPartials = {
          phone: { phone: "01012345678" },
          dealType: { dealType: deal },
          roomType: { roomType: room },
          money: { deposit: 1000, depositTo: 2000, monthlyRent: 50, monthlyRentTo: 80 },
        };
        const d = customerTalkDraft(s);
        assert.equal(d.dealType, "매매");
        assert.ok(!d.deposit && !d.depositTo && !d.monthlyRent && !d.monthlyRentTo);
        assert.ok(customerTalkCardMissing(s, "money").length > 0);
      });
    }
  }
  it("매매로 말한 뒤 토지로 바뀌면 새로 말한 매매가는 유지된다", () => {
    const s: TalkStepPartials = {
      phone: { phone: "01012345678" },
      dealType: { dealType: "매매" },
      roomType: { roomType: "토지" },
      money: { deposit: 50000, depositTo: 60000 },
    };
    const d = customerTalkDraft(s);
    assert.equal(d.deposit, 50000);
    assert.equal(d.depositTo, 60000);
  });
  it("앞 카드(거래종류)가 비면 막힌 첫 카드로 돌아간다", () => {
    const s: TalkStepPartials = { phone: { phone: "01012345678" }, roomType: { roomType: "아파트" } };
    assert.equal(customerTalkFirstBlockedCard(s, "type")?.id, "deal");
    assert.equal(customerTalkFirstBlockedCard(apartmentMonthly, "money"), null);
  });
});

describe("11-b 매매 고객 대화 — 주차 제외", () => {
  const sale = (roomType: "아파트" | "상가" | "사무실"): TalkStepPartials => ({
    phone: { phone: "01012345678" },
    dealType: { dealType: "매매" },
    roomType: { roomType },
    ...(roomType === "아파트" ? { roomBath: { roomCount: 3, bathroomCount: 2 } } : {}),
    usableArea: { usableArea: 30 },
    money: { deposit: 50000, dealType: "매매" },
    location: place,
    dates: { moveInFrom: "2027-03-05", moveInTo: "2027-03-10" },
    // T5: 엘리베이터는 매매 고객도 필요·무관을 명시해야 한다 (주차만 비대상)
    elevator: { elevator: "무" },
  });
  it("주거 매매: 대출과 엘리베이터를 모두 답해야 하며 주차는 묻지 않는다", () => {
    const s = { ...sale("아파트"), flags: { loan: "무" as const } };
    const cond = customerTalkCards(s).find((c) => c.id === "conditions");
    assert.deepEqual(cond?.voiceKeys, ["loan", "elevator", "options"]);
    assert.deepEqual(customerTalkCardMissing({ ...s, elevator: undefined }, "conditions"), ["elevator"]);
    assert.deepEqual(customerTalkCardMissing(s, "conditions"), []);
    assert.ok(!customerTalkOverview(s).conditions.includes("parking"));
  });
  it("상가·사무실 매매: flags 줄 없이 엘리베이터만, 주차 없이 다음·확인까지 진행 가능", () => {
    for (const room of ["상가", "사무실"] as const) {
      const s = sale(room);
      const cond = customerTalkCards(s).find((c) => c.id === "conditions");
      assert.deepEqual(cond?.voiceKeys, ["elevator"]);
      assert.equal(customerTalkFirstBlockedCard(s, "memo"), null);
    }
  });
  it("대화와 직접 입력의 조건·누락이 같다", () => {
    const s = { ...sale("아파트"), flags: { loan: "무" as const } };
    const draft = customerTalkDraft(s);
    assert.deepEqual(customerTalkOverview(s).missing, customerMissingFields(draft));
    assert.deepEqual(customerTalkOverview(s).visibleConditions, visibleCustomerConditions(draft));
  });
  it("매매 고객 초안에는 말한 주차가 반영되지 않는다", () => {
    const s = { ...sale("아파트"), flags: { loan: "무" as const, parking: "유" as const } };
    assert.notEqual(customerTalkDraft(s).parkingType, "유");
  });
  it("월세는 기존처럼 주차를 묻는다", () => {
    const cond = customerTalkCards(apartmentMonthly).find((c) => c.id === "conditions");
    assert.deepEqual(cond?.voiceKeys, ["loan", "insurance", "parking", "elevator", "options"]);
    assert.deepEqual(customerTalkCardMissing({ ...apartmentMonthly, flags: { loan: "무", insurance: "무" } }, "conditions"), ["parking"]);
  });
});
