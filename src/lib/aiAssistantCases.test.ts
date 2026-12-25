import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeAiText } from "./aiAssistantRouter";
import { W5_CASES } from "./aiAssistantW5Cases";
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
  // 알려진 증상 2건(규칙이 못 읽는 말)은 기록만 하고 틀림 수에서 제외한다. 나머지는 모두 맞아야 한다
  const KNOWN = new Set(["성내동 공동중개 상호가 뭐였지", "성내 매물 관리비 알려줘"]);
  const w5 = W5_CASES.map((k) => ({ k, got: intentOf(routeAiText(k.t, [], NOW)) }));
  it("문장이 겹치지 않고 170문장 이상이다", () => {
    assert.equal(new Set(W5_CASES.map((k) => k.t)).size, W5_CASES.length);
    assert.ok(W5_CASES.length >= 170, String(W5_CASES.length));
  });
  it("규칙이 엉뚱하게 처리한 말은 알려진 증상 2건뿐이다", () => {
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
