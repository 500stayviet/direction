import assert from "node:assert/strict";
import { test } from "node:test";
import { DAILY_GREETING_COUNT, getDailyGreeting, greetingChunks } from "./dailyGreeting";

test("20문장이 날짜 순환으로 모두 나오고 묶음을 공백으로 이으면 원문이다", () => {
  const seen = new Set<string>();
  for (let day = 0; day < DAILY_GREETING_COUNT; day++) {
    const greeting = getDailyGreeting(new Date(2026, 0, 1 + day));
    seen.add(greeting);
    assert.equal(greetingChunks(greeting).join(" "), greeting);
    assert.ok(greetingChunks(greeting).every((c) => c.trim() === c && c.length > 0));
  }
  assert.equal(DAILY_GREETING_COUNT, 20);
  assert.equal(seen.size, 20);
});

test("로컬 날짜가 같으면 같은 문장, 다음 날은 다음 문장", () => {
  const a = getDailyGreeting(new Date(2026, 11, 19, 0, 5));
  assert.equal(getDailyGreeting(new Date(2026, 11, 19, 23, 55)), a);
  assert.notEqual(getDailyGreeting(new Date(2026, 11, 20)), a);
});

test("목록에 없는 문장은 줄바꿈 없이 한 묶음", () => {
  assert.deepEqual(greetingChunks("임의 문장"), ["임의 문장"]);
  assert.deepEqual(greetingChunks("현장에서도 여유 있게 가봐요"), ["현장에서도", "여유 있게 가봐요"]);
});
