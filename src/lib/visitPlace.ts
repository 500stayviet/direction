import type { Schedule } from "./types";

type VisitSource = Pick<Schedule,"location"|"notes"|"visitPlaceInNotes">;
const firstLine = (text:string) => text.split(/[\r\n]/, 1)[0];

/** 화면과 편집 초안에서만 합친다. 둘째 줄, 들여쓰기, 사용자가 남긴 공백은 건드리지 않는다. */
export function visitNotes({location, notes, visitPlaceInNotes}: VisitSource): string {
  const raw = notes ?? "";
  const memo = visitPlaceInNotes ? raw : raw.replace(/^장소: /, "");
  const place = location?.trim();
  if (!place) return memo;
  const normalized = memo.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines[0].trim() === place || (normalized+"\n").startsWith(place.replace(/\r\n?/g,"\n")+"\n") ||
      lines.some(row => row.trim().startsWith("장소:") && row.trim().replace(/^장소:[ \t]*/, "") === place)) return memo;
  return memo ? place + "\n" + memo : place;
}

/** 명시적으로 저장할 때만 사용한다. 일반 메모를 목록·중복 안내에서 장소로 읽지 않는다. */
export function visitMemoFields(source: VisitSource | undefined, draft: string) {
  const previous = source ? visitNotes(source) : "";
  const sameFirst = firstLine(draft) === firstLine(previous);
  const notes = sameFirst ? draft : draft.replace(/^장소: /, "");
  const hadPlace = source && (source.visitPlaceInNotes || source.notes?.startsWith("장소: ") ||
    (source.location?.trim() && firstLine(previous).trim() === firstLine(source.location.trim())));
  const place = sameFirst ? hadPlace : draft.startsWith("장소: ");
  return {
    location: undefined,
    notes: notes || undefined,
    visitPlaceInNotes: place && firstLine(notes).trim() ? true : undefined,
  };
}

/** 기존 장소, 메모로 옮긴 장소, 옛 형식의 명시적인 장소 줄만 전달한다. */
export function agendaPlace(s: VisitSource & Pick<Schedule,"scheduleKind">): string {
  const location = s.location?.trim() ?? "";
  if (location || (s.scheduleKind && s.scheduleKind !== "visit")) return location;
  if (s.visitPlaceInNotes) return firstLine(s.notes ?? "").trim();
  return s.notes?.match(/^[ \t]*장소:[ \t]*([^\r\n]+)/m)?.[1].trim() ?? "";
}
