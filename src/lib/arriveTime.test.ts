import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { arriveTimeLabel } from "./arriveTime";

describe("방문 매물 시간 표시", () => {
  it("정각은 시만, 분이 있으면 시 뒤에 분을 붙인다", () => {
    assert.equal(arriveTimeLabel("10:00"), "오전 10시");
    assert.equal(arriveTimeLabel("10:30"), "오전 10시30분");
    assert.equal(arriveTimeLabel("15:20"), "오후 3시20분");
    assert.equal(arriveTimeLabel("9:05"), "오전 9시5분");
  });

  it("정오와 자정, 읽을 수 없는 값을 처리한다", () => {
    assert.equal(arriveTimeLabel("12:00"), "오후 12시");
    assert.equal(arriveTimeLabel("00:30"), "오전 12시30분");
    assert.equal(arriveTimeLabel(""), "");
    assert.equal(arriveTimeLabel("미정"), "미정");
  });
});
