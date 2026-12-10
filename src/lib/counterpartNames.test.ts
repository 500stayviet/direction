import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clearCounterpartNames,
  getCounterpartNames,
  setCounterpartNames,
  subscribeCounterpartNames,
} from "./counterpartNames.ts";

describe("상대 업체명 표시 저장소(8-23)", () => {
  beforeEach(() => clearCounterpartNames());

  it("현재 계정의 이름만 보이고 다른 계정에는 빈 값이다", () => {
    setCounterpartNames("u1", "external", new Map([["k", "행복부동산"]]));
    assert.equal(getCounterpartNames("u1").external.get("k"), "행복부동산");
    assert.equal(getCounterpartNames("u2").external.size, 0);
    assert.equal(getCounterpartNames(null).external.size, 0);
  });

  it("최신 성공 결과로 통째로 교체되어 없어진 항목은 사라진다", () => {
    setCounterpartNames("u1", "chat", new Map([["t1", "가"], ["t2", "나"]]));
    setCounterpartNames("u1", "chat", new Map([["t2", "나"]]));
    assert.deepEqual([...getCounterpartNames("u1").chat.keys()], ["t2"]);
  });

  it("계정이 바뀌면 이전 계정의 이름은 남지 않는다", () => {
    setCounterpartNames("u1", "external", new Map([["k", "가게"]]));
    setCounterpartNames("u2", "chat", new Map([["t", "다른가게"]]));
    assert.equal(getCounterpartNames("u1").external.size, 0);
    assert.equal(getCounterpartNames("u2").chat.get("t"), "다른가게");
    assert.equal(getCounterpartNames("u2").external.size, 0);
  });

  it("비어 있거나 문자열이 아닌 이름은 저장하지 않는다", () => {
    setCounterpartNames("u1", "chat", new Map<string, unknown>([["a", ""], ["b", "   "], ["c", 5], ["d", "정상"]]));
    assert.deepEqual([...getCounterpartNames("u1").chat.entries()], [["d", "정상"]]);
  });

  it("같은 값이면 구독자에게 알리지 않는다", () => {
    let n = 0;
    const off = subscribeCounterpartNames(() => {
      n += 1;
    });
    setCounterpartNames("u1", "chat", new Map([["t", "가"]]));
    setCounterpartNames("u1", "chat", new Map([["t", "가"]]));
    off();
    assert.equal(n, 1);
  });

  it("이름은 localStorage 에 저장하지 않는다(소스 계약)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/counterpartNames.ts", "utf8");
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /localStorage|sessionStorage|ui_prefs/);
  });
});
