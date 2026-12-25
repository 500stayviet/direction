import { newPropReg, readPropSentence } from "@/lib/aiAssistantPropRegister";
import { newCustReg, readCustSentence } from "@/lib/aiAssistantRegister";

/**
 * W5 시험 T4(매물 새 등록)·T5(고객 새 등록): 첫 문장에서 읽어야 하는 값을 정답으로 적는다.
 * 읽지 못한 칸(unread)은 이어서 묻기 때문에 큰 문제가 아니지만, **다른 값으로 읽은 것(wrong)은 잘못 저장될 수 있어 0건이어야 한다**.
 * node --import tsx src/lib/aiAssistantRegisterMeasure.ts w5
 */
export type W5Reg = { t: string; want: Record<string, string | number> };
const r = (t: string, want: Record<string, string | number>): W5Reg => ({ t, want });

/** 매물: 키는 PropertyWithUnit 칸 이름(address는 포함 여부로 비교) */
export const W5_PROP: readonly W5Reg[] = [
  r("성내동 123-4 행복빌라 502호 원룸 월세 보증금 1000에 월세 50 관리비 6만원 임차인 010-1234-5678", { address: "성내동 123-4", roomNo: "502호", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50, maintenanceFee: 6, tenantPhone: "010-1234-5678" }),
  r("천호동 55-3 투룸 전세 2억 관리비 8만원", { address: "천호동 55-3", roomType: "투룸", dealType: "전세", deposit: 20000, maintenanceFee: 8 }),
  r("성내동 100 상가 월세 보증금 2000 월세 120", { address: "성내동 100", roomType: "상가", dealType: "월세", deposit: 2000, monthlyRent: 120 }),
  r("길동 22-1 원룸 보증금 500에 월 45", { address: "길동 22-1", roomType: "원룸", deposit: 500, monthlyRent: 45 }),
  r("둔촌동 10-5 투룸 월세 천에 팔십", { address: "둔촌동 10-5", roomType: "투룸", dealType: "월세", deposit: 1000, monthlyRent: 80 }),
  r("성내동 123-4 301호 원룸 월세 보증금 천오백 월세 오십오", { address: "성내동 123-4", roomNo: "301호", deposit: 1500, monthlyRent: 55 }),
  r("천호동 77 아파트 매매 5억 5천", { address: "천호동 77", roomType: "아파트", dealType: "매매", deposit: 55000 }),
  r("명일동 88-8 3룸 전세 3억 2천", { address: "명일동 88-8", dealType: "전세", deposit: 32000 }),
  r("성내동 123-4 월세 원룸 보증금 1000 월세 50 관리비 없음", { address: "성내동 123-4", maintenanceFee: 0, deposit: 1000, monthlyRent: 50 }),
  r("강동구 성내동 200-1 행복빌라 201호 투룸 전세 1억 8천 관리비 5만원", { address: "성내동 200-1", roomNo: "201호", roomType: "투룸", dealType: "전세", deposit: 18000, maintenanceFee: 5 }),
  r("천호동 12-3 원룸 월세 1000에 60 관리비 7만", { address: "천호동 12-3", deposit: 1000, monthlyRent: 60, maintenanceFee: 7 }),
  r("암사동 300 원룸 월세 보증금 300 월세 40", { address: "암사동 300", deposit: 300, monthlyRent: 40 }),
  r("성내동 55 투룸 전세 이억오천", { address: "성내동 55", roomType: "투룸", dealType: "전세", deposit: 25000 }),
  r("성내동 55 투룸 전세 2억 5000", { address: "성내동 55", dealType: "전세", deposit: 25000 }),
  r("성내동 55 투룸 전세 2억 5천만원", { address: "성내동 55", dealType: "전세", deposit: 25000 }),
  r("고덕동 9-9 아파트 매매 8억", { address: "고덕동 9-9", roomType: "아파트", dealType: "매매", deposit: 80000 }),
  r("성내동 123-4 502호 월세 1000/50", { address: "성내동 123-4", deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 502호 월세 1000에 50 임대인 010-9999-1234", { deposit: 1000, monthlyRent: 50, landlordPhone: "010-9999-1234" }),
  r("천호동 12-3 원룸 월세 보증금 1000 월세 50 입주 12월 25일", { address: "천호동 12-3", deposit: 1000, monthlyRent: 50 }),
  r("천호동 12-3 원룸 월세 보증금 1000 월세 50 대출 가능 주차 가능 엘리베이터 있음", { address: "천호동 12-3", deposit: 1000, monthlyRent: 50 }),
  r("성내동 100 상가 매매 10억", { address: "성내동 100", roomType: "상가", dealType: "매매", deposit: 100000 }),
  r("길동 5-2 원룸 월세 100에 40", { address: "길동 5-2", deposit: 100, monthlyRent: 40 }),
  r("성내동 123-4 원룸 월세 보증금 1000 월세 50 8평", { usableArea: 8, deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 원룸 월세 보증금 1000 월세 50 팔평", { deposit: 1000, monthlyRent: 50 }),
  r("천호동 77 투룸 전세 1억 관리비 3만원 인터넷 포함", { address: "천호동 77", dealType: "전세", deposit: 10000, maintenanceFee: 3 }),
  r("성내동 123-4 월세 원룸 보증금 이천 월세 구십", { deposit: 2000, monthlyRent: 90 }),
  r("성내동 123-4 월세 원룸 보증금 오백 월세 삼십오", { deposit: 500, monthlyRent: 35 }),
  r("성내동 123-4 월세 원룸 보증금 천이백 월세 육십", { deposit: 1200, monthlyRent: 60 }),
  r("성내동 123-4 전세 원룸 일억", { dealType: "전세", deposit: 10000 }),
  r("성내동 123-4 전세 원룸 일억 이천", { dealType: "전세", deposit: 12000 }),
  r("천호동 77 월세 1000 50 원룸", { deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 502호 월세 원룸 보증금 1,000 월세 50", { roomNo: "502호", deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 원룸 월세 보증금 1000만원 월세 50만원 관리비 6만원", { deposit: 1000, monthlyRent: 50, maintenanceFee: 6 }),
  r("성내동 123-4 원룸 월세 보증금 천만원 월세 오십만원", { deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 원룸 월세 보증금 1천 월세 50", { deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 원룸 월세 보증금 2천 월세 70 관리비 오만원", { deposit: 2000, monthlyRent: 70, maintenanceFee: 5 }),
  r("성내동 123-4 투룸 전세 1억 5천 임차인 01012345678", { dealType: "전세", deposit: 15000, tenantPhone: "010-1234-5678" }),
  r("성내동 123-4 투룸 월세 보증금 3000 월세 100 관리비 10만원", { deposit: 3000, monthlyRent: 100, maintenanceFee: 10 }),
  r("천호동 55-3 원룸 월세 보증금 이백 월세 삼십", { deposit: 200, monthlyRent: 30 }),
  r("천호동 55-3 원룸 월세 보증금 팔백 월세 오십", { deposit: 800, monthlyRent: 50 }),
  r("강동구 길동 33 투룸 전세 이억", { dealType: "전세", deposit: 20000 }),
  r("강동구 길동 33 투룸 전세 이억 삼천", { dealType: "전세", deposit: 23000 }),
  r("성내동 123-4 원룸 월세 보증금 1000 월세 50 메모 급매", {}),
  r("성내동 123-4 502호 월세 1000에 50 공동중개 성내공인 010-7777-8888", { deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 3층 월세 원룸 1000에 50", { deposit: 1000, monthlyRent: 50 }),
  r("성내동 123-4 지하 월세 원룸 500에 40", { deposit: 500, monthlyRent: 40 }),
  // 2026-12-25 추가: 백 단위 금액·지하 호실·금액 뒤 전화번호
  r("암사동 501-3 투룸 매매 3억4천5백", { address: "암사동 501-3", dealType: "매매", deposit: 34500 }),
  r("암사동 501-3 투룸 전세 2억 3천 5백만원", { dealType: "전세", deposit: 23500 }),
  r("성내동 55 투룸 전세 2억 5백", { dealType: "전세", deposit: 20500 }),
  r("성내동 55 원룸 전세 5천5백", { dealType: "전세", deposit: 5500 }),
  r("성내동 55 투룸 매매 3억 4500으로", { dealType: "매매", deposit: 34500 }),
  r("성내동 55 투룸 전세 3억 010-1234-5678", { deposit: 30000, tenantPhone: "010-1234-5678" }),
  r("성내동 55 투룸 월세 1억2천3백에 50", { deposit: 12300, monthlyRent: 50 }),
  r("성내동 55 원룸 보증금 3백 월세 30", { deposit: 300, monthlyRent: 30 }),
  r("명일동 15-6 b01호 월세 300에 35 원룸", { roomNo: "지하 01호", deposit: 300, monthlyRent: 35 }),
  r("명일동 15-6 비01호 월세 300에 35 원룸", { roomNo: "지하 01호", deposit: 300, monthlyRent: 35 }),
  // 한글로 받아쓴 전화번호
  r("성내동 123-4 502호 원룸 월세 1000에 50 임대인 공일공 이삼사오 육칠팔구", { deposit: 1000, monthlyRent: 50, landlordPhone: "010-2345-6789" }),
  r("성내동 55 투룸 전세 3억 임차인 영일공사삼이일오육칠팔이에요", { deposit: 30000, tenantPhone: "010-4321-5678" }),
  r("성내동 55 투룸 전세 이억 오천 임차인 공일공에 일이삼사 오육칠팔", { deposit: 25000, tenantPhone: "010-1234-5678" }),
];

/** 고객: 키는 CustomerFormDraft 칸 이름 */
export const W5_CUST: readonly W5Reg[] = [
  r("성내동 손님 010-1234-5678 월세 원룸 8평 보증금 1000에 월세 50 입주 12월 25일", { name: "성내동", phone: "010-1234-5678", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50, usableArea: 8 }),
  r("김철수 고객 등록 전세 투룸 2억", { name: "김철수", dealType: "전세", roomType: "투룸", deposit: 20000 }),
  r("박영희 손님 010-2222-3333 월세 원룸 보증금 500 월세 40", { name: "박영희", phone: "010-2222-3333", deposit: 500, monthlyRent: 40 }),
  r("매매 아파트 5억 천호동 손님", { dealType: "매매", roomType: "아파트", deposit: 50000 }),
  r("전세 2억 투룸 강동구 천호동 고객", { dealType: "전세", roomType: "투룸", deposit: 20000 }),
  r("월세 원룸 보증금 1000 월세 50 고객 등록", { dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50 }),
  r("이민호 고객 010-5555-6666 매매 상가 10억", { name: "이민호", phone: "010-5555-6666", dealType: "매매", roomType: "상가", deposit: 100000 }),
  r("월세 원룸 천에 오십 손님 등록해줘", { dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50 }),
  r("전세 투룸 이억 이하 손님", { dealType: "전세", roomType: "투룸", deposit: 20000 }),
  r("전세 1억 5천 원룸 길동 손님 010-1111-2222", { dealType: "전세", deposit: 15000, phone: "010-1111-2222" }),
  r("월세 보증금 2천 월세 80 투룸 손님 등록", { dealType: "월세", deposit: 2000, monthlyRent: 80, roomType: "투룸" }),
  r("김영수 손님 월세 원룸 500에 40", { name: "김영수", deposit: 500, monthlyRent: 40 }),
  r("최지훈 고객 전세 3룸 3억 2천", { name: "최지훈", dealType: "전세", deposit: 32000 }),
  r("정수진 손님 매매 아파트 7억 대출 필요", { name: "정수진", dealType: "매매", roomType: "아파트", deposit: 70000 }),
  r("월세 원룸 보증금 1000 월세 50 입주 1월 5일 손님 등록", { dealType: "월세", deposit: 1000, monthlyRent: 50 }),
  r("전세 투룸 2억에서 2억 5천 손님 등록", { dealType: "전세", roomType: "투룸", deposit: 20000, depositTo: 25000 }),
  r("월세 원룸 보증금 500에서 1000 월세 40에서 60 고객", { dealType: "월세", roomType: "원룸", deposit: 500, depositTo: 1000, monthlyRent: 40, monthlyRentTo: 60 }),
  r("월세 원룸 보증금 1000 월세 50 대출 무관 주차 무관 엘리베이터 무관", { deposit: 1000, monthlyRent: 50 }),
  r("월세 원룸 8평 손님", { dealType: "월세", roomType: "원룸", usableArea: 8 }),
  r("전세 투룸 12평 손님 010-3333-4444", { dealType: "전세", roomType: "투룸", usableArea: 12, phone: "010-3333-4444" }),
  r("한지민 고객 010-9876-5432 월세 투룸 1000에 70", { name: "한지민", phone: "010-9876-5432", deposit: 1000, monthlyRent: 70 }),
  r("월세 원룸 보증금 백 월세 삼십 손님", { dealType: "월세", deposit: 100, monthlyRent: 30 }),
  r("월세 원룸 보증금 이백 월세 삼십오 손님", { dealType: "월세", deposit: 200, monthlyRent: 35 }),
  r("전세 투룸 일억 팔천 손님", { dealType: "전세", deposit: 18000 }),
  r("전세 투룸 이억 이천 손님", { dealType: "전세", deposit: 22000 }),
  r("매매 상가 삼억 오천 손님", { dealType: "매매", roomType: "상가", deposit: 35000 }),
  r("월세 원룸 1000 에 50 손님 등록", { deposit: 1000, monthlyRent: 50 }),
  r("월세 원룸 1000/50 손님 등록", { deposit: 1000, monthlyRent: 50 }),
  r("월세 투룸 2000/80 박수민 고객", { name: "박수민", deposit: 2000, monthlyRent: 80 }),
  r("전세 2억 5000 투룸 손님", { dealType: "전세", deposit: 25000 }),
  r("전세 1억 2000만원 원룸 손님", { dealType: "전세", deposit: 12000 }),
  r("전세 이억 오천만원 투룸 손님", { dealType: "전세", deposit: 25000 }),
  r("월세 보증금 천만원 월세 오십만원 원룸 손님", { dealType: "월세", deposit: 1000, monthlyRent: 50 }),
  r("월세 보증금 1천 월세 50 원룸 손님", { dealType: "월세", deposit: 1000, monthlyRent: 50 }),
  r("강동구 성내동 월세 원룸 손님 010-1212-3434", { dealType: "월세", roomType: "원룸", phone: "010-1212-3434" }),
  r("오민석 손님 010-4545-6767", { name: "오민석", phone: "010-4545-6767" }),
  r("손님 이름은 윤서연 010-8080-9090 전세 원룸 1억", { name: "윤서연", phone: "010-8080-9090", dealType: "전세", deposit: 10000 }),
  r("전세 투룸 2억 대출 필요 보증보험 가능 주차 필요", { dealType: "전세", deposit: 20000 }),
  r("월세 원룸 1000에 50 입주 협의 손님", { deposit: 1000, monthlyRent: 50 }),
  r("월세 투룸 보증금 3000 월세 100 이하 손님", { dealType: "월세", deposit: 3000, monthlyRent: 100 }),
  r("월세 원룸 보증금 1000 이하 월세 50 이하 손님", { dealType: "월세", deposit: 1000, monthlyRent: 50 }),
  r("전세 원룸 1억 이하 손님", { dealType: "전세", deposit: 10000 }),
  r("매매 토지 3억 손님", { dealType: "매매", roomType: "토지", deposit: 30000 }),
  r("월세 원룸 보증금 2천 월세 70 손님 이름 서민준", { name: "서민준", deposit: 2000, monthlyRent: 70 }),
  r("월세 원룸 보증금 이천 월세 칠십 서민준 고객", { name: "서민준", deposit: 2000, monthlyRent: 70 }),
  // 2026-12-25 추가: 백 단위 금액·"N에 M~M" 월세 범위
  r("전세 투룸 3억4천5백 손님", { dealType: "전세", deposit: 34500 }),
  r("전세 투룸 2억3천5백에서 3억 손님", { deposit: 23500, depositTo: 30000 }),
  r("월세 500에 40~50 원룸 길동 손님", { deposit: 500, monthlyRent: 40, monthlyRentTo: 50 }),
  r("월세 500에 40-50 원룸 손님", { deposit: 500, monthlyRent: 40, monthlyRentTo: 50 }),
  r("월세 오백에 사십에서 오십 원룸 손님", { deposit: 500, monthlyRent: 40, monthlyRentTo: 50 }),
  r("월세 500~1000에 40~50 원룸 손님", { deposit: 500, depositTo: 1000, monthlyRent: 40, monthlyRentTo: 50 }),
  r("김철수 공일공 이삼사오 육칠팔구 전세 투룸 이억", { name: "김철수", phone: "010-2345-6789", dealType: "전세", deposit: 20000 }),
  r("박영희 손님 010 일이삼사 5678 월세 원룸 500에 40", { name: "박영희", phone: "010-1234-5678", deposit: 500, monthlyRent: 40 }),
];

type Got = Record<string, unknown>;
export type W5Result = { t: string; unread: string[]; wrong: string[] };

function judge(t: string, want: Record<string, string | number>, got: Got, text: string): W5Result {
  const unread: string[] = [];
  const wrong: string[] = [];
  for (const [k, v] of Object.entries(want)) {
    const g = got[k];
    const empty = g === undefined || g === "" || g === 0;
    if (k === "address") {
      const a = String(g ?? "");
      if (!a) unread.push(k);
      else if (!a.includes(String(v))) wrong.push(`${k}: ${a} ≠ ${v}`);
    } else if (empty && v !== 0) unread.push(k);
    else if (g !== v) wrong.push(`${k}: ${String(g)} ≠ ${v}`);
  }
  void text;
  return { t, unread, wrong };
}

export function runW5Prop(): W5Result[] {
  return W5_PROP.map((c) => {
    const s = readPropSentence(newPropReg(), c.t);
    return judge(c.t, c.want, s.state.p as unknown as Got, c.t);
  });
}
export function runW5Cust(): W5Result[] {
  return W5_CUST.map((c) => {
    const s = readCustSentence(newCustReg(), c.t);
    return judge(c.t, c.want, s.state.draft as unknown as Got, c.t);
  });
}
