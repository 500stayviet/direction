// 방문 일정의 매물 칸을 "원본에서 읽을지, 저장해 둔 값을 읽을지" 정하는 한 곳.
// 정책: PLAN.md "방문일정 매물 관리 정책". 불러오기(네트워크)는 호출부가 하고 여기서는 판단만 한다.
import { isPastAgenda } from "./aiAssistantAgenda";
import { isPrivateItem } from "./aiAssistantSearch";
import type { ListedProperty, Property, Schedule } from "./types";

/** 원본 매물 → 일정 칸 (방문 약속 시간은 일정에서 따로) */
export function applyListedToProperty(currentId: string, listed: ListedProperty, arriveTime = ""): Property {
  const { createdAt: _createdAt, updatedAt: _updatedAt, contractCompleted: _contractCompleted, ...rest } = listed;
  return { ...rest, id: currentId, arriveTime, listedFromId: listed.id };
}

/**
 * 원본(협업 매물은 공개 목록) 조회 결과.
 * missing 은 서버에서 없음을 확인한 것만. 불러오는 중·통신 오류는 unknown 이다(삭제로 보이면 안 된다).
 */
export type VisitOriginal =
  | { status: "found"; item?: ListedProperty }
  | { status: "missing" }
  | { status: "unknown" };

export type VisitPropertyRead = {
  /** 화면과 답변에 쓸 값 */
  property: Property;
  source: "original" | "stored";
  /** 저장해 둔 값을 읽는 이유 */
  reason?: "past" | "direct" | "external" | "gone" | "unverified";
  /** 매물 값을 고칠 수 있는 곳. original=원본 매물, schedule=이 일정, none=수정 불가 */
  edit: "original" | "schedule" | "none";
  /** AI 비서가 원본을 고칠 수 있는지(내 비공개·계약 전 매물만) */
  aiWritable: boolean;
  /** 공유 취소·삭제가 확인된 예정 일정: 일정에서 제거할지 묻는다 */
  askRemove: boolean;
  /** 지운 사람이 나(문구를 "삭제한 매물이에요"로) */
  deletedByMe: boolean;
};

type VisitWhen = Partial<Pick<Schedule, "visitDate" | "visitTime" | "visitCompleted">>;

/** 저장된 일정이 지났는지. 아직 저장하지 않은 일정은 schedule 없이 부른다. */
export function isPastVisit(schedule: VisitWhen | undefined, now = new Date()): boolean {
  if (!schedule) return false;
  return Boolean(schedule.visitCompleted) || isPastAgenda({ date: schedule.visitDate ?? "", time: schedule.visitTime ?? "" }, now);
}

export function readVisitProperty({ slot, original = { status: "unknown" }, schedule, viewer, now }: {
  slot: Property;
  original?: VisitOriginal;
  schedule?: VisitWhen;
  viewer: string | null | undefined;
  now?: Date;
}): VisitPropertyRead {
  const stored = (reason: NonNullable<VisitPropertyRead["reason"]>, edit: VisitPropertyRead["edit"]): VisitPropertyRead =>
    ({ property: slot, source: "stored", reason, edit, aiWritable: false, askRemove: false, deletedByMe: false });
  if (isPastVisit(schedule, now)) return stored("past", "none");
  const linked = Boolean(slot.visitExternalId || slot.listedFromId);
  if (!linked) return stored("direct", "schedule");
  if (original.status === "missing") {
    // 사본에는 원본의 소유자 값이 함께 복사돼 있다.
    const owner = (slot as Property & { ownerUserId?: string }).ownerUserId || slot.createdBy;
    return { ...stored("gone", "none"), askRemove: true, deletedByMe: !slot.visitExternalId && !!viewer && owner === viewer };
  }
  // 협업 매물은 일정에 담은 공개 정보와 직접 적은 주소를 읽는다.
  if (slot.visitExternalId) return stored("external", "schedule");
  const item = original.status === "found" ? original.item : undefined;
  if (!item || item.id !== slot.listedFromId) return stored("unverified", "none");
  const mine = !!viewer && (item.ownerUserId || item.createdBy) === viewer;
  const open = mine && !item.contractCompleted;
  return {
    property: {
      ...applyListedToProperty(slot.id, item, slot.arriveTime),
      // 일정에만 있는 값은 원본으로 덮지 않는다.
      visitManualTime: slot.visitManualTime,
      visitContactPhone: slot.visitContactPhone,
      visitLandlordPhone: slot.visitLandlordPhone,
    },
    source: "original",
    edit: open ? "original" : "none",
    aiWritable: open && isPrivateItem(item, viewer ?? null),
    askRemove: false,
    deletedByMe: false,
  };
}

/**
 * 화면 표시용: 방문 일정의 연결 매물을 원본 최신값으로 바꾼 일정. 바뀔 것이 없으면 같은 객체를 돌려준다.
 * 저장·삭제에는 원래 일정을 쓴다.
 */
export function liveVisitSchedule<T extends Schedule>(schedule: T, listed: readonly ListedProperty[], viewer: string | null | undefined, now?: Date): T {
  if (schedule.scheduleKind && schedule.scheduleKind !== "visit") return schedule;
  let changed = false;
  const properties = (schedule.properties ?? []).map(slot => {
    const item = slot.listedFromId ? listed.find(x => x.id === slot.listedFromId) : undefined;
    if (!item) return slot;
    const read = readVisitProperty({ slot, original: { status: "found", item }, schedule, viewer, now });
    if (read.source !== "original") return slot;
    changed = true;
    return read.property;
  });
  return changed ? { ...schedule, properties } : schedule;
}
