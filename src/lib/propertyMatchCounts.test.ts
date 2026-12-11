import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  externalValidPropertyMatchIds,
  isExternalPropertyCountTarget,
} from "./propertyMatchCounts.ts";
import { networkPairKey } from "./networkMatchClient.ts";

describe("propertyMatchCounts", () => {
  it("외부 조회 대상은 본인 소유·진행 중 매물뿐이다", () => {
    assert.equal(isExternalPropertyCountTarget({ createdBy: "u1", contractCompleted: false }, "u1"), true);
    assert.equal(isExternalPropertyCountTarget({ createdBy: "u2", contractCompleted: false }, "u1"), false);
    assert.equal(isExternalPropertyCountTarget({ createdBy: "u1", contractCompleted: true }, "u1"), false);
    assert.equal(isExternalPropertyCountTarget({ createdBy: "u1" }, null), false);
  });

  it("제외한 공개 ID는 빼고 중복은 한 번만 센다", () => {
    const excluded = new Set([networkPairKey("property", "p1", "x2")]);
    assert.deepEqual(externalValidPropertyMatchIds("p1", ["x1", "x2", "x1", "x3"], excluded), ["x1", "x3"]);
  });
});
