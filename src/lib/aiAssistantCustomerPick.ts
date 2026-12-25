/**
 * 고객 찾기(이름이 같거나 기억나지 않을 때). 현장에서는 고객을 "전세 2억 투룸 손님"처럼 거래종류·금액·찾는 유형으로 기억하므로
 * 이름(또는 명칭)과 이 조건들로 찾고, 여럿이면 조건을 붙인 버튼으로 고르게 한다. 번호 끝 네 자리는 마지막 수단.
 * 내 등록 고객(계약완료 제외)만 찾는다.
 */
import { parseMoneyInput } from "@/lib/aiAssistantFields";
import { parseDealTypeInput, parseRoomTypeInput } from "@/lib/aiAssistantRegister";
import type { Customer } from "@/lib/types";

const digitsOf = (v: string | undefined) => (v ?? "").replace(/\D/g, "");

/** 고객 한 명을 사람이 알아보는 말로("김철수 · 전세 2억~3억 · 투룸"). 버튼 글자로도 쓰며 다시 읽어도 같은 고객이 나온다 */
export function describeCustomer(c: Customer): string {
  const money = (c.budget ?? "").replace(/^(?:보증금|매매가)\s*/, "").replace(/\s*·\s*/g, " / ").trim();
  return [c.name, [c.dealType, money].filter(Boolean).join(" "), c.roomType].map((v) => (v ?? "").trim()).filter(Boolean).join(" · ");
}

type Conditions = { deal?: string; room?: string; amounts: number[]; last4?: string; rest: string };

/** 말에서 거래종류·유형·금액·번호 끝 네 자리를 뽑고 나머지(이름·명칭 후보)를 돌려준다 */
export function conditionsOf(text: string): Conditions {
  let t = text.replace(/(\d),(?=\d{3})/g, "$1").replace(/[·,()]/g, " ").replace(/\s+/g, " ").trim();
  // 번호 끝 네 자리: 거래종류·유형 말이 없을 때 이름 뒤의 네 자리 숫자만("월세 1000"의 1000은 금액)
  const plain = !/월세|전세|매매|반전세|아파트|원룸|투룸|쓰리룸|3룸|오피스텔|상가|사무실|오피스|토지|땅|건물|빌딩/.test(t);
  const last4 = plain ? t.match(/(?:^|\s)(\d{4})\s*$/)?.[1] : undefined;
  if (last4) t = t.replace(/(?:^|\s)\d{4}\s*$/, "");
  const amounts: number[] = [];
  t = t.replace(/\d+(?:\.\d+)?\s*억(?:\s*\d+\s*천)?(?:\s*\d\s*백)?(?:\s*\d*\s*만)?|\d+\s*천(?:\s*\d\s*백)?\s*만?|\d\s*백\s*만?|\d+\s*만\s*원?/g, (m) => {
    const v = parseMoneyInput(m.replace(/\s+/g, ""));
    if (v !== null) amounts.push(v);
    return " ";
  });
  // 단위 없는 숫자는 만원으로("월세 50", "보증금 1000")
  t = t.replace(/(?:^|\s)(\d{2,5})(?=\s|$)/g, (m, n: string) => {
    amounts.push(Number(n));
    return " ";
  });
  const deal = parseDealTypeInput(t) ?? undefined;
  const room = parseRoomTypeInput(t) ?? undefined;
  let rest = t.replace(/월세|전세|매매|반전세/g, " ").replace(/아파트|원룸|투룸|쓰리룸|3룸\+?|오피스텔|상가|사무실|오피스|토지|땅|건물|빌딩/g, " ").replace(/\s*(?:고객님|고객|손님|님)\s*/g, " ").replace(/\s*(?:으로|로|에게|이에요|예요|입니다)\s*$/g, "").replace(/[~\-/]/g, " ").replace(/\s+/g, " ").trim();
  if (/^[가-힣]?$/.test(rest)) rest = "";
  return { deal, room, amounts, last4, rest };
}

export const hasCondition = (c: Conditions) => !!(c.deal || c.room || c.amounts.length || c.last4);

function inRange(v: number, a: number | undefined, b: number | undefined): boolean {
  const lo = a ?? 0;
  const hi = b && b > 0 ? b : lo;
  return v >= Math.min(lo, hi) && v <= Math.max(lo, hi);
}

/**
 * 말에 맞는 내 고객들. 이름(명칭)이 들어 있으면 그 이름의 고객 중에서, 이름이 없으면 조건만으로 찾는다.
 * 조건은 모두 맞아야 한다(거래종류·유형·금액이 고객의 희망 범위 안). 이름도 조건도 못 읽으면 빈 목록.
 */
export function findCustomersByText(text: string, customers: readonly Customer[], myId: string | null | undefined): Customer[] {
  if (!myId) return [];
  const mine = customers.filter((c) => !c.contractCompleted && (c.ownerUserId || c.createdBy) === myId);
  const cond = conditionsOf(text);
  const restN = cond.rest.replace(/\s+/g, "");
  const textN = text.replace(/[\s·,()]+/g, "");
  let pool = mine;
  // 이름(명칭)에 거래·유형 말이 들어 있는 고객("성내 투룸 손님")은 말 전체가 이름에 들어 있으면 그 고객이다
  const whole = textN.replace(/고객님|고객|손님|님/g, "");
  const wholeNamed = whole.length >= 2 ? mine.filter((c) => (c.name ?? "").replace(/\s+/g, "").includes(whole)) : [];
  if (wholeNamed.length) return wholeNamed;
  if (restN.length >= 2) {
    const named = mine.filter((c) => {
      const n = (c.name ?? "").replace(/\s+/g, "");
      return n.length >= 2 && (n === restN || textN.includes(n) || n.includes(restN));
    });
    if (named.length === 0 && !hasCondition(cond)) return [];
    // 이름이 맞는 고객이 있으면 그중에서만, 없으면(이름 자리에 조건 말만 있었던 경우) 조건으로만 찾는다
    if (named.length > 0) pool = named;
    else if (!hasCondition(cond)) return [];
  } else if (!hasCondition(cond)) return [];
  return pool.filter((c) => {
    if (cond.deal && c.dealType !== cond.deal) return false;
    if (cond.room && c.roomType !== cond.room) return false;
    if (cond.last4 && !digitsOf(c.phone).endsWith(cond.last4)) return false;
    return cond.amounts.every((v) => inRange(v, c.deposit, c.depositTo) || (c.monthlyRent ? inRange(v, c.monthlyRent, c.monthlyRentTo) : false));
  });
}

/** 같은 이름·조건이 둘 이상일 때 안내: 조건을 붙인 버튼 글자들(최대 5명)과 문장 */
export function pickPrompt(hits: readonly Customer[], word: string): { text: string; choices: string[]; indistinct: boolean } {
  const labels = hits.slice(0, 5).map(describeCustomer);
  const indistinct = new Set(labels).size < labels.length;
  return {
    indistinct,
    choices: indistinct ? hits.slice(0, 5).map((c) => `${c.name} ${digitsOf(c.phone).slice(-4)}`) : labels,
    text: indistinct
      ? `${word}에 맞는 고객이 ${hits.length}명이고 조건이 같아 구분이 안 돼요. 전화번호 끝 네 자리도 말씀해 주세요. 예) ${(hits[0]?.name ?? "김철수")} ${digitsOf(hits[0]?.phone).slice(-4)} (${hits.map((c) => digitsOf(c.phone).slice(-4)).join(", ")})`
      : `${word}에 맞는 고객이 ${hits.length}명이에요. 어느 분인가요? 아래에서 골라 주세요.${hits.length > 5 ? " 더 있으면 조건(거래종류·금액·유형)을 더 말씀해 주세요." : ""}`,
  };
}
