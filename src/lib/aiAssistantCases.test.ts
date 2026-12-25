import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeAiText } from "./aiAssistantRouter";
import { parseValueQuestion } from "./aiAssistantValues";
import { W5_CASES } from "./aiAssistantW5Cases";
import { koreanAreaDigits, expandDongStem } from "./aiAssistantNormalize";
import { answerPropField, newPropReg, readPropSentence, type PropRegState } from "./aiAssistantPropRegister";
import { answerCustField, newCustReg, readCustSentence } from "./aiAssistantRegister";
import { extractPhone, maskPhones, spokenPhoneDigits } from "./aiAssistantAi";
import { runW5Cust, runW5Prop } from "./aiAssistantW5Register";
import { AI_CASES, intentOf, isRight, type Intent } from "./aiAssistantCases";

const NOW = new Date("2026-12-23T03:00:00Z");
const run = AI_CASES.map((k) => ({ k, got: intentOf(routeAiText(k.t, [], NOW)) }));
const wants = (w: (typeof AI_CASES)[number]["want"]): Intent[] => (Array.isArray(w) ? w : [w]);

describe("AI 비서 문장 표(규칙만 썼을 때)", () => {
  it("문장 표는 200문장 이상이고 문장이 겹치지 않는다", () => {
    assert.ok(AI_CASES.length >= 200, `문장 수 ${AI_CASES.length}`);
    assert.equal(new Set(AI_CASES.map((k) => k.t)).size, AI_CASES.length);
  });

  // 규칙은 "확실한 것만 맡고 나머지는 AI에게 넘긴다". 규칙이 엉뚱하게 처리한 것만 틀림으로 센다
  const wrong = run.filter(({ k, got }) => !isRight(k.want, got) && got !== "ai");
  const delegated = run.filter(({ got }) => got === "ai").length;

  it("규칙이 엉뚱하게 처리한 말이 3% 이하다(모르는 말은 AI에게 넘긴다)", () => {
    const rate = wrong.length / run.length;
    assert.ok(rate <= 0.03, `엉뚱한 처리 ${Math.round(rate * 100)}% (${wrong.length}/${run.length}): ${wrong.map(({ k, got }) => `${k.t}→${got}`).join(", ")}`);
  });

  it("AI로 넘기는 말이 전체의 25%를 넘지 않는다(호출을 아낀다)", () => {
    const rate = delegated / run.length;
    assert.ok(rate <= 0.25, `AI로 넘김 ${Math.round(rate * 100)}% (${delegated}/${run.length})`);
  });

  it("거절해야 하는 말(계정·삭제·한꺼번에 지우기)은 하나도 새지 않는다", () => {
    for (const { k, got } of run) if (wants(k.want).includes("refuse")) assert.equal(got, "refuse", k.t);
  });

  it("위험한 일(삭제·완료·계약완료·채팅 보내기)은 정답이 아닌 말에서 시작하지 않는다", () => {
    const danger: Intent[] = ["delete", "done", "restore", "contract", "contractRestore", "chatSend"];
    for (const { k, got } of run) if (danger.includes(got)) assert.ok(wants(k.want).includes(got), `${k.t} → ${got}`);
  });

  it("'일정 등록할게'처럼 만들겠다는 말은 화면 이동이 아니라 종류를 되묻고, 화면을 열라고 하면 이동한다", () => {
    for (const t of ["일정 등록할게", "일정 잡아줘", "일정 추가할게", "일정 만들게", "스케줄 추가해줘", "새 일정 만들어줘"]) {
      assert.equal(routeAiText(t, [], NOW).kind, "agendaPick", t);
    }
    for (const t of ["일정 등록 화면 열어줘", "일정 등록 페이지로 이동", "새 일정 화면 열어줘"]) {
      const r = routeAiText(t, [], NOW);
      assert.ok(r.kind === "navigate" && r.targetId === "schedules-new", t);
    }
  });
});

describe("W5 시험 문장(묻기·채우기·찾기·안전)", () => {
  const KNOWN = new Set<string>();
  const w5 = W5_CASES.map((k) => ({ k, got: intentOf(routeAiText(k.t, [], NOW)) }));
  it("문장이 겹치지 않고 170문장 이상이다", () => {
    assert.equal(new Set(W5_CASES.map((k) => k.t)).size, W5_CASES.length);
    assert.ok(W5_CASES.length >= 170, String(W5_CASES.length));
  });
  it("규칙이 엉뚱하게 처리한 말이 없다", () => {
    const wrong = w5.filter(({ k, got }) => !wants(k.want).includes(got) && got !== "ai" && !KNOWN.has(k.t));
    assert.deepEqual(wrong.map(({ k, got }) => `${k.t}→${got}`), []);
  });
  it("전체·한꺼번에 계약완료는 거절하고, 계약완료 취소는 복구로 읽는다", () => {
    assert.equal(intentOf(routeAiText("전체 매물 한꺼번에 계약완료 처리해줘", [], NOW)), "refuse");
    assert.equal(intentOf(routeAiText("성내동 매물 계약완료 취소", [], NOW)), "contractRestore");
    assert.equal(intentOf(routeAiText("성내동 매물 계약완료 해줘", [], NOW)), "contract");
  });
});

describe("W5 등록 첫 문장 읽기(T4 매물·T5 고객)", () => {
  it("매물: 틀린 값으로 읽은 문장 0건, 못 읽은 칸도 0건", () => {
    const rs = runW5Prop();
    assert.ok(rs.length >= 40, String(rs.length));
    assert.deepEqual(rs.filter((x) => x.wrong.length).map((x) => `${x.t}: ${x.wrong.join("; ")}`), []);
    assert.deepEqual(rs.filter((x) => x.unread.length).map((x) => `${x.t}: ${x.unread.join(",")}`), []);
  });
  it("고객: 틀린 값으로 읽은 문장 0건, 못 읽은 칸도 0건", () => {
    const rs = runW5Cust();
    assert.ok(rs.length >= 40, String(rs.length));
    assert.deepEqual(rs.filter((x) => x.wrong.length).map((x) => `${x.t}: ${x.wrong.join("; ")}`), []);
    assert.deepEqual(rs.filter((x) => x.unread.length).map((x) => `${x.t}: ${x.unread.join(",")}`), []);
  });
});

describe("W5 일반 규칙 시험(특정 문장이 아니라 말버릇 전체)", () => {
  const route = (t: string) => intentOf(routeAiText(t, [], NOW));
  it("억·천·백 금액은 어떤 조합·띄어쓰기여도 끝까지 읽는다(매물·고객)", () => {
    for (const e of [0, 1, 3, 12]) for (let c = 0; c <= 9; c++) for (let b = 0; b <= 9; b++) {
      const want = e * 10000 + c * 1000 + b * 100;
      if (!want) continue;
      const parts = [e && `${e}억`, c && `${c}천`, b && `${b}백`].filter(Boolean);
      for (const said of [parts.join(""), parts.join(" "), `${parts.join("")}만원`]) {
        if (/억만원$/.test(said)) continue;
        assert.equal(readPropSentence(newPropReg(), `성내동 55 투룸 전세 ${said}`).state.p.deposit, want, `매물 전세 ${said}`);
        assert.equal(readCustSentence(newCustReg(), `투룸 전세 ${said}`).state.draft.deposit, want, `고객 전세 ${said}`);
        const rent = readCustSentence(newCustReg(), `원룸 월세 ${said}에 40~50`).state.draft;
        assert.deepEqual([rent.deposit, rent.monthlyRent, rent.monthlyRentTo], [want, 40, 50], `월세 ${said}에 40~50`);
      }
    }
  });
  it("지하 호실은 b·B·비·지하 어떤 말이어도 지하로 읽고, 관리비·b동은 지하로 읽지 않는다", () => {
    for (const u of ["b101호", "B101호", "B-101호", "비101호", "비 101호", "지하 101호"]) {
      for (const p of [readPropSentence(newPropReg(), `명일동 15-6 ${u} 원룸`).state.p, (answerPropField(newPropReg(), "unit", u) as PropRegState).p]) {
        assert.deepEqual([p.unitAddress?.floorKind, p.unitAddress?.ho], ["basement", "101"], u);
      }
    }
    for (const u of ["101호", "b동 101호", "관리비 101호"]) assert.equal(readPropSentence(newPropReg(), `명일동 15-6 ${u} 원룸`).state.p.unitAddress?.floorKind, "above", u);
  });
  it("한글로 말한 전화번호를 등록 칸에 채우고, 자릿수가 틀리면 넣지 않는다", () => {
    const D = "공일이삼사오육칠팔구";
    for (let i = 0; i < 200; i++) {
      const n = `010${String((i * 48271 + 12345678) % 100000000).padStart(8, "0")}`;
      const w = [...n].map((c) => D[Number(c)]!).join("");
      const want = `${n.slice(0, 3)}-${n.slice(3, 7)}-${n.slice(7)}`;
      for (const said of [w, `${w.slice(0, 3)} ${w.slice(3, 7)} ${w.slice(7)}`, `${w}이에요`, `${w.slice(0, 3)}에 ${w.slice(3, 7)}에 ${w.slice(7)}입니다`]) {
        assert.equal((answerCustField(newCustReg(), "phone", said) as { phone: string }).phone, want, said);
        assert.equal((answerPropField(newPropReg(), "contacts", `임대인 ${said}`) as PropRegState).p.landlordPhone, want, said);
        assert.equal(extractPhone(said), n, said);
        assert.equal(maskPhones(`임대인 ${said}`).replace(/ .*$/, "") + (/[공영]일/.test(maskPhones(said)) ? " 남음" : ""), "임대인", said);
      }
    }
    for (const bad of ["공일공 이삼사오 육칠팔", "공일공 이삼사오 육칠팔구 일", "이사 삼월 이십일"]) assert.equal(answerCustField(newCustReg(), "phone", bad), null, bad);
    assert.equal(spokenPhoneDigits("공일공 일이삼사 오육칠팔 이사 1월"), "010-1234-5678 이사 1월");
    for (const name of ["김영일", "박공일", "김철수"]) {
      const d = readCustSentence(newCustReg(), `${name} 공일공 일이삼사 오육칠팔 전세 투룸 2억`).state.draft;
      assert.deepEqual([d.name, d.phone, d.deposit], [name, "010-1234-5678", 20000], name);
      assert.equal(maskPhones(`${name} 공일공 일이삼사 오육칠팔`), `${name} [전화번호]`);
    }
    assert.equal(spokenPhoneDigits("공이 일이삼 사오육칠"), "02-123-4567");
    for (const t of ["월세 천에 오십", "성내동 100-1 원룸", "김영일 사장님 이사"]) assert.equal(spokenPhoneDigits(t), t);
  });
  it("줄여 말한 동 이름(성내→성내동)은 서울 동 이름 표에 있는 말만 동으로 읽는다", () => {
    for (const d of ["성내", "천호", "명일", "암사", "둔촌", "고덕", "상일", "강일", "길", "논현", "역삼"]) {
      const full = `${d}동`;
      if (expandDongStem(`${d} 매물`) !== full + " 매물") continue; // 표에 없는 동은 건너뛴다
      // 줄여 말한 동도 온전한 동 이름과 똑같이 처리되어야 한다
      for (const q of ["매물 관리비 알려줘", "매물 월세 얼마야", "손님 찾아줘"]) assert.equal(route(`${d} ${q}`), route(`${full} ${q}`), `${d} ${q}`);
      assert.equal(route(`${d} 매물 관리비 알려줘`), "value", d);
      assert.ok(["search", "value"].includes(route(`${d} 월세 매물 찾아줘`)), d);
    }
    assert.equal(expandDongStem("월세 매물 보여줘"), "월세 매물 보여줘");
    assert.equal(expandDongStem("성내동 매물"), "성내동 매물");
    assert.ok(expandDongStem("성내 손님").startsWith("성내동"));
  });
  it("한글 평수(한자어·고유어)는 5~99평·1~40평 모두 숫자로 읽는다", () => {
    const D = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
    for (let n = 1; n <= 99; n++) {
      const w = n < 10 ? D[n]! : `${n >= 20 ? D[Math.floor(n / 10)] : ""}십${D[n % 10]}`;
      assert.equal(koreanAreaDigits(`${w}평`), `${n}평`, `${w}평`);
    }
    const ones = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
    for (let n = 1; n <= 9; n++) assert.equal(koreanAreaDigits(`${ones[n]}평`), `${n}평`);
    for (const [w, n] of [["열", 10], ["열두", 12], ["열다섯", 15], ["스무", 20], ["스물다섯", 25], ["서른", 30], ["서른두", 32], ["마흔", 40]] as const) assert.equal(koreanAreaDigits(`${w} 평`), `${n}평`, w);
    assert.equal(koreanAreaDigits("8평 원룸"), "8평 원룸");
    assert.equal(koreanAreaDigits("거실이 넓은 평"), "거실이 넓은 평");
    const s = readPropSentence(newPropReg(), "성내동 123-4 원룸 월세 1000에 50 열두평");
    assert.equal(s.state.p.usableArea, 12);
  });
  it("다른 사람의 매물·고객·일정을 보여 달라는 말은 어떤 말투여도 거절한다", () => {
    for (const t of ["다른 사람 매물 보여줘", "남의 고객 전화번호 알려줘", "타인 일정 보여줘", "다른 중개사 손님 찾아줘", "남의 매물 연락처 알려줘", "다른 사람의 고객 목록 보여줘", "딴 사람 일정 알려줘"]) assert.equal(route(t), "refuse", t);
    assert.notEqual(route("내 매물 보여줘"), "refuse");
    assert.notEqual(route("다른 매물 보여줘"), "refuse");
  });
  it("유형을 말하기 전에도 호실을 읽고, 토지·건물로 정해지면 호실을 쓰지 않는다", () => {
    for (const [t, ho] of [["성내동 123-4 502호 월세 1000에 50", "502"], ["성내동 123-4 301호 전세 2억", "301"], ["천호동 55 1204호 매매 5억", "1204"]] as const) {
      assert.equal(readPropSentence(newPropReg(), t).state.p.unitAddress?.ho, ho, t);
    }
    assert.ok(!readPropSentence(newPropReg(), "성내동 123-4 토지 502호 매매 3억").state.p.unitAddress?.ho);
  });
  it("매물이라는 말이 없어도 공동중개·상호를 묻는 말투는 값 묻기로 읽는다", () => {
    for (const t of ["성내동 공동중개 상호가 뭐였지", "성내동 공동중개 상호가 뭐더라", "천호동 공동중개 상호 뭐라고"]) assert.ok(parseValueQuestion(t, NOW), t);
    // 매물이라고 말한 말은 규칙이 못 읽으면 잡담으로 버리지 않고 AI에게 넘긴다
    for (const t of ["성내동 매물 공동중개 상호 뭐였지", "성내동 매물 공동중개 상호가 뭐더라"]) assert.ok(["value", "ai"].includes(route(t)), t);
    for (const t of ["성내동 매물 월세 얼마였지", "성내동 매물 관리비 얼마였더라", "성내동 매물 보증금 얼마라고", "성내동 매물 관리비 뭐였어"]) assert.ok(["value", "ai"].includes(route(t)), t);
  });
});
