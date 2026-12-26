import { buildAgentShareFooterLines, stripAgentShareFooter } from "@/lib/shareAgentFooter";
import { parsePropertyOptionsText } from "@/lib/propertyOptions";
import type { User } from "@/lib/types";

type Agent = Pick<User, "shopName" | "name" | "phone"> | null | undefined;

/** 메시지로 입력 — 고객등록 양식(~550자) + 여유 */
export const MESSAGE_INTAKE_MAX_LENGTH = 600;

export const CUSTOMER_BLANK_FORM_TITLE = "고객등록 양식";
export const PROPERTY_BLANK_FORM_TITLE = "매물등록 양식";

/** 항목명 다음 줄에 `:` */
function blankField(label: string): string {
  return `${label}\n:\n`;
}

function buildBlankForm(
  title: string,
  labels: readonly string[],
  agent: Agent
): string {
  const body = labels.map(blankField).join("\n");
  const footer = buildAgentShareFooterLines(agent).join("\n");
  return `${title}\n\n${body}\n${footer}`.trim();
}

const CUSTOMER_BLANK_LABELS = [
  "고객명 (예: 홍길동)",
  "고객 전화번호 (예: 010-1234-5678)",
  "거래종류 (예: 매매, 전세, 월세)",
  "매물 유형 (예: 아파트, 원룸, 투룸, 3룸+)",
  "방 수 (예: 2개)",
  "화장실 수 (예: 1개)",
  "평형 (예: 10평)",
  "거래가액 (예: 보증금 1000 / 월세 50, 또는 매매 5억)",
  "선호지역 (예: 강동구 성내동, 암사동 등)",
  "입주희망일 (예: 3월 1일 ~ 4월 15일)",
  "대출 (예: 필요 / 무관)",
  "전세보증보험 (예: 필요 / 무관)",
  "주차 (예: 필요 / 무관 · 월세·전세만)",
  "엘리베이터 (예: 필요 / 무관)",
  "추가내용 (예: 희망층)",
] as const;

/**
 * 신규 매물등록 양식 순서: 연락처 → 거래종류 → 유형·방·화장실·평형 → 금액 → 주소 → 날짜 → 조건·옵션 → 추가내용.
 * 이전 순서·`임대희망일` 라벨의 양식도 라벨 이름으로 읽으므로 계속 인식한다.
 */
const PROPERTY_BLANK_LABELS = [
  "임차인 전화번호 (예: 010-1234-5678)",
  "임대인 전화번호 (예: 010-9876-5432)",
  "거래종류 (예: 매매, 전세, 월세)",
  "매물 유형 (예: 원룸, 오피스텔)",
  "방 수 (예: 2개)",
  "화장실 수 (예: 1개)",
  "평형 (예: 10평)",
  "거래가액 (예: 보증금 10000 / 월세 50, 또는 매매 1억)",
  "매물 주소 (예: 강동구 성내동)",
  "지번 (예: 111-1)",
  "나머지 주소 (예: 힐스테이트 101동 102호)",
  "입주 가능일 (예: 8월 21일 ~ 10월 22일)",
  "대출 (예: 유 / 무)",
  "전세보증보험 (예: 유 / 무)",
  "주차 (예: 유 / 무)",
  "엘리베이터 (예: 유 / 무)",
  "옵션 (예: 에어컨)",
  "추가내용 (예: 남향 저층)",
] as const;

export function buildCustomerBlankFormText(agent: Agent): string {
  return buildBlankForm(CUSTOMER_BLANK_FORM_TITLE, CUSTOMER_BLANK_LABELS, agent);
}

/** 고객등록 양식 미리보기용 항목. 복사되는 글은 buildCustomerBlankFormText 그대로다. */
export function customerBlankFormItems(agent: Agent) {
  return blankFormItems(CUSTOMER_BLANK_LABELS, agent);
}

/** 매물등록 양식 미리보기용 항목. 복사되는 글은 buildPropertyBlankFormText 그대로다. */
export function propertyBlankFormItems(agent: Agent) {
  return blankFormItems(PROPERTY_BLANK_LABELS, agent);
}

function blankFormItems(labels: readonly string[], agent: Agent) {
  return {
    fields: labels.map((text) => {
      const at = text.indexOf(" (");
      return { label: text.slice(0, at), example: text.slice(at + 1) };
    }),
    footer: buildAgentShareFooterLines(agent),
  };
}

export function buildPropertyBlankFormText(agent: Agent): string {
  return buildBlankForm(PROPERTY_BLANK_FORM_TITLE, PROPERTY_BLANK_LABELS, agent);
}

export function isCustomerBlankFormText(raw: string): boolean {
  if (/^\s*(?:고객등록|객등록)\s*양식/m.test(raw)) return true;
  const labelHits = [
    /고객명/,
    /고객\s*전화번호|전화번호/,
    /거래종류/,
    /매물\s*유형/,
    /거래가액/,
    /선호지역/,
    /입주희망일/,
    /추가\s*(?:희망사항|내용)/,
  ].filter((re) => re.test(raw)).length;
  return labelHits >= 5;
}

export function isPropertyBlankFormText(raw: string): boolean {
  if (/^\s*매물등록\s*양식/m.test(raw)) return true;
  const labelHits = [
    /임차인\s*(?:전화\s*)?번호/,
    /임대인\s*(?:전화\s*)?번호/,
    /매물\s*주소/,
    /나머지\s*주소/,
    /지번/,
    /임대희망일|입주\s*가능일/,
    /옵션/,
  ].filter((re) => re.test(raw)).length;
  return labelHits >= 4;
}

function stripExampleHint(label: string): string {
  return label
    .replace(/\s*\(예\s*[:：][^)]*\)\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cutAgentFooter(text: string): string {
  return stripAgentShareFooter(text);
}

type BlankFieldKey =
  | "name"
  | "phone"
  | "tenantPhone"
  | "landlordPhone"
  | "roomType"
  | "roomCount"
  | "bathroomCount"
  | "usableArea"
  | "dealType"
  | "money"
  | "location"
  | "jibun"
  | "restAddress"
  | "dates"
  | "options"
  | "loan"
  | "insurance"
  | "parking"
  | "elevator"
  | "notes";

function mapBlankLabel(label: string): BlankFieldKey | null {
  const key = stripExampleHint(label).replace(/\s+/g, "");
  if (/^(고객명|이름|성함|명칭)$/.test(key)) return "name";
  if (/^(임차인번호|임차인전화번호|세입자번호)$/.test(key)) return "tenantPhone";
  if (/^(임대인번호|임대인전화번호|주인번호)$/.test(key)) return "landlordPhone";
  if (/^(고객전화번호|전화번호|연락처|휴대폰)$/.test(key)) return "phone";
  if (/^(매물유형|유형)$/.test(key)) return "roomType";
  if (/^(방수|방)$/.test(key)) return "roomCount";
  if (/^(화장실수|화장실|화)$/.test(key)) return "bathroomCount";
  if (/^평형$/.test(key)) return "usableArea";
  if (/^(거래종류|거래유형|매매전세월세)$/.test(key)) return "dealType";
  if (/^(거래가액|보증금|월세|매매가|금액)$/.test(key)) return "money";
  if (/^(매물주소|선호지역|선호위치|지역)$/.test(key)) return "location";
  if (/^지번$/.test(key)) return "jibun";
  if (/^나머지주소$/.test(key)) return "restAddress";
  if (/^(임대희망일|입주희망일|입주가능일|입주|희망일)$/.test(key)) return "dates";
  if (/^옵션$/.test(key)) return "options";
  if (/^대출$/.test(key)) return "loan";
  if (/^(전세보증보험|보증보험|보증)$/.test(key)) return "insurance";
  if (/^주차$/.test(key)) return "parking";
  if (/^(엘리베이터|엘)$/.test(key)) return "elevator";
  if (/^(추가내용|추가희망사항|희망사항|메모|내용|비고)$/.test(key)) return "notes";
  return null;
}

function isBlankFormLabelLine(raw: string): boolean {
  const line = stripExampleHint(raw.trim());
  if (!line || /^[:：]/.test(line)) return false;
  const sameLine = line.match(/^(.+?)\s*[:：]\s*/);
  if (sameLine) return mapBlankLabel(sameLine[1]) != null;
  return mapBlankLabel(line) != null;
}

function collectContinuation(
  lines: string[],
  start: number
): { extra: string; nextIndex: number } {
  const parts: string[] = [];
  let j = start;
  while (j < lines.length) {
    const raw = lines[j]?.trim() ?? "";
    if (!raw) {
      j += 1;
      continue;
    }
    if (isBlankFormLabelLine(raw) || /^[:：]/.test(raw)) break;
    parts.push(raw);
    j += 1;
  }
  return { extra: parts.join(" ").trim(), nextIndex: j };
}

function joinFieldValue(first: string, extra: string): string {
  return [first.trim(), extra].filter(Boolean).join(" ").trim();
}

function extractBlankFields(body: string): Partial<Record<BlankFieldKey, string>> {
  const fields: Partial<Record<BlankFieldKey, string>> = {};
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]?.trim() ?? "";
    if (!rawLine || /^(?:고객등록|객등록|매물등록)\s*양식/.test(rawLine)) {
      continue;
    }

    const line = stripExampleHint(rawLine);
    if (!line) continue;

    const sameLine = line.match(/^(.+?)\s*[:：]\s*(.+)$/);
    if (sameLine) {
      const mapped = mapBlankLabel(sameLine[1]);
      const { extra, nextIndex } = collectContinuation(lines, i + 1);
      const value = joinFieldValue(sameLine[2], extra);
      if (mapped && value) fields[mapped] = value;
      if (extra) i = nextIndex - 1;
      continue;
    }

    const next = lines[i + 1]?.trim() ?? "";
    if (/^[:：]/.test(next)) {
      const mapped = mapBlankLabel(line);
      const first = next.replace(/^[:：]\s*/, "").trim();
      const { extra, nextIndex } = collectContinuation(lines, i + 2);
      const value = joinFieldValue(first, extra);
      if (mapped && value) fields[mapped] = value;
      i = extra ? nextIndex - 1 : i + 1;
    }
  }
  return fields;
}

/**
 * 부정 표현(불필요·불가능·없음)을 먼저 판정한다. 긍정 정규식이 `필요`·`가능`을 먼저 보면 뒤집힌다.
 * `무관`은 고객만 무로 보고, 매물은 가능/불가 어느 쪽도 아니므로 빈 문자열(미선택)을 돌려준다.
 */
function yesNoToken(value: string, kind: "customer" | "property" = "customer"): string {
  const t = value.replace(/\s+/g, "");
  if (/^무관/.test(t)) return kind === "property" ? "" : "무";
  if (/^무|없|불가|불필요|^불$/.test(t)) return "무";
  if (/^유|있음|있|가능|필요|^필$/.test(t)) return "유";
  return value.trim();
}

function blankAreaPhrase(value: string): string {
  const v = value.trim();
  if (!v) return "";
  if (/평|㎡|m2|m²/i.test(v)) return v;
  if (/^\d+(?:\.\d+)?$/.test(v)) return `${v}평`;
  return v;
}

/** 거래종류를 이미 넣었으면 금액 앞의 같은 단어는 가격 라벨로 바꿈 */
function normalizeBlankMoney(dealType: string | undefined, money: string): string {
  const m = money.trim();
  const d = (dealType ?? "").trim();
  if (d === "전세" && /^전세(?!가|금|보증)/.test(m)) {
    return m.replace(/^전세/, "전세가");
  }
  if (d === "매매" && /^매매(?!가)/.test(m)) {
    return m.replace(/^매매/, "매매가");
  }
  if (/^월세\s*\d+(?:\.\d+)?\s*[\/／]\s*\d+/.test(m)) {
    return m.replace(/^월세\s*/, "");
  }
  return m;
}

/** 양식 → 기존 parseIntakeText가 잘 읽는 짧은 메시지 */
function rebuildCustomerIntakeMessage(
  fields: Partial<Record<BlankFieldKey, string>>
): string {
  const parts: string[] = [];
  if (fields.name) parts.push(fields.name);
  if (fields.phone) parts.push(fields.phone);
  if (fields.dealType) parts.push(fields.dealType.trim());
  if (fields.roomType) parts.push(fields.roomType);
  const isOneRoom = /원룸/.test((fields.roomType ?? "").replace(/\s+/g, ""));
  if (!isOneRoom && fields.roomCount) {
    const n = fields.roomCount.replace(/\s+/g, "");
    parts.push(/방/.test(n) ? fields.roomCount : `방 ${fields.roomCount}`);
  }
  if (!isOneRoom && fields.bathroomCount) {
    const n = fields.bathroomCount.replace(/\s+/g, "");
    parts.push(
      /화장|화/.test(n) ? fields.bathroomCount : `화장실 ${fields.bathroomCount}`
    );
  }
  if (fields.usableArea) {
    parts.push(blankAreaPhrase(fields.usableArea));
  }
  if (fields.money) {
    parts.push(normalizeBlankMoney(fields.dealType, fields.money));
  }
  if (fields.location) parts.push(fields.location);
  if (fields.dates) parts.push(fields.dates);
  if (fields.loan) parts.push(`대출 ${yesNoToken(fields.loan, "customer")}`);
  if (fields.insurance) {
    parts.push(`전세보증보험 ${yesNoToken(fields.insurance, "customer")}`);
  }
  if (fields.parking) parts.push(`주차 ${yesNoToken(fields.parking, "customer")}`);
  if (fields.elevator) {
    parts.push(`엘리베이터 ${yesNoToken(fields.elevator, "customer")}`);
  }
  if (fields.notes) parts.push(`메모: ${fields.notes}`);
  return parts.join("\n").trim();
}

function normalizeRestAddress(value: string): string {
  return value
    .replace(/([가-힣]+)(\d+\s*동)/g, "$1 $2")
    .replace(/(\d+\s*동)(\d+\s*호)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function rebuildPropertyIntakeMessage(
  fields: Partial<Record<BlankFieldKey, string>>
): string {
  const parts: string[] = [];
  if (fields.dealType) parts.push(fields.dealType.trim());
  if (fields.roomType) parts.push(fields.roomType);
  const isOneRoom = /원룸/.test((fields.roomType ?? "").replace(/\s+/g, ""));
  if (!isOneRoom && fields.roomCount) {
    const n = fields.roomCount.replace(/\s+/g, "");
    parts.push(/방/.test(n) ? fields.roomCount : `방 ${fields.roomCount}`);
  }
  if (!isOneRoom && fields.bathroomCount) {
    const n = fields.bathroomCount.replace(/\s+/g, "");
    parts.push(
      /화장|화/.test(n) ? fields.bathroomCount : `화장실 ${fields.bathroomCount}`
    );
  }
  if (fields.usableArea) {
    parts.push(blankAreaPhrase(fields.usableArea));
  }
  if (fields.money) {
    parts.push(normalizeBlankMoney(fields.dealType, fields.money));
  }
  const address = [
    fields.location,
    fields.jibun,
    fields.restAddress ? normalizeRestAddress(fields.restAddress) : "",
  ]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  if (address) parts.push(address);
  if (fields.dates) parts.push(fields.dates);
  if (fields.tenantPhone) parts.push(`세 ${fields.tenantPhone}`);
  if (fields.landlordPhone) parts.push(`임 ${fields.landlordPhone}`);
  // 옵션 칸의 값은 라벨이 빠진 채 들어오므로 `없음`의 대상이 사라지지 않게 `옵션` 라벨을 다시 붙인다
  if (fields.options) {
    // 옵션 이름이 들어 있으면 그대로(기존 인식·AI 잔여 제거 유지). `없음`처럼 이름이 없는 응답만
    // 대상(옵션)이 사라지지 않도록 라벨을 다시 붙인다.
    const named = parsePropertyOptionsText(fields.options);
    const bare = parsePropertyOptionsText(fields.options, { bareNone: true });
    parts.push(
      named.options.length === 0 && named.negated.length === 0 && bare.optionsNone && !/옵션/.test(fields.options)
        ? `옵션 ${fields.options}`
        : fields.options
    );
  }
  // 매물의 무관은 빈 토큰이 되어 줄 자체를 넣지 않는다(미선택)
  const pushFlag = (label: string, value: string | undefined) => {
    if (!value) return;
    const token = yesNoToken(value, "property");
    if (token) parts.push(`${label} ${token}`);
  };
  pushFlag("대출", fields.loan);
  pushFlag("전세보증보험", fields.insurance);
  pushFlag("주차", fields.parking);
  pushFlag("엘리베이터", fields.elevator);
  if (fields.notes) parts.push(`메모: ${fields.notes}`);
  return parts.join("\n").trim();
}

function finalizeBlankFormRebuild(
  raw: string,
  isForm: (text: string) => boolean,
  rebuild: (fields: Partial<Record<BlankFieldKey, string>>) => string
): string | null {
  if (!isForm(raw)) return null;
  const body = cutAgentFooter(raw);
  const fields = extractBlankFields(body);
  const rebuilt = rebuild(fields);
  if (rebuilt) return rebuilt;
  if (/\n\s*[:：]/.test(body) || /[:：]\s*$/m.test(body)) return "";
  return null;
}

/**
 * 고객등록 양식이면 예시·푸터를 빼고 채운 값만 남긴 메시지로 바꾼다.
 * 양식이 아니면 null (기존 raw 유지). 붙여넣은 빈 양식은 "" 로 예시 오인을 막는다.
 * 사진 OCR처럼 줄이 붙고 라벨이 빠지면 null 을 돌려 원문을 파싱한다.
 */
export function preprocessCustomerBlankForm(raw: string): string | null {
  return finalizeBlankFormRebuild(
    raw,
    isCustomerBlankFormText,
    rebuildCustomerIntakeMessage
  );
}

/**
 * 매물등록 양식이면 예시·푸터를 빼고 채운 값만 남긴 메시지로 바꾼다.
 * 양식이 아니면 null. 빈 양식은 "" 로 예시 오인을 막는다.
 */
export function preprocessPropertyBlankForm(raw: string): string | null {
  return finalizeBlankFormRebuild(
    raw,
    isPropertyBlankFormText,
    rebuildPropertyIntakeMessage
  );
}
