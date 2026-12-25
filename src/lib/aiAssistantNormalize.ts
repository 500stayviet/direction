import { SEOUL_DONG_BY_GU } from "@/lib/seoulRegions";

const DONGS = new Set(Object.values(SEOUL_DONG_BY_GU).flat());
// 동 이름을 줄여 말해도 뒤에 대상 말이 붙으면 그 동이다("성내 매물" → "성내동 매물")
const TARGET = "매물|손님|고객|원룸|투룸|쓰리룸|아파트|상가|토지|빌라|오피스텔|전세|월세|매매|물건";

/** 줄여 말한 동 이름에 "동"을 붙인다. 서울 동 이름 표에 있는 말만 바꾼다("월세 매물"처럼 동이 아닌 말은 그대로) */
export function expandDongStem(raw: string): string {
  return raw.replace(new RegExp(`(?<![가-힣])([가-힣]{2,4})(?=\\s*(?:${TARGET}))`, "g"), (m, stem: string) => (DONGS.has(`${stem}동`) ? `${stem}동` : m));
}

const NATIVE_ONES: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
const NATIVE_TENS: Record<string, number> = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50 };
const SINO: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };

function sino(s: string): number | null {
  const m = s.match(/^([일이삼사오육칠팔구]?)(십)?([일이삼사오육칠팔구]?)$/);
  if (!m || !s) return null;
  if (m[2]) return (m[1] ? SINO[m[1]]! : 1) * 10 + (m[3] ? SINO[m[3]]! : 0);
  return m[1] && !m[3] ? SINO[m[1]]! : null;
}
function native(s: string): number | null {
  const tens = Object.keys(NATIVE_TENS).find((k) => s.startsWith(k));
  const rest = tens ? s.slice(tens.length) : s;
  const base = tens ? NATIVE_TENS[tens]! : 0;
  if (!rest) return tens ? base : null;
  const one = NATIVE_ONES[rest];
  return one ? base + one : null;
}

/** 한글로 말한 평수("팔평", "열두 평", "이십오평")를 숫자 평으로 바꾼다("8평"). 숫자로 말한 평수는 그대로 둔다 */
export function koreanAreaDigits(raw: string): string {
  return raw.replace(/(?<![가-힣\d])([가-힣]{1,5})\s*평(?![가-힣])/g, (m, w: string) => {
    const v = sino(w) ?? native(w);
    return v ? `${v}평` : m;
  });
}
