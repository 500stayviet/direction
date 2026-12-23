import assert from "node:assert/strict";
import test from "node:test";
import {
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
import type { Customer } from "./types";

const NOW = new Date("2026-12-23T03:00:00Z"); // 서울 12-23 12:00

test("긴 문장 하나에서 날짜·시간·고객·매물 주소·거래·금액·유형을 읽는다", () => {
  const r = readVisitText("내일 오후 3시에 김철수 고객 성내동 101-3 월세 보증금 1000만 월세 50만 원룸 방문 일정 만들어줘", NOW);
  assert.deepEqual(r, { date: "2026-12-24", time: "15:00", guestName: "김철수", address: "성내동 101-3", dealType: "월세", deposit: 1000, monthlyRent: 50, roomType: "원룸" });
});

test("읽지 못한 것은 비워 두고 필수 빠진 내용으로 알려 준다", () => {
  const s = mergeVisitText(newAssistantAgenda(), "방문 일정 만들어줘", NOW);
  assert.deepEqual(requiredMissing(s), ["날짜", "시간", "고객명"]);
  const t = mergeVisitText(s, "모레 오전 열 시 박영희 고객", NOW);
  assert.deepEqual(requiredMissing(t), []);
  assert.equal(t.draft.guestName, "박영희");
});

test("선택 항목 안내: 고객 거래·금액과 방문 매물 전체를 한꺼번에 말한다", () => {
  const s = mergeVisitText(newAssistantAgenda(), "내일 오후 3시 김철수 고객 방문", NOW);
  assert.deepEqual(optionalMissing(s), ["고객 거래 종류", "방문 매물(주소·거래 종류·금액·유형)"]);
  const withProp = mergeVisitText(s, "성내동 101-3 월세", NOW);
  assert.equal(withProp.prop?.address, "성내동 101-3");
  assert.equal(withProp.prop?.dealType, "월세");
  assert.deepEqual(optionalMissing(withProp), ["고객 거래 종류", "매물 금액", "매물 유형"]);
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
