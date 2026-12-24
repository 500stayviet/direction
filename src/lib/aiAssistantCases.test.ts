import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeAiText } from "./aiAssistantRouter";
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
