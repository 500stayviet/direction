import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readFileSync } from "node:fs";
import { SIGNUP_DRAFT_KEY, clearSignupDraft } from "./signupDraft";

const g = globalThis as unknown as { sessionStorage?: unknown };
const original = g.sessionStorage;

function fakeStorage(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

afterEach(() => {
  g.sessionStorage = original;
});

test("clearSignupDraft는 잔존 초안 키만 삭제하고 다른 키는 보존", () => {
  const s = fakeStorage({ [SIGNUP_DRAFT_KEY]: '{"password":"x"}', other: "1" });
  g.sessionStorage = s;
  clearSignupDraft();
  clearSignupDraft(); // 반복 호출도 안전
  assert.equal(s.m.has(SIGNUP_DRAFT_KEY), false);
  assert.equal(s.m.get("other"), "1");
});

test("저장소 접근 실패 시 예외 없음", () => {
  g.sessionStorage = {
    removeItem() {
      throw new Error("denied");
    },
  };
  assert.doesNotThrow(() => clearSignupDraft());
});

test("저장·복원 API가 제거되었고 가입 화면은 초안을 쓰지 않음", () => {
  const lib = readFileSync("src/lib/signupDraft.ts", "utf8");
  assert.ok(!/readSignupDraft|writeSignupDraft|setItem/.test(lib));
  for (const f of ["src/app/signup/page.tsx", "src/app/signup/input/page.tsx", "src/lib/signupConsentFlow.ts"]) {
    const src = readFileSync(f, "utf8");
    assert.ok(!/readSignupDraft|writeSignupDraft|draftHydrated/.test(src), f);
    assert.ok(!/sessionStorage|localStorage|document\.cookie|history\.state|indexedDB/.test(src), f);
  }
});
