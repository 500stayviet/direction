/**
 * 비서의 고객·매물 계약완료(와 복구 안내). 일정 완료와는 별개로, 고객 카드·매물 카드의 "계약완료" 표시를 다룬다.
 * - 규칙으로만 읽는다(AI 0회). 이름·주소로 찾고, 같은 말에 여럿이면 번호로 고르게 한다.
 * - 본인 것만 바꾼다(카드의 밀기 권한 listShareRights 와 같은 규칙). 팀원·공유받은 것은 목록 화면 안내만 한다.
 * - 저장은 화면에서 확인을 받은 뒤 completeCustomerContract / completeListedPropertyContract 로 한다.
 * - 복구는 카드의 "복구/수정"과 같이 상세 화면(?restore=1)에서 내용을 확인하고 저장해야 해서 그 화면으로 안내한다.
 */
import { matchesCustomerWord } from "./aiAssistantSearch";
import { listShareRights } from "./networkShare";
import { propertyAddressView } from "./propertyRoomNo";
import { matchesPropertyListQuery } from "./propertyListView";
import type { Customer, ListedProperty, PropertyWithUnit } from "./types";

export type ContractTarget = "customer" | "property" | "both";

export type ContractEntry = {
  kind: "customer" | "property";
  id: string;
  /** 말할 이름: "김철수 고객", "성내동 123-4 매물" */
  label: string;
  /** 복구할 때 열 상세 화면 */
  restoreHref: string;
  customer?: Customer;
  property?: ListedProperty;
};

/** 찾을 말에서 뺄 말: 계약완료·복구·처리 말과 대상 이름표(여러 글자만 지운다. 이름 속 글자는 건드리지 않는다) */
const DROP = /계약\s*완료|계약\s*종료|완료|종료|복구|되돌려|되돌리|처리|해줘요?|해주세요|만들어줘|바꿔줘|바꿔|변경|취소|고객님|고객|손님|매물/g;
/** 이 말 하나만 남은 조각은 버린다(조사·부탁 말) */
const FILLER = new Set(["을", "를", "은", "는", "이", "가", "도", "좀", "으로", "로", "해", "줘", "요", "해요", "의", "에서", "에"]);
/** 단어 끝에 붙은 조사. 조사를 뗀 말도 함께 시도한다 */
const TAIL = /(?:을|를|은|는|이|가|도|으로|로|의)$/;

/** 단어(조사를 뗀 것까지)가 하나라도 맞는지 */
const wordOk = (w: string, match: (word: string) => boolean): boolean => {
  if (match(w)) return true;
  const bare = w.replace(TAIL, "");
  return bare.length >= 1 && bare !== w && match(bare);
};

/** "김철수 고객 계약완료 처리해줘" → 대상 종류와 찾을 말 */
export function parseContractRequest(raw: string): { target: ContractTarget; words: string[] } {
  const hasCustomer = /고객|손님/.test(raw);
  const hasProperty = /매물/.test(raw);
  const target: ContractTarget = hasCustomer && !hasProperty ? "customer" : hasProperty && !hasCustomer ? "property" : "both";
  const words = raw
    .replace(/[.,!?~]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(DROP, "").trim())
    .filter((w) => w.length >= 1 && !FILLER.has(w));
  return { target, words: [...new Set(words)] };
}

function customerEntry(c: Customer): ContractEntry {
  return { kind: "customer", id: c.id, label: `${c.name.trim() || "이름 없음"} 고객`, restoreHref: `/customers/${c.id}?restore=1`, customer: c };
}

function propertyEntry(p: ListedProperty): ContractEntry {
  const view = propertyAddressView(p as PropertyWithUnit);
  const title = view.base || view.display || "주소 미입력";
  return { kind: "property", id: p.id, label: `${title} 매물`, restoreHref: `/properties/${p.id}?restore=1`, property: p };
}

export type ContractCandidates = {
  /** 바꿀 수 있는 항목(본인 것, 계약완료 전이면 완료 가능·완료 후면 복구 가능) */
  entries: ContractEntry[];
  /** 말에 맞지만 팀원·공유받은 것이거나 이미 처리된 것이라 바꿀 수 없는 항목이 있었는지 */
  blocked: boolean;
  /** 이미 계약완료인 항목만 맞았는지(계약완료 요청일 때) */
  alreadyDone: boolean;
};

/** 말한 단어가 모두 들어 있는 고객·매물 가운데 바꿀 수 있는 것을 찾는다 */
export function findContractTargets(o: {
  customers: readonly Customer[];
  properties: readonly ListedProperty[];
  target: ContractTarget;
  words: readonly string[];
  myId: string | null;
  restore: boolean;
}): ContractCandidates {
  const myId = o.myId ?? undefined;
  const customers = o.target === "property" ? [] : o.customers.filter((c) => o.words.every((w) => wordOk(w, (x) => matchesCustomerWord(c, x))));
  const properties = o.target === "customer" ? [] : o.properties.filter((p) => o.words.every((w) => wordOk(w, (x) => matchesPropertyListQuery(p, x))));
  const rights = (item: Customer | ListedProperty) => listShareRights({ ownerId: item.createdBy, myUserId: myId, item });
  const can = (item: Customer | ListedProperty) => (o.restore ? rights(item).canRestore : rights(item).canComplete);
  const entries = [...customers.filter(can).map(customerEntry), ...properties.filter(can).map(propertyEntry)];
  const all = [...customers, ...properties];
  const done = (item: Customer | ListedProperty) => item.contractCompleted === true;
  const alreadyDone = !o.restore && entries.length === 0 && all.some((i) => done(i) && rights(i).canRestore);
  return { entries, blocked: entries.length === 0 && all.length > 0, alreadyDone };
}

/** 여러 후보 중 고르는 버튼 글: "1번 김철수 고객" */
export const contractLabels = (entries: readonly ContractEntry[]): string[] => entries.map((e, i) => `${i + 1}번 ${e.label}`);
