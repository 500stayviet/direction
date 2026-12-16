import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addressMatchesPreferredDongs,
  completedPreferredGus,
  defaultPreferredLocation,
  encodePreferredDong,
  formatPreferredLocationLabel,
  parsePreferredDong,
  preferredLocationRows,
} from "./preferredLocation.ts";

describe("addressMatchesPreferredDongs — 서울 전체 목록", () => {
  it("모든 구·동의 표준 주소(서울 생략·서울시·서울특별시)가 자기 구|동에만 일치한다", async () => {
    const { SEOUL_DONG_BY_GU } = await import("./seoulRegions.ts");
    const failures: string[] = [];
    let total = 0;
    for (const [gu, dongs] of Object.entries(SEOUL_DONG_BY_GU)) {
      for (const dong of dongs) {
        total++;
        const wanted = [`${gu}|${dong}`];
        for (const prefix of ["", "서울 ", "서울시 ", "서울특별시 "]) {
          const addr = `${prefix}${gu} ${dong} 123-4 햇살빌라`;
          if (!addressMatchesPreferredDongs(addr, wanted)) failures.push(addr);
        }
        // 같은 구 다른 동만 희망하면 불일치
        const other = dongs.find((d) => d !== dong);
        if (other && addressMatchesPreferredDongs(`서울 ${gu} ${dong} 1`, [`${gu}|${other}`])) {
          failures.push(`다른 동 통과: ${gu} ${dong}`);
        }
      }
    }
    assert.ok(total > 300);
    assert.deepEqual(failures, []);
  });

  it("행정동 번호(상도1동)와 가 단위(성수동1가)는 정확히 인식한다", () => {
    assert.equal(addressMatchesPreferredDongs("서울 동작구 상도1동 1", ["동작구|상도1동"]), true);
    assert.equal(addressMatchesPreferredDongs("서울 동작구 상도1동 1", ["동작구|상도동"]), false);
    assert.equal(addressMatchesPreferredDongs("서울 성동구 성수동1가 1", ["성동구|성수동1가"]), true);
    assert.equal(addressMatchesPreferredDongs("서울 성동구 금호동1가 1", ["성동구|금호동1가"]), true);
  });

  it("잘못된 구·도로명·임의 접두어·구 누락·서울 외는 거부한다", () => {
    const want = ["강동구|성내동"];
    // 기존 잘못된 구를 강동구로 교정하지 않는다
    assert.equal(addressMatchesPreferredDongs("서울 송파구 성내동 1", want), false);
    assert.equal(addressMatchesPreferredDongs("서울 강남구 성내동 1", want), false);
    // 도로명을 동으로 인식하지 않는다
    assert.equal(addressMatchesPreferredDongs("서울 강동구 성내동로 1", want), false);
    assert.equal(addressMatchesPreferredDongs("서울 강동구 성내동로12 1", want), false);
    // 구 누락
    assert.equal(addressMatchesPreferredDongs("서울 성내동 1", want), false);
    assert.equal(addressMatchesPreferredDongs("성내동 1", want), false);
    // 임의 접두어·서울 외
    assert.equal(addressMatchesPreferredDongs("경기 강동구 성내동 1", want), false);
    assert.equal(addressMatchesPreferredDongs("부산 강동구 성내동 1", want), false);
    assert.equal(addressMatchesPreferredDongs("대구 서울 강동구 성내동 1", want), false);
    assert.equal(addressMatchesPreferredDongs("서울특별시강동구 성내동 1", want), false);
    // 빈 값·희망 지역 없음
    assert.equal(addressMatchesPreferredDongs("", want), false);
    assert.equal(addressMatchesPreferredDongs(undefined, want), false);
    assert.equal(addressMatchesPreferredDongs("서울 강동구 성내동 1", []), false);
    assert.equal(addressMatchesPreferredDongs("서울 강동구 성내동 1", undefined), false);
    // 동 토큰 접두·접미 불일치
    assert.equal(addressMatchesPreferredDongs("서울 강동구 성내동동 1", want), false);
    assert.equal(addressMatchesPreferredDongs("서울 강동구 새성내동 1", want), false);
  });
});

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
