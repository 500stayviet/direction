import type { DealType } from "@/lib/types";

/** 말로 한 거래 종류·금액을 규칙으로 읽는다(AI 0회). 금액은 입력칸과 같은 만원 단위 */

const HAN_DIGIT: Record<string, string> = { 일: "1", 이: "2", 삼: "3", 사: "4", 오: "5", 육: "6", 칠: "7", 팔: "8", 구: "9" };
const MONEY_WORD = /^(?:(?:[0-9][0-9,.]*|[일이삼사오육칠팔구십]+)?[천백십만억][0-9일이삼사오육칠팔구십천백십만억,.]*|[0-9][0-9,]*)$/;

function groupToMan(text: string): number {
  let total = 0;
  const re = /(\d+(?:\.\d+)?)?(천|백|십)?/g;
  for (const m of text.matchAll(re)) {
    if (!m[1] && !m[2]) continue;
    const mult = m[2] === "천" ? 1000 : m[2] === "백" ? 100 : m[2] === "십" ? 10 : 1;
    total += (m[1] ? Number(m[1]) : 1) * mult;
  }
  return total;
}

/** "5천만", "1억 2천", "팔십오만", "1,000", "85" → 만원 숫자. 읽을 수 없으면 undefined */
export function parseManwon(raw: string): number | undefined {
  let s = raw.replace(/[,\s원]/g, "").replace(/[일이삼사오육칠팔구]/g, (c) => HAN_DIGIT[c]);
  if (!s || !/[0-9천백십만억]/.test(s)) return undefined;
  let total = 0;
  const eok = s.indexOf("억");
  if (eok >= 0) {
    const head = s.slice(0, eok);
    total += (head ? (/^[\d.]+$/.test(head) ? Number(head) : groupToMan(head)) : 1) * 10000;
    s = s.slice(eok + 1);
  }
  const man = s.indexOf("만");
  if (man >= 0) {
    const head = s.slice(0, man);
    total += head ? groupToMan(head) : s.length > 1 || eok < 0 ? 1 : 0;
  } else if (s) {
    total += groupToMan(s);
  }
  return Number.isFinite(total) && total >= 0 ? Math.round(total) : undefined;
}

export type SpokenDeal = { dealType?: DealType; deposit?: number; monthlyRent?: number; rest: string };

const DEAL_WORD = /(매매|전세|월세)/;
const LABEL_WORD = /^(?:보증금|보증|월세|월|매매가|전세금|가격|금액)(?:은|는|이|가)?$/;
const strip = (w: string) => w.replace(/(?:에|이고|이며|으로|로)$/, "").replace(/원$/, "");

/**
 * 문장에서 거래 종류와 금액을 뽑고, 그 부분을 뺀 나머지 글을 돌려준다.
 * known: 이미 정해진 거래 종류, have: 이미 받은 금액(월세에서 한쪽만 받았을 때 나머지를 채우려고 쓴다)
 */
export function parseSpokenDeal(
  text: string,
  known?: DealType,
  have: { deposit?: number; monthlyRent?: number } = {}
): SpokenDeal {
  const found = DEAL_WORD.exec(text);
  const dealType = (found?.[1] as DealType | undefined) ?? known;
  if (!dealType) return { rest: text.trim() };
  const words = text.replace(/[/·,]/g, " ").split(/\s+/).filter(Boolean);
  const firstDeal = words.findIndex((w) => DEAL_WORD.test(w));
  const money: { value: number; label: "deposit" | "rent" | "" }[] = [];
  const moneyIdx = new Set<number>();
  for (let i = 0; i < words.length; i++) {
    if (!MONEY_WORD.test(strip(words[i]))) continue;
    const start = i;
    let token = strip(words[i]);
    while (/[억만]$/.test(strip(token)) && i + 1 < words.length && MONEY_WORD.test(strip(words[i + 1]))) {
      token += strip(words[++i]);
    }
    for (let k = start; k <= i; k++) moneyIdx.add(k);
    const value = parseManwon(token);
    if (value === undefined) continue;
    const prevIdx = start - 1;
    const prev = words[prevIdx] ?? "";
    // 거래 종류를 말한 첫 "월세"는 이름표가 아니라 종류 표시일 수 있어 위치로 판단한다
    const label = /^보증/.test(prev) ? "deposit" : /^월세|^월$/.test(prev) && prevIdx !== firstDeal ? "rent" : "";
    money.push({ value, label });
  }
  const out: SpokenDeal = { dealType, rest: "" };
  if (dealType === "월세") {
    let deposit = money.find((m) => m.label === "deposit");
    let rent = money.find((m) => m.label === "rent");
    const free = money.filter((m) => m.label === "");
    if (!deposit && have.deposit === undefined && free.length) deposit = free.shift();
    if (!rent && have.monthlyRent === undefined && free.length) rent = free.shift();
    if (!deposit && have.deposit !== undefined && !rent && free.length) rent = free.shift();
    if (deposit) out.deposit = deposit.value;
    if (rent) out.monthlyRent = rent.value;
  } else if (money[0]) {
    out.deposit = money[0].value;
  }
  out.rest = words
    .filter((w, i) => !DEAL_WORD.test(w) && !LABEL_WORD.test(w) && !moneyIdx.has(i))
    .join(" ")
    .replace(/(?:으로|로|이고|이에요|예요|입니다)$/, "")
    .trim();
  return out;
}
