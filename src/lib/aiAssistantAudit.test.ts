import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ListedProperty, Schedule } from "./types";
import { ASSISTANT_DO_TASKS, ASSISTANT_TASK_SYSTEM, AGENDA_AI_MAX_CALLS, sanitizeAssistantChat } from "./aiAssistantAi";
import { assistantOptionText } from "./aiAssistantActions";
import { buildTaskBody } from "./aiAssistantAiClient";
import { commitFill } from "./aiAssistantFill";
import { routeAiText } from "./aiAssistantRouter";

const NOW = new Date("2026-12-23T03:00:00Z");

describe("AI에 보내는 내용(개인정보)", () => {
  it("전화번호는 가리고, 앞 대화는 4줄·줄마다 120자까지만 보낸다", () => {
    const body = buildTaskBody("김철수 010-1234-5678 일정 바꿔줘", ["a 02-123-4567", "b", "c", "d", "e", "x".repeat(300)]);
    const json = JSON.stringify(body);
    assert.ok(!/\d{3}-\d{4}-\d{4}|02-123-4567/.test(json), json);
    assert.equal(body.ctx.length, 4);
    assert.ok(body.ctx.every((l) => l.length <= 120));
    assert.deepEqual(Object.keys(body).sort(), ["ctx", "mode", "text"]);
  });
  it("시스템 프롬프트에는 사용자 데이터(이름·번호·주소)를 넣지 않는다", () => {
    assert.ok(!/010-\d{4}-\d{4}/.test(ASSISTANT_TASK_SYSTEM));
    assert.ok(ASSISTANT_TASK_SYSTEM.length < 3600, `프롬프트 길이 ${ASSISTANT_TASK_SYSTEM.length}`);
  });
  it("AI가 작업 이름을 그대로 따라 말한 잡담 답은 버린다", () => {
    assert.equal(sanitizeAssistantChat({ task: "chat", reply: "do:delete" }), null);
    assert.ok(sanitizeAssistantChat({ task: "chat", reply: "안녕하세요" }));
  });
  it("한 흐름의 AI 호출 상한은 4회다", () => {
    assert.equal(AGENDA_AI_MAX_CALLS, 4);
  });
});

describe("AI가 내놓는 선택 버튼 문장은 규칙이 같은 뜻으로 되읽는다", () => {
  const WANT: Record<string, string[]> = {
    edit: ["scheduleEdit"],
    done: ["scheduleDone"],
    restore: ["scheduleDone"],
    delete: ["scheduleDelete"],
    contract: ["contractDone"],
    chatRead: ["chatRead"],
    chatSend: ["chatSend"],
    alert: ["alertRead"],
    query: ["schedule"],
    search: ["ask", "search", "navigate"],
    value: ["valueAsk"],
    help: ["help"],
    none: ["help"],
  };
  for (const id of ASSISTANT_DO_TASKS) {
    it(`do:${id}`, () => {
      const text = assistantOptionText({ type: "do", id } as never);
      const kind = routeAiText(text, [], NOW).kind;
      assert.ok(WANT[id]!.includes(kind), `${id} → "${text}" → ${kind}`);
    });
  }
});

describe("채우기 저장 순서와 되돌리기", () => {
  const orig = { id: "L1", maintenanceFee: undefined } as unknown as ListedProperty;
  const plan = {
    listedNext: { id: "L1", maintenanceFee: 6 } as unknown as ListedProperty,
    listedBase: orig,
    scheduleNext: { id: "s1" } as unknown as Schedule,
    scheduleBase: { id: "s1" } as unknown as Schedule,
  };
  it("둘 다 성공하면 원본 먼저, 일정 다음 순서로 저장한다", async () => {
    const order: string[] = [];
    const r = await commitFill(plan, { saveListed: async () => void order.push("원본"), saveSchedule: async () => void order.push("일정") });
    assert.deepEqual(r, { ok: true });
    assert.deepEqual(order, ["원본", "일정"]);
  });
  it("원본 저장이 실패하면 아무것도 바뀌지 않고 일정도 저장하지 않는다", async () => {
    let schedule = 0;
    const r = await commitFill(plan, { saveListed: async () => { throw new Error("원본 실패"); }, saveSchedule: async () => void schedule++ });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.state, "clean");
    assert.equal(schedule, 0);
  });
  it("일정 저장이 실패하면 원본을 원래 값으로 되돌린다", async () => {
    const saved: unknown[] = [];
    let reverted = 0;
    const r = await commitFill(plan, { saveListed: async (p) => void saved.push(p), saveSchedule: async () => { throw new Error("일정 실패"); }, onRevert: () => void reverted++ });
    assert.equal(!r.ok && r.state, "reverted");
    assert.equal(saved.length, 2);
    assert.equal(saved[1], orig);
    assert.equal(reverted, 1);
  });
  it("되돌리기까지 실패하면 값이 다를 수 있다고 알린다", async () => {
    let n = 0;
    const r = await commitFill(plan, { saveListed: async () => { if (++n === 2) throw new Error("되돌리기 실패"); }, saveSchedule: async () => { throw new Error("일정 실패"); } });
    assert.equal(!r.ok && r.state, "inconsistent");
  });
  it("원본이 없는 일정 전용 매물은 일정만 저장하고, 실패해도 되돌릴 것이 없다", async () => {
    const r = await commitFill({ scheduleNext: plan.scheduleNext, scheduleBase: plan.scheduleBase }, { saveListed: async () => { throw new Error("부르면 안 됨"); }, saveSchedule: async () => { throw new Error("일정 실패"); } });
    assert.equal(!r.ok && r.state, "clean");
  });
});
