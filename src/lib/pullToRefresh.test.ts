import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PULL_MAX_PX, PULL_TRIGGER_PX, pullHeight, pullIntent, runPullRefresh, shouldRefresh } from "./pullToRefresh";

describe("당겨서 새로고침 판정", () => {
  it("아래로 뚜렷하게 움직일 때만 당김이고, 가로·위쪽·대각선은 카드 밀기와 스크롤에 맡긴다", () => {
    assert.equal(pullIntent(0, 5), "wait");
    assert.equal(pullIntent(0, 6), "pull");
    assert.equal(pullIntent(4, 10), "pull");
    for (const [dx, dy] of [[10, 0], [-10, 2], [10, 10], [-10, 11], [0, -10]] as const) assert.equal(pullIntent(dx, dy), "other", `${dx},${dy}`);
  });
  it("덜 당기면 새로고침하지 않고 높이는 상한을 넘지 않는다", () => {
    assert.equal(pullHeight(-20), 0);
    assert.equal(shouldRefresh(pullHeight(PULL_TRIGGER_PX * 2 - 2)), false);
    assert.equal(shouldRefresh(pullHeight(PULL_TRIGGER_PX * 2)), true);
    assert.equal(pullHeight(5000), PULL_MAX_PX);
  });
});

describe("당겨서 새로고침 조회", () => {
  const seq = (...rs: { ok: boolean; stale?: boolean }[]) => {
    let n = 0;
    return { load: async () => rs[n++]!, count: () => n };
  };
  it("성공·일반 실패는 한 번만, 버려진 응답은 한 번 더 조회한다", async () => {
    const ok = seq({ ok: true });
    assert.equal(await runPullRefresh(ok.load), true);
    assert.equal(ok.count(), 1);
    const bad = seq({ ok: false });
    assert.equal(await runPullRefresh(bad.load), false);
    assert.equal(bad.count(), 1);
    const stale = seq({ ok: false, stale: true }, { ok: true });
    assert.equal(await runPullRefresh(stale.load), true);
    assert.equal(stale.count(), 2);
    const twice = seq({ ok: false, stale: true }, { ok: false, stale: true });
    assert.equal(await runPullRefresh(twice.load), false);
    assert.equal(twice.count(), 2);
  });
  it("예외와 응답 없음은 실패로 끝난다(계속 돌지 않는다)", async () => {
    assert.equal(await runPullRefresh(async () => { throw new Error("x"); }), false);
    assert.equal(await runPullRefresh(() => new Promise(() => {}), 10), false);
  });
});
