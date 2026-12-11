import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  completedPreferredGus,
  defaultPreferredLocation,
  encodePreferredDong,
  formatPreferredLocationLabel,
  parsePreferredDong,
  preferredLocationRows,
} from "./preferredLocation.ts";

describe("preferredLocation", () => {
  it("encode/parse 구|동", () => {
    const raw = encodePreferredDong("강동구", "성내동");
    assert.equal(raw, "강동구|성내동");
    assert.deepEqual(parsePreferredDong(raw), {
      gu: "강동구",
      dong: "성내동",
    });
  });

  it("기본 저장값은 비어 있다", () => {
    assert.deepEqual(defaultPreferredLocation(), {
      preferredGus: [],
      preferredDongs: [],
    });
  });

  it("원룸 등에서도 선호위치 행을 만든다", () => {
    const rows = preferredLocationRows({
      preferredGus: ["강동구"],
      preferredDongs: ["강동구|성내동", "강동구|천호동"],
    });
    assert.deepEqual(rows, [
      { gu: "강동구", dongsLabel: "성내동, 천호동" },
    ]);
    assert.equal(
      formatPreferredLocationLabel({
        preferredGus: ["강동구"],
        preferredDongs: ["강동구|성내동"],
      }),
      "강동구  ·  성내동"
    );
  });

  it("preferredGus가 비어도 동에서 구를 복원한다", () => {
    const rows = preferredLocationRows({
      preferredGus: [],
      preferredDongs: ["송파구|잠실동"],
    });
    assert.deepEqual(rows, [{ gu: "송파구", dongsLabel: "잠실동" }]);
    assert.deepEqual(completedPreferredGus([], ["송파구|잠실동"]), [
      "송파구",
    ]);
  });

  it("동이 없으면 표시 행이 없다", () => {
    assert.deepEqual(
      preferredLocationRows({ preferredGus: ["강동구"], preferredDongs: [] }),
      []
    );
  });

  it("옵션을 켜면 한 구의 동을 모두 골랐을 때만 '전체'로 줄인다", async () => {
    const { SEOUL_DONG_BY_GU } = await import("./seoulRegions.ts");
    const all = SEOUL_DONG_BY_GU["강동구"].map((d) => `강동구|${d}`);
    const opt = { collapseFullGu: true };
    assert.equal(
      formatPreferredLocationLabel({ preferredGus: ["강동구"], preferredDongs: all }, opt),
      "강동구  ·  전체"
    );
    // 옵션이 없으면 기존처럼 동을 나열한다
    assert.notEqual(
      formatPreferredLocationLabel({ preferredGus: ["강동구"], preferredDongs: all }),
      "강동구  ·  전체"
    );
    // 일부 동만이면 나열
    assert.equal(
      formatPreferredLocationLabel(
        { preferredGus: ["강동구"], preferredDongs: ["강동구|성내동", "강동구|천호동"] },
        opt
      ),
      "강동구  ·  성내동, 천호동"
    );
    // 알 수 없는 구는 폴백
    assert.equal(
      formatPreferredLocationLabel({ preferredGus: ["가나구"], preferredDongs: ["가나구|다동"] }, opt),
      "가나구  ·  다동"
    );
    // 한 구 전체 + 다른 구 일부
    assert.equal(
      formatPreferredLocationLabel(
        {
          preferredGus: ["강동구", "노원구"],
          preferredDongs: [...all, "노원구|상계동"],
        },
        opt
      ),
      "강동구  ·  전체 · 노원구  ·  상계동"
    );
  });
});
