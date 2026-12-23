import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Customer, Schedule } from "./types";
import {
  BRIEF_HIDDEN_NOTE,
  briefReadText,
  briefSummary,
  buildRangeBrief,
  buildScheduleBrief,
  isPrivateOwn,
  spokenTime,
} from "./aiAssistantSchedule";

// 서울 2026-12-22 09:00 (UTC 00:00)
const NOW = new Date("2026-12-22T00:00:00Z");
const TODAY = "2026-12-22";
const ME = "me";

function sch(p: Partial<Schedule> & { id: string }): Schedule {
  return { scheduleKind: "visit", visitDate: "2026-12-23", visitTime: "10:00", properties: [], ...p } as Schedule;
}
const customers = [{ id: "c1", name: "김철수", phone: "010-1234-5678" }] as unknown as Customer[];

function brief(items: Schedule[], offset = 1) {
  return buildScheduleBrief({ items, customers, today: TODAY, offset, now: NOW, myId: ME });
}

describe("aiAssistantSchedule 조회", () => {
  it("이번 주처럼 여러 날은 날짜를 붙여 읽고, 많으면 5건까지만 말한다", () => {
    const items = [
      sch({ id: "a", visitDate: "2026-12-23", visitTime: "10:00", guestName: "가" }),
      sch({ id: "b", visitDate: "2026-12-25", visitTime: "15:00", guestName: "나" }),
      sch({ id: "x", visitDate: "2026-12-29", guestName: "범위밖" }),
    ];
    const b = buildRangeBrief({ items, customers, today: TODAY, now: NOW, myId: ME, from: 0, days: 6, label: "이번 주" });
    assert.deepEqual(b.entries.map((e) => e.id), ["a", "b"]);
    assert.equal(briefSummary(b), "이번 주에는 2건이 있어요. 12월 23일 수요일 오전 10시 방문 가, 12월 25일 금요일 오후 3시 방문 나.");
    assert.equal(briefSummary(buildRangeBrief({ items: [], customers, today: TODAY, now: NOW, myId: ME, from: 0, days: 6, label: "이번 주" })), "이번 주에는 일정이 없어요.");
    const many = Array.from({ length: 7 }, (_, i) => sch({ id: `m${i}`, visitDate: "2026-12-23", visitTime: `1${i}:00`, guestName: `이${i}` }));
    const text = briefSummary(buildRangeBrief({ items: many, customers, today: TODAY, now: NOW, myId: ME, from: 0, days: 6, label: "이번 주" }));
    assert.ok(text.includes("나머지 2건은 아래 카드에서 확인해 주세요."), text);
    assert.ok(!text.includes("이5"), text);
  });

  it("모레보다 먼 날도 요일까지 붙여 읽는다(오늘 2026-12-22 화요일)", () => {
    const b = brief([sch({ id: "a", visitDate: "2026-12-29", visitTime: "10:00", guestName: "박영희" }), sch({ id: "z", visitDate: "2026-12-30" })], 7);
    assert.equal(b.dayLabel, "12월 29일 화요일");
    assert.deepEqual(b.entries.map((e) => e.id), ["a"]);
    assert.equal(briefSummary(b), "12월 29일 화요일 일정은 1건이에요. 오전 10시 방문 박영희.");
    assert.equal(briefSummary(brief([], 9)), "12월 31일 목요일은 일정이 없어요.");
    assert.equal(briefSummary(brief([], 2)), "모레는 일정이 없어요.");
    assert.equal(briefSummary(brief([], 0)), "오늘은 일정이 없어요.");
  });

  it("요청한 날의 일정만 시각 순서로 고른다", () => {
    const b = brief([
      sch({ id: "b", visitTime: "14:30", customerId: "c1" }),
      sch({ id: "a", visitTime: "09:00", guestName: "박영희" }),
      sch({ id: "x", visitDate: "2026-12-24" }),
      sch({ id: "y", visitDate: "2026-12-22", visitTime: "18:00" }),
    ]);
    assert.deepEqual(b.entries.map((e) => e.id), ["a", "b"]);
    assert.equal(b.dayLabel, "내일");
    assert.equal(b.hasHidden, false);
  });

  it("끝난 일정은 뺀다", () => {
    const b = brief([sch({ id: "done", visitCompleted: true })]);
    assert.equal(b.entries.length, 0);
  });

  it("공유 중이거나 남의 일정은 내용 없이 안내 문장만 붙인다", () => {
    const b = brief([
      sch({ id: "mine", ownerUserId: ME, guestName: "나" }),
      sch({ id: "shared", workspaceShared: true, guestName: "공유고객" }),
      sch({ id: "other", ownerUserId: "someone", guestName: "남의고객" }),
      sch({ id: "net", networkBrokerageSource: true, guestName: "협업고객" }),
    ]);
    assert.deepEqual(b.entries.map((e) => e.id), ["mine"]);
    assert.equal(b.hasHidden, true);
    const text = briefSummary(b) + briefReadText(b);
    assert.ok(text.includes(BRIEF_HIDDEN_NOTE));
    assert.ok(!/공유고객|남의고객|협업고객/.test(text));
    assert.ok(!/[2-9]건/.test(text), "숨긴 건수(3건)는 말하지 않는다");
  });

  it("로그인 정보가 없으면 아무것도 보여 주지 않는다", () => {
    assert.equal(isPrivateOwn(sch({ id: "a" }), null), false);
    const b = buildScheduleBrief({ items: [sch({ id: "a" })], customers, today: TODAY, offset: 1, now: NOW, myId: null });
    assert.equal(b.entries.length, 0);
  });

  it("이름이 없으면 이름 자리를 비워(전화번호로 대신하지 않고) 화면과 읽기에서 건너뛰고, 전화번호는 따로 붙는다", () => {
    const b = brief([sch({ id: "a", contactPhone: "010-9999-8888" }), sch({ id: "k", customerId: "c1", visitTime: "11:00" })]);
    assert.equal(b.entries[0]!.subject, "");
    assert.equal(b.entries[0]!.phone, "010-9999-8888");
    assert.equal(
      briefReadText(b),
      "내일 일정은 2건이에요. 오전 10시, 방문, 전화번호 공일공, 구구구구, 팔팔팔팔. 오전 11시, 방문, 김철수, 전화번호 공일공, 일이삼사, 오육칠팔."
    );
    assert.equal(b.entries[1]!.subject, "김철수");
  });

  it("업무 일정은 업무명, 임장은 '임장'으로 보인다", () => {
    const b = brief([
      sch({ id: "o", scheduleKind: "other", title: "서류 정리", visitTime: "09:00" }),
      sch({ id: "t", scheduleKind: "outing", contactPhone: "010-1111-2222", visitTime: "10:00" }),
    ]);
    assert.deepEqual(b.entries.map((e) => e.subject), ["서류 정리", "임장"]);
    assert.ok(!JSON.stringify(b.entries.map(({ schedule: _s, customer: _c, ...rest }) => rest)).includes("1111"));
  });
});

describe("aiAssistantSchedule 문장", () => {
  it("시각을 소리 내어 읽는 글로 바꾼다", () => {
    assert.equal(spokenTime("09:00"), "오전 9시");
    assert.equal(spokenTime("14:30"), "오후 2시 30분");
    assert.equal(spokenTime("12:00"), "오후 12시");
    assert.equal(spokenTime("00:10"), "오전 12시 10분");
    assert.equal(spokenTime(""), "시간 미정");
    assert.equal(spokenTime("미정"), "시간 미정");
  });

  it("요약은 짧게, 없으면 없다고 말한다", () => {
    assert.equal(briefSummary(brief([])), "내일은 일정이 없어요.");
    assert.equal(briefSummary(brief([], 0)), "오늘은 일정이 없어요.");
    assert.equal(briefSummary(brief([], 2)), "모레는 일정이 없어요.");
    assert.equal(briefSummary(brief([sch({ id: "a", guestName: "가" }), sch({ id: "b", guestName: "나", visitTime: "15:00" })])), "내일 일정은 2건이에요. 오전 10시 방문 가, 오후 3시 방문 나.");
  });

  it("읽기 글에는 시각·종류·이름·주소·전화번호(한 자리씩)가 순서대로 들어 있다", () => {
    const b = brief([
      sch({ id: "a", visitTime: "10:00", customerId: "c1", location: "서울 강남구 역삼동 1-1" }),
      sch({ id: "b", visitTime: "15:30", scheduleKind: "contract", guestName: "이영수", contactPhone: "010-5555-6666" }),
    ]);
    const text = briefReadText(b);
    assert.equal(
      text,
      "내일 일정은 2건이에요. 오전 10시, 방문, 김철수, 서울 강남구 역삼동 1-1, 전화번호 공일공, 일이삼사, 오육칠팔. 오후 3시 30분, 계약, 이영수, 전화번호 공일공, 오오오오, 육육육육."
    );
    // 기본 요약은 짧게만 말한다(값은 읽어 달라고 할 때만)
    assert.ok(!/010|역삼|전화번호/.test(briefSummary(b)));
  });
});

describe("aiAssistantSchedule 거래 종류·금액과 임장 장소", () => {
  const wishers = [
    { id: "c1", name: "김철수", phone: "010-1234-5678", dealType: "월세", deposit: 5000, monthlyRent: 85 },
  ] as unknown as Customer[];
  const b2 = (items: Schedule[]) =>
    buildScheduleBrief({ items, customers: wishers, today: TODAY, offset: 1, now: NOW, myId: ME });

  it("방문은 고객이 적어 둔 거래 종류와 금액을 붙이고, 읽을 때도 말한다(전화번호 없음)", () => {
    const b = b2([sch({ id: "v", customerId: "c1" })]);
    assert.ok(b.entries[0].deal.startsWith("월세"));
    assert.ok(b.entries[0].deal.includes("85"));
    const text = briefReadText(b);
    assert.ok(text.includes("방문, 김철수, 월세"));
    assert.ok(!/010|·|\//.test(text));
  });

  it("계약은 일정에 저장한 거래 종류와 금액을 붙인다", () => {
    const b = b2([
      sch({ id: "k", scheduleKind: "contract", guestName: "이영수", contractDealType: "매매", contractDeposit: 30000 } as Partial<Schedule> & { id: string }),
    ]);
    assert.ok(b.entries[0].deal.startsWith("매매"));
  });

  it("거래 정보가 없으면 이름까지만 읽는다", () => {
    const b = brief([sch({ id: "a", guestName: "가" })]);
    assert.equal(b.entries[0].deal, "");
    assert.equal(briefReadText(b), "내일 일정은 1건이에요. 오전 10시, 방문, 가.");
  });

  it("고객을 직접 입력한 방문 일정에 적은 거래 종류·금액도 붙는다", () => {
    const b = brief([
      sch({ id: "d", guestName: "길소율", contractDealType: "월세", contractDeposit: 5000, contractMonthlyRent: 85 } as Partial<Schedule> & { id: string }),
    ]);
    assert.equal(b.entries[0].deal, "월세 · 보증금 5,000만 / 월세 85만");
  });

  it("임장은 동 단위 장소로 보이고 지번은 뺀다", () => {
    const b = brief([sch({ id: "t", scheduleKind: "outing", location: "서울 강동구 성내동 123-4" })]);
    assert.equal(b.entries[0].subject, "강동구 성내동");
  });
});
