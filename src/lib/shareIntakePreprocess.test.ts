import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isPropertyShareText,
  preprocessPropertyShareText,
} from "./shareIntakePreprocess.ts";
import { parseIntakeText } from "./intakeParse.ts";
import { buildPropertyShareText, maskAddressDetail } from "./shareProperty.ts";
import type { Property } from "./types.ts";

const USER_SHARE_SAMPLE = `매물 안내

■ 1번 매물
주소: 서울특별시 강동구 성내동 540
방문 약속: 오전 10시
유형: 원룸 · 전세
금액: 보증금 1억
관리비: 10만 (인터넷, TV, 수도, 전기)
입주 가능: 2026년 9월 4일 ~ 2026년 10월 12일
대출: 가능
보증보험: 가능
주차: 유 · 별도 · 5만
엘리베이터: 유
옵션: 에어컨, 냉장고, 세탁기, 인덕션
메모: 협력부동산에서 받은 체험 매물입니다. 원터치 네비를 눌러 길찾기를 시험해 보세요.
현관 1234* · 호실 5678*

────────────
천호동 공인중개사사무소
담당 백 경엽
010-5803-1554
-제공-
앱 현장동선`;

describe("property share intake preprocess", () => {
  it("매물 안내 공유문을 인식한다", () => {
    assert.equal(isPropertyShareText(USER_SHARE_SAMPLE), true);
    assert.equal(isPropertyShareText("매물등록 양식\n\n임차인"), false);
  });

  it("푸터·헤더를 제거하고 파서용 메시지로 바꾼다", () => {
    const pre = preprocessPropertyShareText(USER_SHARE_SAMPLE);
    assert.ok(pre);
    assert.match(pre!, /원룸/);
    assert.match(pre!, /전세/);
    assert.match(pre!, /성내동\s*540/);
    assert.match(pre!, /보증금\s*1억/);
    assert.match(pre!, /관리비/);
    assert.match(pre!, /대출\s*유/);
    assert.match(pre!, /엘리베이터\s*유/);
    assert.match(pre!, /방문 약속/);
    assert.match(pre!, /현관 1234/);
    assert.doesNotMatch(pre!, /010-5803-1554/);
    assert.doesNotMatch(pre!, /-제공-/);
  });

  it("전처리 후 룰 파서가 핵심 필드를 읽는다", () => {
    const pre = preprocessPropertyShareText(USER_SHARE_SAMPLE);
    const parsed = parseIntakeText(pre!, "property");
    assert.equal(parsed.roomType, "원룸");
    assert.equal(parsed.dealType, "전세");
    assert.equal(parsed.deposit, 10_000);
    assert.equal(parsed.loan, "유");
    assert.equal(parsed.elevator, "유");
    assert.ok(parsed.options.length >= 1, JSON.stringify(parsed.options));
    assert.match(parsed.notes, /협력부동산/);
    assert.match(parsed.notes, /현관 1234/);
  });

  it("buildPropertyShareText 출력도 전처리 가능", () => {
    const property = {
      id: "p1",
      address: "서울특별시 강동구 성내동 540",
      roomType: "원룸",
      dealType: "전세",
      deposit: 100_000_000,
      monthlyRent: 0,
      loanAvailable: "유",
      insuranceType: "유",
      parkingType: "유",
      parkingFeeType: "별도",
      parkingFee: 5,
      elevator: "유",
      maintenanceFee: 10,
      maintenanceIncludes: ["인터넷", "TV", "수도", "전기"],
      moveInStart: "2026-09-04",
      moveInEnd: "2026-10-12",
      options: ["에어컨", "냉장고"],
      notes: "테스트 메모",
    } as Property;

    const share = buildPropertyShareText([property], {
      shopName: "천호동",
      name: "백경엽",
      phone: "01058031554",
      username: "agent",
    });
    assert.equal(isPropertyShareText(share), true);
    assert.match(share, /추가내용: 테스트 메모/);
    const pre = preprocessPropertyShareText(share);
    assert.ok(pre);
    const parsed = parseIntakeText(pre!, "property");
    assert.equal(parsed.roomType, "원룸");
    assert.equal(parsed.dealType, "전세");
    assert.match(parsed.notes, /테스트 메모/);
  });
});

describe("share address masking and options", () => {
  const agent = { shopName: "천호동", name: "백경엽", phone: "01058031554", username: "agent" };
  const base = {
    roomType: "원룸",
    dealType: "전세",
    deposit: 100_000_000,
    monthlyRent: 0,
    notes: "추가 메모",
    roomNo: "301호",
  };
  const make = (id: string, address: string) => ({ ...base, id, address }) as Property;

  it("지번 주소는 본번·부번·산 지번을 가리고 지역만 남긴다", () => {
    assert.equal(maskAddressDetail("서울특별시 강동구 성내동 540"), "서울특별시 강동구 성내동");
    assert.equal(maskAddressDetail("서울 강동구 성내동 540-12"), "서울 강동구 성내동");
    assert.equal(maskAddressDetail("서울 강동구 성내동 산 12-3"), "서울 강동구 성내동");
    assert.equal(maskAddressDetail("서울 강동구 성내동산12-3"), "서울 강동구 성내동");
    assert.equal(maskAddressDetail("서울 강동구 성내동540"), "서울 강동구 성내동");
  });

  it("숫자가 있는 법정동·행정동은 지역으로 유지한다", () => {
    assert.equal(maskAddressDetail("서울 강남구 역삼1동 123-4"), "서울 강남구 역삼1동");
    assert.equal(maskAddressDetail("서울 중구 을지로3가 190"), "서울 중구 을지로3가");
    assert.equal(maskAddressDetail("서울 종로 3가 12"), "서울 종로 3가");
  });

  it("도로명 주소는 건물 번호까지 가리고 도로명은 유지한다", () => {
    assert.equal(maskAddressDetail("서울 강남구 테헤란로 123"), "서울 강남구 테헤란로");
    assert.equal(maskAddressDetail("서울 강남구 테헤란로 123-4, 5층"), "서울 강남구 테헤란로");
    assert.equal(maskAddressDetail("서울 송파구 가락로12길 5-2"), "서울 송파구 가락로12길");
    assert.equal(maskAddressDetail("서울 강남구 테헤란로123"), "서울 강남구 테헤란로");
    assert.equal(maskAddressDetail("서울 강남구 테헤란로 123 (역삼동)"), "서울 강남구 테헤란로 (역삼동)");
  });

  it("구만 있거나 숫자가 없는 주소는 그대로, 지역을 확정할 수 없으면 비공개", () => {
    assert.equal(maskAddressDetail("서울 강동구"), "서울 강동구");
    assert.equal(maskAddressDetail("강동구 성내동 근처"), "강동구 성내동 근처");
    assert.equal(maskAddressDetail("강동구 5"), "강동구");
    assert.equal(maskAddressDetail("540"), "주소 비공개");
    assert.equal(maskAddressDetail("12-3 성내"), "주소 비공개");
    assert.equal(maskAddressDetail("06234 서울 강남구 역삼동 1"), "서울 강남구 역삼동");
    assert.equal(maskAddressDetail(""), "-");
  });

  it("쉼표·괄호·번지로 붙은 지번도 남기지 않는다", () => {
    assert.equal(maskAddressDetail("서울 강동구 천호동,902-12"), "서울 강동구 천호동");
    assert.equal(maskAddressDetail("서울 강동구 천호동, 902-12"), "서울 강동구 천호동");
    assert.equal(maskAddressDetail("서울 강동구 천호동(902-12)"), "서울 강동구 천호동");
    assert.equal(maskAddressDetail("서울 강동구 천호동902번지"), "서울 강동구 천호동");
    assert.equal(maskAddressDetail("서울 강동구 천호동 902번지"), "서울 강동구 천호동");
    assert.equal(maskAddressDetail("천호동,902-12"), "천호동");
  });

  it("판단할 수 없는 숫자 토큰과 숫자 괄호는 버리고 법정동 괄호만 보존한다", () => {
    assert.equal(maskAddressDetail("서울 강동구 천호동 가나12"), "서울 강동구 천호동");
    assert.equal(maskAddressDetail("서울 강동구 성내12"), "서울 강동구");
    assert.equal(maskAddressDetail("서울 강남구 역삼동 123 (힐스테이트 101동)"), "서울 강남구 역삼동");
    assert.equal(maskAddressDetail("서울 강남구 테헤란로 123 (역삼동)"), "서울 강남구 테헤란로 (역삼동)");
    assert.equal(maskAddressDetail("서울 강남구 테헤란로123번길 5"), "서울 강남구 테헤란로123번길");
    assert.equal(maskAddressDetail("902-12"), "주소 비공개");
    for (const addr of ["서울 강동구 천호동,902-12", "서울 강동구 천호동(902-12)", "서울 강동구 천호동902번지"]) {
      assert.doesNotMatch(maskAddressDetail(addr), /\d/);
    }
  });

  it("제목만 있고 주소가 없거나 줄바꿈 형식이 달라도 공유문 판정이 안정적이다", () => {
    assert.equal(isPropertyShareText("매물 안내\n\n주소: 서울 강동구 성내동 540\n금액: 1억"), true);
    assert.equal(isPropertyShareText("매물 안내\r\n\r\n주소: 서울 강동구 성내동 540"), true);
    assert.equal(isPropertyShareText("매물 안내\n안녕하세요"), false);
    assert.equal(isPropertyShareText("매물등록 양식\n\n주소:"), false);
  });

  it("기본은 주소를 그대로 두고 옵션을 켜면 주소 행만 가린다", () => {
    const p = make("a", "서울 강동구 성내동 540");
    const plain = buildPropertyShareText([p], agent);
    assert.match(plain, /주소: 서울 강동구 성내동 540\n/);
    const masked = buildPropertyShareText([p], agent, { maskLotNumber: true, excludeRoomNo: false });
    assert.match(masked, /주소: 서울 강동구 성내동\n/);
    assert.doesNotMatch(masked, /540/);
    assert.match(masked, /호실: 301호/);
    assert.match(masked, /추가내용: 추가 메모/);
  });

  it("호실·추가내용 제외는 각각 복사 결과에 반영된다", () => {
    const p = { ...make("a", "서울 강동구 성내동 540"), floorPassword: "1234*", roomPassword: "5678*" } as Property;
    const withAll = buildPropertyShareText([p], agent, { excludeRoomNo: false, excludeNotes: false });
    assert.match(withAll, /호실: 301호/);
    assert.match(withAll, /추가내용: /);
    const stripped = buildPropertyShareText([p], agent, { excludeRoomNo: true, excludeNotes: true });
    assert.doesNotMatch(stripped, /호실:/);
    assert.doesNotMatch(stripped, /추가내용/);
    assert.doesNotMatch(stripped, /1234|5678|추가 메모/);
  });

  it("한 건은 '1번 매물'을 생략하고 여러 건은 번호를 유지한다", () => {
    const one = buildPropertyShareText([make("a", "서울 강동구 성내동 540")], agent);
    assert.doesNotMatch(one, /번 매물/);
    assert.equal(isPropertyShareText(one), true);
    assert.ok(preprocessPropertyShareText(one));
    const two = buildPropertyShareText(
      [make("a", "서울 강동구 성내동 540"), make("b", "서울 강남구 테헤란로 123")],
      agent,
      { maskLotNumber: true }
    );
    assert.match(two, /■ 1번 매물\n주소: 서울 강동구 성내동\n/);
    assert.match(two, /■ 2번 매물\n주소: 서울 강남구 테헤란로\n/);
  });
});
