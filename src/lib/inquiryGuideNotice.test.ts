import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  GUIDE_AUTO_HIDE_MS,
  GUIDE_INTERVAL_MS,
  guideStorageKey,
  readGuideShownAt,
  shouldDismissOnSwipe,
  shouldShowGuide,
  writeGuideShownAt,
  type GuideStorage,
} from "./inquiryGuideNotice.ts";

function memStore(): GuideStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

const compSrc = readFileSync(new URL("../components/InquiryGuideNotice.tsx", import.meta.url), "utf8");
const cssSrc = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

describe("채팅 안내 표시 판정(8-18)", () => {
  it("최초 진입(기록 없음)은 표시, 24시간 미만은 생략, 정확히 24시간부터 표시", () => {
    const t0 = 1_800_000_000_000;
    assert.equal(shouldShowGuide(null, t0), true);
    assert.equal(shouldShowGuide(t0, t0 + 1), false);
    assert.equal(shouldShowGuide(t0, t0 + GUIDE_INTERVAL_MS - 1), false);
    assert.equal(shouldShowGuide(t0, t0 + GUIDE_INTERVAL_MS), true);
  });

  it("기록이 깨졌거나 시계가 거꾸로 갔으면 표시한다(기록 갱신으로 복구)", () => {
    assert.equal(shouldShowGuide(Number.NaN, 1000), true);
    assert.equal(shouldShowGuide(5000, 1000), true);
  });

  it("자동 표시는 5초, 24시간 간격", () => {
    assert.equal(GUIDE_AUTO_HIDE_MS, 5000);
    assert.equal(GUIDE_INTERVAL_MS, 86_400_000);
  });
});

describe("계정별 표시 기록(8-18)", () => {
  it("계정마다 키가 달라 서로 영향을 주지 않는다", () => {
    const s = memStore();
    writeGuideShownAt(s, "u1", 1000);
    assert.equal(readGuideShownAt(s, "u1"), 1000);
    assert.equal(readGuideShownAt(s, "u2"), null);
    assert.notEqual(guideStorageKey("u1"), guideStorageKey("u2"));
  });

  it("저장하는 것은 마지막 표시 시각 숫자 하나뿐이다", () => {
    const s = memStore();
    writeGuideShownAt(s, "u1", 1234.9);
    assert.equal(s.data.size, 1);
    assert.equal([...s.data.values()][0], "1234");
  });

  it("저장소가 없거나 오류여도 던지지 않는다", () => {
    assert.equal(readGuideShownAt(null, "u1"), null);
    assert.doesNotThrow(() => writeGuideShownAt(null, "u1", 1));
    const bad: GuideStorage = {
      getItem: () => {
        throw new Error("x");
      },
      setItem: () => {
        throw new Error("x");
      },
    };
    assert.equal(readGuideShownAt(bad, "u1"), null);
    assert.doesNotThrow(() => writeGuideShownAt(bad, "u1", 1));
    assert.equal(readGuideShownAt(memStore(), ""), null);
  });

  it("재진입·복귀 시나리오: 기록 후 24시간 안에는 다시 뜨지 않고, 이후엔 한 번 더 뜬다", () => {
    const s = memStore();
    const t0 = 1_800_000_000_000;
    assert.equal(shouldShowGuide(readGuideShownAt(s, "u1"), t0), true);
    writeGuideShownAt(s, "u1", t0); // 표시하는 순간 기록
    assert.equal(shouldShowGuide(readGuideShownAt(s, "u1"), t0 + 3_600_000), false); // 목록→방 재진입
    assert.equal(shouldShowGuide(readGuideShownAt(s, "u2"), t0 + 3_600_000), true); // 다른 계정은 별개
    assert.equal(shouldShowGuide(readGuideShownAt(s, "u1"), t0 + GUIDE_INTERVAL_MS), true);
  });
});

describe("위 스와이프 닫기(8-18)", () => {
  it("위로 기준 이상 쓸어야 닫힌다", () => {
    assert.equal(shouldDismissOnSwipe(200, 170), true);
    assert.equal(shouldDismissOnSwipe(200, 190), false);
    assert.equal(shouldDismissOnSwipe(200, 230), false); // 아래로는 닫지 않음
  });
});

describe("안내 컴포넌트 계약(8-18)", () => {
  it("채팅 목록에는 안내가 없고 방 헤더의 오버레이만 사용하여 본문을 밀지 않는다", () => {
    const list = readFileSync(new URL("../app/chat/page.tsx", import.meta.url), "utf8");
    const thread = readFileSync(new URL("../app/chat/[threadId]/page.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(list, /InquiryGuideNotice/);
    assert.match(thread, /right=\{<InquiryHeaderActions/);
    const header = readFileSync(new URL("../components/InquiryOwnMiniCard.tsx", import.meta.url), "utf8");
    assert.match(header, /<InquiryGuideNotice userId=\{userId\} compact/);
    assert.match(compSrc, /absolute inset-x-4 top-full/);
  });
  it("가려진 화면에서는 표시 이력을 소비하지 않는다(visible 확인 뒤에만 기록)", () => {
    const iVisible = compSrc.indexOf('document.visibilityState !== "visible"');
    const iWrite = compSrc.indexOf("writeGuideShownAt(store");
    assert.ok(iVisible > 0 && iWrite > iVisible);
    assert.ok(compSrc.includes('"visibilitychange"'));
  });

  it("수동 안내는 표시 이력을 바꾸지 않고 자동 소멸 타이머도 없다", () => {
    assert.ok(compSrc.includes('setMode("manual")'));
    assert.ok(compSrc.includes('if (mode !== "auto") return;')); // 5초 타이머는 자동 모드에만
    assert.equal((compSrc.match(/writeGuideShownAt\(/g) ?? []).length, 1);
  });

  it("닫기 버튼·위 스와이프·정보 버튼이 있다", () => {
    assert.ok(compSrc.includes('aria-label="안내 닫기"'));
    assert.ok(compSrc.includes("shouldDismissOnSwipe"));
    assert.ok(compSrc.includes('aria-label="채팅 안내 보기"'));
  });

  it("움직임 줄이기를 존중하는 전용 모션이 있다", () => {
    assert.ok(cssSrc.includes("animate-inquiry-guide-in"));
    const reduce = cssSrc.slice(cssSrc.indexOf("@media (prefers-reduced-motion: reduce)", cssSrc.indexOf("inquiry-guide-in")));
    assert.ok(reduce.includes(".animate-inquiry-guide-in"));
  });
});
