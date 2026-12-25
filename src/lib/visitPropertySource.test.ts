import test from "node:test";
import assert from "node:assert/strict";
import { applyListedToProperty, isPastVisit, liveVisitSchedule, readVisitProperty } from "./visitPropertySource";
import { newVisitSlot } from "./visitScheduleProperties";
import type { ListedProperty, Property, Schedule } from "./types";

const NOW = new Date("2026-12-26T03:00:00Z"); // 서울 12:00
const upcoming = { visitDate: "2026-12-26", visitTime: "14:00" };
const past = { visitDate: "2026-12-26", visitTime: "11:00" };

const listed = (patch: Partial<ListedProperty> = {}): ListedProperty => ({
  ...newVisitSlot(), visitScheduleOnly: undefined, id: "L1", address: "원본 주소", deposit: 2000,
  ownerUserId: "me", createdAt: "2026-01-01", updatedAt: "2026-01-02", ...patch,
});
const slot = (patch: Partial<Property> = {}): Property => ({
  ...applyListedToProperty("slot-1", listed({ address: "담을 때 주소", deposit: 1000 }), "14:30"), ...patch,
});
const found = (patch: Partial<ListedProperty> = {}) => ({ status: "found" as const, item: listed(patch) });

test("지난 일정 판정: 방문 시간·완료 표시 기준", () => {
  assert.equal(isPastVisit(past, NOW), true);
  assert.equal(isPastVisit(upcoming, NOW), false);
  assert.equal(isPastVisit({ visitDate: "2026-12-25" }, NOW), true);
  assert.equal(isPastVisit({ visitDate: "2026-12-26" }, NOW), false);
  assert.equal(isPastVisit({ ...upcoming, visitCompleted: true }, NOW), true);
  assert.equal(isPastVisit({}, NOW), false);
  assert.equal(isPastVisit(undefined, NOW), false);
});

test("예정 일정의 내 매물은 원본 최신값을 읽고 일정 전용 값은 남긴다", () => {
  const r = readVisitProperty({
    slot: slot({ visitManualTime: true, visitContactPhone: "010-1111-2222" }),
    original: found(), schedule: upcoming, viewer: "me", now: NOW,
  });
  assert.equal(r.source, "original");
  assert.equal(r.property.address, "원본 주소");
  assert.equal(r.property.deposit, 2000);
  assert.equal(r.property.id, "slot-1");
  assert.equal(r.property.listedFromId, "L1");
  assert.equal(r.property.arriveTime, "14:30");
  assert.equal(r.property.visitManualTime, true);
  assert.equal(r.property.visitContactPhone, "010-1111-2222");
  assert.equal(r.edit, "original");
  assert.equal(r.aiWritable, true);
});

test("수정 권한: 공유 중인 내 매물은 AI 제한, 팀원·계약완료는 수정 불가", () => {
  const read = (patch: Partial<ListedProperty>) =>
    readVisitProperty({ slot: slot(), original: found(patch), schedule: upcoming, viewer: "me", now: NOW });
  for (const shared of [{ workspaceShared: true }, { networkShared: true }]) {
    const r = read(shared);
    assert.equal(r.edit, "original");
    assert.equal(r.aiWritable, false);
  }
  for (const locked of [{ ownerUserId: "mate", workspaceShared: true }, { contractCompleted: true }]) {
    const r = read(locked);
    assert.equal(r.source, "original");
    assert.equal(r.edit, "none");
    assert.equal(r.aiWritable, false);
  }
});

test("지난 일정은 저장해 둔 값을 읽고 잠그며 제거를 묻지 않는다", () => {
  for (const original of [found(), { status: "missing" as const }]) {
    const s = slot();
    const r = readVisitProperty({ slot: s, original, schedule: past, viewer: "me", now: NOW });
    assert.equal(r.property, s);
    assert.equal(r.reason, "past");
    assert.equal(r.edit, "none");
    assert.equal(r.askRemove, false);
  }
});

test("원본이 없음이 확인되면 저장값을 그대로 보이고 제거를 묻는다", () => {
  const s = slot({ tenantPhone: "010-3333-4444", notes: "메모" });
  const mine = readVisitProperty({ slot: s, original: { status: "missing" }, schedule: upcoming, viewer: "me", now: NOW });
  assert.equal(mine.property, s);
  assert.deepEqual([mine.reason, mine.edit, mine.askRemove, mine.deletedByMe], ["gone", "none", true, true]);
  const mate = readVisitProperty({ slot: slot({ createdBy: "mate", ...{ ownerUserId: "mate" } }), original: { status: "missing" }, schedule: upcoming, viewer: "me", now: NOW });
  assert.deepEqual([mate.askRemove, mate.deletedByMe], [true, false]);
});

test("불러오는 중·통신 오류는 삭제로 보지 않는다", () => {
  for (const original of [undefined, { status: "unknown" as const }, { status: "found" as const }, found({ id: "other" })]) {
    const s = slot();
    const r = readVisitProperty({ slot: s, original, schedule: upcoming, viewer: "me", now: NOW });
    assert.equal(r.property, s);
    assert.deepEqual([r.reason, r.edit, r.askRemove], ["unverified", "none", false]);
  }
});

test("직접 입력과 협업 매물은 일정에 저장한 값을 읽는다", () => {
  const direct = { ...newVisitSlot(), address: "직접 주소" };
  const d = readVisitProperty({ slot: direct, schedule: upcoming, viewer: "me", now: NOW });
  assert.equal(d.property, direct);
  assert.deepEqual([d.reason, d.edit, d.askRemove], ["direct", "schedule", false]);

  const external = { ...newVisitSlot(), visitExternalId: "pub-1" };
  for (const original of [undefined, { status: "found" as const }]) {
    const e = readVisitProperty({ slot: external, original, schedule: upcoming, viewer: "me", now: NOW });
    assert.deepEqual([e.reason, e.edit, e.askRemove], ["external", "schedule", false]);
  }
  const gone = readVisitProperty({ slot: external, original: { status: "missing" }, schedule: upcoming, viewer: "me", now: NOW });
  assert.deepEqual([gone.reason, gone.askRemove, gone.deletedByMe], ["gone", true, false]);
});

test("화면 표시용 일정: 예정 방문 일정의 연결 매물만 바꾸고 나머지는 같은 객체", () => {
  const direct = { ...newVisitSlot(), address: "직접 주소" };
  const base = { id: "s1", scheduleKind: "visit", ...upcoming, properties: [slot(), direct] } as unknown as Schedule;
  const live = liveVisitSchedule(base, [listed()], "me", NOW);
  assert.notEqual(live, base);
  assert.equal(live.properties[0]!.address, "원본 주소");
  assert.equal(live.properties[1], direct);
  assert.equal(base.properties[0]!.address, "담을 때 주소");
  for (const same of [
    { ...base, ...past },
    { ...base, scheduleKind: "contract" },
    { ...base, properties: [direct] },
  ] as Schedule[]) assert.equal(liveVisitSchedule(same, [listed()], "me", NOW), same);
  assert.equal(liveVisitSchedule(base, [], "me", NOW), base);
  // 종류를 적지 않은 옛 방문 일정도 같은 기준으로 읽는다.
  assert.equal(liveVisitSchedule({ ...base, scheduleKind: undefined }, [listed()], "me", NOW).properties[0]!.address, "원본 주소");
});
