import type { Schedule } from "./types";

/** 편집 초안에서만 합친다. 기존 메모의 줄바꿈과 공백은 그대로 둔다. */
export function visitNotes(location?: string, notes = ""): string {
  const place = location?.trim();
  if (!place) return notes;
  const line = "장소: " + place;
  const normalized = notes.replace(/\r\n?/g, "\n");
  if (normalized.split("\n").some(row => row.trim().replace(/^장소:\s*/, "장소: ") === line) ||
      ("\n"+normalized+"\n").includes("\n"+line.replace(/\r\n?/g,"\n")+"\n")) return notes;
  return notes ? line + "\n" + notes : line;
}

/** 장소를 보여주던 곳에는 방문 메모 중 명시적인 장소 줄만 전달한다. */
export function agendaPlace(s: Pick<Schedule,"scheduleKind"|"location"|"notes">): string {
  const location = s.location?.trim() ?? "";
  if (location || (s.scheduleKind && s.scheduleKind !== "visit")) return location;
  return s.notes?.match(/^[ \t]*장소:[ \t]*([^\r\n]+)/m)?.[1].trim() ?? "";
}
