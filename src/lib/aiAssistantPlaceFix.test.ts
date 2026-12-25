import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { placeHint, suggestDong, suggestGu } from "./aiAssistantPlaceFix";
import { newPropReg, propReadBack, readPropSentence, parseAddressInput } from "./aiAssistantPropRegister";
import { custReadBack, newCustReg, readCustSentence, readLead } from "./aiAssistantRegister";
import { SEOUL_DONG_BY_GU, SEOUL_GU_LIST, isKnownSeoulDong } from "./seoulRegions";

describe("구→동 계층 보정(음성 오인식)", () => {
  it("서울 모든 구·동은 자기 구와 함께 말하면 그대로 받는다(잘못 거절하지 않는다)", () => {
    for (const gu of SEOUL_GU_LIST) for (const dong of SEOUL_DONG_BY_GU[gu as keyof typeof SEOUL_DONG_BY_GU] ?? []) {
      if (!/^[가-힣]+동$/.test(dong)) continue; // "금호동1가"처럼 숫자가 든 동은 기존 주소 읽기 범위 밖
      assert.equal(placeHint(`${gu} ${dong} 12-3`), null, `${gu} ${dong}`);
      assert.equal(parseAddressInput(`${gu} ${dong} 12-3`), `서울 ${gu} ${dong} 12-3`, `${gu} ${dong}`);
    }
  });
  it("동 이름의 글자 하나가 틀리게 받아써지면 조용히 받지 않고 되묻는다(틀린 주소가 들어가지 않는다)", () => {
    let tried = 0;
    for (const gu of SEOUL_GU_LIST) for (const dong of SEOUL_DONG_BY_GU[gu as keyof typeof SEOUL_DONG_BY_GU] ?? []) {
      if (!/^[가-힣]+동$/.test(dong)) continue;
      const stem = dong.slice(0, -1);
      if (stem.length < 2) continue;
      for (const wrongStem of [`${stem.slice(0, -1)}래`, `${stem[0]}${stem[1] === "산" ? "래" : "산"}${stem.slice(2)}`]) {
        const wrong = `${wrongStem}동`;
        if (isKnownSeoulDong(wrong)) continue;
        tried++;
        const r = parseAddressInput(`${gu} ${wrong} 12-3`);
        assert.ok(typeof r !== "string", `${gu} ${wrong} 이 주소로 받아들여짐: ${String(r)}`);
      }
    }
    assert.ok(tried > 300, String(tried));
  });
  it("구를 말했으면 그 구의 동 안에서 후보를 찾는다", () => {
    assert.deepEqual(suggestDong("성래동", "강동구"), ["성내동"]);
    assert.ok(suggestDong("성래동").includes("성내동"));
    assert.ok(suggestGu("강둥구").includes("강동구"));
    assert.deepEqual(suggestGu("강동구"), ["강동구"]);
  });
  it("말한 구에 없는 동은 맞는 구를 되묻고, 없는 구는 비슷한 구를 되묻는다", () => {
    assert.match(placeHint("강남구 성내동 123-4")!.message, /강남구에는 성내동이 없어요\. 강동구 성내동/);
    assert.match(placeHint("강둥구 성내동 123-4")!.message, /강둥구라는 구는 서울에 없어요\. .*강동구/);
    assert.match(placeHint("강동구 성래동 123-4")!.message, /성래동이라는 동은 강동구에 없어요\. 성내동 중에/);
    assert.equal(placeHint("공동중개 성내동 5"), null);
    assert.equal(placeHint("행복빌라 101동 502호"), null);
    assert.equal(placeHint("월세 원룸 보증금 1000"), null);
  });
  it("매물 첫 문장에서도 틀린 동은 주소로 넣지 않고 되묻는다", () => {
    const r = readPropSentence(newPropReg(), "성래동 123-4 원룸 월세 보증금 1000에 50");
    assert.equal(r.state.p.address, "");
    assert.match(r.error ?? "", /성래동이라는 동은 없어요/);
    assert.equal(r.state.p.deposit, 1000);
  });
  it("고객 희망 지역도 같은 방식: 구에 없는 동이면 지역을 넣지 않고 되묻는다", () => {
    const bad = readCustSentence(newCustReg(), "강남구 성내동 월세 원룸 손님");
    assert.deepEqual(bad.state.draft.preferredDongs, []);
    assert.match(bad.error ?? "", /강남구에는 성내동이 없어요/);
    const ok = readCustSentence(newCustReg(), "강동구 성내동 월세 원룸 손님");
    assert.deepEqual(ok.state.draft.preferredDongs, ["강동구|성내동"]);
    assert.equal(ok.error, undefined);
  });
});

describe("중요한 값 되읽기", () => {
  it("매물: 금액·전화·주소는 값까지 되읽는다", () => {
    const r = readPropSentence(newPropReg(), "성내동 123-4 502호 원룸 월세 1000에 50 관리비 6만원 임차인 010-1234-5678");
    const back = propReadBack(r.state.p, r.filled);
    assert.match(back, /주소 서울 강동구 성내동 123-4/);
    assert.match(back, /보증금 1,?000만원|보증금 1000만/);
    assert.match(back, /월세 50만원|월세 50만/);
    assert.match(back, /관리비 6만/);
    assert.match(back, /임차인 010-1234-5678/);
    assert.match(readLead(r.filled, back), /읽었어요 \(.*\)\. 틀린 것이 있으면 바로 말씀해 주세요\. $/);
  });
  it("고객: 금액 범위·전화·지역을 되읽고, 값이 없으면 되읽기 말을 붙이지 않는다", () => {
    const r = readCustSentence(newCustReg(), "전세 투룸 2억에서 2억 5천 천호동 손님 010-1111-2222");
    const back = custReadBack(r.state.draft, r.filled);
    assert.match(back, /보증금 2억원~2억 5,?000만원|보증금 2억/);
    assert.match(back, /전화 010-1111-2222/);
    assert.match(back, /지역 천호동 강동구|지역 강동구 천호동/);
    const none = readCustSentence(newCustReg(), "월세 원룸 손님");
    assert.equal(custReadBack(none.state.draft, none.filled), "");
    assert.equal(readLead(none.filled, ""), `${none.filled.join("·")}을(를) 읽었어요. `);
    assert.equal(readLead([], "x"), "");
  });
});

describe("후보 선택 버튼(고친 말)", () => {
  it("버튼으로 보낼 말은 주소 부분만 고친 짧은 말이고, 그대로 보내면 주소로 읽힌다", () => {
    const h = placeHint("성래동 123-4 원룸 월세 보증금 1000에 50")!;
    assert.deepEqual(h.fixes, ["성내동 123-4", "성산동 123-4", "성북동 123-4"]);
    for (const f of h.fixes) assert.equal(typeof parseAddressInput(f), "string", f);
    const g = placeHint("강남구 성내동 123-4 원룸 월세")!;
    assert.deepEqual(g.fixes, ["강동구 성내동 123-4"]);
    assert.equal(parseAddressInput(g.fixes[0]!), "서울 강동구 성내동 123-4");
  });
  it("틀린 구는 말에 있는 동이 속한 구로 좁혀 후보를 준다", () => {
    const h = placeHint("강둥구 성내동 123-4")!;
    assert.deepEqual(h.fixes, ["강동구 성내동 123-4"]);
  });
  it("틀린 동 하나로 만든 모든 후보 말이 실제로 주소가 된다(오인식 전수)", () => {
    let n = 0;
    for (const gu of SEOUL_GU_LIST) for (const dong of SEOUL_DONG_BY_GU[gu as keyof typeof SEOUL_DONG_BY_GU] ?? []) {
      if (!/^[가-힣]+동$/.test(dong) || dong.length < 3) continue;
      const wrong = `${dong.slice(0, -2)}래동`;
      if (isKnownSeoulDong(wrong)) continue;
      const h = placeHint(`${gu} ${wrong} 12-3`);
      assert.ok(h && h.fixes.length > 0, `${gu} ${wrong}`);
      for (const f of h.fixes) assert.equal(typeof parseAddressInput(f), "string", `${gu} ${wrong} → ${f}`);
      n++;
    }
    assert.ok(n > 250, String(n));
  });
});
