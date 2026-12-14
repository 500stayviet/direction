/**
 * 홈 소식 예약 수집 (서버 전용).
 * 국토교통부 보도자료 RSS는 제목·원문 링크·발행일만 저장하고,
 * 법제처 시행일 법령은 중개사 관련만 바로 공개하고 나머지는 검토 전까지 비공개로 저장한다.
 */
import { createHash } from "node:crypto";
import {
  HOME_UPDATES,
  REVIEWED_LAW_IDS,
  formatUpdateDate,
  lawSince,
  isBlockedSource,
  isSimilarTitle,
  isValidDate,
  kstDate,
  NEWS_PER_DAY_LIMIT,
  newsRelevance,
  normalizeSourceUrl,
  oldestNewsDate,
  shiftDate,
  type LegalTopic,
  type LegalUpdate,
  type NewsUpdate,
  type UpdateCategory,
} from "./homeUpdates";
import { isExcludedLaw, isOwnAmendment, selectLawChanges } from "./lawSelection";

export { lawSince };

/** 자동 수집 허용 목록. 상업 이용 조건(명시 허용 또는 서면 허가)을 확인한 공식 피드만 추가한다 */
export const MOLIT_RSS_URL = "https://www.molit.go.kr/dev/board/board_rss.jsp?rss_id=NEWS";
const MOLIT_SOURCE = "국토교통부";
/** 출처별 마지막 성공 시각의 키 */
export const NEWS_STATUS_KEY = "molit-news";
export const LEGAL_STATUS_KEY = "law-eflaw";
export const LAW_SEARCH_URL = "https://www.law.go.kr/DRF/lawSearch.do";
export const LAW_SERVICE_URL = "https://www.law.go.kr/DRF/lawService.do";
const withSubordinates = (name: string) => [name, `${name} 시행령`, `${name} 시행규칙`];
export const LAW_GROUPS: ReadonlyArray<{ topic: LegalTopic; names: readonly string[] }> = [
  { topic: "공인중개사법", names: withSubordinates("공인중개사법") },
  { topic: "거래신고", names: withSubordinates("부동산 거래신고 등에 관한 법률") },
  // 세법은 후보로만 모은다. 부동산 거래에 미치는 영향은 검토자가 조항·부칙으로 확인한다
  {
    topic: "부동산 세금",
    names: ["지방세법", "지방세특례제한법", "소득세법", "종합부동산세법", "조세특례제한법"].flatMap(withSubordinates),
  },
  {
    topic: "주택 임대차",
    names: [
      "주택임대차보호법", "주택임대차보호법 시행령",
      "상가건물 임대차보호법", "상가건물 임대차보호법 시행령",
      ...withSubordinates("전세사기피해자 지원 및 주거안정에 관한 특별법"),
      "주택도시기금법", "주택도시기금법 시행령",
    ],
  },
  { topic: "등록임대주택", names: withSubordinates("민간임대주택에 관한 특별법") },
  {
    topic: "토지거래허가",
    names: ["국토의 계획 및 이용에 관한 법률", "농지법"].flatMap(withSubordinates),
  },
  { topic: "등기·권리관계", names: ["부동산등기법", "부동산등기규칙", "신탁법", "민법"] },
  { topic: "부동산 세금", names: withSubordinates("상속세 및 증여세법") },
];
export const LAW_NAMES: readonly string[] = LAW_GROUPS.flatMap((group) => group.names);

const TIMEOUT_MS = 8_000;
const MAX_BYTES = 2_000_000;
/** 법령 본문 응답은 개정 이유와 전문을 함께 담아 크다(2026-12 확인 최대 약 5MB) */
const MAX_LAW_BYTES = 12_000_000;
const MAX_FEED_ITEMS = 200;
const NEWS_WINDOW_DAYS = 7;
/** 시행이 여러 해 뒤로 미뤄진 최근 공포분까지 받는다 */
const LAW_AHEAD_DAYS = 3650;
const LAW_PAGE_SIZE = 100;
const LAW_CONCURRENCY = 4;
const LAW_ATTEMPTS = 2;
/** 실행 시작부터 법령 요청을 끝내야 하는 시간. cron 60초 중 나머지는 저장에 남긴다 */
const LAW_BUDGET_MS = 40_000;
const LAW_REFERER = "https://dongseon.com/";

export interface FeedRow {
  slug: string;
  category: UpdateCategory;
  payload: NewsUpdate | LegalUpdate;
  approved: boolean;
  published_on: string;
}

export interface FeedStore {
  deleteExpiredNews(before: string): Promise<void>;
  /** since(YYYY-MM-DD) 이후 발행해 이미 저장한 뉴스 */
  listNews(since: string): Promise<FeedItem[]>;
  /** 이미 있는 slug 는 건드리지 않고, 새로 넣은 건수를 돌려준다 */
  insertNew(rows: FeedRow[]): Promise<number>;
  /** 수집·저장에 성공한 출처의 시각. 실패한 출처는 호출하지 않아 직전 값이 남는다 */
  recordSuccess(source: string, at: string): Promise<void>;
  /** 기존 출처 상태 테이블 재사용. 미설정·실패 시 안전하게 전수 조회한다. */
  readSuccess?(sources: readonly string[]): Promise<Record<string, string>>;
  recordLawCheckpoints?(sources: readonly string[], at: string): Promise<void>;
}

export interface FeedItem {
  title: string;
  sourceUrl: string;
  publishedAt: string;
  /** 없으면 국토교통부 피드 항목 */
  source?: string;
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 20);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function xmlText(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  const raw = match?.[1].trim() ?? "";
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) return cdata[1].trim();
  return raw
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (whole, hex, dec, name) => {
      if (name) return ENTITIES[name.toLowerCase()];
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .trim();
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** RFC 822 또는 YYYY-MM-DD[ HH:mm[:ss]] (시간대 없으면 KST) → KST 날짜. 그 외는 null */
export function parseFeedDate(value: string): string | null {
  const text = value.trim();
  const rfc = text.match(
    /^(?:[a-z]{3},\s*)?(\d{1,2}) ([a-z]{3}) (\d{4}) (\d{2}):(\d{2})(?::(\d{2}))? (GMT|UT|KST|[+-]\d{4})$/i
  );
  const iso = text.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/
  );
  if (!rfc && !iso) return null;
  const [year, month, day] = rfc
    ? [rfc[3], String(MONTHS.indexOf(rfc[2].toLowerCase()) + 1).padStart(2, "0"), rfc[1].padStart(2, "0")]
    : [iso![1], iso![2], iso![3]];
  const [hour = "00", minute = "00", second = "00"] = rfc
    ? [rfc[4], rfc[5], rfc[6]]
    : [iso![4], iso![5], iso![6]];
  const date = `${year}-${month}-${day}`;
  if (!isValidDate(date) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) {
    return null;
  }
  const zone = (rfc ? rfc[7] : iso![7])?.toUpperCase();
  let offset = "+09:00";
  if (zone === "GMT" || zone === "UT" || zone === "Z") offset = "+00:00";
  else if (zone && zone !== "KST") offset = `${zone.slice(0, 3)}:${zone.slice(-2)}`;
  const time = Date.parse(`${date}T${hour}:${minute}:${second}${offset}`);
  return Number.isNaN(time) ? null : kstDate(new Date(time));
}

/** 국토교통부 도메인의 원문 링크만 https 로 정규화해 허용한다 */
function molitLink(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname !== "molit.go.kr" && url.hostname !== "www.molit.go.kr") return null;
    if (url.username || url.password || url.port) return null;
    url.protocol = "https:";
    return normalizeSourceUrl(url.toString());
  } catch {
    return null;
  }
}

export function parseMolitRss(xml: string): FeedItem[] {
  const markup = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g, "");
  if (/<!DOCTYPE|<!ENTITY/i.test(markup)) throw new Error("rss-dtd");
  if (!/<rss[\s>]/i.test(markup)) throw new Error("rss-format");

  const blocks = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g)].slice(0, MAX_FEED_ITEMS);
  const items = blocks.flatMap(([, block]) => {
    const title = xmlText(block, "title").replace(/\s+/g, " ");
    const sourceUrl = molitLink(xmlText(block, "link"));
    const publishedAt = parseFeedDate(xmlText(block, "pubDate"));
    if (!title || title.length > 200 || /<\/?[a-z!][^>]*>/i.test(title)) return [];
    return sourceUrl && publishedAt ? [{ title, sourceUrl, publishedAt }] : [];
  });
  // 항목은 있는데 하나도 못 읽으면 피드 형식이 바뀐 것이다
  if (blocks.length > 0 && items.length === 0) throw new Error("rss-format");
  return items;
}

/** 홍보·의견·해설·정쟁 제목 */
const LOW_QUALITY_TITLE =
  /\[[^\]]*(광고|홍보|PR|AD|칼럼|사설|기고|오피니언|시론|해설|기자수첩|인터뷰)[^\]]*\]|모델하우스|견본주택|분양\s*홍보|특별\s*분양|선착순\s*분양|경품|정쟁|여야\s*(공방|충돌)|설전/;

/** 관련성 있는 최근 소식을 중복 없이, 발행일별 (저장분 포함) 최대 10건 고른다 */
export function selectNews(
  items: readonly FeedItem[],
  existing: readonly FeedItem[],
  today: string
): FeedItem[] {
  const since = shiftDate(today, -NEWS_WINDOW_DAYS);
  const ranked = items
    .filter((item) => item.publishedAt >= since && item.publishedAt <= today)
    .filter((item) => !isBlockedSource(item.source ?? MOLIT_SOURCE, item.sourceUrl))
    .filter((item) => newsRelevance(item.title) > 0 && !LOW_QUALITY_TITLE.test(item.title))
    .sort(
      (a, b) =>
        b.publishedAt.localeCompare(a.publishedAt) || newsRelevance(b.title) - newsRelevance(a.title)
    );
  const kept = [...existing];
  return ranked.filter((item) => {
    const url = normalizeSourceUrl(item.sourceUrl);
    // 언론 보도와 제목이 비슷한 공식 자료는 버리지 않는다(상세에서 연결). 같은 출처만 3일 범위로 묶는다
    const duplicate = kept.some(
      (other) =>
        normalizeSourceUrl(other.sourceUrl) === url ||
        ((other.source ?? MOLIT_SOURCE) === MOLIT_SOURCE &&
          other.publishedAt >= shiftDate(item.publishedAt, -2) &&
          other.publishedAt <= shiftDate(item.publishedAt, 2) &&
          isSimilarTitle(other.title, item.title))
    );
    if (duplicate) return false;
    const sameDay = kept.filter((other) => other.publishedAt === item.publishedAt).length;
    if (sameDay >= NEWS_PER_DAY_LIMIT) return false;
    kept.push(item);
    return true;
  });
}

function newsRow(item: FeedItem, today: string): FeedRow {
  const slug = `molit-${hash(item.sourceUrl)}`;
  return {
    slug,
    category: "news",
    approved: true,
    published_on: item.publishedAt,
    payload: {
      category: "news",
      slug,
      title: item.title,
      summary: "국토교통부 보도자료입니다. 자세한 내용은 원문에서 확인하세요.",
      publishedAt: item.publishedAt,
      source: MOLIT_SOURCE,
      sourceUrl: item.sourceUrl,
      checkedAt: today,
    },
  };
}

const compact = (value: string) => value.replace(/\s/g, "");

function lawDate(value: unknown): string | null {
  const match = String(value ?? "").match(/^(\d{4})(\d{2})(\d{2})$/);
  const date = match ? `${match[1]}-${match[2]}-${match[3]}` : "";
  return isValidDate(date) ? date : null;
}

function lawEntries(search: { law?: unknown }): Record<string, unknown>[] {
  return (Array.isArray(search.law) ? search.law : search.law ? [search.law] : []) as Record<
    string,
    unknown
  >[];
}

/** 개정 이유를 읽어 볼 법령 버전. 같은 공포분의 여러 시행일은 가장 이른 날 하나로 본다 */
export interface LawVersion {
  mst: string;
  lawName: string;
  lawNumber: string;
  agency: string;
  publishedAt: string;
  effectiveAt: string;
  /** 같은 공포분의 시행일 전부(이른 순) */
  effectiveDates: string[];
}

/** 정확한 법령명의 최근 2년 공포분. 타법개정과 사람이 이미 판단한 버전은 뺀다 */
export function parseLawSearch(body: unknown, lawName: string, today: string): LawVersion[] {
  const search = (body as { LawSearch?: { law?: unknown; totalCnt?: unknown } } | null)?.LawSearch;
  if (!search || (!search.law && Number(search.totalCnt) !== 0)) throw new Error("law-format");
  const since = lawSince(today);

  const versions = lawEntries(search).flatMap((law) => {
    if (compact(String(law["법령명한글"] ?? "")) !== compact(lawName)) return [];
    const mst = String(law["법령일련번호"] ?? "");
    const number = String(law["공포번호"] ?? "");
    const kind = String(law["법령구분명"] ?? "");
    const effectiveAt = lawDate(law["시행일자"]);
    const publishedAt = lawDate(law["공포일자"]);
    if (!/^\d+$/.test(mst) || !/^\d+$/.test(number) || !kind || !effectiveAt || !publishedAt) return [];
    // eflaw의 조회 범위와 공포·시행 순서를 응답에서도 검증한다.
    if (!/^(법률|대통령령|총리령|부령|[가-힣]+부령|대법원규칙)$/.test(kind)) return [];
    if (publishedAt > today || publishedAt < since || publishedAt > effectiveAt ||
      effectiveAt > shiftDate(today, LAW_AHEAD_DAYS)) return [];
    if (!isOwnAmendment(String(law["제개정구분명"] ?? "")) || REVIEWED_LAW_IDS.has(mst)) return [];
    const agency = String(law["소관부처명"] ?? "").trim();
    return [{ mst, lawName, lawNumber: `${kind} 제${number}호`, agency, publishedAt, effectiveAt, effectiveDates: [effectiveAt] }];
  });
  return earliestVersions(versions);
}

function earliestVersions(versions: readonly LawVersion[]): LawVersion[] {
  const byMst = new Map<string, LawVersion>();
  for (const version of versions) {
    const kept = byMst.get(version.mst);
    const effectiveDates = [...new Set([...(kept?.effectiveDates ?? []), ...version.effectiveDates])].sort();
    byMst.set(version.mst, { ...version, effectiveAt: effectiveDates[0], effectiveDates });
  }
  return [...byMst.values()];
}

const splitEffectiveNote = (dates: readonly string[]) =>
  `시행일이 나뉩니다: ${dates.map(formatUpdateDate).join(", ")}. 조문별 시행일은 원문 부칙에서 확인하세요.`;

/** 중개사 관련(candidate)은 바로 공개하고, 계약에 영향을 주는 그 밖의 항목(review)은 승인 전으로 둔다 */
export function lawRows(version: LawVersion, reason: string, today: string): FeedRow[] {
  const { mst, lawName, lawNumber, agency, publishedAt, effectiveAt, effectiveDates } = version;
  const topic = LAW_GROUPS.find((group) => group.names.includes(lawName))?.topic;
  return selectLawChanges(lawName, reason).map((change) => {
    const slug = `law-${mst}-t${hash(change.topicKey).slice(0, 8)}`;
    const title = `${lawName}: ${change.heading}`;
    const payload: LegalUpdate & { tier: string } = {
      category: "legal",
      slug,
      title: title.length > 100 ? `${title.slice(0, 100)}…` : title,
      summary: "개정 이유 원문에서 자동 선별했습니다.",
      publishedAt,
      source: "국가법령정보센터",
      sourceUrl: `https://www.law.go.kr/lsInfoP.do?lsiSeq=${mst}&efYd=${effectiveAt.replaceAll("-", "")}`,
      checkedAt: today,
      lawName,
      lawNumber,
      lawId: mst,
      ...(topic ? { topic } : {}),
      ...(agency ? { agency } : {}),
      article: "",
      appliesTo: "",
      changes: "",
      preparation: "",
      effectiveAt,
      ...(effectiveDates.length > 1 ? { appliesFrom: splitEffectiveNote(effectiveDates) } : {}),
      selection: "auto",
      group: change.category,
      topicKey: change.topicKey,
      quote: change.quote,
      tier: change.tier,
    };
    return { slug, category: "legal", approved: change.tier === "candidate", published_on: publishedAt, payload };
  });
}

/** 개정 이유까지 읽은 버전의 기록 키. 다시 내려받지 않아 여러 실행에 나눠 끝낼 수 있다 */
const lawVersionKey = (mst: string) => `law-mst-${mst}`;

type Fetch = typeof fetch;

/** 로그·응답에 남기는 실패 원인 코드. 원문 오류·주소·인증값은 담지 않는다 */
export type LawFailure =
  | "not-configured" | "auth" | "rate-limit" | "server" | "http"
  | "network" | "timeout" | "deadline" | "size" | "format" | "page"
  | "store" | "checkpoint" | "unknown";

class ProviderFailure extends Error {
  constructor(message: string, readonly code: LawFailure) {
    super(message);
  }
}

function httpFailure(status: number): LawFailure {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate-limit";
  return status >= 500 ? "server" : "http";
}

function lawFailure(error: unknown, deadline: number): LawFailure {
  if (error instanceof ProviderFailure) return error.code;
  if (Date.now() >= deadline) return "deadline";
  const name = (error as { name?: string } | null)?.name;
  if (name === "TimeoutError" || name === "AbortError") return "timeout";
  // JSON 해석 실패와 LawSearch 형식 불일치
  if (error instanceof SyntaxError || (error as Error | null)?.message === "law-format") return "format";
  // fetch 의 연결·DNS·TLS·리다이렉트 실패
  return error instanceof TypeError ? "network" : "unknown";
}

async function download(
  fetcher: Fetch,
  url: string,
  timeoutMs = TIMEOUT_MS,
  maxBytes = MAX_BYTES
): Promise<{ bytes: ArrayBuffer; type: string }> {
  const isMolit = url === MOLIT_RSS_URL;
  const options: RequestInit = {
    cache: "no-store",
    redirect: isMolit ? "manual" : "error",
    signal: AbortSignal.timeout(timeoutMs),
    // 법제처 고정 주소에만 전달한다
    ...([LAW_SEARCH_URL, LAW_SERVICE_URL].includes(url.split("?", 1)[0]) ? { headers: { Referer: LAW_REFERER } } : {}),
  };
  let response = await fetcher(url, options);
  if (isMolit && response.status === 307) {
    const location = response.headers.get("location");
    const session = response.headers.getSetCookie()
      .map((cookie) => cookie.split(";", 1)[0])
      .find((cookie) => cookie.startsWith("TMOSHCooKie="));
    if (!location || new URL(location, url).href !== url || !session) {
      throw new Error("rss-redirect");
    }
    // 공개 RSS의 동일 주소 재요청에만 세션 쿠키를 전달한다.
    await response.body?.cancel();
    response = await fetcher(url, { ...options, headers: { Cookie: session } });
  }
  if (!response.ok) throw new ProviderFailure("provider-http", httpFailure(response.status));
  if (Number(response.headers.get("content-length")) > maxBytes) throw new ProviderFailure("provider-size", "size");
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > maxBytes) throw new ProviderFailure("provider-size", "size");
  return { bytes, type: response.headers.get("content-type") ?? "" };
}

function decodeFeed({ bytes, type }: { bytes: ArrayBuffer; type: string }): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 200));
  const charset = `${head.match(/encoding=["']([\w-]+)/i)?.[1] ?? ""} ${type}`;
  return new TextDecoder(/euc-kr|ks_c_5601|cp949/i.test(charset) ? "euc-kr" : "utf-8").decode(bytes);
}

async function ingestNews(fetcher: Fetch, store: FeedStore, today: string): Promise<number> {
  const items = parseMolitRss(decodeFeed(await download(fetcher, MOLIT_RSS_URL)));
  const stored = await store.listNews(shiftDate(today, -NEWS_WINDOW_DAYS));
  const reviewed = HOME_UPDATES.filter((item) => item.category === "news");
  // 저장분을 먼저 두어 같은 원문이 저장분·초기 자료 양쪽에서 두 번 세지지 않게 한다
  const existing: FeedItem[] = [...stored];
  for (const item of reviewed) {
    const url = normalizeSourceUrl(item.sourceUrl);
    if (!existing.some((other) => normalizeSourceUrl(other.sourceUrl) === url)) existing.push(item);
  }
  const rows = selectNews(items, existing, today).map((item) => newsRow(item, today));
  return rows.length ? store.insertNew(rows) : 0;
}

async function fetchLawPage(
  fetcher: Fetch,
  url: string,
  lawName: string,
  today: string,
  deadline: number
) {
  return attempts(deadline, async (remaining) => {
      const { bytes } = await download(fetcher, url, Math.min(TIMEOUT_MS, remaining));
      const body = JSON.parse(new TextDecoder().decode(bytes));
      const versions = parseLawSearch(body, lawName, today);
      const total = Number(body.LawSearch.totalCnt);
      if (!Number.isInteger(total) || total < 0) throw new Error("law-format");
      const keys = lawEntries(body.LawSearch).map((law) => `${law["법령일련번호"]}-${law["시행일자"]}`);
      return { versions, total, keys };
  });
}

async function attempts<T>(deadline: number, run: (remaining: number) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new ProviderFailure("law-deadline", "deadline");
    try {
      return await run(remaining);
    } catch (error) {
      if (attempt >= LAW_ATTEMPTS) throw error;
    }
  }
}

/** 버전 한 건의 제개정이유 원문. 없으면 빈 문자열 */
async function fetchReason(fetcher: Fetch, oc: string, version: LawVersion, deadline: number): Promise<string> {
  const url = new URL(LAW_SERVICE_URL);
  url.search = new URLSearchParams({
    target: "eflaw",
    type: "JSON",
    OC: oc,
    MST: version.mst,
    efYd: version.effectiveAt.replaceAll("-", ""),
  }).toString();
  return attempts(deadline, async (remaining) => {
    const { bytes } = await download(fetcher, url.toString(), Math.min(TIMEOUT_MS, remaining), MAX_LAW_BYTES);
    const law = (JSON.parse(new TextDecoder().decode(bytes)) as { 법령?: { 제개정이유?: { 제개정이유내용?: unknown } } })?.["법령"];
    if (!law) throw new Error("law-format");
    return [law["제개정이유"]?.["제개정이유내용"] ?? []]
      .flat(Infinity)
      .filter((line): line is string => typeof line === "string")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  });
}

/** 마지막 페이지까지 읽는다. 중간에 실패하면 읽은 버전은 남기고 complete=false */
async function searchLaw(
  fetcher: Fetch,
  oc: string,
  lawName: string,
  today: string,
  deadline: number,
  announcedSince?: string
): Promise<{ versions: LawVersion[]; complete: boolean; received: number; reason?: LawFailure }> {
  const url = new URL(LAW_SEARCH_URL);
  url.search = new URLSearchParams({
    target: "eflaw",
    type: "JSON",
    OC: oc,
    query: lawName,
    sort: "efdes",
    efYd: `${lawSince(today).replaceAll("-", "")}~${shiftDate(today, LAW_AHEAD_DAYS).replaceAll("-", "")}`,
    display: String(LAW_PAGE_SIZE),
    ...(announcedSince ? { ancYd: `${announcedSince.replaceAll("-", "")}~${today.replaceAll("-", "")}` } : {}),
  }).toString();

  const versions: LawVersion[] = [];
  const seen = new Set<string>();
  let reason: LawFailure = "page";
  try {
    for (let page = 1; ; page++) {
      url.searchParams.set("page", String(page));
      const result = await fetchLawPage(fetcher, url.toString(), lawName, today, deadline);
      versions.push(...result.versions);
      const before = seen.size;
      for (const key of result.keys) seen.add(key);
      // 빈 페이지·같은 페이지 반복은 누락이므로 완료로 보지 않는다
      if (result.total > 0 && seen.size === before) break;
      if (seen.size >= result.total) return { versions: earliestVersions(versions), complete: true, received: seen.size };
    }
  } catch (error) {
    /* 오류 본문·요청 주소는 남기지 않는다 */
    reason = lawFailure(error, deadline);
  }
  return { versions: earliestVersions(versions), complete: false, received: seen.size, reason };
}

/** 검색한 버전 중 아직 읽지 않은 것의 개정 이유를 읽어 항목을 고른다 */
async function fetchLaw(
  fetcher: Fetch,
  oc: string,
  lawName: string,
  today: string,
  deadline: number,
  store: FeedStore,
  announcedSince?: string
): Promise<LawResult> {
  const found = await searchLaw(fetcher, oc, lawName, today, deadline, announcedSince);
  const result: LawResult = {
    rows: [], done: [], complete: found.complete, received: found.received, reason: found.reason,
  };
  // 검색이 끊기면 버전의 시행일이 빠졌을 수 있다. 저장한 행은 덮어쓰지 않으므로 다음 실행에서 다시 읽는다
  if (!found.complete || isExcludedLaw(lawName) || !found.versions.length) return result;
  let read: Record<string, string> = {};
  try {
    if (store.readSuccess) read = await store.readSuccess(found.versions.map((v) => lawVersionKey(v.mst)));
  } catch { /* 기록을 못 읽으면 다시 읽는다. 저장은 slug 로 중복을 막는다 */ }
  for (const version of found.versions) {
    if (read[lawVersionKey(version.mst)]) continue;
    try {
      result.rows.push(...lawRows(version, await fetchReason(fetcher, oc, version, deadline), today));
      result.done.push(lawVersionKey(version.mst));
    } catch (error) {
      result.complete = false;
      result.reason = lawFailure(error, deadline);
    }
  }
  return result;
}

/** 주제별 완료 일자를 별도로 관리해 늦은 그룹이 계속 밀리지 않도록 한다. */
const lawProgressKey = (name: string) => `law-eflaw-${hash(name)}`;
const lawFullKey = (name: string) => `law-full-${hash(name)}`;
const FULL_RECHECK_DAYS = 7;
const ANNOUNCEMENT_OVERLAP_DAYS = 7;

type LawTask = { name: string; prior?: string; full: boolean; skip: boolean };
type LawResult = {
  rows: FeedRow[]; done: string[]; complete: boolean; received: number;
  skipped?: boolean; queried?: boolean; reason?: LawFailure;
};

function validCheckpoint(value: string | undefined, now: Date): string | undefined {
  if (!value) return;
  const stamp = new Date(value);
  if (!Number.isFinite(stamp.getTime()) || stamp > now) return;
  return kstDate(stamp);
}

async function lawTasks(store: FeedStore, now: Date, today: string): Promise<LawTask[]> {
  let states: Record<string, string> = {};
  try {
    if (store.readSuccess) states = await store.readSuccess(LAW_NAMES.flatMap(name => [lawProgressKey(name), lawFullKey(name)]));
  } catch { /* 상태 조회 실패 시 축소하지 않는다 */ }
  return LAW_NAMES.map(name => {
    const prior = validCheckpoint(states[lawProgressKey(name)], now);
    const fullAt = validCheckpoint(states[lawFullKey(name)], now);
    const full = !prior || !fullAt || fullAt <= shiftDate(today, -FULL_RECHECK_DAYS);
    return { name, prior, full, skip: !full && prior === today };
  });
}

/** 최초/주간 전체 조회, 그 외 공포일 증분 조회. 실패하거나 오래된 이름부터 재시도한다. */
async function fetchLaws(
  fetcher: Fetch, oc: string, today: string, deadline: number, tasks: LawTask[], store: FeedStore
) {
  const results: LawResult[] = [];
  const order = tasks.map((task, index) => ({ task, index }))
    .sort((a, b) => (a.task.prior ?? "").localeCompare(b.task.prior ?? "") || a.index - b.index);
  let next = 0;
  const worker = async () => {
    while (next < order.length) {
      const { task, index } = order[next++];
      if (task.skip) {
        results[index] = { rows: [], done: [], complete: true, received: 0, skipped: true };
      } else if (Date.now() >= deadline) {
        results[index] = { rows: [], done: [], complete: false, received: 0, reason: "deadline" };
      } else {
        results[index] = {
          ...await fetchLaw(fetcher, oc, task.name, today, deadline, store,
            task.full ? undefined : shiftDate(task.prior!, -ANNOUNCEMENT_OVERLAP_DAYS)),
          queried: true,
        };
      }
    }
  };
  await Promise.all(Array.from({ length: LAW_CONCURRENCY }, worker));
  return results;
}

export interface LegalCoverage {
  topic: LegalTopic;
  queried: number;
  skipped: number;
  unqueried: number;
  complete: number;
  failed: number;
  /** 실제 받은 고유 버전(비관련·기등록 버전도 포함) */
  received: number;
  /** 새 검토 대기 후보(저장소 삽입 성공 수와 다름) */
  candidates: number;
}
export interface IngestResult {
  news: { status: "ok" | "failed"; inserted: number };
  legal: {
    status: "ok" | "partial" | "failed" | "skipped";
    inserted: number;
    failed: number;
    /** 원인별 건수. 조회 실패는 법령 수, 저장·진척 기록 실패는 1 */
    reasons?: Partial<Record<LawFailure, number>>;
  };
  /** 출처별 전체 완료 여부를 판별할 수 있는 주제별 조회 결과. 인증 미설정 시 없음 */
  legalCoverage?: LegalCoverage[];
}

/** 공급자별로 저장해 한쪽 실패가 다른 쪽 결과를 버리지 않는다. 오류 본문·인증값은 돌려주지 않는다 */
export async function runHomeUpdatesIngest({
  fetcher = fetch,
  store,
  lawOc,
  now = new Date(),
  lawBudgetMs = LAW_BUDGET_MS,
}: {
  fetcher?: Fetch;
  store: FeedStore;
  lawOc?: string;
  now?: Date;
  lawBudgetMs?: number;
}): Promise<IngestResult> {
  const lawDeadline = Date.now() + lawBudgetMs;
  const today = kstDate(now);
  const result: IngestResult = {
    news: { status: "ok", inserted: 0 },
    legal: { status: "skipped", inserted: 0, failed: 0 },
  };

  // 성공 시각 기록 실패는 이미 저장한 수집 결과를 실패로 바꾸지 않는다
  const succeed = async (source: string) => {
    try {
      await store.recordSuccess(source, now.toISOString());
      return true;
    } catch {
      /* 직전 성공 시각 유지 */
      return false;
    }
  };

  try {
    await store.deleteExpiredNews(oldestNewsDate(today));
    result.news.inserted = await ingestNews(fetcher, store, today);
    await succeed(NEWS_STATUS_KEY);
  } catch {
    result.news.status = "failed";
  }

  if (!lawOc) {
    result.legal.reasons = { "not-configured": 1 };
    return result;
  }
  const tasks = await lawTasks(store, now, today);
  const fetched = await fetchLaws(fetcher, lawOc, today, lawDeadline, tasks, store);
  result.legalCoverage = LAW_GROUPS.map(({topic, names}) => {
    const group = names.map((name) => fetched[LAW_NAMES.indexOf(name)]);
    const complete = group.filter((entry) => entry.complete).length;
    return {
      topic, queried: group.filter(entry => entry.queried).length, skipped: group.filter(entry => entry.skipped).length,
      unqueried: group.filter(entry => !entry.queried && !entry.skipped).length, complete, failed: names.length - complete,
      received: group.reduce((sum, entry) => sum + entry.received, 0),
      candidates: new Set(group.flatMap((entry) => entry.rows.map((row) => row.slug))).size,
    };
  });
  const rows = [
    ...new Map(fetched.flatMap((entry) => entry.rows).map((row) => [row.slug, row])).values(),
  ];
  const failed = fetched.filter((entry) => !entry.complete).length;
  result.legal = {
    status:
      failed === 0 ? "ok" : failed === LAW_NAMES.length && !rows.length ? "failed" : "partial",
    inserted: 0,
    failed,
  };
  const reasons: Partial<Record<LawFailure, number>> = {};
  const note = (code: LawFailure) => { reasons[code] = (reasons[code] ?? 0) + 1; };
  for (const entry of fetched) if (!entry.complete) note(entry.reason ?? "unknown");
  try {
    if (rows.length) result.legal.inserted = await store.insertNew(rows);
  } catch {
    result.legal.status = "failed";
    note("store");
  }
  // 저장한 버전만 읽음으로 표시한다. 실패하면 다음 실행에서 다시 읽는다
  const done = fetched.flatMap((entry) => entry.done);
  if (result.legal.status !== "failed" && done.length && store.recordLawCheckpoints) {
    try { await store.recordLawCheckpoints([...new Set(done)], now.toISOString()); } catch { note("checkpoint"); }
  }
  // 후보 저장 완료 후에만 개별 진척을 기록한다. 중간 실패는 다음 실행에서 재시도.
  if (result.legal.status !== "failed" && store.readSuccess) {
    // 단일 RPC의 단조 증가 보장을 유지하되 병렬도 제한.
    const completed = tasks.flatMap((task, index) => fetched[index].complete && !fetched[index].skipped
      ? [task] : []);
    if (store.recordLawCheckpoints) {
      // 개별 체크포인트는 이전 시각으로 되돌아가도 재조회만 늘어나므로 안전하다.
      // 전체 성공 시각은 기존 단조 증가 RPC를 유지한다.
      const keys = completed.flatMap(task => task.full
        ? [lawFullKey(task.name), lawProgressKey(task.name)] : [lawProgressKey(task.name)]);
      if (keys.length) {
        try { await store.recordLawCheckpoints(keys, now.toISOString()); } catch { note("checkpoint"); /* 다음 실행에서 재조회 */ }
      }
    } else {
      let recorded = true;
      for (let i = 0; i < completed.length; i += 8) {
        await Promise.all(completed.slice(i, i + 8).map(async task => {
          if (task.full && !await succeed(lawFullKey(task.name))) recorded = false;
          if (!await succeed(lawProgressKey(task.name))) recorded = false;
        }));
      }
      if (!recorded) note("checkpoint");
    }
  }
  if (result.legal.status === "ok" && !await succeed(LEGAL_STATUS_KEY)) note("checkpoint");
  if (Object.keys(reasons).length) result.legal.reasons = reasons;
  return result;
}
