import { SEOUL_DONG_BY_GU, SEOUL_GU_LIST, isKnownSeoulDong } from "@/lib/seoulRegions";

/**
 * 음성으로 받아쓴 구·동 이름이 틀렸을 때(예: "성래동")의 보정. 서울 25개 구와 동 이름 표 안에서만 후보를 찾고,
 * **조용히 바꿔 넣지 않는다.** 후보를 되읽어 사용자가 맞다고 해야 한다.
 */
function distance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m]![n]!;
}

/** 말한 구 이름과 비슷한 서울 구(글자 하나 차이까지) */
export function suggestGu(word: string): string[] {
  if (SEOUL_GU_LIST.includes(word as never)) return [word];
  return SEOUL_GU_LIST.filter((g) => distance(word, g) <= 1);
}

/** 말한 동 이름과 비슷한 동(글자 하나 차이까지). 구를 알면 그 구에 속한 동만 본다. 차이가 작은 순서로 최대 3개 */
export function suggestDong(word: string, gu?: string): string[] {
  const pool = gu && SEOUL_DONG_BY_GU[gu as keyof typeof SEOUL_DONG_BY_GU] ? [...SEOUL_DONG_BY_GU[gu as keyof typeof SEOUL_DONG_BY_GU]!] : [...new Set(Object.values(SEOUL_DONG_BY_GU).flat())];
  return pool
    .map((d) => ({ d, k: distance(word, d) }))
    .filter((x) => x.k >= 1 && x.k <= 1)
    .sort((a, b) => a.k - b.k)
    .map((x) => x.d)
    .slice(0, 3);
}

/** 후보를 눌렀을 때 보낼 말(주소 부분만 고친 짧은 말). 예) "성래동 123-4" → ["성내동 123-4", "성산동 123-4"] */
export type PlaceHint = { wrong: string; kind: "구" | "동"; candidates: string[]; message: string; fixes: string[] };

const ADDRESS_PART = /(?:[가-힣]+구\s*)?[가-힣]{2,4}동(?:\s*(?:산\s*)?\d+(?:-\d+)?)?/;
/** 문장에서 주소 부분만 떼어 `from`을 `to`로 바꾼다(주소 부분을 못 찾으면 바꾼 말만) */
function fixed(text: string, from: string, to: string): string {
  const part = text.match(ADDRESS_PART)?.[0];
  const base = part && part.includes(from) ? part : from;
  return base.replace(from, to).replace(/\s+/g, " ").trim();
}

/**
 * 문장 속에 서울에 없는 구·동 이름이 있고 비슷한 이름이 있으면 되묻는 말을 만든다. 없으면 null.
 * 구가 말에 있으면 동 후보는 그 구 안에서만 찾는다.
 */
export function placeHint(text: string, o: { jibun?: boolean } = {}): PlaceHint | null {
  const eg = (gu: string | undefined, dong: string) => (o.jibun === false ? `${gu ? `${gu} ` : ""}${dong}` : `${gu ? `${gu} ` : ""}${dong} 123-4`);
  const guWord = [...text.matchAll(/(?<![가-힣])([가-힣]{2,4}구)(?![가-힣])/g)].map((m) => m[1]!);
  const knownGu = guWord.find((g) => SEOUL_GU_LIST.includes(g as never));
  for (const g of guWord) {
    if (SEOUL_GU_LIST.includes(g as never)) continue;
    // 말에 있는 동이 속한 구로 좁힌다("강둥구 성내동" → 강동구)
    const dongInText = text.match(/(?<![가-힣\d])([가-힣]{2,4}동)(?![가-힣])/)?.[1];
    const all = suggestGu(g);
    const inGu = dongInText ? all.filter((x) => (SEOUL_DONG_BY_GU[x as keyof typeof SEOUL_DONG_BY_GU] ?? []).includes(dongInText)) : [];
    const c = inGu.length ? inGu : all;
    if (c.length) return { wrong: g, kind: "구", candidates: c, fixes: c.map((x) => fixed(text, g, x)), message: `${g}라는 구는 서울에 없어요. ${c.join(" · ")} 중에 맞는 게 있나요? 있으면 구 이름부터 다시 말씀해 주세요.` };
  }
  for (const m of text.matchAll(/(?<![가-힣\d])([가-힣]{2,4}동)(?![가-힣])/g)) {
    const w = m[1]!;
    if (isKnownSeoulDong(w)) {
      // 말한 구에 속하지 않는 동("강남구 성내동")은 맞는 구를 되묻는다
      if (knownGu && !(SEOUL_DONG_BY_GU[knownGu as keyof typeof SEOUL_DONG_BY_GU] ?? []).includes(w)) {
        const gus = SEOUL_GU_LIST.filter((g) => (SEOUL_DONG_BY_GU[g as keyof typeof SEOUL_DONG_BY_GU] ?? []).includes(w));
        if (gus.length) return { wrong: w, kind: "동", candidates: gus.map((g) => `${g} ${w}`), fixes: gus.map((g) => fixed(text, knownGu, g)), message: `${knownGu}에는 ${w}이 없어요. ${gus.map((g) => `${g} ${w}`).join(" · ")} 중에 맞나요? 맞으면 구부터 다시 말씀해 주세요.` };
      }
      continue;
    }
    const c = suggestDong(w, knownGu);
    if (c.length) {
      const where = knownGu ? `${knownGu}에 ` : "";
      return { wrong: w, kind: "동", candidates: c, fixes: c.map((x) => fixed(text, w, x)), message: `${w}이라는 동은 ${where}없어요. ${c.join(" · ")} 중에 맞는 동이 있나요? 있으면 ${eg(knownGu, c[0]!)}처럼 다시 말씀해 주세요.` };
    }
  }
  return null;
}
