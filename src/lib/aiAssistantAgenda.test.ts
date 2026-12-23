import assert from "node:assert/strict";
import test from "node:test";
import {
  askFor,
  mergeAiRead,
  agendaKindFromText,
  agendaSummary,
  classifyAgendaReply,
  findCustomerMatches,
  isPastAgenda,
  mergeVisitText,
  newAssistantAgenda,
  optionalMissing,
  readVisitText,
  requiredMissing,
} from "./aiAssistantAgenda";
import { routeAiText } from "./aiAssistantRouter";
import { AGENDA_AI_MAX_CALLS, buildAgendaAiUser, maskPhones, sanitizeAgendaAiPatch } from "./aiAssistantAi";

test("사장님·대표님으로 끝나는 묶음은 주소 글자가 있어도 고객 명칭이다(AI 없이)", () => {
  const r = readVisitText("내일 오후 3시에 성내 현대아파트 사장님 방문 일정 잡아줘. 월세 원하셔.", NOW);
  assert.equal(r.guestName, "성내 현대아파트 사장님");
  assert.equal(r.address, undefined);
  assert.equal(r.dealType, "월세");
  assert.equal(r.time, "15:00");
  const withAddress = readVisitText("모레 오전 10시 박 사장님 성내동 101-3 방문 일정 잡아줘", NOW);
  assert.equal(withAddress.guestName, "박 사장님");
  assert.equal(withAddress.address, "성내동 101-3");
});

test("비서가 빠진 칸 하나를 물은 뒤의 짧은 대답은 AI 없이 그 칸에 그대로 넣는다", () => {
  const asked = { ...mergeVisitText(newAssistantAgenda(), "내일 오후 3시 방문 일정 만들어줘", NOW), asked: "customer" as const };
  assert.deepEqual(requiredMissing(asked), ["고객명(명칭) 또는 연락처", "거래 종류"]);
  const byName = mergeVisitText(asked, "성내 현대아파트 사장님", NOW);
  assert.equal(byName.draft.guestName, "성내 현대아파트 사장님");
  assert.equal(byName.prop, null);
  assert.equal(mergeVisitText(asked, "김철수", NOW).draft.guestName, "김철수");
  // 네·아니요 같은 대답은 이름으로 넣지 않는다
  assert.equal(mergeVisitText(asked, "네", NOW).draft.guestName, "");
  const outing = mergeVisitText(newAssistantAgenda("outing"), "내일 오후 4시 임장 일정 만들어줘", NOW);
  assert.equal(mergeVisitText(outing, "성내동 101-3", NOW).prop?.address, "성내동 101-3");
  const other = mergeVisitText(newAssistantAgenda("other"), "내일 오후 2시 기타 일정 만들어줘", NOW);
  assert.equal(mergeVisitText(other, "은행 방문", NOW).draft.title, "은행 방문");
});
import type { Customer } from "./types";

const NOW = new Date("2026-12-23T03:00:00Z"); // 서울 12-23 12:00

test("긴 문장 하나에서 날짜·시간·고객·매물 주소·거래·금액·유형을 읽는다", () => {
  const r = readVisitText("내일 오후 3시에 김철수 고객 성내동 101-3 월세 보증금 1000만 월세 50만 원룸 방문 일정 만들어줘", NOW);
  assert.deepEqual(r, { date: "2026-12-24", time: "15:00", guestName: "김철수", address: "성내동 101-3", dealType: "월세", deposit: 1000, monthlyRent: 50, roomType: "원룸" });
});

test("읽지 못한 것은 비워 두고 필수 빠진 내용으로 알려 준다", () => {
  const s = mergeVisitText(newAssistantAgenda(), "방문 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "고객명(명칭) 또는 연락처", "거래 종류"]);
  const t = mergeVisitText(s, "모레 오전 열 시 박영희 고객", NOW);
  assert.deepEqual(requiredMissing(t), ["거래 종류"]);
  assert.equal(t.draft.guestName, "박영희");
});

test("선택 항목 안내: 고객 거래·금액과 방문 매물 전체를 한꺼번에 말한다", () => {
  const s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객 방문", NOW);
  assert.deepEqual(optionalMissing(s), ["방문 매물(주소·거래 종류·금액·유형)"]);
  const withProp = mergeVisitText(s, "성내동 101-3 월세", NOW);
  assert.equal(withProp.prop?.address, "성내동 101-3");
  assert.equal(withProp.prop?.dealType, "월세");
  assert.deepEqual(optionalMissing(withProp), ["매물 금액", "매물 유형"]);
});

test("주소와 함께 말한 거래·금액은 매물 쪽, 주소 없이 말한 직접 입력 고객의 거래는 고객 쪽", () => {
  const a = mergeVisitText(newAssistantAgenda(), "내일 3시 김철수 고객 전세 1억", NOW);
  assert.equal(a.draft.dealType, "전세");
  assert.equal(a.prop, null);
  const b = mergeVisitText(newAssistantAgenda(), "내일 3시 김철수 고객 성내동 101-3 전세 1억", NOW);
  assert.equal(b.draft.dealType, undefined);
  assert.equal(b.prop?.dealType, "전세");
});

test("요약은 비어 있는 줄을 생략한다", () => {
  const s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객", NOW);
  assert.equal(agendaSummary(s), "방문 일정으로 읽었어요.\n일시: 12월 24일 15:00\n고객: 김철수");
});

test("대답 분류: 네·응·그래·그렇게 해줘와 완료 말은 모두 완료, 겹침·고객 질문 대답도 구분한다", () => {
  for (const t of ["네", "응", "그래", "그렇게 해줘"]) assert.equal(classifyAgendaReply(t), "yes", t);
  for (const t of ["저장", "확정", "만들어 줘", "등록해 줘", "완료", "이대로 일정 만들어줘"]) assert.equal(classifyAgendaReply(t), "complete", t);
  assert.equal(classifyAgendaReply("빠진 내용 알려줘"), "missing");
  assert.equal(classifyAgendaReply("추가하기"), "addSeparate");
  assert.equal(classifyAgendaReply("시간 바꾸기"), "changeTime");
  assert.equal(classifyAgendaReply("불러오기"), "load");
  assert.equal(classifyAgendaReply("새로 입력"), "newInput");
  assert.equal(classifyAgendaReply("취소"), "cancel");
  assert.equal(classifyAgendaReply("성내동 101-3 월세"), "other");
});

test("등록 고객 확인은 본인 고객 중 이름이 정확히 같은 것만, 지난 시간은 서울 시각 기준", () => {
  const mk = (id: string, name: string, owner = "me", done = false) => ({ id, name, ownerUserId: owner, contractCompleted: done }) as unknown as Customer;
  const list = [mk("1", "김철수"), mk("2", "김철수"), mk("3", "김철수", "other"), mk("4", "김철수", "me", true), mk("5", "김철")];
  assert.deepEqual(findCustomerMatches("김철수", list, "me").map((c) => c.id), ["1", "2"]);
  assert.equal(isPastAgenda({ date: "2026-12-23", time: "11:00" }, NOW), true);
  assert.equal(isPastAgenda({ date: "2026-12-23", time: "13:00" }, NOW), false);
  assert.equal(isPastAgenda({ date: "2026-12-22", time: "13:00" }, NOW), true);
});

test("라우터: 방문 일정을 새로 만드는 말은 일정 만들기 대화로, 등록된 일정 조회·다른 종류는 기존대로", () => {
  assert.equal(routeAiText("내일 3시에 김철수 고객 방문 일정 만들어줘").kind, "agenda");
  assert.equal(routeAiText("방문 일정 등록해줘").kind, "agenda");
  assert.equal(routeAiText("내일 일정 알려줘").kind, "schedule");
  assert.equal(routeAiText("일정 등록해줘").kind, "navigate");
});

test("일정 종류 말: 방문·계약·잔금·입주·임장·기타를 알아듣고 종류가 없으면 null", () => {
  assert.equal(agendaKindFromText("김철수 고객 계약서 작성 일정 만들어줘"), "contract");
  assert.equal(agendaKindFromText("잔금 일정 잡아줘"), "balance");
  assert.equal(agendaKindFromText("입주 일정 등록해줘"), "moveIn");
  assert.equal(agendaKindFromText("임장 일정 만들어줘"), "outing");
  assert.equal(agendaKindFromText("은행 방문 업무 일정 만들어줘"), "other");
  assert.equal(agendaKindFromText("기타 일정 만들어줘"), "other");
  assert.equal(agendaKindFromText("일정 등록해줘"), null);
  assert.equal(routeAiText("임장 일정 만들어줘").kind, "agenda");
  assert.equal(routeAiText("계약완료 일정 만들어줘").kind, "refuse");
});

test("계약·잔금·입주: 고객명 또는 물건지 주소 중 하나면 되고 거래·공동중개는 선택", () => {
  let s = mergeVisitText(newAssistantAgenda("contract"), "계약서 작성 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "고객명 또는 명칭, 물건지 주소 중 하나"]);
  s = mergeVisitText(s, "내일 오후 2시 박영희 고객 성내동 101-3 매매 5억 성내공인중개사 공동중개", NOW);
  assert.deepEqual(requiredMissing(s), []);
  assert.equal(s.prop?.address, "성내동 101-3");
  assert.equal(s.draft.dealType, "매매");
  assert.equal(s.draft.deposit, 50000);
  assert.equal(s.draft.jointBrokerage, true);
  assert.equal(s.draft.jointBrokerageName, "성내공인중개사");
  assert.deepEqual(optionalMissing(s), []);
  const onlyAddress = mergeVisitText(newAssistantAgenda("balance"), "모레 오전 10시 성내동 101-3", NOW);
  assert.deepEqual(requiredMissing(onlyAddress), []);
  assert.deepEqual(optionalMissing(onlyAddress), ["고객명 또는 명칭", "거래 종류"]);
});

test("임장은 주소가 필수, 기타는 업무명이 필수이고 나머지 말은 메모", () => {
  let o = mergeVisitText(newAssistantAgenda("outing"), "내일 오후 4시 임장 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(o), ["주소"]);
  o = mergeVisitText(o, "성내동 101-3", NOW);
  assert.deepEqual(requiredMissing(o), []);
  const e = mergeVisitText(newAssistantAgenda("other"), "내일 오후 2시 은행 방문, 대출 서류 제출 기타 일정 만들어줘", NOW);
  assert.equal(e.draft.title, "은행 방문");
  assert.equal(e.draft.notes, "대출 서류 제출");
  assert.deepEqual(requiredMissing(e), []);
  const none = mergeVisitText(newAssistantAgenda("other"), "내일 오후 2시 기타 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(none), ["업무명"]);
  const named = mergeVisitText(none, "업무명은 대출 상담", NOW);
  assert.equal(named.draft.title, "대출 상담");
  assert.equal(agendaSummary(named), "기타일정으로 읽었어요.\n일시: 12월 24일 14:00\n업무명: 대출 상담");
});

test("방문 매물을 여러 건 받으면 번호를 붙여 보여 주고, 앞선 매물이 있으면 매물 없음으로 안내하지 않는다", () => {
  let s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객 성내동 101-3 월세", NOW);
  s = { ...s, extra: [{ prop: s.prop, matched: null }], prop: null };
  assert.equal(optionalMissing(s).some((m) => m.startsWith("방문 매물")), false);
  s = mergeVisitText({ ...s, stage: "propInput" }, "천호동 55-2 전세 1억", NOW);
  assert.equal(s.prop?.address, "천호동 55-2");
  const text = agendaSummary(s);
  assert.match(text, /방문 매물 1: 성내동 101-3 · 월세/);
  assert.match(text, /방문 매물 2: 천호동 55-2 · 전세/);
  assert.equal(classifyAgendaReply("매물 추가"), "yes");
});

test("전화번호는 규칙으로 읽어 연락처에 넣고, 금액으로 잘못 읽지 않는다", () => {
  const r = readVisitText("내일 오후 3시 김철수 010-1234-5678 방문 일정 만들어줘", NOW);
  assert.equal(r.phone, "01012345678");
  assert.equal(r.dealType, undefined);
  const s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 010-1234-5678 방문 일정 만들어줘", NOW);
  assert.equal(s.draft.contactPhone, "01012345678");
  // 이름 없이 연락처만 있어도 고객 칸은 채워진 것으로 본다
  assert.deepEqual(requiredMissing(s), ["거래 종류"]);
});

test("방문 필수: 날짜·시간·(고객명 또는 연락처)·거래 종류·금액, 등록 고객이면 고객의 거래를 쓴다", () => {
  let s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객 방문 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["거래 종류"]);
  s = { ...s, asked: "deal" };
  s = mergeVisitText(s, "월세", NOW);
  assert.equal(s.draft.dealType, "월세");
  assert.deepEqual(requiredMissing(s), ["금액"]);
  s = { ...s, asked: "amount" };
  s = mergeVisitText(s, "1000에 50", NOW);
  assert.equal(s.draft.deposit, 1000);
  assert.equal(s.draft.monthlyRent, 50);
  assert.deepEqual(requiredMissing(s), []);
  assert.equal(s.prop, null);
  const linked = { ...mergeVisitText(newAssistantAgenda(), "내일 오후 3시 방문 일정 만들어줘", NOW), draft: { ...mergeVisitText(newAssistantAgenda(), "내일 오후 3시 방문", NOW).draft, customerId: "c1" } };
  assert.deepEqual(requiredMissing(linked), []);
});

test("요약 카드에서 말로 고친다: 고객명·시간", () => {
  let s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객 전세 1억 방문 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), []);
  s = mergeVisitText({ ...s, stage: "final" }, "고객명은 박영희로 바꿔줘", NOW);
  assert.equal(s.draft.guestName, "박영희");
  s = mergeVisitText(s, "시간은 오후 4시로 바꿔줘", NOW);
  assert.equal(s.draft.time, "16:00");
});

test("못 읽은 말은 메모에 말한 그대로 넣고, 일정 종류·명령 말만 있으면 넣지 않는다", () => {
  const base = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객 전세 1억 방문 일정 만들어줘", NOW);
  const memo = mergeVisitText({ ...base, stage: "final" }, "주차 가능한 곳이면 좋겠다고 하셨어", NOW, { memoLeftover: true });
  assert.equal(memo.draft.notes, "주차 가능한 곳이면 좋겠다고 하셨어");
  const none = mergeVisitText(newAssistantAgenda(), "방문 일정 만들어줘", NOW, { memoLeftover: true });
  assert.equal(none.draft.notes, "");
  const off = mergeVisitText({ ...base, stage: "final" }, "주차 가능한 곳이면 좋겠다고 하셨어", NOW);
  assert.equal(off.draft.notes, "");
});

test("AI가 읽은 값과 규칙 값을 합친다: 날짜·시간·거래는 규칙 우선, 이름·주소는 AI", () => {
  const text = "내일 오후 3시에 성내 현대아파트 사장님 방문 월세 1000에 50";
  const ai = { date: "2026-12-30", time: "09:00", guestName: "성내 현대아파트 사장님", dealType: "전세" as const, deposit: 5000, notes: "급함" };
  const s = mergeAiRead(newAssistantAgenda(), ai, text, NOW);
  assert.equal(s.draft.date, "2026-12-24");
  assert.equal(s.draft.time, "15:00");
  assert.equal(s.draft.guestName, "성내 현대아파트 사장님");
  assert.equal(s.draft.dealType, "월세");
  assert.equal(s.prop, null);
  // AI가 실패하면(null) 규칙 결과로 진행한다
  assert.equal(mergeAiRead(newAssistantAgenda(), null, text, NOW).draft.time, "15:00");
  // 규칙이 못 읽은 값은 AI 값을 쓴다
  const only = mergeAiRead(newAssistantAgenda(), { date: "2026-12-30", time: "09:30", guestName: "김철수", dealType: "전세", deposit: 20000 }, "다음 주 수요일 아침에 김철수 방문", NOW);
  assert.equal(only.draft.guestName, "김철수");
  assert.equal(only.draft.dealType, "전세");
  assert.equal(only.draft.deposit, 20000);
});

test("AI 답은 허용한 칸·형식만 통과한다, 전화번호는 보내기 전에 가린다", () => {
  const ok = sanitizeAgendaAiPatch({ date: "2026-12-30", time: "9:30", guestName: "김철수", dealType: "월세", deposit: 1000, monthlyRent: 50, roomType: "원룸", phone: "01012345678", evil: "x" }, "visit");
  assert.deepEqual(ok, { date: "2026-12-30", guestName: "김철수", dealType: "월세", deposit: 1000, monthlyRent: 50, roomType: "원룸" });
  assert.deepEqual(sanitizeAgendaAiPatch({ title: "은행", guestName: "김철수", address: "성내동" }, "other"), { title: "은행" });
  assert.deepEqual(sanitizeAgendaAiPatch("x", "visit"), {});
  assert.equal(maskPhones("김철수 010-1234-5678 방문, 02 123 4567"), "김철수 [전화번호] 방문, [전화번호]");
  const user = JSON.parse(buildAgendaAiUser({ text: "김철수 010-1234-5678 내일 3시", kind: "visit", today: "2026-12-23", asked: "guestName", empty: ["date"] }));
  assert.equal(user.text, "김철수 [전화번호] 내일 3시");
  assert.equal(user.todayWeekday, "수요일");
  assert.ok(!JSON.stringify(user).includes("1234"));
});

test("비서가 묻는 말: 하나씩, 예시 포함, 두 번 못 읽으면 대화로 입력 안내", () => {
  const s = mergeVisitText(newAssistantAgenda(), "방문 일정 만들어줘", NOW);
  assert.match(askFor(s, "시간").say, /오후 3시/);
  assert.equal(askFor(s, "거래 종류").slot, "deal");
  assert.match(askFor({ ...s, draft: { ...s.draft, dealType: "월세" } }, "금액").say, /보증금과 월세/);
  assert.doesNotMatch(askFor(s, "시간").say, /대화로 입력/);
  assert.match(askFor({ ...s, retries: 2 }, "시간").say, /대화로 입력/);
  assert.equal(AGENDA_AI_MAX_CALLS, 4);
});
