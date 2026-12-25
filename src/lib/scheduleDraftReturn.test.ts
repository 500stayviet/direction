import test from "node:test";
import assert from "node:assert/strict";
import { clearScheduleDraft, peekScheduleDraft, rememberScheduleDraft, scheduleDetailHref } from "./scheduleDraftReturn";
import { scheduleHistoryState } from "./scheduleNavigation";

const point = { token: "flow-1", depth: 2, mode: "direct" as const };
const state = scheduleHistoryState({}, point);
const held = { key: "new:/schedules/new", userId: "me", epoch: 3, point, data: { memo: "작성 중" } };

test("같은 계정이 같은 기록 칸으로 돌아오면 입력값을 되살린다", () => {
  rememberScheduleDraft(held);
  const back = peekScheduleDraft<{ memo: string }>(held.key, "me", 3, state);
  assert.equal(back?.data.memo, "작성 중");
  assert.deepEqual(back?.point, point);
  // 읽기만으로는 비워지지 않는다.
  assert.ok(peekScheduleDraft(held.key, "me", 3, state));
  clearScheduleDraft();
  assert.equal(peekScheduleDraft(held.key, "me", 3, state), null);
});

test("새로 연 화면·다른 일정·다른 계정에는 되살리지 않는다", () => {
  rememberScheduleDraft(held);
  assert.equal(peekScheduleDraft(held.key, "me", 3, {}), null);
  assert.equal(peekScheduleDraft(held.key, "me", 3, scheduleHistoryState({}, { ...point, token: "flow-2" })), null);
  assert.equal(peekScheduleDraft(held.key, "me", 3, scheduleHistoryState({}, { ...point, depth: 1 })), null);
  assert.equal(peekScheduleDraft("edit:s1", "me", 3, state), null);
  assert.equal(peekScheduleDraft(held.key, "other", 3, state), null);
  assert.equal(peekScheduleDraft(held.key, "me", 4, state), null);
  assert.equal(peekScheduleDraft(held.key, null, 3, state), null);
  clearScheduleDraft();
});

test("상세 주소에는 일정에서 왔다는 표시를 붙인다", () => {
  assert.equal(scheduleDetailHref("customers", "c1"), "/customers/c1?from=schedule");
  assert.equal(scheduleDetailHref("properties", "p 1"), "/properties/p%201?from=schedule");
});
