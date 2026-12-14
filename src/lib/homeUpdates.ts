/**
 * 홈 뉴스·시행 법령 — 원문을 확인한 항목만 담는 저장소 기반 데이터.
 * 기사 본문은 복제하지 않는다. 요약은 확인된 제목 범위를 넘기지 않는다.
 */

import { LEGAL_SEED } from "./legalSeed";
import type { LawCategory } from "./lawSelection";

export type UpdateCategory = "news" | "legal";

export type HomeUpdateTab = "shortcuts" | UpdateCategory;

/** 홈 기록 한 칸에만 복귀할 탭을 저장한다. Next 및 다른 기능의 history 데이터는 보존. */
const HOME_TAB_HISTORY_KEY = "directionHomeUpdateTab";
export function readHomeUpdateTab(state: unknown): HomeUpdateTab {
  if (!state || typeof state !== "object") return "shortcuts";
  const tab = (state as Record<string, unknown>)[HOME_TAB_HISTORY_KEY];
  return tab === "news" || tab === "legal" ? tab : "shortcuts";
}

export function rememberHomeUpdateTab(history: Pick<History, "state" | "replaceState">, tab: HomeUpdateTab): void {
  try {
    history.replaceState({ ...history.state, [HOME_TAB_HISTORY_KEY]: tab }, "");
  } catch {
    // 브라우저 기록 접근 제한이 있어도 기존 상세 이동을 막지 않는다.
  }
}


interface UpdateBase {
  slug: string;
  title: string;
  summary: string;
  /** 원문 발행일(법령은 공포일), YYYY-MM-DD (KST) */
  publishedAt: string;
  sourceUrl: string;
  source: string;
  /** 최종 확인일, YYYY-MM-DD */
  checkedAt: string;
  /** 검토 후 처음 공개한 날, YYYY-MM-DD (KST). 저장소의 초기 항목에는 두지 않는다 */
  addedAt?: string;
}

export interface NewsUpdate extends UpdateBase {
  category: "news";
  /** 확인된 경우에만. 상세에만 표시한다 */
  reporter?: string;
}

export interface LegalUpdate extends UpdateBase {
  category: "legal";
  lawName: string;
  /** 공포 번호 */
  lawNumber: string;
  /** 국가법령정보센터 법령 식별자 */
  lawId: string;
  /** 참고 조문 또는 별지서식 */
  article: string;
  appliesTo: string;
  changes: string;
  preparation: string;
  effectiveAt: string;
  /** 개정 이유 원문에서 규칙으로 고른 항목. article 등 수기 필드는 빈 값이다 */
  selection?: "auto";
  /** 개정 이유 원문 인용 */
  quote?: string;
  /** 같은 세부 주제를 묶는 키. 최신 공포분만 보인다 */
  topicKey?: string;
  /** 계약에서 영향을 받는 쪽 */
  group?: LawCategory;
  /** 고시처럼 공포가 아닌 발령인 경우 */
  issueLabel?: "발령" | "공고";
  topic?: LegalTopic;
  /** 소관부처·공고 발행기관. 여러 곳이면 쉼표로 구분. 모르면 비운다(source 로 추정하지 않는다) */
  agency?: string;
  /** 부칙 등으로 확인한 실제 적용 기준 */
  appliesFrom?: string;
  /** 같은 거래에서 확인할 별도 공식 공고 */
  officialNoticeUrl?: string;
  /** 개정 서식 PDF(법제처 첨부 파일). sourceUrl 은 법령·행정규칙 본문 페이지다 */
  formUrl?: string;
  /** 마지막 적용일(포함). 후속 개정으로 대체되는 경우 별도 날짜 지정 */
  endsAt?: string;
  supersededAt?: string;
  successorUrl?: string;
  historyNote?: string;
}

export const LEGAL_TOPICS = [
  "부동산 세금",
  "거래신고",
  "토지거래허가",
  "주택 임대차",
  "등록임대주택",
  "등기·권리관계",
  "공인중개사법",
] as const;
export type LegalTopic = (typeof LEGAL_TOPICS)[number];

export type HomeUpdate = NewsUpdate | LegalUpdate;

export type LegalStatus = "시행 예정" | "시행 중";
export type LegalDisplayStatus = LegalStatus | "기간 종료" | "시행 이력";
export type LegalFilter = "전체" | LegalStatus;

/** 법령 더보기의 상태 선택 */
export const LEGAL_STATUSES: readonly LegalStatus[] = ["시행 중", "시행 예정"];
export const HOME_UPDATES_LIMIT = 5;
/** 홈 법령 칸 중 시행 예정에 먼저 주는 자리 */
const HOME_UPCOMING_LEGAL = 2;
/** 시행 예정은 시행일이 이 일수 안으로 들어온 것만 홈에 올린다 */
const HOME_UPCOMING_DAYS = 14;
export const LEGAL_PAGE_SIZE = 20;
export const NEWS_PER_DAY_LIMIT = 10;
/** 홈 5건 안에서 한 출처의 최대 건수 */
export const HOME_NEWS_PER_SOURCE_LIMIT = 3;
/** 시행·정책 발표 우선 노출: 발행일 포함 한국 시간 3일 */
const POLICY_PRIORITY_DAYS = 3;
/** 같은 이슈로 묶는 발행일 범위(3일) */
const ISSUE_WINDOW_DAYS = 3;
/** 더보기 한 화면의 발행일 수 */
export const NEWS_PAGE_DAYS = 7;
export const CATEGORY_LABEL: Record<UpdateCategory, string> = {
  news: "뉴스",
  legal: "시행 법령",
};

const LEGACY_FORM_SOURCE = {
  lawId: "288753",
  flSeq: "168170455",
  sourceUrl: "https://www.law.go.kr/lsInfoP.do?lsiSeq=288753&efYd=20260828",
  formUrl: "https://www.law.go.kr/LSW/flDownload.do?flSeq=168170455",
};

/** 중개 계약과 무관하거나 법령이 아닌 고시·공고라서 공개하지 않는 보관 자료. 원본은 지우지 않는다 */
const ARCHIVED_SLUGS = new Set([
  "foreigner-home-purchase-report-form",
  "jeonse-fraud-act-extension-2025",
  "jeonse-fraud-minimum-deposit-support",
  "farmland-temporary-use-2026",
  "registered-rental-inheritance-2027",
  "registered-rental-management-audit-2026",
  "short-term-rental-aggregate-tax-exclusion",
  "listing-ad-standard-2025",
  "foreign-land-permit-extension-2026",
  "foreign-land-permit-original-2025",
  // 재산세는 다루지 않는다
  "property-tax-single-home-ratio-2026",
  "law-282549-s22",
  // 미분양만 다룬 특례
  "law-290841-s29",
  "law-279951-s38",
  "law-283625-s42",
]);

const REVIEWED_UPDATES: readonly HomeUpdate[] = [
  {
    category: "news",
    slug: "land-transaction-permit-zone-review",
    title: "\"토허구역 확대해도 올해 강남 빼고 다 올라\"…재지정 유력 검토",
    summary:
      "토지거래허가구역 재지정 검토를 다룬 보도입니다. 검토 단계이므로 확정 여부와 대상 지역은 원문과 공식 발표에서 확인하세요.",
    publishedAt: "2026-12-14",
    source: "연합뉴스",
    reporter: "서미숙",
    sourceUrl: "https://www.yna.co.kr/view/AKR20261214021600003",
    checkedAt: "2026-12-14",
  },
  {
    category: "news",
    slug: "jeonse-monthly-rent-additional-measures",
    title: "국토장관 \"전월세 우려 상황 있어...연내 추가 대책\"",
    summary:
      "전월세 시장 관련 추가 대책이 예고됐다는 보도입니다. 구체적인 내용과 시점은 원문과 공식 발표에서 확인하세요.",
    publishedAt: "2026-12-13",
    source: "YTN",
    sourceUrl: "https://www.youtube.com/watch?v=8QYAQ_rN1W4",
    checkedAt: "2026-12-14",
  },
  {
    category: "news",
    slug: "brokers-side-jobs-transaction-slump",
    title: "\"거래절벽에 월세도 못 낸다\"…법무사·경매 뛰어드는 공인중개사들",
    summary:
      "거래절벽 속에서 법무사·경매 분야로 뛰어드는 공인중개사들을 다룬 보도입니다. 자세한 내용은 원문에서 확인하세요.",
    publishedAt: "2026-12-10",
    source: "뉴시스",
    sourceUrl: "https://mobile.newsis.com/view_amp.html?ar_id=NISX20261209_0003902003",
    checkedAt: "2026-12-14",
  },
  {
    category: "news",
    slug: "molit-broker-welfare-safety-net",
    title: "주거복지사, 공인중개사도 이웃 지키는 복지 안전망 역할 수행한다",
    summary: "국토교통부 보도자료입니다. 자세한 내용은 원문에서 확인하세요.",
    publishedAt: "2026-12-11",
    source: "국토교통부",
    sourceUrl: "https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092725&kw=000004&src=text",
    checkedAt: "2026-12-14",
  },
  {
    category: "news",
    slug: "molit-integrated-cadastral-certificate",
    title: "지적도와 토지대장을 합친 지적통합증명부 도입",
    summary: "국토교통부 보도자료입니다. 자세한 내용은 원문에서 확인하세요.",
    publishedAt: "2026-12-08",
    source: "국토교통부",
    sourceUrl: "https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092711&kw=000004&src=text",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "residential-brokerage-common-management-fee-form",
    title: "확인·설명서에 신탁·공동담보 추가, 오피스텔 중개보수 협의",
    summary:
      "확인·설명서에 신탁등기·공동담보 여부와 공동관리비 항목이 추가됐고, 요건을 갖춘 오피스텔의 중개보수는 상한요율 이내에서 협의해 정합니다.",
    publishedAt: "2026-08-11",
    effectiveAt: "2026-08-28",
    source: "국가법령정보센터",
    sourceUrl: LEGACY_FORM_SOURCE.sourceUrl,
    formUrl: LEGACY_FORM_SOURCE.formUrl,
    checkedAt: "2026-12-14",
    lawName: "공인중개사법 시행규칙",
    lawNumber: "국토교통부령 제1611호",
    lawId: LEGACY_FORM_SOURCE.lawId,
    topic: "공인중개사법",
    agency: "국토교통부",
    article: "제20조제4항제1호 및 별지 제20호서식(주거용 건축물)",
    appliesTo: "주거용 건축물의 확인·설명서를 작성하는 경우, 그리고 전용면적 85제곱미터 이하이며 전용입식 부엌·전용수세식 화장실·목욕시설을 갖춘 오피스텔을 중개하는 경우",
    changes:
      "확인·설명서에 신탁등기·공동담보 여부를 확인해 적는 항목이 추가됐습니다. 관리비 총액과 공동관리비 금액을 구분해 기재하며, 공동관리비는 총액에서 세대별 사용량이나 비용을 확인할 수 있는 항목을 제외한 금액입니다. 위 요건의 오피스텔 중개보수는 별표 2의 상한요율 이내에서 중개의뢰인과 개업공인중개사가 서로 협의해 정합니다.",
    preparation:
      "주거용 별지 제20호서식의 개정본을 사용하세요. 등기사항증명서로 신탁등기·공동담보 여부를 확인하고, 관리비 항목을 구분해 확인하세요. 해당 오피스텔은 계약 전에 중개보수를 협의해 안내하세요.",
  },
  {
    category: "legal",
    slug: "foreigner-home-purchase-report-form",
    title: "외국인 주택 매수 시 거래신고 서식 확인",
    summary:
      "국토교통부령 제1557호 부동산 거래신고 등에 관한 법률 시행규칙은 2026.2.6 공포, 2026.2.10 시행되었습니다. 외국인의 주택 매수 거래신고에 개정 서식이 적용됩니다.",
    publishedAt: "2026-02-06",
    effectiveAt: "2026-02-10",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/lsInfoP.do?lsiSeq=283339",
    officialNoticeUrl: "https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq=639892",
    checkedAt: "2026-12-14",
    lawName: "부동산 거래신고 등에 관한 법률 시행규칙",
    lawNumber: "국토교통부령 제1557호",
    lawId: "283339",
    topic: "거래신고",
    agency: "국토교통부",
    article: "제2조·별지 제1호서식",
    appliesTo: "2026.2.10 이후 체결한 거래계약 중 외국인이 주택을 매수하는 경우",
    changes: "외국인 주택 매수 시 체류자격 등을 신고하며, 허가구역 주택 자금조달계획서 등 개정 서식을 사용합니다. 중개사 신고 또는 당사자 단독신고 시 계약금 지급 증빙도 첨부합니다.",
    preparation:
      "거래신고 전에 개정된 별지 제1호서식을 사용하는지, 체류자격 등 신고 항목을 공식 원문에서 확인하세요.",
  },
  {
    category: "legal",
    slug: "listing-ad-standard-2025",
    title: "표시·광고 시 준주택 층수와 중개사무소 연락처 확인",
    summary:
      "국토교통부고시 제2024-748호 「중개대상물의 표시·광고 명시사항 세부기준」은 2024.12.11 발령, 2025.1.1 시행되었습니다.",
    publishedAt: "2024-12-11",
    issueLabel: "발령",
    effectiveAt: "2025-01-01",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/admRulInfoP.do?admRulSeq=2100000250356",
    checkedAt: "2026-12-14",
    lawName: "중개대상물의 표시·광고 명시사항 세부기준",
    lawNumber: "국토교통부고시 제2024-748호",
    lawId: "2100000250356",
    topic: "공인중개사법",
    agency: "국토교통부",
    article: "층수 표기·중개사무소 연락처 관련 기준",
    appliesTo: "개업공인중개사가 중개대상물을 표시·광고하는 경우",
    changes:
      "오피스텔 등 준주택은 중개의뢰인이 해당 층수 공개를 원하지 않는 경우 저·중·고로 표시할 수 있습니다. 개업공인중개사의 책임 아래 광고 업무를 보조하는 소속공인중개사의 연락처는 중개사무소 연락처에 함께 표시할 수 있습니다.",
    preparation:
      "게시 중이거나 게시할 광고의 층수 표기와 중개사무소 연락처를 공식 원문과 대조하세요.",
  },

  {
    category: "legal",
    slug: "first-home-acquisition-tax-extension",
    title: "생애최초 주택 취득세 감면 기한 연장",
    publishedAt: "2025-12-31",
    effectiveAt: "2026-01-01",
    lawId: "282551",
    lawName: "지방세특례제한법",
    lawNumber: "법률 제21309호",
    article: "제36조의3 제1항",
    topic: "부동산 세금",
    agency: "행정안전부",
    summary: "실거주 목적으로 처음 주택을 유상 취득하는 사람의 취득세 감면 기한이 2028년 12월 31일까지 연장됐습니다.",
    changes: "2025년 말 종료 예정이던 감면을 3년 연장했습니다.",
    appliesTo: "생애최초 주택 구입으로 취득세 감면을 검토하는 매수인",
    appliesFrom: "취득일을 기준으로 본인과 배우자의 주택 소유 이력 등 법정 요건을 확인합니다.",
    preparation: "취득 예정일, 본인과 배우자의 주택 소유 이력, 취득가액과 실거주 계획을 확인하고 관할 지자체에 신청 요건을 문의하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=282551&efYd=20260101",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "regulated-area-replacement-home-acquisition-tax",
    title: "조정대상지역 일시적 2주택의 종전 주택 처분 기간 변경",
    publishedAt: "2026-09-30",
    effectiveAt: "2026-10-01",
    lawId: "290815",
    lawName: "지방세법 시행령",
    lawNumber: "대통령령 제36736호",
    article: "제28조의5 제1항 및 부칙",
    topic: "부동산 세금",
    agency: "행정안전부",
    summary: "두 주택 모두 조정대상지역에 해당하는 경우 일시적 2주택 취득세 중과 제외를 위한 종전 주택 등 처분 기간이 3년에서 2년으로 달라집니다.",
    changes: "두 주소가 모두 조정대상지역이면 일시적 2주택 처분 기간은 신규 주택 취득 후 2년입니다.",
    appliesTo: "조정대상지역에 주택 등을 보유하고 조정대상지역의 주택을 추가 취득하는 세대",
    appliesFrom: "2026년 10월 1일 이후 납세의무가 성립하는 경우부터 적용합니다. 2026년 8월 26일 이전 계약과 계약금 지급이 증빙되는 등 부칙의 경과조치에 해당하면 종전 규정을 따릅니다.",
    preparation: "두 주소의 조정대상지역 여부와 기존 주택 등의 종류, 새 주택 취득일, 계약일 및 계약금 증빙을 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=290815&efYd=20261001",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "jeonse-fraud-act-extension-2025",
    title: "전세사기피해자 특별법 유효기간 연장",
    publishedAt: "2025-05-20",
    effectiveAt: "2025-05-20",
    lawId: "271123",
    lawName: "전세사기피해자 지원 및 주거안정에 관한 특별법",
    lawNumber: "법률 제20956호",
    article: "개정법 부칙 제2조 및 제정법 부칙 제2조",
    topic: "주택 임대차",
    agency: "국토교통부",
    summary: "전세사기피해자 특별법의 유효기간을 기존 2년에서 4년으로 연장했습니다.",
    changes: "법률의 유효기간을 늘리고 최초 임대차계약 시점에 따른 적용범위 특례를 두었습니다.",
    appliesTo: "전세사기 피해 지원 대상에 해당하는지 확인하려는 임차인",
    appliesFrom: "이 개정의 적용범위 특례는 2025년 5월 31일 이전에 최초 임대차계약을 체결한 임차인을 대상으로 합니다.",
    preparation: "최초 임대차계약서와 피해자 결정 여부를 확인하고 관할 지원센터에 안내하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=271123&efYd=20250520",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "jeonse-fraud-minimum-deposit-support",
    title: "전세사기 피해 임차보증금 최소지원 제도 시행",
    publishedAt: "2026-05-12",
    effectiveAt: "2026-11-13",
    lawId: "285963",
    lawName: "전세사기피해자 지원 및 주거안정에 관한 특별법",
    lawNumber: "법률 제21634호",
    article: "제25조의9 및 개정법 부칙 제1조",
    topic: "주택 임대차",
    agency: "국토교통부",
    summary: "법이 정한 최소보장피해자가 회수한 금액 등이 임차보증금의 3분의 1에 미치지 못하면 요건에 따라 부족분을 신청할 수 있습니다.",
    changes: "지원 대상과 부족분 산정 기준을 두고 지급 신청 절차를 신설했습니다.",
    appliesTo: "특별법상 최소보장피해자 요건을 확인하려는 임차인",
    appliesFrom: "최소지원 조항은 2026년 11월 13일부터 시행합니다. 법정 회수금액과 적용례는 개별 확인이 필요합니다.",
    preparation: "피해자 결정 자료, 계약서, 경매·공매와 보증금 회수 내역을 준비하도록 안내하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=285963&efYd=20261113",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "direct-trade-advertising-and-false-information",
    title: "부동산 직거래 광고와 허위정보 유포 기준 신설",
    publishedAt: "2026-06-16",
    effectiveAt: "2026-12-17",
    lawId: "286987",
    lawName: "부동산 거래신고 등에 관한 법률",
    lawNumber: "법률 제21815호",
    article: "제23조의2·제23조의3 및 개정법 부칙",
    topic: "거래신고",
    agency: "국토교통부",
    summary: "거래를 유인하는 허위정보 유포를 금지하고 인터넷 직거래의 부당한 표시·광고에 관한 기준을 신설합니다.",
    changes: "거래 유인 목적의 허위정보 유포와 인터넷 직거래의 부당한 표시·광고 금지 조항을 추가했습니다.",
    appliesTo: "부동산 거래를 유인하는 정보를 제공하거나 온라인 직거래 광고를 게시하는 경우",
    appliesFrom: "제23조의2·제23조의3은 2026년 12월 17일부터 시행합니다. 플랫폼 운영사업자 의무 등은 부칙의 별도 시행일을 확인하세요.",
    preparation: "직거래 안내 시 광고 사실관계와 개발계획의 공식 확정 여부를 확인하세요. 중개의뢰 매물은 공인중개사법의 광고 기준도 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=286987&efYd=20261217",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "capital-gains-heavy-tax-transition-2026",
    title: "다주택 양도세 중과 유예 종료와 토지거래허가 경과조치",
    publishedAt: "2026-04-23",
    effectiveAt: "2026-04-23",
    lawId: "285631",
    lawName: "소득세법 시행령",
    lawNumber: "대통령령 제36276호",
    article: "제167조의3 등",
    topic: "부동산 세금",
    agency: "재정경제부",
    summary: "다주택 양도세 중과 유예를 2026년 5월 9일 종료하면서 토지거래허가 대상 거래의 경과조치를 보완했습니다.",
    changes: "5월 9일까지 계약한 경우에 더해, 같은 날까지 토지거래허가를 신청한 경우의 적용 요건을 두었습니다.",
    appliesTo: "종료 시점 전후 조정대상지역 주택을 양도한 다주택자 중 경과조치 확인이 필요한 경우",
    appliesFrom: "허가신청일·계약일·양도일 등 해당 조항의 요건을 함께 확인합니다.",
    preparation: "허가신청 접수증, 계약금 증빙과 잔금·등기 자료를 확인하고 실제 적용 여부는 국세청 또는 세무 전문가에게 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=285631&efYd=20260423",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "property-tax-single-home-ratio-2026",
    endsAt: "2026-12-31",
    historyNote: "2026년 과세분의 기록입니다. 다음 연도의 산정 기준은 해당 연도 법령을 다시 확인하세요.",
    title: "2026년 1세대 1주택 재산세 과세표준 산정 기준",
    publishedAt: "2026-05-29",
    effectiveAt: "2026-06-01",
    lawId: "286395",
    lawName: "지방세법 시행령",
    lawNumber: "대통령령 제36364호",
    article: "제109조 제1항 제2호 단서",
    topic: "부동산 세금",
    agency: "행정안전부",
    summary: "2026년에도 1세대 1주택의 재산세 과세표준 산정에 공시가격 구간별 공정시장가액비율을 적용하도록 규정했습니다.",
    changes: "1세대 1주택에 2025년도와 같은 공정시장가액비율을 적용합니다.",
    appliesTo: "2026년 재산세 납세의무가 성립하는 1세대 1주택인 경우",
    appliesFrom: "2026년도 재산세 산정분에 해당합니다.",
    preparation: "과세기준일 현재 1세대 1주택 해당 여부와 공시가격을 확인한 뒤 관할 지자체의 재산세 안내를 참고하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=286395&efYd=20260601",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "registered-rental-inheritance-2027",
    title: "등록임대사업자 상속 승계와 임대차 변경신고 개정",
    publishedAt: "2026-09-08",
    effectiveAt: "2027-03-09",
    lawId: "289169",
    lawName: "민간임대주택에 관한 특별법",
    lawNumber: "법률 제21899호",
    topic: "등록임대주택",
    agency: "국토교통부",
    article: "제27조·제31조·제42조제8항·제43조의2·제46조 및 부칙 제2~5조",
    summary: "상속 승계를 신고하도록 하고, 임차인 모집 제한 및 임대차 변경신고 기준을 정비합니다.",
    changes: "임대사업자의 사망 후 사업을 계속하는 상속인은 사망일부터 90일 이내 관할 지방자치단체에 신고합니다. 100세대 이상 공동주택의 변경신고 기한도 정비됩니다.",
    appliesTo: "등록임대사업자, 상속인 및 등록임대주택 임차인 모집·계약 신고를 담당하는 사람",
    appliesFrom: "상속 승계는 2027.3.9 이후 상속 개시분, 임대차 신고는 같은 날 이후 신고·변경신고분부터 적용합니다. 모집 제한은 시행 당시 모집 중인 경우에도 적용됩니다.",
    preparation: "등록 현황, 상속 개시일, 임대차계약 및 변경신고 시점, 모집 자격을 확인하고 시행 전 하위법령과 신고 서식을 다시 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=289169&efYd=20270309",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "registered-rental-guarantee-2025",
    title: "임대사업자 사기 시 임대보증금 보증 취소 보호",
    publishedAt: "2025-01-14",
    effectiveAt: "2025-06-04",
    lawId: "268183",
    lawName: "민간임대주택에 관한 특별법",
    lawNumber: "법률 제20550호·제20661호",
    topic: "등록임대주택",
    agency: "국토교통부",
    article: "제49조 및 개정법 부칙",
    summary: "임대사업자의 사기 등의 행위가 있어도 임차인에게 잘못이 없으면 보증 취소 피해를 입지 않도록 보호합니다.",
    changes: "임차인에게 잘못이 없다면 임대사업자 사기 등의 이유로 임대보증금 보증을 취소할 수 없도록 규정합니다.",
    appliesTo: "등록임대사업자 및 임대보증금 보증에 가입한 임차인",
    appliesFrom: "2025.6.4 시행. 법률 공포일은 2025.1.14이나 제49조제8항~제11항은 2025.6.4 시행입니다. 제8항은 시행 당시 가입분 및 부칙에 해당하는 해지·취소 보증에도 적용됩니다.",
    preparation: "임대보증금 보증서, 해지·취소 통지, 임차인의 귀책 여부와 부칙을 확인하고 보증회사에 문의하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=268183&efYd=20250604",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "commercial-lease-management-fee-2026",
    title: "상가 임차인의 관리비 내역 요구권 신설",
    publishedAt: "2025-11-11",
    effectiveAt: "2026-05-12",
    lawId: "279651",
    lawName: "상가건물 임대차보호법",
    lawNumber: "법률 제21083호",
    topic: "주택 임대차",
    agency: "법무부, 국토교통부",
    article: "제19조·제19조의2 및 부칙 제2조",
    summary: "상가 임대차 표준계약서의 관리비 항목과 임차인의 관리비 내역 요청권을 규정합니다.",
    changes: "관리비를 납부하기로 합의한 임차인이 내역 제공을 요청하면 임대인이 제공해야 합니다.",
    appliesTo: "법 적용 요건을 충족하며 관리비를 임대인에게 지급하기로 한 상가 임차인과 임대인",
    appliesFrom: "2026.5.12 이후 계약을 체결하거나 갱신하는 경우부터 제19조의2가 적용됩니다.",
    preparation: "환산보증금 등 적용 범위, 계약·갱신일, 관리비 합의와 항목을 확인하세요. 시행령 제8조도 참고하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=279651&efYd=20260512",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "commercial-lease-management-fee-breakdown",
    title: "상가 관리비 항목별 금액과 소액 관리비 예외",
    publishedAt: "2026-05-06",
    effectiveAt: "2026-05-12",
    lawId: "285771",
    lawName: "상가건물 임대차보호법 시행령",
    lawNumber: "대통령령 제36294호",
    topic: "주택 임대차",
    agency: "법무부, 국토교통부",
    article: "제8조 및 법률 제21083호 부칙 제2조",
    summary: "상가 관리비 내역 제공 시 비용 항목별 금액을 구체화합니다.",
    changes: "일반관리비·청소비 등을 포함한 14개 비용 항목별 금액을 제공하되, 임대인에게 지급할 월 관리비가 10만원 미만이면 포함 항목만 표시할 수 있습니다.",
    appliesTo: "관리비 내역 제공 의무에 해당하는 상가 임대인과 임차인",
    appliesFrom: "2026.5.12 이후 체결·갱신 계약에 적용되는 법 제19조의2의 세부 기준입니다.",
    preparation: "월 관리비와 항목별 부과 근거를 확인하고 10만원 미만 기준을 구분하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=285771&efYd=20260512",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "purchase-funds-permit-zone-2026",
    title: "허가구역 주택 자금조달계획 신고 기준",
    publishedAt: "2025-12-09",
    effectiveAt: "2026-02-10",
    lawId: "280211",
    lawName: "부동산 거래신고 등에 관한 법률 시행령",
    lawNumber: "대통령령 제35899호",
    topic: "거래신고",
    agency: "국토교통부",
    article: "별표 1 및 부칙 제2조",
    summary: "외국인 매수 및 허가구역 주택 취득 관련 거래 신고사항을 보강합니다.",
    changes: "토지거래허가구역 소재 주택에 대한 자금조달계획 및 외국인 주택 매수 시 체류자격 관련 신고 기준을 추가했습니다.",
    appliesTo: "해당 주택을 매수하는 거래당사자 및 신고를 담당하는 중개사",
    appliesFrom: "2026.2.10 이후 체결한 거래계약부터 별표 1 개정사항이 적용됩니다.",
    preparation: "거래계약일과 허가구역 해당 여부, 매수인 자격, 개정 신고서 및 자금조달계획서와 증빙을 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=280211&efYd=20260210",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "foreign-land-permit-extension-2026",
    title: "외국인 주택 토지거래허가구역 재지정",
    publishedAt: "2026-08-20",
    effectiveAt: "2026-08-26",
    lawId: "eum-639892",
    lawName: "토지거래허가구역 재지정 공고",
    lawNumber: "국토교통부공고 제2026-1105호",
    topic: "토지거래허가",
    agency: "국토교통부",
    article: "부동산 거래신고 등에 관한 법률 제10조 및 지정 공고",
    summary: "외국인 대상 토지거래허가구역 지정 기간을 1년 연장합니다.",
    changes: "서울 전역 및 경기·인천 일부의 기존 지정 범위를 연장하며 행정구역 변경 사항을 반영합니다.",
    appliesTo: "지정구역에서 외국인 등이 매수하는 허가 대상 주택 거래",
    appliesFrom: "2026.8.26~2027.8.25. 구체적인 대상 지역·면적·예외는 공고 원문에서 확인해야 합니다.",
    preparation: "매수인 자격과 매물의 지번·주택 유형·해당 필지의 지정 여부를 토지이음 및 관할 지자체에서 확인하세요.",
    source: "토지이음",
    sourceUrl: "https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq=639892",
    checkedAt: "2026-12-14",
    issueLabel: "공고",
    endsAt: "2027-08-25",
    historyNote: "기간 종료 후 재지정 여부는 관할 기관의 후속 공고를 확인하세요.",
  },
  {
    category: "legal",
    slug: "short-term-rental-aggregate-tax-exclusion",
    title: "6년 단기 등록임대주택 종부세 합산배제 요건",
    publishedAt: "2025-02-28",
    effectiveAt: "2025-06-04",
    lawId: "269477",
    lawName: "종합부동산세법 시행령",
    lawNumber: "대통령령 제35352호",
    topic: "부동산 세금",
    agency: "기획재정부",
    article: "제3조제1항제10호·제11호 및 부칙 제1~3조",
    summary: "요건을 충족하는 단기민간임대주택에 종부세 합산배제 제도를 적용할 수 있도록 개정했습니다.",
    changes: "건설·매입 단기등록임대주택 중 가액 등 합산배제 요건을 갖춘 주택을 추가했습니다.",
    appliesTo: "단기 등록임대주택을 보유한 종합부동산세 납세자",
    appliesFrom: "관련 조항은 2025.6.4 시행합니다. 2025년 과세기준일에 임대 중이고 합산배제 신고기간 종료일까지 등록하는 등 부칙 제3조의 특례 요건을 갖춘 경우 해당 연도에 적용할 수 있습니다.",
    preparation: "등록일, 주택 유형, 공시가격, 임대의무기간 및 합산배제 신고 요건을 확인하고 국세청에 문의하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=269477&efYd=20250604",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "trust-register-warning-2025",
    title: "신탁 부동산 등기기록에 거래 주의사항 표시",
    publishedAt: "2024-11-29",
    effectiveAt: "2025-01-31",
    lawId: "266847",
    lawName: "부동산등기규칙",
    lawNumber: "대법원규칙 제3169호",
    topic: "등기·권리관계",
    agency: "법원행정처",
    article: "부동산등기법 제81조 및 부동산등기규칙 부칙 제2조",
    summary: "신탁재산 거래 시 등기기록의 주의사항과 신탁원부를 확인하도록 신탁등기 규정이 개정됐습니다.",
    changes: "신탁등기 기록에 거래 주의사항을 기재하고 종전 신탁등기에도 이를 정비하는 경과규정을 마련했습니다.",
    appliesTo: "신탁등기가 되어 있는 주택·상가 등의 매매 및 임대차를 중개할 때",
    appliesFrom: "관련 개정은 2025.1.31 시행합니다. 종전 신탁등기 주의사항 정비에는 부칙 제2조의 기간 및 연장 여부가 적용됩니다.",
    preparation: "등기사항증명서뿐 아니라 신탁원부의 처분·임대 권한과 수탁자 동의 요건을 직접 확인하세요. 주의사항 표시만으로 거래 권한이 확인되는 것은 아닙니다.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=266847&efYd=20250131",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "foreign-land-permit-original-2025",
    title: "외국인 주택 토지거래허가구역 최초 지정 (2025년)",
    publishedAt: "2025-08-21",
    effectiveAt: "2025-08-26",
    endsAt: "2026-08-25",
    supersededAt: "2026-08-26",
    successorUrl: "https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?seq=639892",
    historyNote: "최초 지정 기간은 종료됐습니다. 이후 거래에는 재지정 공고와 적용 기간을 확인하세요.",
    issueLabel: "공고",
    lawId: "eum-618957",
    lawName: "외국인 등 토지거래허가구역 지정 공고",
    lawNumber: "국토교통부공고 제2025-1058호",
    topic: "토지거래허가",
    agency: "국토교통부",
    article: "부동산 거래신고 등에 관한 법률 제10조 및 지정 공고",
    summary: "외국인 주택 매수에 대한 토지거래허가구역 최초 지정 이력입니다.",
    changes: "서울 전역과 경기·인천 일부의 외국인 대상 주택거래 허가구역을 지정했습니다.",
    appliesTo: "해당 지정기간 중 외국인 등이 매수하는 공고 대상 주택",
    appliesFrom: "2025.8.26~2026.8.25 지정분입니다. 2026.8.26 이후에는 후속 재지정 공고를 확인하세요.",
    preparation: "당시의 거래계약일, 주소 및 매수인 자격을 기준으로 당시 공고의 지역·기간·대상·예외를 확인하세요.",
    source: "토지이음",
    sourceUrl: "https://www.eum.go.kr/web/gs/gv/gvGosiDet.jsp?mobile_yn=&seq=618957",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "registered-rental-management-audit-2026",
    title: "등록임대주택 관리비 회계감사 요구 절차 보완",
    publishedAt: "2026-10-27",
    effectiveAt: "2026-10-27",
    lawId: "291515",
    lawName: "민간임대주택에 관한 특별법 시행규칙",
    lawNumber: "국토교통부령 제1634호",
    topic: "등록임대주택",
    agency: "국토교통부",
    article: "제22조제7항 및 부칙 제1조",
    summary: "등록임대주택의 관리비 및 사용료 관련 회계감사 요구에 대한 임대사업자의 응답 기준을 정비했습니다.",
    changes: "관리비 분쟁이 있는 경우 임차인 과반수 결의 또는 임차인대표회의를 통한 회계감사 요구에 정당한 사유 없이 거절할 수 없도록 개정했습니다.",
    appliesTo: "해당 규칙의 관리비 회계감사 대상 민간임대주택 임대사업자 및 임차인",
    appliesFrom: "제22조제7항은 2026.10.27 시행합니다. 관리비 신고·표준임대차계약서 개정은 별도 시행일입니다.",
    preparation: "관리비 장부, 사용명세, 임차인 결의 또는 대표회의 요구 사실을 확인하세요. 감사비용 및 대상 요건은 원문에서 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=291515&efYd=20261027",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "registered-rental-management-fee-form-2027",
    title: "등록임대 관리비·사용료 신고서와 표준계약서 개정",
    publishedAt: "2026-10-27",
    effectiveAt: "2027-04-28",
    lawId: "291515",
    lawName: "민간임대주택에 관한 특별법 시행규칙",
    lawNumber: "국토교통부령 제1634호",
    topic: "등록임대주택",
    agency: "국토교통부",
    article: "제18조의2, 별지 제21호·제24호서식 및 부칙 제1조",
    summary: "등록임대주택 계약 신고와 표준계약서의 관리비 및 사용료 내용을 구체화합니다.",
    changes: "개정 신고사항과 서식에 관리비·사용료의 금액 또는 산정방식을 표현하도록 정비했습니다.",
    appliesTo: "등록임대주택 임대차계약 신고 및 표준임대차계약서 작성 대상",
    appliesFrom: "2026.10.27 공포됐으나 제18조의2 및 별지 제21호·제24호 서식은 2027.4.28 시행합니다. 공포일을 시행일로 보지 않습니다.",
    preparation: "관리비·사용료 산정 근거와 개정 신고·표준계약 서식을 준비하고 실제 신고일에 적용되는 법령 버전을 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/lsInfoP.do?lsiSeq=291515&efYd=20270428",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "registered-rental-decree-deposit-and-deletion-2025",
    title: "등록임대 보증 가입 주택가격과 임대의무기간 기준",
    publishedAt: "2025-06-02",
    effectiveAt: "2025-06-04",
    lawId: "271477",
    lawName: "민간임대주택에 관한 특별법 시행령",
    lawNumber: "대통령령 제35581호",
    topic: "등록임대주택",
    agency: "국토교통부",
    article: "제34조제1항제4호·제39조제2항 및 부칙",
    summary: "임대보증금 보증에 가입할 때의 주택가격 평가 기준과 임대의무기간 개시 기준을 정비했습니다.",
    changes: "단기에서 장기로 변경하는 의무기간 개시 기준을 정하고 보증 대상 주택가격은 공시가격 또는 보증회사 기준을 우선합니다.",
    appliesTo: "단기에서 장기 변경, 담보권이 설정된 주택의 보증 가입 업무",
    appliesFrom: "2025.6.4 시행. 변경신고 수리일, 보증 신청 시점과 해당 조항의 요건을 확인합니다.",
    preparation: "등록증·등기사항증명서·변경신고 수리일·담보권과 공시가격 및 보증회사 인정 기준을 함께 확인하세요. 감정평가는 법정 예외 요건을 확인해야 합니다.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=271477&efYd=20250604",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "registered-rental-decree-rent-management-2027",
    title: "100세대 이상 등록임대 임대료 조례·관리비 신고 기준",
    publishedAt: "2026-10-27",
    effectiveAt: "2027-04-28",
    lawId: "291499",
    lawName: "민간임대주택에 관한 특별법 시행령",
    lawNumber: "대통령령 제36796호",
    topic: "등록임대주택",
    agency: "국토교통부",
    article: "제34조의2제1호·제36조제1항제2호의2 및 제2호의3·부칙 제1~2조",
    summary: "일정 규모 등록임대주택 임대료 증액 조례 주체를 확대하고 계약 신고에 관리비·사용료 정보를 추가합니다.",
    changes: "기존 기초지자체 조례뿐 아니라 광역지자체 조례도 5% 범위 내 별도 증액 기준을 정할 수 있게 합니다. 관리비·사용료의 부과금액 또는 산정방식을 신고사항에 포함합니다.",
    appliesTo: "법령에서 정한 100세대 이상 임대단지 및 관리비·사용료 신고 대상 등록임대사업자",
    appliesFrom: "관련 조항은 2027.4.28 시행. 관리비·사용료 신고 개정은 시행 이후 계약 체결·갱신·변경분부터 적용됩니다. 부칙 제1조 단서의 일부 조항은 2026.10.27 시행합니다.",
    preparation: "단지 규모와 공공지원 유형 예외, 소재지 조례, 계약일·갱신일·변경일 및 개정 표준임대차계약서와 관리비 산정 근거를 확인하세요.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=291499&efYd=20270428",
    checkedAt: "2026-12-14",
  },
  {
    category: "legal",
    slug: "farmland-temporary-use-2026",
    title: "농지 타용도 일시사용허가 대상 확대",
    publishedAt: "2026-06-16",
    effectiveAt: "2026-12-17",
    lawId: "286901",
    lawName: "농지법",
    lawNumber: "법률 제21798호",
    topic: "토지거래허가",
    agency: "농림축산식품부",
    article: "제32조제1항제2호·제36조제1항제4호의2 및 제6호·부칙 제1조제2호, 제2조",
    summary: "일정 요건의 영농형 태양광 발전설비와 농산어촌 체험시설을 농지 타용도 일시사용허가 대상에 추가합니다.",
    changes: "농업진흥지역 밖 농지 등 관련 부령에 해당하는 농지는 법정 영농형 태양광 시설의 일시사용허가 대상이 될 수 있습니다. 건축허가·신고 대상이 아닌 농산어촌 체험시설도 대통령령 요건을 갖춘 경우 대상에 포함됩니다.",
    appliesTo: "농지 매매·임대 및 일시사용 가능 여부를 확인하는 토지 거래당사자",
    appliesFrom: "제32조·제36조 등은 2026.12.17 시행. 영농형 태양광에 관한 기존 협의 변경에는 부칙 제2조의 적용례를 확인해야 합니다. 상속농지 소유·임대 관련 일부 조항은 2년 후 별도 시행입니다.",
    preparation: "토지이용계획의 농업진흥지역 여부, 농지 취득 요건, 해당 시설과 허가·협의 대상 및 시행 하위법령을 관할 농지 부서에서 확인하세요. 일시사용허가가 농지전용허가 또는 건축허가를 대체하지 않습니다.",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/LSW/lsInfoP.do?ancNo=21798&ancYd=20260616&efYd=20261217&lsiSeq=286901",
    checkedAt: "2026-12-14",
  },
];

export const HOME_UPDATES: readonly HomeUpdate[] = [
  ...REVIEWED_UPDATES.filter((item) => !ARCHIVED_SLUGS.has(item.slug)),
  ...LEGAL_SEED.filter((item) => !ARCHIVED_SLUGS.has(item.slug)),
];

/** 사람이 이미 판단한 법령 버전(법령일련번호). 보관 자료를 포함해 자동 수집에서 뺀다 */
export const REVIEWED_LAW_IDS: ReadonlySet<string> = new Set(
  [...REVIEWED_UPDATES, ...LEGAL_SEED].flatMap((item) => (item.category === "legal" ? [item.lawId] : []))
);

const LAW_SINCE_YEARS = 2;

/** 달력 기준 2년 전 날짜. 윤일은 그 달의 말일로 맞춘다 */
export function lawSince(today: string): string {
  const [year, month, day] = today.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year - LAW_SINCE_YEARS, month, 0)).getUTCDate();
  return [year - LAW_SINCE_YEARS, month, Math.min(day, lastDay)]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

/** 최근 2년 안에 공포한 개정만 보인다. 고시·공고는 공포가 아니라 제외하지 않는다 */
export function isCurrentLegal(item: LegalUpdate, today: string): boolean {
  return Boolean(item.issueLabel) || item.publishedAt >= lawSince(today);
}

export function isUpdateCategory(value: string): value is UpdateCategory {
  return value === "news" || value === "legal";
}

/** 주어진 시각의 한국 날짜 (YYYY-MM-DD) */
export function kstDate(now: Date): string {
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 수집·확인일이 아니라 원문 발행일만 기준으로 한다 */
export function isTodayNews(item: HomeUpdate, today: string): boolean {
  return item.category === "news" && item.publishedAt === today;
}

export function legalStatus(item: LegalUpdate, today: string): LegalStatus {
  return item.effectiveAt <= today ? "시행 중" : "시행 예정";
}

/** 이력은 기존 시행 중 탭에 보존하되 현행으로 표시하지 않는다. */
export function legalDisplayStatus(item: LegalUpdate, today: string): LegalDisplayStatus {
  if (item.supersededAt && today >= item.supersededAt) return "시행 이력";
  if (item.endsAt && today > item.endsAt) return "기간 종료";
  return legalStatus(item, today);
}

export function legalBadges(item: LegalUpdate, today: string): string[] {
  if (!today) return [];
  const labels: string[] = [];
  if (item.effectiveAt === today && legalDisplayStatus(item, today) === "시행 중") labels.push("오늘 시행");
  else if (isRecentlyEffective(item, today)) labels.push("최근 시행");
  if (item.addedAt === today) labels.push("새로 추가");
  return labels;
}

export function formatUpdateDate(date: string): string {
  return date.replaceAll("-", ".");
}

export function effectiveDateLabel(item: LegalUpdate, today: string): string {
  const suffix = legalStatus(item, today) === "시행 중" ? "시행" : "시행 예정";
  return `${formatUpdateDate(item.effectiveAt)} ${suffix}`;
}

/** YYYY-MM-DD 에서 days 만큼 옮긴 날짜 */
export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 오늘을 포함한 한국 시간 발행일 14개를 보관한다. */
export function oldestNewsDate(today: string): string {
  return shiftDate(today, -13);
}

export function retainCurrentUpdates(items: readonly HomeUpdate[], today: string): HomeUpdate[] {
  const cutoff = oldestNewsDate(today);
  return items.filter((item) => item.category === "legal" || item.publishedAt >= cutoff);
}

/** to 가 from 보다 며칠 뒤인지 */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** 발행일이 오늘·어제인지. 날짜를 아직 모르면 null */
export function newsAge(item: HomeUpdate, today: string): "today" | "yesterday" | "older" | null {
  if (!today || item.category !== "news") return null;
  if (isTodayNews(item, today)) return "today";
  return item.publishedAt === shiftDate(today, -1) ? "yesterday" : "older";
}

/** 시행한 지 3개월 이내면 신규: 「최근 시행」 문구와 목록 왼쪽 초록 막대에 함께 쓴다. 말일은 그 달의 말일로 맞춘다 */
export function isRecentlyEffective(item: LegalUpdate, today: string): boolean {
  if (!today || legalDisplayStatus(item, today) !== "시행 중") return false;
  const [year, month, day] = today.split("-").map(Number);
  const from = new Date(Date.UTC(year, month - 4, day));
  if (from.getUTCDate() !== day) from.setUTCDate(0);
  return item.effectiveAt <= today && item.effectiveAt >= from.toISOString().slice(0, 10);
}

const CORE_KEYWORDS = ["공인중개", "중개사", "중개업", "전세사기", "허위매물", "임대차", "거래신고", "실거래", "토지거래"];
const KEYWORDS = ["주택", "부동산", "전세", "월세", "매매", "아파트", "오피스텔", "분양", "청약", "재건축", "재개발", "정비사업",
  // 거래량에 영향을 주는 개발·교통 호재
  "GTX", "광역급행", "신도시", "공공택지", "역세권", "광역교통", "도심복합", "모아주택", "모아타운"];

/** 제목으로만 매기는 중개 관련성 */
export function newsRelevance(title: string): number {
  return (
    CORE_KEYWORDS.filter((word) => title.includes(word)).length * 3 +
    KEYWORDS.filter((word) => title.includes(word)).length
  );
}

function isHost(value: string, domain: string): boolean {
  try {
    const host = new URL(value).hostname.replace(/\.$/, "");
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

/** 한미일보는 상업 이용 금지 안내에 따라 수집·공개 모두에서 뺀다 */
export function isBlockedSource(source: string, sourceUrl: string): boolean {
  return source.replace(/\s/g, "").includes("한미일보") || isHost(sourceUrl, "hanmiilbo.kr");
}

export function isOfficialSource(sourceUrl: string): boolean {
  return isHost(sourceUrl, "molit.go.kr") || isHost(sourceUrl, "law.go.kr");
}

export interface NewsIssue {
  lead: NewsUpdate;
  /** 서로 다른 출처 수 */
  sourceCount: number;
}

/** 최신순 정렬 후, 3일 범위에서 제목이 거의 같은 기사를 대표 1건으로 묶는다 */
export function groupNews(items: readonly HomeUpdate[]): NewsIssue[] {
  const issues: { lead: NewsUpdate; sources: Set<string> }[] = [];
  const news = items
    .filter((item): item is NewsUpdate => item.category === "news")
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  for (const item of news) {
    const issue = issues.find(
      ({ lead }) =>
        daysBetween(item.publishedAt, lead.publishedAt) < ISSUE_WINDOW_DAYS &&
        isSimilarTitle(lead.title, item.title)
    );
    if (issue) issue.sources.add(item.source);
    else issues.push({ lead: item, sources: new Set([item.source]) });
  }
  return issues.map(({ lead, sources }) => ({ lead, sourceCount: sources.size }));
}

/** 뉴스는 같은 이슈를 묶고 최근 발행순, 발행일별 최대 10건 */
export function getNews(items: readonly HomeUpdate[] = HOME_UPDATES): NewsUpdate[] {
  const counts = new Map<string, number>();
  return groupNews(items)
    .map((issue) => issue.lead)
    .filter((item) => {
      const count = (counts.get(item.publishedAt) ?? 0) + 1;
      counts.set(item.publishedAt, count);
      return count <= NEWS_PER_DAY_LIMIT;
    });
}

const POLICY_TITLE = /시행|대책|방안|개정|제도|입법예고|행정예고|발표/;

/**
 * 홈 최대 5건. 발행일 내림차순으로 표시하고 같은 날은 정책 발표·관련성·복수 출처를 우선한다.
 * 한 출처는 3건까지이며 모자라면 실제 건수만 돌려준다.
 */
export function getHomeNews(items: readonly HomeUpdate[], today: string): NewsUpdate[] {
  const ranked = groupNews(today ? retainCurrentUpdates(items, today) : items).map(({ lead, sourceCount }) => {
    const age = today ? Math.max(0, daysBetween(lead.publishedAt, today)) : 0;
    return {
      lead,
      policy:
        today !== "" &&
        age < POLICY_PRIORITY_DAYS &&
        isOfficialSource(lead.sourceUrl) &&
        POLICY_TITLE.test(lead.title),
      score: today ? Math.min(newsRelevance(lead.title), 6) + (sourceCount - 1) * 3 : 0,
    };
  });
  ranked.sort(
    (a, b) =>
      b.lead.publishedAt.localeCompare(a.lead.publishedAt) ||
      Number(b.policy) - Number(a.policy) ||
      b.score - a.score
  );
  const counts = new Map<string, number>();
  return ranked
    .map((entry) => entry.lead)
    .filter((item) => {
      const count = (counts.get(item.source) ?? 0) + 1;
      counts.set(item.source, count);
      return count <= HOME_NEWS_PER_SOURCE_LIMIT;
    })
    .slice(0, HOME_UPDATES_LIMIT);
}

/** 상세에서 연결할 같은 이슈의 공식 자료 */
export function relatedOfficialNews(
  item: NewsUpdate,
  items: readonly HomeUpdate[]
): NewsUpdate[] {
  return items.filter(
    (other): other is NewsUpdate =>
      other.category === "news" &&
      other.slug !== item.slug &&
      other.sourceUrl !== item.sourceUrl &&
      isOfficialSource(other.sourceUrl) &&
      Math.abs(daysBetween(item.publishedAt, other.publishedAt)) < ISSUE_WINDOW_DAYS &&
      isSimilarTitle(item.title, other.title)
  );
}

/** 같은 이슈를 먼저 묶고, before 이전의 발행일을 최대 7개 담는다. */
export function paginateNews(
  items: readonly HomeUpdate[],
  before?: string
): { items: NewsUpdate[]; nextBefore: string | null } {
  const news = getNews(items).filter((item) => !before || item.publishedAt < before);
  const dates = [...new Set(news.map((item) => item.publishedAt))];
  const shown = dates.slice(0, NEWS_PAGE_DAYS);
  return {
    items: news.filter((item) => shown.includes(item.publishedAt)),
    nextBefore: dates.length > shown.length ? (shown.at(-1) ?? null) : null,
  };
}

/** 숨김 기록(slug 또는 원문 URL)에 걸린 항목을 뺀다. 재수집해 slug 가 달라져도 URL 로 막힌다 */
export function excludeHidden<T extends HomeUpdate>(
  items: readonly T[],
  hiddenKeys: Iterable<string>
): T[] {
  const hidden = new Set(
    [...hiddenKeys].map((key) => (key.startsWith("http") ? normalizeSourceUrl(key) : key))
  );
  // 저장소 기사를 slug 로 숨겨도 같은 원문의 수집분까지 막는다. 법령 URL 은 버전 공용이라 제외
  for (const item of HOME_UPDATES) {
    if (item.category === "news" && hidden.has(item.slug)) {
      hidden.add(normalizeSourceUrl(item.sourceUrl));
    }
  }
  return items.filter(
    (item) =>
      !hidden.has(item.slug) &&
      !(item.category === "news" && hidden.has(normalizeSourceUrl(item.sourceUrl)))
  );
}

/** ISO 시각 → 한국 시간 YYYY.MM.DD HH:mm */
export function formatKstDateTime(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return "";
  const text = new Date(time + 9 * 3_600_000).toISOString();
  return `${formatUpdateDate(text.slice(0, 10))} ${text.slice(11, 16)}`;
}

/** 홈 인사 아래 안내 대상: 오늘 처음 공개했거나 오늘 시행하는 법령 */
export function getNewLegal(
  today: string,
  items: readonly HomeUpdate[] = HOME_UPDATES
): LegalUpdate[] {
  if (!today) return [];
  // 시행 하루 전(D-1)과 당일, 그리고 오늘 새로 등록한 법령
  const tomorrow = shiftDate(today, 1);
  return getLegal(today, "전체", items).filter(
    (item) => item.addedAt === today || item.effectiveAt === today || item.effectiveAt === tomorrow
  );
}

/** 홈 인사말 아래 안내의 윗줄. 제목은 아랫줄에 따로 쓴다 */
export function newLegalLabel(item: LegalUpdate, today: string): string {
  if (item.effectiveAt > today) return `시행 예정 D-${daysBetween(today, item.effectiveAt)}`;
  return item.effectiveAt === today ? "오늘부터 시행하는 법령" : "오늘 새로 등록한 시행 법령";
}

export function normalizeSourceUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith("utm_")) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.toString();
  } catch {
    return value;
  }
}

/** 띄어쓰기·기호만 다르거나 거의 같은 제목. 숫자(월·건수)가 다르면 다른 소식이다 */
export function isSimilarTitle(a: string, b: string): boolean {
  const clean = (value: string) => value.toLowerCase().replace(/[^0-9a-z가-힣一-龥]/g, "");
  const digits = (value: string) => (value.match(/\d+/g) ?? []).join(",");
  const [x, y] = [clean(a), clean(b)];
  if (x === y) return x.length > 0;
  if (digits(a) !== digits(b) || x.length < 2 || y.length < 2) return false;
  const pairs = (value: string) =>
    new Set(Array.from({ length: value.length - 1 }, (_, i) => value.slice(i, i + 2)));
  const [p, q] = [pairs(x), pairs(y)];
  const shared = [...p].filter((pair) => q.has(pair)).length;
  return (2 * shared) / (p.size + q.size) >= 0.8;
}

function isSameUpdate(a: HomeUpdate, b: HomeUpdate): boolean {
  if (a.slug === b.slug) return true;
  if (a.category === "legal") {
    return b.category === "legal" && a.lawId === b.lawId && a.effectiveAt === b.effectiveAt && a.topicKey === b.topicKey;
  }
  if (b.category !== "news") return false;
  // 다른 출처의 비슷한 제목은 남긴다. 복수 출처 계산과 공식 자료 연결에 필요하다
  return (
    normalizeSourceUrl(a.sourceUrl) === normalizeSourceUrl(b.sourceUrl) ||
    (a.source === b.source && a.publishedAt === b.publishedAt && isSimilarTitle(a.title, b.title))
  );
}

/** 검토해 둔 base 를 우선하고, 중복을 뺀 extra 를 뒤에 붙인다. 상한은 목록을 만들 때 적용한다 */
export function mergeHomeUpdates(
  base: readonly HomeUpdate[],
  extra: readonly HomeUpdate[]
): HomeUpdate[] {
  const merged = [...base];
  const slugs = new Set(base.map((item) => item.slug));
  const lawKey = (item: LegalUpdate) => JSON.stringify([item.lawId, item.effectiveAt, item.topicKey ?? ""]);
  const laws = new Set(base.filter((item): item is LegalUpdate => item.category === "legal").map(lawKey));
  const news = base.filter((item): item is NewsUpdate => item.category === "news");
  for (const item of extra) {
    if (slugs.has(item.slug)) continue;
    if (item.category === "legal") {
      const key = lawKey(item);
      if (laws.has(key)) continue;
      laws.add(key);
    } else {
      if (news.some((existing) => isSameUpdate(existing, item))) continue;
      news.push(item);
    }
    slugs.add(item.slug);
    merged.push(item);
  }
  return merged;
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** 파일 확장자 또는 정부 사이트의 첨부 주소를 판별한다 */
export function isFileDownloadUrl(value: string): boolean {
  if (!isHttpsUrl(value)) return false;
  const path = new URL(value).pathname;
  return /\.(pdf|hwpx?|docx?|xlsx?|zip)$/i.test(path) ||
    (isHost(value, "go.kr") && /(fl|file)down(load)?[^/]*$|\/download[^/]*$/i.test(path));
}

/** 자동 선별 항목의 원문은 그 법령 버전의 본문 페이지여야 한다 */
function isVersionUrl(value: string, lawId: string): boolean {
  const url = new URL(value);
  return (
    (url.hostname === "www.law.go.kr" || url.hostname === "law.go.kr") &&
    /^(\/LSW)?\/lsInfoP\.do$/.test(url.pathname) &&
    url.searchParams.get("lsiSeq") === lawId &&
    /^\d{8}$/.test(url.searchParams.get("efYd") ?? "")
  );
}

/** 서식 링크는 법제처 첨부 파일 주소(flSeq 하나)만 허용한다 */
function isLawFormUrl(value: string): boolean {
  if (!isHttpsUrl(value)) return false;
  const url = new URL(value);
  const params = [...url.searchParams];
  return (
    (url.hostname === "www.law.go.kr" || url.hostname === "law.go.kr") &&
    !url.port &&
    (url.pathname === "/LSW/flDownload.do" || url.pathname === "/flDownload.do") &&
    params.length === 1 &&
    params[0][0] === "flSeq" &&
    /^\d{1,20}$/.test(params[0][1])
  );
}

/** 서식 PDF 를 원문으로 저장해 공개했던 자료를 본문 + 서식으로 바로잡는다 */
function repairLegacyFormSource(item: LegalUpdate): LegalUpdate {
  const { lawId, flSeq, sourceUrl, formUrl } = LEGACY_FORM_SOURCE;
  const isLegacy =
    item.lawId === lawId &&
    isLawFormUrl(item.sourceUrl) &&
    new URL(item.sourceUrl).searchParams.get("flSeq") === flSeq;
  return isLegacy ? { ...item, sourceUrl, formUrl } : item;
}

function optionalText<K extends string>(raw: Record<string, unknown>, key: K): { [P in K]?: string } {
  const field = raw[key];
  const value = typeof field === "string" && field.length <= 2000 ? field.trim() : "";
  return (value ? { [key]: value } : {}) as { [P in K]?: string };
}

function agencyNames(item: LegalUpdate): string[] {
  return (item.agency ?? "").split(",").map((name) => name.trim()).filter(Boolean);
}

/** 기관 필터 선택지 */
export function getLegalAgencies(items: readonly HomeUpdate[]): string[] {
  const names = items.flatMap((item) => (item.category === "legal" ? agencyNames(item) : []));
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, "ko"));
}

/** 빈 문자열은 전체 — 기관 정보가 없는 자료도 포함한다 */
export function filterByAgency(items: readonly LegalUpdate[], agency: string): LegalUpdate[] {
  return items.filter((item) => !agency || agencyNames(item).includes(agency));
}

/** 허용한 필드만 옮긴다. 필수 값이 비었거나 형식이 다르면 공개하지 않는다 */
export function parseHomeUpdate(value: unknown): HomeUpdate | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  let valid = true;
  const text = (key: string) => {
    const field = raw[key];
    if (typeof field === "string" && field.trim() && field.length <= 2000) return field.trim();
    valid = false;
    return "";
  };
  const date = (key: string) => {
    const field = raw[key];
    if (isValidDate(field)) return field;
    valid = false;
    return "";
  };

  const base = {
    slug: text("slug"),
    title: text("title"),
    summary: text("summary"),
    publishedAt: date("publishedAt"),
    source: text("source"),
    sourceUrl: text("sourceUrl"),
    checkedAt: date("checkedAt"),
    ...(isValidDate(raw.addedAt) ? { addedAt: raw.addedAt } : {}),
  };
  if (!/^[a-z0-9-]{1,100}$/.test(base.slug) || !isHttpsUrl(base.sourceUrl)) return null;
  if (isBlockedSource(base.source, base.sourceUrl)) return null;

  let item: HomeUpdate;
  if (raw.category === "news") {
    item = {
      ...base,
      category: "news",
      ...(typeof raw.reporter === "string" && raw.reporter ? { reporter: raw.reporter } : {}),
    };
  } else if (raw.category === "legal") {
    item = {
      ...base,
      category: "legal",
      lawName: text("lawName"),
      lawNumber: text("lawNumber"),
      lawId: text("lawId"),
      // 자동 선별형은 개정 이유 인용으로 대신한다. 수기형은 네 항목이 모두 있어야 한다
      ...(raw.selection === "auto"
        ? {
            article: "", appliesTo: "", changes: "", preparation: "",
            selection: "auto" as const,
            quote: text("quote"),
            topicKey: text("topicKey"),
            ...(optionalText(raw, "group") as { group?: LawCategory }),
          }
        : {
            article: text("article"),
            appliesTo: text("appliesTo"),
            changes: text("changes"),
            preparation: text("preparation"),
          }),
      effectiveAt: date("effectiveAt"),
      ...(raw.issueLabel === "발령" || raw.issueLabel === "공고" ? { issueLabel: raw.issueLabel } : {}),
      // 선택 필드: 없거나 형식이 다르면 항목은 두고 값만 버린다
      ...(LEGAL_TOPICS.includes(raw.topic as LegalTopic) ? { topic: raw.topic as LegalTopic } : {}),
      ...optionalText(raw, "agency"),
      ...optionalText(raw, "appliesFrom"),
      ...optionalText(raw, "historyNote"),
      ...(isValidDate(raw.endsAt) ? { endsAt: raw.endsAt } : {}),
      ...(isValidDate(raw.supersededAt) ? { supersededAt: raw.supersededAt } : {}),
      ...(typeof raw.successorUrl === "string" && isHttpsUrl(raw.successorUrl)
        ? { successorUrl: raw.successorUrl } : {}),
      ...(typeof raw.officialNoticeUrl === "string" && isHttpsUrl(raw.officialNoticeUrl)
        ? { officialNoticeUrl: raw.officialNoticeUrl }
        : {}),
      ...(typeof raw.formUrl === "string" && isLawFormUrl(raw.formUrl)
        ? { formUrl: raw.formUrl }
        : {}),
    };
    if (item.publishedAt > item.effectiveAt ||
        (raw.endsAt !== undefined && (!item.endsAt || item.endsAt < item.effectiveAt)) ||
        (raw.supersededAt !== undefined && (!item.supersededAt || item.supersededAt <= item.effectiveAt))) return null;
    if (item.selection === "auto" && !isVersionUrl(item.sourceUrl, item.lawId)) return null;
    item = repairLegacyFormSource(item);
  } else {
    return null;
  }
  return valid ? item : null;
}

/** home_update_feed 행 중 승인된 것만 공개 항목으로 바꾼다 */
export function updatesFromRows(rows: readonly unknown[]): HomeUpdate[] {
  return rows.flatMap((value) => {
    const row = value as {
      slug?: unknown;
      category?: unknown;
      payload?: unknown;
      approved?: unknown;
      added_on?: unknown;
    } | null;
    if (!row || row.approved !== true || !row.payload || typeof row.payload !== "object") {
      return [];
    }
    const item = parseHomeUpdate({
      ...row.payload,
      slug: row.slug,
      category: row.category,
      addedAt: row.added_on,
    });
    return item ? [item] : [];
  });
}

/** 공개 대상: 최근 2년 공포분 중, 같은 주제는 가장 최근 공포분 하나 */
export function publicLegal(today: string, items: readonly HomeUpdate[]): LegalUpdate[] {
  const current = items.filter(
    (item): item is LegalUpdate => item.category === "legal" && isCurrentLegal(item, today)
  );
  return latestTopics(current);
}

function latestTopics(items: readonly LegalUpdate[]): LegalUpdate[] {
  const latest = new Map<string, LegalUpdate>();
  for (const item of items) {
    const key = item.topicKey ?? item.slug;
    const kept = latest.get(key);
    if (!kept || item.publishedAt > kept.publishedAt) latest.set(key, item);
  }
  return [...latest.values()];
}

/** 법령은 가까운 시행 예정 먼저, 이어서 최근 시행순 */
export function getLegal(
  today: string,
  filter: LegalFilter = "전체",
  items: readonly HomeUpdate[] = HOME_UPDATES
): LegalUpdate[] {
  const legal = items.filter((item): item is LegalUpdate => item.category === "legal");
  const upcoming = legal
    .filter((item) => legalStatus(item, today) === "시행 예정")
    .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const inForce = legal
    .filter((item) => legalStatus(item, today) === "시행 중")
    .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  if (filter === "시행 예정") return upcoming;
  if (filter === "시행 중") return inForce;
  return [...upcoming, ...inForce];
}

export function findUpdate(
  category: string,
  slug: string,
  items: readonly HomeUpdate[] = HOME_UPDATES
): HomeUpdate | undefined {
  return items.find((item) => item.category === category && item.slug === slug);
}

/** 미리보기 5+5 및 오늘 안내 1건만 반환한다. 기존 법령을 삭제하지 않는다. */
/** 홈 법령 칸: 14일 안의 시행 예정(가까운 것 2건) + 최근 시행 3건, 모자라면 반대편으로 채운다. 표시는 시행일 최신순 */
export function selectHomeLegal(today: string, items: readonly HomeUpdate[] = HOME_UPDATES): LegalUpdate[] {
  const until = today ? shiftDate(today, HOME_UPCOMING_DAYS) : "";
  const upcoming = getLegal(today, "시행 예정", items).filter((item) => !until || item.effectiveAt <= until);
  const inForce = getLegal(today, "시행 중", items);
  const recent = Math.min(inForce.length, HOME_UPDATES_LIMIT - Math.min(upcoming.length, HOME_UPCOMING_LEGAL));
  // 같은 날짜는 앞에서 정한 slug 순서를 유지한다(안정 정렬)
  return [...upcoming.slice(0, HOME_UPDATES_LIMIT - recent), ...inForce.slice(0, recent)]
    .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
}

export function selectHomePreview(items: readonly HomeUpdate[], today: string): HomeUpdate[] {
  const legal = selectHomeLegal(today, items);
  const notice = getNewLegal(today, items)[0];
  return mergeHomeUpdates([...getHomeNews(items, today), ...legal], notice ? [notice] : []);
}

export interface LegalCursor { effectiveAt: string; slug: string }
export function parseLegalCursor(value: unknown): LegalCursor | undefined {
  if (typeof value !== "string") return;
  const [effectiveAt, slug, extra] = value.split("|");
  if (extra !== undefined || !isValidDate(effectiveAt) || !/^[a-z0-9-]{1,100}$/.test(slug ?? "")) return;
  return { effectiveAt, slug };
}
export function legalCursor(item: LegalUpdate): string { return `${item.effectiveAt}|${item.slug}`; }
export function afterLegalCursor(item: LegalUpdate, status: LegalStatus, cursor?: LegalCursor): boolean {
  if (!cursor) return true;
  if (item.effectiveAt === cursor.effectiveAt) return item.slug > cursor.slug;
  return status === "시행 예정" ? item.effectiveAt > cursor.effectiveAt : item.effectiveAt < cursor.effectiveAt;
}
export function parseLegalStatus(value: unknown): LegalStatus {
  return value === "시행 예정" ? value : "시행 중";
}
export function parseLegalAgency(value: unknown): string {
  return typeof value === "string" && value.length <= 100 ? value : "";
}
