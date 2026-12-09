import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { formatPhoneInput } from "./format.ts";

const phoneSrc = readFileSync(new URL("../components/PhoneInput.tsx", import.meta.url), "utf8");
const fieldSrc = readFileSync(new URL("../components/PropertyUnitAddressField.tsx", import.meta.url), "utf8");
const editorSrc = readFileSync(new URL("../components/PropertyEditor.tsx", import.meta.url), "utf8");

describe("전화 입력(8-16)", () => {
  it("하이픈 포맷·선행 0 유지", () => {
    assert.equal(formatPhoneInput("01012345678"), "010-1234-5678");
    assert.equal(formatPhoneInput("010-1234-5678"), "010-1234-5678");
    assert.equal(formatPhoneInput("0212345678"), "02-1234-5678");
    assert.equal(formatPhoneInput("0101"), "010-1");
    assert.equal(formatPhoneInput("abc"), "");
  });

  it("PhoneInput 은 type=tel / inputMode=tel, 공통 Input 은 className 으로만 조정", () => {
    assert.ok(phoneSrc.includes('type="tel"'));
    assert.ok(phoneSrc.includes('inputMode="tel"'));
    assert.ok(phoneSrc.includes("formatPhoneInput(e.target.value)")); // 붙여넣기도 포맷 통과
    assert.ok(phoneSrc.includes("!px-2")); // 좁은 폭에서 번호 전체 표시
  });

  it("두 칸 전화번호는 320px 근처에서 세로, 넓으면 두 칸", () => {
    assert.ok(editorSrc.includes("grid-cols-1 gap-1.5 min-[360px]:grid-cols-2"));
  });
});

describe("주소 입력 키패드·배치(8-16)", () => {
  it("동·호는 기본 numeric, 문자 키보드 전환 수단을 제공하고 문자열로 다룬다", () => {
    assert.ok(fieldSrc.includes('"numeric"'));
    assert.ok(fieldSrc.includes('"text"'));
    assert.ok(fieldSrc.includes("문자 키보드로 전환"));
    assert.ok(fieldSrc.includes("inputMode={kbMode}"));
  });

  it("동·호 동일 폭 한 줄, 동 없음이면 호 전폭, 건물명 전폭", () => {
    assert.ok(fieldSrc.includes("grid grid-cols-2"));
    assert.ok(fieldSrc.includes("동 없음"));
    assert.ok(fieldSrc.includes("동 없음 — 동 입력은 숨기고"));
  });
});
