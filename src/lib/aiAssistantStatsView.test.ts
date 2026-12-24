import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lastDays, summarizeStats } from "./aiAssistantStatsView";

describe("11단계 AI 비서 통계 집계", () => {
  const days = lastDays("2026-12-24", 3);
  it("오늘부터 거꾸로 날짜를 만든다", () => {
    assert.deepEqual(days, ["2026-12-22", "2026-12-23", "2026-12-24"]);
  });
  it("총 요청·규칙 비율·AI 호출·비용을 센다", () => {
    const s = summarizeStats(
      [
        { day: "2026-12-23", event: "rule", count: 80 },
        { day: "2026-12-24", event: "rule_ask", count: 10 },
        { day: "2026-12-24", event: "ai_task", count: 8 },
        { day: "2026-12-24", event: "ai_ask", count: 2 },
        { day: "2026-12-24", event: "ask_button", count: 2 },
      ],
      days,
    );
    assert.equal(s.total, 100);
    assert.equal(s.ruleCount, 90);
    assert.equal(s.ruleRatio, 0.9);
    assert.equal(s.aiCalls, 10);
    assert.ok(Math.abs(s.costUsd - 0.002) < 1e-9);
    assert.equal(s.daily[2]!.total, 20);
    assert.equal(s.events[0]!.event, "rule");
  });
  it("범위 밖 날짜·모르는 이벤트·음수는 무시하고, 비어 있으면 비율은 null", () => {
    const s = summarizeStats(
      [
        { day: "2026-01-01", event: "rule", count: 5 },
        { day: "2026-12-24", event: "bogus", count: 5 },
        { day: "2026-12-24", event: "rule", count: -3 },
      ],
      days,
    );
    assert.equal(s.total, 0);
    assert.equal(s.ruleRatio, null);
  });
});
