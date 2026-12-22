import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_DEFAULT_POS,
  AI_HINT_IDLE_MS,
  AI_HINT_INTERVAL_MS,
  AI_HINT_MESSAGES,
  bubblePlacement,
  buttonRange,
  clampToRange,
  hintIsDue,
  AI_HINT_INTERVAL_USED_MS,
  hintMessageAt,
  parseHintStore,
  parsePos,
  pxToRatio,
  ratioToPx,
  snapToSide,
  snapZone,
} from "./aiAssistant";

const range = buttonRange({
  width: 390,
  height: 780,
  btnW: 112,
  btnH: 44,
  top: 72,
  bottom: 90,
});

describe("AI 비서 버튼 위치", () => {
  it("움직일 수 있는 범위는 좌우 여백과 제목 줄·하단바를 피한다", () => {
    assert.deepEqual(range, { minX: 8, maxX: 270, minY: 72, maxY: 646 });
  });

  it("범위가 뒤집히는 아주 작은 화면에서도 최소값을 지킨다", () => {
    const r = buttonRange({ width: 100, height: 100, btnW: 112, btnH: 44, top: 72, bottom: 90 });
    assert.equal(r.maxX, r.minX);
    assert.equal(r.maxY, r.minY);
  });

  it("비율과 좌표가 서로 오가며 화면 크기가 바뀌어도 같은 상대 위치를 유지한다", () => {
    const ratio = pxToRatio({ x: 139, y: 359 }, range);
    assert.ok(Math.abs(ratio.xr - 0.5) < 0.01);
    assert.ok(Math.abs(ratio.yr - 0.5) < 0.01);
    const back = ratioToPx(ratio, range);
    assert.ok(Math.abs(back.x - 139) < 0.5 && Math.abs(back.y - 359) < 0.5);
    const small = buttonRange({ width: 320, height: 600, btnW: 112, btnH: 44, top: 72, bottom: 90 });
    const px = ratioToPx(ratio, small);
    assert.ok(px.x >= small.minX && px.x <= small.maxX);
    assert.ok(px.y >= small.minY && px.y <= small.maxY);
  });

  it("범위를 벗어난 좌표는 안으로 되돌리고 하단바 위로 내려가지 않는다", () => {
    assert.deepEqual(clampToRange({ x: -50, y: 9999 }, range), { x: 8, y: 646 });
    assert.deepEqual(clampToRange({ x: 9999, y: -5 }, range), { x: 270, y: 72 });
  });

  it("가장자리 4분의 1 안에서 놓으면 붙고 가운데에서는 그대로 둔다", () => {
    const zone = snapZone(390);
    assert.equal(zone, 97.5);
    assert.equal(snapToSide(50, range, zone), 8);
    assert.equal(snapToSide(250, range, zone), 270);
    assert.equal(snapToSide(139, range, zone), 139);
  });

  it("저장값이 없거나 깨져 있으면 기본 위치, 범위를 넘으면 0~1로 보정한다", () => {
    assert.deepEqual(parsePos(null), AI_DEFAULT_POS);
    assert.deepEqual(parsePos("not json"), AI_DEFAULT_POS);
    assert.deepEqual(parsePos('{"xr":"a","yr":1}'), AI_DEFAULT_POS);
    assert.deepEqual(parsePos('{"xr":2,"yr":-1}'), { xr: 1, yr: 0 });
    assert.deepEqual(parsePos('{"xr":0.25,"yr":0.5}'), { xr: 0.25, yr: 0.5 });
  });
});

describe("AI 비서 안내 말풍선 규칙", () => {
  it("사용 시간이 5분 이상 쌓이고 10초 멈춰 있을 때만 뜬다", () => {
    const base = { sinceMs: AI_HINT_INTERVAL_MS, idleMs: AI_HINT_IDLE_MS, blocked: false };
    assert.equal(hintIsDue(base), true);
    assert.equal(hintIsDue({ ...base, sinceMs: AI_HINT_INTERVAL_MS - 1 }), false);
    assert.equal(hintIsDue({ ...base, idleMs: AI_HINT_IDLE_MS - 1 }), false);
    assert.equal(hintIsDue({ ...base, blocked: true }), false);
    // 비서를 써 본 사람은 15분이 지나야 한다
    assert.equal(hintIsDue({ ...base, used: true }), false);
    assert.equal(hintIsDue({ ...base, used: true, sinceMs: AI_HINT_INTERVAL_USED_MS }), true);
  });

  it("문구는 순서대로 돌고 끝나면 처음으로 돌아온다", () => {
    const n = AI_HINT_MESSAGES.length;
    assert.equal(hintMessageAt(0), AI_HINT_MESSAGES[0]);
    assert.equal(hintMessageAt(1), AI_HINT_MESSAGES[1 % n]);
    assert.equal(hintMessageAt(n), AI_HINT_MESSAGES[0]);
    assert.equal(hintMessageAt(-1), AI_HINT_MESSAGES[n - 1]);
    assert.equal(hintMessageAt(Number.NaN), AI_HINT_MESSAGES[0]);
    assert.equal(hintMessageAt(0, []), "");
  });

  it("저장된 안내 기록이 없거나 깨져 있으면 처음 상태로 시작한다", () => {
    assert.deepEqual(parseHintStore(null), { sinceMs: 0, index: 0 });
    assert.deepEqual(parseHintStore("{"), { sinceMs: 0, index: 0 });
    assert.deepEqual(parseHintStore('{"sinceMs":-5,"index":"x"}'), { sinceMs: 0, index: 0 });
    assert.deepEqual(parseHintStore('{"sinceMs":120000,"index":3.7}'), { sinceMs: 120000, index: 3 });
  });

  it("말풍선은 평소 버튼 위에 뜨고 위가 모자랄 때만 아래로 간다", () => {
    const base = { btnX: 270, btnW: 112, bubbleW: 230, bubbleH: 48, containerW: 390 };
    assert.equal(bubblePlacement({ ...base, btnY: 400 }).below, false);
    assert.equal(bubblePlacement({ ...base, btnY: 76 }).below, false);
    assert.equal(bubblePlacement({ ...base, btnY: 72 }).below, true);
  });

  it("가로는 화면 밖으로 잘리지 않는 쪽에 붙는다", () => {
    const wide = { btnY: 400, btnW: 112, bubbleW: 300, bubbleH: 48, containerW: 390 };
    // 오른쪽 가장자리 버튼: 오른쪽 끝을 맞춰 왼쪽으로 펼친다
    assert.equal(bubblePlacement({ ...wide, btnX: 270 }).left, false);
    // 왼쪽 가장자리 버튼: 왼쪽 끝을 맞춰 오른쪽으로 펼친다
    assert.equal(bubblePlacement({ ...wide, btnX: 8 }).left, true);
    // 가운데 왼쪽 버튼이 오른쪽으로 펼치면 잘릴 때는 반대쪽을 쓴다
    assert.equal(bubblePlacement({ ...wide, btnX: 120 }).left, false);
  });
});
