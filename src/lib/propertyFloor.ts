/**
 * 호실에서 층을 계산한다(저장하지 않는 값, 화면에 보이거나 입력하는 칸이 아니다).
 * - 3자리 호실은 맨 앞 숫자가 층(502호 → 5층), 4자리는 앞 두 자리(1204호 → 12층).
 * - 지하(B101·지하 101호)는 지하 n층(음수).
 * - 1~2자리·숫자가 아닌 호실은 층을 알 수 없으므로 null(추측하지 않는다).
 * 호실을 고치면 층도 자동으로 따라간다. 비서의 매물 찾기·고르기 버튼에서만 쓴다.
 */
import type { PropertyUnitAddress } from "@/lib/types";

export type PropertyFloor = { basement: boolean; n: number };

type UnitSource = { roomType?: string | null; roomNo?: string; unitAddress?: PropertyUnitAddress };

/** 호실 글자("502", "B101", "지하 101")를 층으로 */
export function floorFromHo(ho: string, basement = false): PropertyFloor | null {
  let text = (ho ?? "").replace(/\s+/g, "").replace(/호+$/, "");
  let under = basement;
  const hint = text.match(/^(?:지하|B)(\d.*)$/i);
  if (hint) {
    under = true;
    text = hint[1] ?? "";
  }
  if (!/^\d+$/.test(text)) return null;
  if (text.length === 3) return { basement: under, n: Number(text[0]) };
  if (text.length === 4) return { basement: under, n: Number(text.slice(0, 2)) };
  return null;
}

/** 매물의 층(호실이 없거나 토지·건물 전체면 null) */
export function floorOfProperty(p: UnitSource): PropertyFloor | null {
  if (p.roomType === "토지" || p.roomType === "건물") return null;
  const u = p.unitAddress;
  if (u?.ho) return floorFromHo(u.ho, u.floorKind === "basement");
  const room = (p.roomNo ?? "").trim();
  if (!room) return null;
  const ho = room.replace(/^.*?동\s*/, "");
  return floorFromHo(ho);
}

export function floorLabel(f: PropertyFloor | null): string {
  return f ? `${f.basement ? "지하 " : ""}${f.n}층` : "";
}

/** 말에서 층 조건을 읽는다: "5층", "12층", "지하 1층". "지하"만 말하면 n=0(지하 어느 층이든). 없으면 null */
export function parseFloorWord(text: string): PropertyFloor | null {
  const t = text.replace(/\s+/g, "");
  const m = t.match(/(지하)?(\d{1,2})층/);
  if (m) return { basement: !!m[1], n: Number(m[2]) };
  if (/지하/.test(t)) return { basement: true, n: 0 };
  return null;
}

export const sameFloor = (a: PropertyFloor | null, b: PropertyFloor | null) => !!a && !!b && a.basement === b.basement && a.n === b.n;
