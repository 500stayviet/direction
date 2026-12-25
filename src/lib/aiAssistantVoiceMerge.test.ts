import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VOICE_WAIT_LONG_MS, VOICE_WAIT_MAX_MS, VOICE_WAIT_SHORT_MS, createVoiceBuffer, voiceWaitMs } from "./aiAssistantVoiceMerge";

/** 가짜 시계: 시간을 직접 흘려 보낸다 */
function clock() {
  let t = 0;
  let next = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      const id = next++;
      timers.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (id: unknown) => void timers.delete(id as number),
    advance(ms: number) {
      const end = t + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        t = due[1].at;
        timers.delete(due[0]);
        due[1].fn();
      }
      t = end;
    },
  };
}

describe("음성 조각 모으기 대기 시간", () => {
  it("짧은 답은 짧게, 등록 중 긴 말은 길게 기다린다", () => {
    assert.equal(voiceWaitMs("네", { multi: true }), VOICE_WAIT_SHORT_MS);
    assert.equal(voiceWaitMs("저장해줘", { multi: true }), VOICE_WAIT_SHORT_MS);
    assert.equal(voiceWaitMs("내일 오전 열시 일정이랑 모레 일정 알려줘", { multi: false }), 1500);
    assert.equal(voiceWaitMs("김철수 전화번호", { multi: false }), VOICE_WAIT_SHORT_MS);
    assert.equal(voiceWaitMs("네", { multi: true }), VOICE_WAIT_SHORT_MS);
    assert.equal(voiceWaitMs("성내동 원룸 월세 보증금 천에 오십", { multi: true }), VOICE_WAIT_LONG_MS);
    assert.equal(voiceWaitMs("010 1234 5678", { multi: true }), VOICE_WAIT_LONG_MS);
  });
});

describe("음성 조각 모으기", () => {
  const make = () => {
    const c = clock();
    const out: string[] = [];
    const b = createVoiceBuffer({ onFlush: (t) => out.push(t), now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer });
    return { c, out, b };
  };
  it("말이 잠깐 멈춰 두 조각으로 확정돼도 한 번에 합쳐서 보낸다", () => {
    const { c, out, b } = make();
    b.push("성내동 원룸 월세", { multi: true });
    c.advance(2000); // 숨 고르는 사이: 아직 처리하지 않는다
    assert.deepEqual(out, []);
    b.push("보증금 1000에 월세 50", { multi: true });
    c.advance(VOICE_WAIT_LONG_MS - 1);
    assert.deepEqual(out, []);
    c.advance(2);
    assert.deepEqual(out, ["성내동 원룸 월세 보증금 1000에 월세 50"]);
  });
  it("짧은 답은 0.8초 뒤에 바로 보낸다", () => {
    const { c, out, b } = make();
    b.push("네", { multi: false });
    c.advance(VOICE_WAIT_SHORT_MS - 1);
    assert.deepEqual(out, []);
    c.advance(1);
    assert.deepEqual(out, ["네"]);
  });
  it("아직 말하는 중이라는 신호가 오면 기다리는 시간을 다시 센다", () => {
    const { c, out, b } = make();
    b.push("성내동 원룸 월세 보증금 천에 오십", { multi: true });
    c.advance(2000);
    b.speaking();
    c.advance(2000);
    assert.deepEqual(out, []);
    c.advance(400);
    assert.equal(out.length, 1);
  });
  it("소음이 계속돼도 처음 조각부터 6초를 넘기지 않는다", () => {
    const { c, out, b } = make();
    b.push("성내동 원룸 월세 보증금 천에 오십", { multi: true });
    for (let i = 0; i < 10; i++) {
      c.advance(1000);
      b.speaking();
    }
    assert.equal(out.length, 1);
    assert.ok(VOICE_WAIT_MAX_MS <= 6000);
  });
  it("바로 보내기·버리기·빈 조각", () => {
    const { c, out, b } = make();
    b.push("   ", { multi: true });
    assert.equal(b.pending(), "");
    b.push("월세 50", { multi: true });
    assert.equal(b.pending(), "월세 50");
    b.flush();
    assert.deepEqual(out, ["월세 50"]);
    b.push("취소", { multi: true });
    b.cancel();
    c.advance(10_000);
    assert.deepEqual(out, ["월세 50"]);
    b.flush();
    assert.deepEqual(out, ["월세 50"]);
  });
});
