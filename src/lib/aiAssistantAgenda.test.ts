import assert from "node:assert/strict";
import { agendaContactRoleToSave, agendaOutingIssue, agendaMoveInIssue, emptyAgenda, parseContactRole } from "./scheduleAgenda";
import test from "node:test";
import { sanitizeAgendaKind } from "./aiAssistantAi";
import {
  agendaLeftover,
  askAll,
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
  readAgendaText,
  fillDealFromMatched,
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
  assert.deepEqual(optionalMissing(s), ["방문 매물(주소·거래 종류·금액·유형·메모)"]);
  const withProp = mergeVisitText(s, "성내동 101-3 월세", NOW);
  assert.equal(withProp.prop?.address, "성내동 101-3");
  assert.equal(withProp.prop?.dealType, "월세");
  assert.deepEqual(optionalMissing(withProp), ["매물 금액", "매물 유형", "매물 메모"]);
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
  assert.equal(classifyAgendaReply("추가 내용 알려줘"), "missing");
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
  // 만들겠다는 말만 있으면 화면으로 보내지 않고 어떤 일정인지 묻는다. 화면·페이지·열어줘가 있어야 화면 이동
  assert.equal(routeAiText("일정 등록해줘").kind, "agendaPick");
  assert.equal(routeAiText("일정 등록 화면 열어줘").kind, "navigate");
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
  assert.equal(routeAiText("계약완료 일정 만들어줘").kind, "ask"); // 계약완료는 아직 없어 "곧 지원해요"로 안내
});

test("계약서는 고객명(명칭) 또는 연락처가 필수이고 주소·거래·공동중개는 선택, 잔금·입주는 고객명 또는 주소 중 하나", () => {
  let s = mergeVisitText(newAssistantAgenda("contract"), "계약서 작성 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "고객명(명칭) 또는 연락처"]);
  s = mergeVisitText(s, "내일 오후 2시 박영희 고객 성내동 101-3 매매 5억 성내공인중개사 공동중개", NOW);
  assert.deepEqual(requiredMissing(s), []);
  assert.equal(s.prop?.address, "성내동 101-3");
  assert.equal(s.draft.dealType, "매매");
  assert.equal(s.draft.deposit, 50000);
  assert.equal(s.draft.jointBrokerage, true);
  assert.equal(s.draft.jointBrokerageName, "성내공인중개사");
  assert.deepEqual(optionalMissing(s), []);
  const onlyAddress = mergeVisitText(newAssistantAgenda("balance"), "모레 오전 10시 성내동 101-3", NOW);
  assert.deepEqual(requiredMissing(onlyAddress), ["고객명(명칭) 또는 연락처", "거래 종류"]);
  // 계약서는 주소만 말하면 고객명(명칭) 또는 연락처를 계속 물으며, 주소는 필수가 아니다
  const contractAddress = mergeVisitText(newAssistantAgenda("contract"), "모레 오전 10시 성내동 101-3", NOW);
  assert.deepEqual(requiredMissing(contractAddress), ["고객명(명칭) 또는 연락처"]);
  const contractName = mergeVisitText(newAssistantAgenda("contract"), "모레 오전 10시 김철수 고객", NOW);
  assert.deepEqual(requiredMissing(contractName), []);
  assert.deepEqual(optionalMissing(contractName), ["매물 주소", "거래 종류"]);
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
  // 한글로 말한 번호도 가린다. 금액·지번·날짜는 그대로 둔다
  for (const t of ["공일공 이삼사오 육칠팔구", "영일공 사삼이일 오육칠팔", "공일공에 일일일일 이이이이", "공일공이삼사오육칠팔구", "010 일이삼사 5678", "공 일 공 일 이 삼 사 오 육 칠 팔"]) assert.equal(maskPhones(`임대인 ${t}`), "임대인 [전화번호]", t);
  for (const t of ["성내동 100-1 원룸 월세 1000에 50", "천이백에 오십 원룸", "이사 일정 삼월 이십일 오후 두시", "전세 100000000원"]) assert.equal(maskPhones(t), t);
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

test("입구: 종류 말과 만들기 말이 있으면 '일정'이라는 말이 없어도 일정 만들기로 본다", () => {
  const kindOf = (s: string) => { const r = routeAiText(s); return r.kind === "agenda" ? r.agendaKind : r.kind; };
  assert.equal(kindOf("계약서 작성 내일 몇시로 만들어줘"), "contract");
  assert.equal(kindOf("내일 계약서 작성해줘"), "contract");
  assert.equal(kindOf("내일 오후 3시 김철수 고객 방문 잡아줘"), "visit");
  assert.equal(kindOf("모레 잔금 만들어줘"), "balance");
  assert.equal(kindOf("금요일 임장 잡아줘"), "outing");
  assert.equal(kindOf("계약서 일정 만들어줘"), "contract");
  // 조회·검색·다른 등록과 헷갈리는 말은 일정 만들기가 아니다
  for (const s of ["김철수 방문 알려줘", "내일 방문 보여줘", "입주 매물 등록해줘", "고객 등록해줘", "매물 등록해줘", "방문 고객 찾아줘", "계약서 보여줘", "방문 고객 목록 보여줘"]) {
    assert.notEqual(routeAiText(s).kind, "agenda", s);
  }
  assert.equal(routeAiText("김철수 계약완료").kind, "contractDone"); // 고객·매물 계약완료는 대상을 찾는 대화로 간다
});

test("남은 필수를 종류별 이름과 예시로 한꺼번에 알려 준다(AI를 쓰는 동안)", () => {
  const contract = mergeVisitText(newAssistantAgenda("contract"), "계약서 작성 일정 만들어줘", NOW);
  const all = askAll(contract, requiredMissing(contract));
  assert.equal(all.say, "계약서 작성 일정을 만들려면 아래 내용이 필요해요.\n• 계약일\n• 계약시간\n• 고객명(또는 명칭) 또는 연락처\n한 번에 말씀하셔도 돼요. 예) 다음 주 월요일 오후 3시 김철수 고객");
  assert.equal(all.spoken, "계약일, 계약시간, 고객명이나 연락처를 말씀해 주세요.");
  assert.equal(all.slot, null);
  // 이미 읽은 값은 목록에서 빠지고 예시도 남은 것만 보여 준다
  const dated = mergeVisitText(newAssistantAgenda("contract"), "내일 오후 3시 계약서 작성 일정 만들어줘", NOW);
  assert.equal(askAll(dated, requiredMissing(dated)).say, "고객명(또는 명칭) 또는 연락처를 말씀해 주세요. 예: 김철수 고객");
  const visit = mergeVisitText(newAssistantAgenda("visit"), "내일 방문 일정 만들어줘", NOW);
  const v = askAll(visit, requiredMissing(visit));
  assert.match(v.say, /• 방문시간\n• 고객명\(또는 명칭\) 또는 연락처\n• 고객이 원하는 거래 종류와 금액\n/);
  assert.match(v.say, /예\) 오후 3시 김철수 고객 전세 2억$/);
  const outing = mergeVisitText(newAssistantAgenda("outing"), "임장 일정 만들어줘", NOW);
  assert.match(askAll(outing, requiredMissing(outing)).say, /• 임장일\n• 임장시간\n• 주소\n/);
  assert.equal(agendaLeftover("방문 일정 만들어줘"), "");
  assert.equal(agendaLeftover("계약서 작성 일정 만들어줘"), "");
  assert.notEqual(agendaLeftover("내일 몇시로 만들어줘"), "");
});

test("등록 고객 질문의 버튼 말: 리스트 고객으로 / 신규 고객으로", () => {
  assert.equal(classifyAgendaReply("리스트 고객으로"), "load");
  assert.equal(classifyAgendaReply("해당 리스트 고객으로 만들어줘"), "load");
  assert.equal(classifyAgendaReply("신규 고객으로"), "newInput");
  assert.equal(classifyAgendaReply("신규로"), "newInput");
  assert.equal(classifyAgendaReply("불러오기"), "load");
  assert.equal(classifyAgendaReply("새로 입력"), "newInput");
});

test("계약서는 연락처만 있어도 고객명을 따로 묻지 않는다(잔금·입주는 기존대로)", () => {
  const c = mergeVisitText(newAssistantAgenda("contract"), "내일 오후 3시 010-1234-5678 계약서 작성 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(c), []);
  assert.equal(c.draft.contactPhone, "01012345678");
  assert.match(agendaSummary(c), /연락처: 010-1234-5678/);
  const b = mergeVisitText(newAssistantAgenda("balance"), "내일 오후 3시 010-1234-5678 잔금 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(b), ["주소", "거래 종류"]);
});

test("계약서: 등록 매물과 연결되면 말하지 않은 거래·금액을 매물 값으로 채운다", () => {
  const m = { id: "p1", address: "성내동 101-3", dealType: "월세", deposit: 1000, monthlyRent: 50 } as never;
  const base = mergeVisitText(newAssistantAgenda("contract"), "내일 오후 3시 김철수 고객", NOW);
  const filled = fillDealFromMatched({ ...base, matched: m });
  assert.equal(filled.draft.dealType, "월세");
  assert.equal(filled.draft.deposit, 1000);
  assert.equal(filled.draft.monthlyRent, 50);
  const spoken = fillDealFromMatched({ ...base, draft: { ...base.draft, dealType: "전세", deposit: 20000 }, matched: m });
  assert.equal(spoken.draft.dealType, "전세");
  const visit = fillDealFromMatched({ ...mergeVisitText(newAssistantAgenda("visit"), "내일 3시", NOW), matched: m });
  assert.equal(visit.draft.dealType, undefined);
});

test("잔금: 필수는 날짜·시간·고객명 또는 연락처·주소·거래·금액, 준필수는 공동중개와 메모(공동중개면 연락처)", () => {
  let s = mergeVisitText(newAssistantAgenda("balance"), "잔금 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "고객명(명칭) 또는 연락처", "주소", "거래 종류"]);
  s = mergeVisitText(s, "모레 오전 10시 김철수 고객 성내동 101-3 전세 2억", NOW);
  assert.deepEqual(requiredMissing(s), []);
  assert.deepEqual(optionalMissing(s), ["공동중개 여부", "메모"]);
  s = mergeVisitText(s, "공동중개예요", NOW);
  assert.deepEqual(optionalMissing(s), ["공동중개 연락처", "메모"]);
  s = mergeVisitText(s, "010-9999-8888", NOW);
  assert.equal(s.draft.jointBrokeragePhone, "01099998888");
  assert.equal(s.draft.contactPhone, "");
  assert.deepEqual(optionalMissing(s), ["메모"]);
  const no = mergeVisitText(mergeVisitText(newAssistantAgenda("balance"), "공동중개 아니에요", NOW), "메모는 열쇠 전달", NOW);
  assert.deepEqual(optionalMissing(no), []);
});

test("입주: 필수는 날짜·시간·고객명 또는 연락처·고객이 원하는 거래·금액, 준필수는 메모·매물 주소·매물 거래·금액", () => {
  let s = mergeVisitText(newAssistantAgenda("moveIn"), "입주 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "고객명(명칭) 또는 연락처", "거래 종류"]);
  s = mergeVisitText(s, "모레 오전 10시 김철수 고객 전세 2억", NOW);
  assert.deepEqual(requiredMissing(s), []);
  assert.equal(s.draft.dealType, "전세");
  assert.equal(s.prop, null);
  assert.deepEqual(optionalMissing(s), ["메모", "매물 주소", "매물 거래 종류"]);
  s = mergeVisitText(s, "성내동 101-3 월세 1000에 50", NOW);
  assert.equal(s.prop?.dealType, "월세");
  assert.equal(s.draft.dealType, "전세");
  assert.deepEqual(optionalMissing(s), ["메모"]);
  assert.match(agendaSummary(s), /고객 희망: 전세/);
  assert.match(agendaSummary(s), /매물: 성내동 101-3 · 월세/);
  const phone = mergeVisitText(newAssistantAgenda("moveIn"), "내일 오후 3시 010-1234-5678 입주 일정 전세 1억", NOW);
  assert.deepEqual(requiredMissing(phone), []);
});

test("입주: 등록 고객이면 거래 종류·금액을 묻지 않고, 등록 매물과 연결돼도 고객의 거래는 바뀌지 않는다", () => {
  const base = mergeVisitText(newAssistantAgenda("moveIn"), "내일 오후 3시 김철수 고객 입주 일정", NOW);
  const registered = { ...base, draft: { ...base.draft, customerId: "c1" } };
  assert.deepEqual(requiredMissing(registered), []);
  const m = { id: "p1", address: "성내동 101-3", dealType: "월세", deposit: 1000, monthlyRent: 50 } as never;
  const linked = fillDealFromMatched({ ...registered, matched: m });
  assert.equal(linked.draft.dealType, undefined);
  assert.deepEqual(optionalMissing({ ...registered, matched: m }), ["메모"]);
});

test("입주 일정 화면 저장 규칙: 새로 만들 때 고객과 직접 입력 고객의 희망 거래·금액이 필수", () => {
  const d = { ...emptyAgenda("moveIn", "2026-12-25"), time: "10:00" };
  assert.match(agendaMoveInIssue(d) ?? "", /고객명 또는 연락처/);
  assert.match(agendaMoveInIssue({ ...d, guestName: "김철수" }) ?? "", /거래 종류와 금액/);
  assert.match(agendaMoveInIssue({ ...d, guestName: "김철수", customerDealType: "월세", customerDeposit: 1000 }) ?? "", /거래 종류와 금액/);
  assert.equal(agendaMoveInIssue({ ...d, guestName: "김철수", customerDealType: "월세", customerDeposit: 1000, customerMonthlyRent: 50 }), null);
  assert.equal(agendaMoveInIssue({ ...d, customerId: "c1" }), null);
  assert.equal(agendaMoveInIssue({ ...emptyAgenda("contract"), guestName: "" }), null);
});

test("연도 없이 말한 월·일이 이미 지났으면 내년으로 읽는다", () => {
  assert.equal(readAgendaText("1월 5일 계약서", "contract", NOW).date, "2027-01-05");
  assert.equal(readAgendaText("12월 28일 계약서", "contract", NOW).date, "2026-12-28");
  assert.equal(readAgendaText("12월 23일 계약서", "contract", NOW).date, "2026-12-23");
  assert.equal(readAgendaText("2026년 1월 5일 계약서", "contract", NOW).date, "2026-01-05");
});

test("임장: 필수는 날짜·시간·주소, 준필수는 전화번호·메모, 번호의 주인(임차인·임대인·매도인)을 읽는다", () => {
  let s = mergeVisitText(newAssistantAgenda("outing"), "임장 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "주소"]);
  s = mergeVisitText(s, "금요일 오후 2시 성내동 101-3", NOW);
  assert.deepEqual(requiredMissing(s), []);
  assert.deepEqual(optionalMissing(s), ["전화번호", "메모"]);
  s = mergeVisitText(s, "010-1234-5678", NOW);
  assert.equal(s.draft.contactPhone, "01012345678");
  assert.equal(s.draft.contactRole, undefined);
  s = mergeVisitText(s, "임차인", NOW);
  assert.equal(s.draft.contactRole, "임차인");
  assert.deepEqual(optionalMissing(s), ["메모"]);
  assert.match(agendaSummary(s), /연락처: 임차인 010-1234-5678/);
  const once = mergeVisitText(newAssistantAgenda("outing"), "금요일 오후 2시 성내동 101-3 집주인 번호 010-9999-8888", NOW);
  assert.equal(once.draft.contactRole, "임대인");
  assert.equal(once.prop?.address, "성내동 101-3");
  assert.equal(once.draft.contactPhone, "01099998888");
  assert.equal(mergeVisitText(newAssistantAgenda("outing"), "매도인 010-1111-2222", NOW).draft.contactRole, "매도인");
});

test("임장 일정 화면: 연락처 구분은 번호가 있을 때만 저장한다", () => {
  assert.equal(agendaContactRoleToSave({ kind: "outing", contactPhone: "010-1234-5678", contactRole: "임차인" }), "임차인");
  assert.equal(agendaContactRoleToSave({ kind: "outing", contactPhone: "", contactRole: "임차인" }), undefined);
  assert.equal(agendaContactRoleToSave({ kind: "contract", contactPhone: "010-1234-5678", contactRole: "임차인" }), undefined);
  assert.equal(parseContactRole("세입자 번호"), "임차인");
  assert.equal(parseContactRole("건물주"), "임대인");
  assert.equal(parseContactRole("그냥"), undefined);
});

test("임장 일정 화면: 번호를 적었으면 누구의 번호인지 골라야 저장된다", () => {
  const d = { ...emptyAgenda("outing", "2026-12-25"), time: "14:00", location: "성내동 101-3" };
  assert.equal(agendaOutingIssue(d), null);
  assert.match(agendaOutingIssue({ ...d, contactPhone: "010-1234-5678" }) ?? "", /누구의 번호/);
  assert.equal(agendaOutingIssue({ ...d, contactPhone: "010-1234-5678", contactRole: "임차인" }), null);
  assert.equal(agendaOutingIssue({ ...emptyAgenda("contract"), contactPhone: "010-1234-5678" }), null);
});

test("기타 일정: 쉼표 없이 말해도 업무명과 메모를 나누고, 나눌 수 없으면 업무명에 둔다", () => {
  const now = new Date("2026-12-23T09:00:00+09:00");
  const a = mergeVisitText(newAssistantAgenda("other"), "내일 오후 3시 은행 방문 대출 서류 제출", now);
  assert.equal(a.draft.title, "은행 방문");
  assert.equal(a.draft.notes, "대출 서류 제출");
  assert.deepEqual(requiredMissing(a), []);
  assert.deepEqual(optionalMissing(a), []);
  const b = mergeVisitText(newAssistantAgenda("other"), "내일 오후 3시 은행 방문", now);
  assert.equal(b.draft.notes, "");
  assert.deepEqual(optionalMissing(b), ["메모"]);
  const c = mergeVisitText(newAssistantAgenda("other"), "내일 오후 3시", now);
  assert.deepEqual(requiredMissing(c), ["업무명"]);
});

test("기타 일정 종류 말: 기타 일정·기타 업무·기타 스케줄·업무 일정", () => {
  for (const t of ["기타 일정 만들어줘", "기타 업무 만들어줘", "기타 스케줄 잡아줘", "업무 일정 만들어줘"]) {
    assert.equal(agendaKindFromText(t), "other", t);
  }
  const now = new Date("2026-12-23T09:00:00+09:00");
  const m = mergeVisitText(newAssistantAgenda("other"), "내일 오후 3시 기타 업무 은행 방문", now);
  assert.equal(m.draft.title, "은행 방문");
});

test("AI가 고른 일정 종류는 확신했을 때만 쓴다", () => {
  assert.equal(sanitizeAgendaKind({ kind: "outing", confident: true }), "outing");
  assert.equal(sanitizeAgendaKind({ kind: "outing", confident: false }), null);
  assert.equal(sanitizeAgendaKind({ kind: "unknown", confident: true }), null);
  assert.equal(sanitizeAgendaKind("outing"), null);
});

test("입구 작업 고르기: 확신하고 허용된 이름만 받는다", async () => {
  const { sanitizeAssistantTask } = await import("./aiAssistantAi");
  const ids = ["customers", "schedules-new"];
  assert.deepEqual(sanitizeAssistantTask({ task: "go:customers", confident: true }, ids), { type: "go", id: "customers" });
  assert.deepEqual(sanitizeAssistantTask({ task: "make:outing", confident: true }, ids), { type: "make", kind: "outing" });
  assert.equal(sanitizeAssistantTask({ task: "go:customers", confident: false }, ids), null);
  assert.equal(sanitizeAssistantTask({ task: "go:account", confident: true }, ids), null);
  assert.equal(sanitizeAssistantTask({ task: "go:/admin", confident: true }, ids), null);
  assert.equal(sanitizeAssistantTask({ task: "make:delete", confident: true }, ids), null);
  assert.equal(sanitizeAssistantTask({ task: "unknown", confident: true }, ids), null);
  assert.equal(sanitizeAssistantTask("go:customers", ids), null);
});

test("입구 작업 고르기: 이미 있는 것 다루기(do)는 허용된 이름만, 위험한 것은 받지 않는다", async () => {
  const { sanitizeAssistantTask, ASSISTANT_DO_TASKS, ASSISTANT_TASK_SYSTEM } = await import("./aiAssistantAi");
  const ids = ["customers"];
  for (const id of ASSISTANT_DO_TASKS) assert.deepEqual(sanitizeAssistantTask({ task: `do:${id}`, confident: true }, ids), { type: "do", id });
  assert.equal(sanitizeAssistantTask({ task: "do:edit", confident: false }, ids), null);
  // 고객·매물 삭제, 전부 삭제, 계정 같은 것은 고를 수 없다
  for (const bad of ["do:deleteCustomer", "do:deleteAll", "do:account", "do:logout", "do:", "do:admin"]) {
    assert.equal(sanitizeAssistantTask({ task: bad, confident: true }, ids), null, bad);
  }
  // 지시문은 고를 수 있는 일을 모두 알려 주고, 위험한 것은 unknown 이라고 밝힌다(고정 앞부분 → 캐시)
  for (const id of ASSISTANT_DO_TASKS) assert.ok(ASSISTANT_TASK_SYSTEM.includes(`do:${id}`), id);
  assert.match(ASSISTANT_TASK_SYSTEM, /고객·매물 삭제, 한꺼번에 지우기, 계정·비밀번호·팀·공유·관리자는 할 수 없다/);
  assert.ok(ASSISTANT_TASK_SYSTEM.length < 3400, `지시문 길이 ${ASSISTANT_TASK_SYSTEM.length}`);
});

test("대상을 가리키기만 한 말('그거 4시로 바꿔줘')은 잡담이 아니라 AI에게 넘긴다", async () => {
  const { routeAiText } = await import("./aiAssistantRouter");
  for (const t of ["그거 4시로 바꿔줘", "방금 만든 거 취소해줘", "그거 완료로 해줘", "방금 거 4시로 바꿔"]) {
    assert.equal(routeAiText(t).kind, "aiTask", t);
  }
  assert.equal(routeAiText("안녕하세요").kind, "ask");
  assert.equal(routeAiText("점심 뭐 먹지").kind, "ask");
});

test("AI가 되묻는 말: 쓸 수 없는 문장은 기본 질문으로 바꿔 되묻기를 이어 가고, 선택지는 0~3개만 받는다", async () => {
  const { sanitizeAssistantAsk, ASSISTANT_ASK_FALLBACK } = await import("./aiAssistantAi");
  const ids = ["customers"];
  const ok = sanitizeAssistantAsk({ ask: "일정을 옮기시려는 건가요, 완료로 바꾸시려는 건가요?", options: ["do:edit", "do:done", "do:bogus", "do:edit"] }, ids);
  assert.deepEqual(ok, { text: "일정을 옮기시려는 건가요, 완료로 바꾸시려는 건가요?", options: [{ type: "do", id: "edit" }, { type: "do", id: "done" }] });
  // 선택지가 하나여도, 없어도 되묻기는 버리지 않는다(예/아니오 질문, 열린 질문)
  assert.deepEqual(sanitizeAssistantAsk({ ask: "일정을 옮길까요?", options: ["do:edit"] }, ids), { text: "일정을 옮길까요?", options: [{ type: "do", id: "edit" }] });
  assert.deepEqual(sanitizeAssistantAsk({ ask: "어떤 일정을 말씀하시나요?", options: [] }, ids), { text: "어떤 일정을 말씀하시나요?", options: [] });
  // 약속·링크·이미 했다는 말이 섞인 문장은 기본 질문으로 바꾼다
  for (const bad of ["바로 삭제해 드릴게요, 맞나요?", "이미 삭제했어요. 다른 것도 할까요?", "https://example.com 에서 확인하세요"]) {
    assert.deepEqual(sanitizeAssistantAsk({ ask: bad, options: ["do:edit", "do:done"] }, ids), { text: ASSISTANT_ASK_FALLBACK, options: [{ type: "do", id: "edit" }, { type: "do", id: "done" }] }, bad);
  }
  // 허용되지 않은 선택지는 버리고, 선택지 4개 이상은 3개까지만
  assert.deepEqual(sanitizeAssistantAsk({ ask: "무엇을 할까요?", options: ["do:deleteAll", "go:/admin"] }, ids), { text: "무엇을 할까요?", options: [] });
  assert.equal(sanitizeAssistantAsk({ ask: "무엇을 할까요?", options: ["do:edit", "do:done", "do:restore", "do:delete"] }, ids)?.options.length, 3);
  // 너무 긴 문장은 마지막 완성 문장에서 자른다
  const long = "일정을 옮기시려는 건가요? " + "마바사아자 ".repeat(30);
  assert.equal(sanitizeAssistantAsk({ ask: long, options: [] }, ids)?.text, "일정을 옮기시려는 건가요?");
  // 되물으려는 뜻이 없으면 되묻기가 아니다
  assert.equal(sanitizeAssistantAsk({ task: "unknown" }, ids), null);
  assert.equal(sanitizeAssistantAsk("x", ids), null);
});

test("AI 잡담 답: chat 만 받고, 길이를 160자로 제한하고, 약속·링크·번호는 버린다", async () => {
  const { sanitizeAssistantChat, cleanAssistantLine } = await import("./aiAssistantAi");
  assert.deepEqual(sanitizeAssistantChat({ task: "chat", reply: "네, 좋은 하루예요! 일정이 필요하면 말씀해 주세요." }), { text: "네, 좋은 하루예요! 일정이 필요하면 말씀해 주세요." });
  assert.equal(sanitizeAssistantChat({ task: "unknown", reply: "안녕하세요 반가워요" }), null);
  assert.equal(sanitizeAssistantChat({ task: "chat", reply: "일정을 삭제해 드릴게요" }), null);
  assert.equal(sanitizeAssistantChat({ task: "chat", reply: "일정을 삭제했어요" }), null);
  assert.equal(sanitizeAssistantChat({ task: "chat", reply: "여기 보세요 https://x.com" }), null);
  assert.equal(sanitizeAssistantChat({ task: "chat", reply: "전화는 010-1234-5678 로 하세요" }), null);
  assert.equal(sanitizeAssistantChat({ task: "chat", reply: 123 }), null);
  const out = sanitizeAssistantChat({ task: "chat", reply: "오늘도 고생 많으셨어요. " + "정말 열심히 하시네요. ".repeat(20) });
  assert.ok(out && out.text.length <= 160 && /[.요]$/.test(out.text), out?.text);
  // 알려드릴게요처럼 자연스러운 말은 막지 않는다
  assert.equal(cleanAssistantLine("일정은 제가 알려드릴게요.", 100), "일정은 제가 알려드릴게요.");
});

test("되묻는 버튼의 말은 규칙이 바로 알아듣는 분명한 문장이다(AI를 다시 부르지 않는다)", async () => {
  const { ASSISTANT_DO_TASKS } = await import("./aiAssistantAi");
  const { assistantOptionText, AI_NAV_TARGETS } = await import("./aiAssistantActions");
  const { routeAiText } = await import("./aiAssistantRouter");
  const tasks = [
    ...ASSISTANT_DO_TASKS.map((id) => ({ type: "do" as const, id })),
    ...(["visit", "contract", "balance", "moveIn", "outing", "other"] as const).map((kind) => ({ type: "make" as const, kind })),
    ...AI_NAV_TARGETS.map((t) => ({ type: "go" as const, id: t.id })),
  ];
  for (const task of tasks) {
    const text = assistantOptionText(task);
    const r = routeAiText(text);
    assert.ok(r.kind !== "aiTask" && r.kind !== "ask" && r.kind !== "refuse" && r.kind !== "empty", `${JSON.stringify(task)} "${text}" → ${r.kind}`);
  }
});

test("규칙 점수: 분명한 말은 높고, 가리키기만 하거나 여러 가지로 읽히거나 모르는 말이 많으면 낮다", async () => {
  const { ruleScore, RULE_SCORE_MIN, routeAiText } = await import("./aiAssistantRouter");
  for (const t of ["내일 9시 일정 완료해줘", "내일 9시 일정 완료해줄래", "오늘 일정 알려줘", "고객 목록 보여줘", "채팅 읽어줘"]) {
    assert.ok(ruleScore(t).score >= RULE_SCORE_MIN, `${t} ${JSON.stringify(ruleScore(t))}`);
  }
  for (const t of ["그거 4시로 바꿔줘", "내일 9시꺼 끝났어", "내일 9시 일정 마무리 해줘", "일정 완료한 거 다시 살려줘", "내일 9시 일정 완료 어쩌고저쩌고 이상한말"]) {
    assert.ok(ruleScore(t).score < RULE_SCORE_MIN, `${t} ${JSON.stringify(ruleScore(t))}`);
  }
  // 점수가 낮으면 규칙이 처리하지 않고 AI에게 넘긴다
  for (const t of ["내일 9시꺼 끝났어", "내일 9시 일정 마무리 해줘", "수정해줘", "모레 3시 잔금 일정 다 했어요"]) assert.equal(routeAiText(t).kind, "aiTask", t);
  // 날씨 같은 잡담은 AI에게 보내지 않는다
  assert.equal(routeAiText("오늘 날씨 어때").kind, "ask");
});

test("비서 사용 통계: 허용된 이름의 건수만 받고, 문장 같은 다른 값은 버린다", async () => {
  const { sanitizeAssistantStats } = await import("./aiAssistantAi");
  assert.deepEqual(sanitizeAssistantStats({ rule: 3, ai_task: 1, text: "김철수 전화번호", ai_ask: 2.5, ask_button: -1, ask_typed: 999 }), { rule: 3, ai_task: 1, ask_typed: 50 });
  assert.deepEqual(sanitizeAssistantStats(null), {});
  assert.deepEqual(sanitizeAssistantStats([1, 2]), {});
  assert.deepEqual(sanitizeAssistantStats({ rule: "3" }), {});
});

test("비서 사용 통계 모음: 건수를 모아 한 번에 보내고, 보내기가 실패해도 비서를 막지 않는다", async () => {
  const { StatQueue } = await import("./aiAssistantStats");
  const sent: unknown[] = [];
  const q = new StatQueue((c) => void sent.push(c), 60_000);
  q.add("rule");
  q.add("rule");
  q.add("ai_task");
  assert.equal(sent.length, 0);
  q.flush();
  assert.deepEqual(sent, [{ rule: 2, ai_task: 1 }]);
  q.flush();
  assert.equal(sent.length, 1, "비어 있으면 보내지 않는다");
  const bad = new StatQueue(() => Promise.reject(new Error("offline")), 60_000);
  bad.add("rule");
  assert.doesNotThrow(() => bad.flush());
  const thrower = new StatQueue(() => {
    throw new Error("x");
  }, 60_000);
  thrower.add("rule");
  assert.doesNotThrow(() => thrower.flush());
});
