import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeAiText } from "./aiAssistantRouter";
import { getMissingRequiredFields } from "./propertyValidation";
import { parseMaintenanceInput } from "./aiAssistantFields";
import {
  answerPropDetail,
  answerPropField,
  newPropReg,
  parseAddressInput,
  parseUnitInput,
  propRegBuild,
  propRegDetailChoices,
  propRegDetailOf,
  propRegGuide,
  PROP_REG_OPENING,
  propRegMissing,
  propRegNextKey,
  propRegAskText,
  propRegSummary,
  readPropSentence,
  wantsPropertyRegister,
  type PropRegState,
} from "./aiAssistantPropRegister";

const read = (t: string) => readPropSentence(newPropReg(), t);

function drive(start: PropRegState, answers: Record<string, string>): PropRegState {
  let s = start;
  for (let i = 0; i < 30; i++) {
    const key = propRegNextKey(s);
    if (!key) return s;
    const a = answers[key];
    assert.ok(a, `답이 없는 칸: ${key}`);
    const r = answerPropField(s, key, a);
    assert.ok(r && !("error" in r), `못 읽음: ${key} ← ${a}`);
    s = r as PropRegState;
  }
  throw new Error("끝나지 않음");
}

describe("10단계 신규 매물 등록: 읽기", () => {
  it("주소를 앱 모양으로 읽고 번지가 없으면 되묻는다", () => {
    assert.equal(parseAddressInput("강동구 성내동 123-4"), "서울 강동구 성내동 123-4");
    assert.equal(parseAddressInput("성내동 100번지"), "서울 강동구 성내동 100");
    const e = parseAddressInput("성내동 월세");
    assert.ok(e && typeof e === "object" && "error" in e);
  });
  it("호실·건물명을 읽는다", () => {
    assert.deepEqual(parseUnitInput("행복빌라 502호"), { buildingName: "행복빌라", room: "502호" });
    assert.deepEqual(parseUnitInput("101동 502호"), { buildingName: "", room: "101동 502호" });
  });
  it("한 문장에서 여러 칸을 읽는다", () => {
    const r = read("강동구 성내동 123-4 행복빌라 502호 원룸 월세 보증금 1000에 월세 50 대출 가능 엘리베이터 없어요 임대인 010-1234-5678");
    const p = r.state.p;
    assert.equal(p.address, "서울 강동구 성내동 123-4");
    assert.equal(p.buildingName, "행복빌라");
    assert.equal(p.roomNo, "502호");
    assert.equal(p.roomType, "원룸");
    assert.equal(p.deposit, 1000);
    assert.equal(p.monthlyRent, 50);
    assert.equal(p.loanAvailable, "유");
    assert.equal(p.elevator, false);
    assert.match(p.landlordPhone ?? "", /010/);
  });
  it("빠진 필수 칸을 순서대로 묻는다(면적부터)", () => {
    const s = read("강동구 성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50 대출 가능 엘리베이터 없어요 임대인 010-1234-5678").state;
    assert.equal(propRegNextKey(s), "usableArea");
  });
  it("토지는 호실·엘리베이터·입주일을 묻지 않는다", () => {
    const s = read("성내동 100 토지 매매 5억 임대인 010-1111-2222").state;
    assert.deepEqual(propRegMissing(s), []);
  });
});

describe("10단계 신규 매물 등록: 끝까지 가서 만들기", () => {
  it("원룸 월세 매물", () => {
    let s = read("강동구 성내동 123-4 행복빌라 502호 원룸 월세 보증금 1000에 월세 50 대출 가능 엘리베이터 없어요 임대인 010-1234-5678").state;
    s = drive(s, { usableArea: "8평", maintenance: "6만원", options: "없음", insurance: "불가", parking: "가능", moveIn: "협의가능" });
    const b = propRegBuild(s);
    assert.ok(b);
    assert.equal(b.address, "서울 강동구 성내동 123-4");
    assert.equal(b.roomType, "원룸");
    assert.equal(b.usableArea, 8);
    assert.equal(b.workspaceShared, false);
    assert.equal(b.networkShared, false);
    assert.equal(b.unitAddress?.ho, "502");
    assert.match(propRegSummary(s), /502호/);
  });
  it("건물 매매는 호실 없이 만들어진다", () => {
    const s = read("서울 강남구 역삼동 55-1 건물 매매 20억 다세대주택 대출 가능 엘리베이터 있어요 매도인 010-2222-3333").state;
    const b = propRegBuild(s);
    assert.ok(b);
    assert.equal(b.roomType, "건물");
    assert.equal(b.unitAddress, undefined);
  });
  it("호실이 없으면 '없음'으로 넘어간다", () => {
    let s = read("성내동 123-4 원룸").state;
    assert.equal(propRegNextKey(s), "unit");
    const r = answerPropField(s, "unit", "없음");
    assert.ok(r && !("error" in r));
    s = r as PropRegState;
    assert.notEqual(propRegNextKey(s), "unit");
  });
  it("월세 보증금 없음을 말하면 무보증으로 받는다", () => {
    let s = read("성내동 123-4 502호 원룸 월세").state;
    const r = answerPropField(s, "deposit", "없음");
    assert.ok(r && !("error" in r));
    s = r as PropRegState;
    assert.ok(!propRegMissing(s).includes("deposit"));
  });
  it("필수가 남으면 만들지 않고, 엉뚱한 대답은 읽지 않는다", () => {
    const s = read("성내동 123-4 원룸").state;
    assert.equal(propRegBuild(s), null);
    assert.equal(answerPropField(s, "roomType", "글쎄요"), null);
  });
});

describe("10단계 신규 매물 등록: 덧붙이는 칸", () => {
  it("관리비·메모를 함께 읽고 요약에 보인다", () => {
    const s = read("강동구 성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50 관리비 6만원 메모 공동현관 비밀번호 1234").state;
    assert.equal(s.p.maintenanceFee, 6);
    assert.match(s.p.notes ?? "", /1234/);
    assert.match(propRegSummary(s), /관리비: 6만원/);
  });
  it("토지 지목·대지면적, 건물 층수·건축면적을 읽는다", () => {
    const land = read("성내동 100 토지 매매 5억 지목 대 대지면적 50평").state.p;
    assert.equal(land.landCategory, "대");
    assert.equal(land.landArea, 50);
    const b = read("강남구 역삼동 55-1 건물 매매 20억 다세대주택 층수 지하 1층 지상 5층 건축면적 40평").state.p;
    assert.equal(b.floorsAbove, 5);
    assert.equal(b.buildingArea, 40);
  });
  it("건물 방·상가 수(세대수)를 읽고 확인 행에 보여 준다", () => {
    const s = read("강남구 역삼동 55-1 건물 매매 20억 다세대주택 세대수 원룸 8개 투룸 4개").state;
    assert.equal(s.p.unitCounts?.["원룸"], 8);
    assert.equal(s.p.unitCounts?.["투룸"], 4);
    assert.match(propRegSummary(s), /상가수 및 주택수: 원룸 8개 · 투룸 4개/);
    const floors = read("강남구 역삼동 55-1 건물 매매 20억 상가주택 층수 지상 5층 방상가수 1층은 상가 2개, 2~5층은 원룸 4개씩").state.p;
    assert.equal(floors.unitCounts?.["원룸"], 16);
    assert.equal(floors.unitCounts?.["상가"], 2);
    const bad = read("강남구 역삼동 55-1 건물 매매 20억 다세대주택 세대수 상가 2개").state.p;
    assert.ok(!bad.unitCounts?.["상가"], "다세대에는 상가 칸이 없다");
  });
  it("관리비는 전세·월세 새 등록에서 필수이고(0=없음), 월세액 다음에 묻는다", () => {
    const w = read("강동구 성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50").state;
    assert.ok(propRegMissing(w).includes("maintenance"));
    const order = propRegMissing(w);
    assert.ok(order.indexOf("maintenance") > -1 && order.indexOf("maintenance") < order.indexOf("loan"));
    const none = answerPropField(w, "maintenance", "없어요") as PropRegState;
    assert.equal(none.p.maintenanceFee, 0);
    assert.ok(!propRegMissing(none).includes("maintenance"));
    const sale = read("강남구 역삼동 55-1 건물 매매 20억 다세대주택").state;
    assert.ok(!propRegMissing(sale).includes("maintenance"), "매매·건물·토지에는 관리비 칸이 없다");
    // 수정 화면(requireMaintenance 없음)은 막지 않는다
    assert.ok(!getMissingRequiredFields(w.p).includes("maintenance"));
    assert.ok(getMissingRequiredFields(w.p, { requireMaintenance: true }).includes("maintenance"));
  });
  it("관리비 질문은 금액과 포함 내역을 함께 받는다", () => {
    assert.match(propRegAskText(read("강동구 성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50").state, "maintenance"), /관리비가 있나요\? 있다면 얼마이고 포함 내역은 어떤 것들인가요\?/);
    const w = read("강동구 성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50").state;
    const ok = answerPropField(w, "maintenance", "6만원, 인터넷·수도 포함") as PropRegState;
    assert.equal(ok.p.maintenanceFee, 6);
    assert.deepEqual(ok.p.maintenanceIncludes, ["인터넷", "수도"]);
    assert.match(propRegSummary(ok), /관리비: 6만원 \(포함: 인터넷·수도\)/);
    const only = answerPropField(w, "maintenance", "6만원") as PropRegState;
    assert.deepEqual(only.p.maintenanceIncludes, []);
    const none = answerPropField(w, "maintenance", "없어요") as PropRegState;
    assert.equal(none.p.maintenanceFee, 0);
    assert.deepEqual(none.p.maintenanceIncludes, []);
    assert.equal(parseMaintenanceInput("인터넷 포함"), null);
  });
  it("세부 정보 버튼은 매물 종류별로 비어 있는 칸만 보여 준다(토지에는 주차비·관리비가 없다)", () => {
    const land = read("성내동 100 토지 매매 5억").state;
    assert.deepEqual(propRegDetailChoices(land), ["지목", "대지면적", "메모"], "용도지역은 지목이 정해져야 생긴다");
    const withCategory = read("성내동 100 토지 매매 5억 지목 대").state;
    assert.ok(propRegDetailChoices(withCategory).includes("용도지역"));
    const b = read("강남구 역삼동 55-1 건물 매매 20억 다세대주택 총층 지상 5층").state;
    assert.deepEqual(propRegDetailChoices(b), ["상가수 및 주택수", "주차 대수", "건축면적", "메모"]);
    const w = read("강동구 성내동 123-4 502호 원룸 월세 관리비 6만원").state;
    assert.deepEqual(propRegDetailChoices(w), ["메모"], "주차비는 주차가 되는 매물에만 있다");
    const park = read("강동구 성내동 123-4 502호 원룸 월세 관리비 6만원 주차 가능").state;
    assert.ok(propRegDetailChoices(park).includes("주차비") || park.p.parkingType !== "유");
    assert.equal(propRegDetailOf(b, "상가수 및 주택수"), "unitCounts");
    assert.equal(propRegDetailOf(b, "총층"), null, "이미 있는 칸은 버튼이 없다");
  });
  it("세부 칸 하나를 받아 반영하고, 안 맞으면 이유를 알려 준다", () => {
    const b = read("강남구 역삼동 55-1 건물 매매 20억 다세대주택").state;
    const ok = answerPropDetail(b, "unitCounts", "원룸 8개 투룸 4개") as PropRegState;
    assert.equal(ok.p.unitCounts?.["원룸"], 8);
    const bad = answerPropDetail(b, "unitCounts", "상가 2개");
    assert.ok(bad && "error" in bad);
    assert.equal(answerPropDetail(b, "unitCounts", "모르겠어요"), null);
    assert.equal((answerPropDetail(b, "floors", "지하 1층 지상 5층") as PropRegState).p.floorsAbove, 5);
  });
  it("이미 있는 값은 덮어쓰지 않는다", () => {
    const first = read("강동구 성내동 123-4 502호 원룸 월세 관리비 6만원").state;
    const again = readPropSentence(first, "관리비 9만원").state;
    assert.equal(again.p.maintenanceFee, 6);
  });
});

describe("신규 매물 등록: 공동중개", () => {
  it("한 문장에서 상호·동·번호를 읽고 임차인·임대인 번호는 쓰지 않는다", () => {
    const s = read("강동구 성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50 공동중개 성내 공인중개사 천호동 010-9999-8888").state;
    assert.equal(s.p.hasPartnerAgency, true);
    assert.equal(s.p.partnerAgency?.name, "성내 공인중개사");
    assert.equal(s.p.partnerAgency?.dong, "천호동");
    assert.equal(s.p.partnerAgency?.phone, "01099998888");
    assert.equal(s.p.tenantPhone, "");
    assert.ok(!propRegMissing(s).includes("contacts"));
  });
  it("'공동중개'만 말하면 상호·번호를 묻고(소속 지역은 안 묻고), 끝까지 가면 만들어진다", () => {
    let s = read("성내동 123-4 502호 원룸 월세 보증금 1000에 월세 50 대출 가능 엘리베이터 없어요 공동중개").state;
    s = drive(s, { usableArea: "8평", maintenance: "없어요", options: "없음", insurance: "불가", parking: "가능", moveIn: "협의가능", partnerName: "행복부동산", partnerPhone: "010-1111-2222" });
    const b = propRegBuild(s);
    assert.ok(b);
    assert.equal(b.hasPartnerAgency, true);
    assert.match(propRegSummary(s), /공동중개: 행복부동산/);
    assert.equal(b.partnerAgency?.dong, "");
  });
  it("연락처 질문 하나로 답한다: 상호·동·번호를 말하면 공동중개, '아니요'면 임차인·임대인 번호를 묻는다", () => {
    const base = read("성내동 123-4 502호 원룸").state;
    const yes = answerPropField(base, "contacts", "성내 공인중개사 천호동 010-9999-8888") as PropRegState;
    assert.equal(yes.p.hasPartnerAgency, true);
    assert.equal(yes.p.partnerAgency?.dong, "천호동");
    assert.ok(!propRegMissing(yes).includes("partnerDong"));
    const order = answerPropField(base, "contacts", "천호동 성내 공인중개사 010-9999-8888") as PropRegState;
    assert.equal(order.p.partnerAgency?.dong, "천호동");
    assert.equal(order.p.partnerAgency?.name, "성내 공인중개사");
    assert.equal(order.p.partnerAgency?.phone, "01099998888");
    const no = answerPropField(base, "contacts", "아니요") as PropRegState;
    assert.equal(no.notPartner, true);
    assert.equal(no.p.hasPartnerAgency, false);
    const num = answerPropField(no, "contacts", "임대인 010-1234-5678") as PropRegState;
    assert.match(num.p.landlordPhone ?? "", /010/);
  });
  it("공동중개가 아니면 임차인·임대인 번호를 받는다", () => {
    const s = read("성내동 123-4 502호 원룸 임차인 010-1234-5678").state;
    assert.equal(s.p.hasPartnerAgency, false);
    assert.match(s.p.tenantPhone ?? "", /010/);
  });
});

describe("10단계 신규 매물 등록: 시작 말", () => {
  it("값이 실려야 말로 시작한다", () => {
    assert.equal(wantsPropertyRegister("강동구 성내동 123-4 원룸 매물 등록해줘"), true);
    assert.equal(wantsPropertyRegister("원룸 월세 매물 추가"), true);
    assert.equal(wantsPropertyRegister("매물 등록해줘"), false);
    assert.equal(wantsPropertyRegister("매물 등록 화면 열어줘"), false);
    assert.equal(wantsPropertyRegister("김철수 고객 원룸 월세 등록"), false);
  });
  it("라우터", () => {
    assert.equal(routeAiText("강동구 성내동 123-4 원룸 매물 등록해줘").kind, "registerProperty");
    assert.equal(routeAiText("매물 등록해줘").kind, "navigate");
    assert.equal(routeAiText("김철수 고객 등록해줘 010-1234-5678").kind, "registerCustomer");
  });
});

describe("W1 측정에서 찾은 문제(2026-12-25)", () => {
  it("띄어쓴 금액('1억 2000만원')을 반만 읽지 않는다", () => {
    for (const [t, dep] of [
      ["강동구 성내동 88-1 403호 원룸 전세 1억 2000만원 관리비 5만원 7평", 12000],
      ["강동구 성내동 88-1 403호 원룸 전세 1억2천만원", 12000],
      ["강동구 성내동 88-1 403호 원룸 전세 2억 5000", 25000],
      ["강동구 성내동 88-1 403호 원룸 전세 5천5백만원", 5500],
    ] as const) assert.equal(read(t).state.p.deposit, dep, t);
    const r = read("성내동 123-4 502호 원룸 월세 보증금 1억 2000만원에 월세 150만원").state.p;
    assert.equal(r.deposit, 12000);
    assert.equal(r.monthlyRent, 150);
    // 억 뒤의 평수를 금액으로 붙이지 않는다
    assert.equal(read("강동구 성내동 88-1 403호 투룸 전세 1억 8평").state.p.deposit, 10000);
  });
  it("매매 상가는 주차를 묻고 답을 받는다(맴돌지 않는다)", () => {
    let s = read("강동구 성내동 66-2 103호 상가 매매 7억 18평 매물 등록해줘").state;
    const ans: Record<string, string> = { loan: "가능해요", elevator: "있어요", options: "없음", insurance: "불가해요", parking: "가능해요", moveIn: "협의가능", contacts: "임차인 010-1234-5678", roomCount: "1개", bathroomCount: "1개" };
    for (let i = 0; i < 20; i++) {
      const key = propRegNextKey(s);
      if (!key) break;
      const r = answerPropField(s, key, ans[key] ?? "");
      assert.ok(r && !("error" in r), `못 받은 칸: ${key}`);
      s = r as PropRegState;
    }
    assert.equal(propRegNextKey(s), null);
  });
  it("이 매물 종류에 없는 칸을 말하면 없다고 알린다", () => {
    const r = read("강동구 성내동 100 502호 아파트 매매 5억 주차 가능");
    assert.match(r.error ?? "", /주차 항목이 없어요/);
    assert.ok(!r.filled.includes("주차"));
  });
});

describe("W2 빠진 칸을 묶음으로 알리기", () => {
  it("빠진 칸이 여럿이면 앱 단계 순서의 묶음과 예시를 한꺼번에 알린다", () => {
    const s = read("강동구 성내동 123-4 502호 월세 원룸 매물 등록해줘").state;
    const g = propRegGuide(s);
    assert.equal(g.single, null);
    assert.match(g.text, /^아직 필요한 것: 거래·유형\(평형\), 금액\(보증금·월세·관리비\)/);
    assert.match(g.text, /\n예\) /);
    assert.ok(g.shown.length <= 6);
  });
  it("한 번에 보이는 칸은 6개 안팎이고 나머지는 이어서 알린다", () => {
    const g = propRegGuide(newPropReg());
    assert.ok(g.shown.length >= 1 && g.shown.length <= 6, String(g.shown.length));
    assert.match(g.text, /나머지는 이어서 알려 드릴게요/);
  });
  it("안내에 적힌 예시를 그대로 말하면 보인 칸이 모두 채워진다", () => {
    for (const first of [
      "강동구 성내동 123-4 502호 월세 원룸 매물 등록해줘",
      "강동구 성내동 88-1 403호 전세 투룸 매물 등록해줘",
      "강동구 성내동 66-2 103호 상가 매매 7억 18평 매물 등록해줘",
      "강동구 고덕동 300 101동 1502호 아파트 전세 4억 매물 등록해줘",
    ]) {
      let s = read(first).state;
      for (let i = 0; i < 6; i++) {
        const g = propRegGuide(s);
        if (g.single || !g.shown.length) break;
        const example = g.text.split("\n예) ")[1]!.split("\n")[0]!;
        const r = readPropSentence(s, example);
        const left = propRegMissing(r.state);
        for (const k of g.shown) assert.ok(!left.includes(k), `${first}: ${k} 예시를 읽지 못함 ← ${example}`);
        s = r.state;
      }
    }
  });
  it("칸이 하나만 남으면 그 칸을 알려 준다", () => {
    let s = read("강동구 성내동 123-4 502호 월세 원룸 8평 보증금 1000 월세 50 관리비 6만원 대출 가능 엘리베이터 없어요 주차 가능 보증보험 불가 옵션 없음 협의 가능").state;
    const g = propRegGuide(s);
    assert.equal(g.single, "contacts");
    assert.equal(g.text, "");
    s = answerPropField(s, "contacts", "임차인 010-1234-5678") as PropRegState;
    assert.equal(propRegGuide(s).shown.length, 0);
  });
  it("처음 안내는 예시와 함께 많이 말하게 한다", () => {
    assert.match(PROP_REG_OPENING, /한 번에 말씀해 주세요/);
    const r = readPropSentence(newPropReg(), PROP_REG_OPENING.split("\n예) ")[1]!);
    assert.ok(r.filled.length >= 6, r.filled.join(","));
  });
});
