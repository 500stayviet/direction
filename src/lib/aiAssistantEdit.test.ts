import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  completedSchedule,
  describeSchedule,
  findMoveTargets,
  mergeMoveChange,
  movedSchedule,
  moveChangeEmpty,
  parseMoveChange,
  parseMoveRequest,
  parseMoveTarget,
  pickIndex,
  pickLabels,
  resolveMove,
} from "./aiAssistantEdit";
import type { Customer, Schedule } from "./types";

// 서울 2026-12-23 12:00 (수요일)
const NOW = new Date("2026-12-23T03:00:00Z");
const ME = "me";
const customers = [{ id: "c1", name: "김철수", phone: "010-1234-5678" }] as unknown as Customer[];
function sch(p: Partial<Schedule> & { id: string }): Schedule {
  return { scheduleKind: "visit", visitDate: "2026-12-24", visitTime: "09:00", properties: [], ownerUserId: ME, ...p } as Schedule;
}

describe("일정 옮기기 말 읽기", () => {
  it("어느 일정과 바꿀 내용을 나눈다(여러 말투)", () => {
    const a = parseMoveRequest("내일 오전 9시 김철수 방문 일정 오후 4시로 옮겨줘", NOW);
    assert.deepEqual([a.target.date, a.target.time, a.target.kinds, a.change.time], ["2026-12-24", "09:00", ["visit"], "16:00"]);
    const b = parseMoveRequest("김철수 방문 일정 다음 주 화요일로 옮겨줘", NOW);
    assert.deepEqual([b.target.date, b.change.date, b.change.time], [undefined, "2026-12-29", undefined]);
    const c = parseMoveRequest("12월 28일 계약서 일정 29일로 바꿔줘", NOW);
    assert.deepEqual([c.target.date, c.target.kinds, c.change.date], ["2026-12-28", ["contract"], "2026-12-29"]);
    const d = parseMoveRequest("내일 오전 10시 일정 오후 3시 30분으로 옮겨줘", NOW);
    assert.equal(d.change.time, "15:30");
    const e = parseMoveRequest("내일 9시 일정 모레 오후 2시로 변경해줘", NOW);
    assert.deepEqual([e.change.date, e.change.time], ["2026-12-25", "14:00"]);
    const f = parseMoveRequest("내일 9시 일정 4시 변경", NOW);
    assert.deepEqual(f.change.unclear, { hour: 4, minute: 0 });
  });

  it("오전·오후를 말하지 않은 시각은 불명으로 두고 묻는다", () => {
    const r = parseMoveRequest("내일 9시 일정 4시로 바꿔줘", NOW);
    assert.deepEqual(r.target.unclear, { hour: 9, minute: 0 });
    assert.deepEqual(r.change.unclear, { hour: 4, minute: 0 });
    assert.equal(r.change.time, undefined);
  });

  it("미루기·당기기는 지금 값에서 더하거나 뺀다", () => {
    assert.equal(parseMoveRequest("내일 3시 일정 한 시간 미뤄줘", NOW).change.deltaMinutes, 60);
    assert.equal(parseMoveRequest("김철수 일정 30분 늦춰줘", NOW).change.deltaMinutes, 30);
    assert.equal(parseMoveRequest("김철수 일정 30분 당겨줘", NOW).change.deltaMinutes, -30);
    assert.equal(parseMoveRequest("잔금 일정 하루 당겨줘", NOW).change.deltaDays, -1);
    assert.equal(parseMoveRequest("방문 일정 이틀 미뤄줘", NOW).change.deltaDays, 2);
    // 날짜 말은 미루기로 읽지 않는다
    assert.equal(moveChangeEmpty(parseMoveRequest("30일 일정 미뤄줘", NOW).change), true);
  });

  it("바꿀 내용이 없으면 비어 있다(되묻는다)", () => {
    assert.equal(moveChangeEmpty(parseMoveRequest("일정 수정해줘", NOW).change), true);
    assert.equal(moveChangeEmpty(parseMoveRequest("내일 일정 옮겨줘", NOW).change), true);
  });

  it("날짜·시간이 아닌 것을 바꾸려면 지원하지 않는다고 본다", () => {
    for (const t of ["김철수 일정 장소 바꿔줘", "내일 일정 메모 수정해줘", "잔금 일정 금액 바꿔줘"]) assert.equal(parseMoveRequest(t, NOW).unsupported, true, t);
    assert.equal(parseMoveRequest("내일 9시 일정 오후 4시로 바꿔줘", NOW).unsupported, false);
  });

  it("대답만 말해도 읽는다", () => {
    assert.deepEqual(parseMoveChange("내일 오후 4시로", NOW), { date: "2026-12-24", time: "16:00" });
    assert.deepEqual(parseMoveChange("한 시간 뒤로 미뤄줘", NOW), { deltaMinutes: 60 });
    assert.deepEqual(parseMoveChange("모레로 해줘", NOW), { date: "2026-12-25" });
    assert.deepEqual(parseMoveTarget("내일 오전 9시 김철수 방문", NOW).kinds, ["visit"]);
    assert.deepEqual(mergeMoveChange({ date: "2026-12-24", unclear: { hour: 4, minute: 0 } }, { time: "16:30" }), { date: "2026-12-24", time: "16:30" });
    assert.deepEqual(mergeMoveChange({ date: "2026-12-24", time: "16:00" }, { date: "2026-12-25" }), { date: "2026-12-25", time: "16:00" });
  });
});

describe("옮길 일정 찾기", () => {
  const items = [
    sch({ id: "a", visitTime: "09:00", customerId: "c1" }),
    sch({ id: "b", visitTime: "09:00", scheduleKind: "balance", guestName: "박영희" }),
    sch({ id: "c", visitTime: "15:00", guestName: "이민수" }),
    sch({ id: "d", visitDate: "2026-12-25", visitTime: "09:00", guestName: "최공유", workspaceShared: true }),
    sch({ id: "old", visitDate: "2026-12-22", visitTime: "09:00" }),
    sch({ id: "other", visitTime: "09:00", ownerUserId: "someone" }),
  ];
  const find = (text: string) => {
    const r = parseMoveRequest(text, NOW);
    return findMoveTargets(items, customers, ME, r.target, NOW);
  };

  it("날짜·시각·종류·이름으로 좁힌다", () => {
    assert.deepEqual(find("내일 오전 9시 김철수 방문 일정 오후 4시로 옮겨줘").editable.map((s) => s.id), ["a"]);
    assert.deepEqual(find("내일 15시 일정 모레로 옮겨줘").editable.map((s) => s.id), ["c"]);
    assert.deepEqual(find("내일 3시 일정 4시로 바꿔줘").editable.map((s) => s.id), ["c"]);
    assert.deepEqual(find("잔금 일정 모레로 옮겨줘").editable.map((s) => s.id), ["b"]);
    assert.deepEqual(find("박영희 일정 모레로 옮겨줘").editable.map((s) => s.id), ["b"]);
  });

  it("같은 조건이 여러 개면 모두 돌려주고, 지난·남의 일정은 뺀다", () => {
    const r = find("내일 9시 일정 4시로 바꿔줘");
    assert.deepEqual(r.editable.map((s) => s.id), ["a", "b"]);
    assert.equal(r.sharedOnly, false);
  });

  it("공유 일정만 맞으면 sharedOnly, 단서가 없으면 hasCriteria=false", () => {
    const shared = find("최공유 일정 모레로 옮겨줘");
    assert.deepEqual([shared.editable.length, shared.sharedOnly], [0, true]);
    assert.equal(find("일정 수정해줘").hasCriteria, false);
  });

  it("후보를 번호로 고른다", () => {
    const cands = find("내일 9시 일정 4시로 바꿔줘").editable;
    const labels = pickLabels(cands, customers);
    assert.equal(labels.length, 2);
    assert.ok(labels[0]!.startsWith("1번 ") && labels[1]!.startsWith("2번 "));
    assert.equal(pickIndex("2번", labels), 1);
    assert.equal(pickIndex("두 번째", labels), 1);
    assert.equal(pickIndex("첫째", labels), 0);
    assert.equal(pickIndex(labels[0]!, labels), 0);
    assert.equal(pickIndex("5번", labels), -1);
    assert.equal(pickIndex("글쎄", labels), -1);
  });
});

describe("옮기기 계산과 저장할 일정", () => {
  const base = sch({ id: "a", visitDate: "2026-12-24", visitTime: "09:00" });

  it("날짜·시간을 정한다", () => {
    assert.deepEqual(resolveMove(base, { time: "16:00" }), { date: "2026-12-24", time: "16:00" });
    assert.deepEqual(resolveMove(base, { date: "2026-12-29" }), { date: "2026-12-29", time: "09:00" });
    assert.deepEqual(resolveMove(base, { date: "2026-12-25", time: "14:00" }), { date: "2026-12-25", time: "14:00" });
    assert.deepEqual(resolveMove(base, { deltaMinutes: 60 }), { date: "2026-12-24", time: "10:00" });
    assert.deepEqual(resolveMove(base, { deltaMinutes: -30 }), { date: "2026-12-24", time: "08:30" });
    assert.deepEqual(resolveMove(base, { deltaDays: 2 }), { date: "2026-12-26", time: "09:00" });
    assert.deepEqual(resolveMove(sch({ id: "x", visitTime: "23:30" }), { deltaMinutes: 60 }), { date: "2026-12-25", time: "00:30" });
  });

  it("오전·오후를 모르면 묻고, 답하면 정한다", () => {
    assert.deepEqual(resolveMove(base, { unclear: { hour: 4, minute: 0 } }), { needAmPm: { hour: 4, minute: 0 } });
    assert.deepEqual(resolveMove(base, { unclear: { hour: 4, minute: 0 } }, "오후"), { date: "2026-12-24", time: "16:00" });
    assert.deepEqual(resolveMove(base, { unclear: { hour: 12, minute: 30 } }, "오전"), { date: "2026-12-24", time: "00:30" });
    assert.deepEqual(resolveMove(base, { unclear: { hour: 12, minute: 30 } }, "오후"), { date: "2026-12-24", time: "12:30" });
  });

  it("시간이 없는 일정은 몇 시간 미루기를 할 수 없다", () => {
    const r = resolveMove(sch({ id: "n", visitTime: "" }), { deltaMinutes: 60 });
    assert.ok("error" in r);
  });

  it("바뀐 일정은 날짜·시간·수정시각만 달라진다", () => {
    const moved = movedSchedule({ ...base, guestName: "박영희", notes: "메모" }, { date: "2026-12-25", time: "16:00" }, NOW);
    assert.deepEqual([moved.visitDate, moved.visitTime, moved.guestName, moved.notes, moved.id], ["2026-12-25", "16:00", "박영희", "메모", "a"]);
    assert.equal(moved.updatedAt, NOW.toISOString());
    // 날짜만 바뀌면 시간 관련 값은 그대로다
    const sameTime = movedSchedule(base, { date: "2026-12-26", time: "09:00" }, NOW);
    assert.equal(sameTime.properties, base.properties);
  });

  it("일정을 말로 설명한다", () => {
    assert.equal(describeSchedule(sch({ id: "a", customerId: "c1" }), customers[0]), "12월 24일 목요일 오전 9시 방문 김철수 일정");
  });
});

describe("일정 완료·복구", () => {
  const items = [
    sch({ id: "a", visitDate: "2026-12-22", visitTime: "09:00", customerId: "c1" }),
    sch({ id: "b", visitDate: "2026-12-24", visitTime: "09:00", guestName: "박영희", scheduleKind: "balance" }),
    sch({ id: "done", visitDate: "2026-12-20", visitTime: "10:00", guestName: "완료됨", scheduleKind: "contract", visitCompleted: true }),
    sch({ id: "shared", visitDate: "2026-12-21", guestName: "공유", workspaceShared: true }),
  ];
  const find = (text: string, mode: "done" | "restore" | "delete") => findMoveTargets(items, customers, ME, parseMoveTarget(text, NOW), NOW, mode);

  it("완료할 일정은 지난 날짜도 찾고, 이미 완료한 것은 뺀다", () => {
    assert.deepEqual(find("김철수 방문 일정 완료해줘", "done").editable.map((s) => s.id), ["a"]);
    assert.deepEqual(find("잔금 일정 완료해줘", "done").editable.map((s) => s.id), ["b"]);
    assert.deepEqual(find("완료됨 일정 완료해줘", "done").editable.map((s) => s.id), []);
    assert.equal(find("공유 일정 완료해줘", "done").sharedOnly, true);
  });

  it("삭제할 일정은 완료한 것·지난 것도 찾고, 공유 일정은 막는다", () => {
    assert.deepEqual(find("완료됨 계약서 일정 삭제해줘", "delete").editable.map((s) => s.id), ["done"]);
    assert.deepEqual(find("김철수 방문 일정 삭제해줘", "delete").editable.map((s) => s.id), ["a"]);
    assert.equal(find("공유 일정 삭제해줘", "delete").sharedOnly, true);
  });

  it("복구할 일정은 완료한 일정만 찾는다", () => {
    assert.deepEqual(find("완료됨 계약서 일정 복구해줘", "restore").editable.map((s) => s.id), ["done"]);
    assert.deepEqual(find("김철수 일정 복구해줘", "restore").editable.map((s) => s.id), []);
  });

  it("완료·복구는 완료 표시와 수정시각만 바꾼다", () => {
    const base = items[0]!;
    const c = completedSchedule(base, true, NOW);
    assert.deepEqual([c.visitCompleted, c.visitDate, c.visitTime, c.customerId, c.updatedAt], [true, base.visitDate, base.visitTime, base.customerId, NOW.toISOString()]);
    assert.equal(completedSchedule(c, false, NOW).visitCompleted, false);
  });
});
