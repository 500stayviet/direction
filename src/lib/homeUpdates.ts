/**
 * 홈 뉴스·시행 법령 — 원문을 확인한 항목만 담는 저장소 기반 데이터.
 * 기사 본문은 복제하지 않는다. 요약은 확인된 제목 범위를 넘기지 않는다.
 */

export type UpdateCategory = "news" | "legal";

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
  /** 고시처럼 공포가 아닌 발령인 경우 */
  issueLabel?: "발령";
  topic?: LegalTopic;
  /** 소관부처·공고 발행기관. 여러 곳이면 쉼표로 구분. 모르면 비운다(source 로 추정하지 않는다) */
  agency?: string;
  /** 부칙 등으로 확인한 실제 적용 기준 */
  appliesFrom?: string;
  /** 같은 거래에서 확인할 별도 공식 공고 */
  officialNoticeUrl?: string;
  /** 개정 서식 PDF(법제처 첨부 파일). sourceUrl 은 법령·행정규칙 본문 페이지다 */
  formUrl?: string;
}

export const LEGAL_TOPICS = [
  "부동산 세금",
  "거래신고",
  "토지거래허가",
  "주택 임대차",
  "등기·권리관계",
  "공인중개사법",
] as const;
export type LegalTopic = (typeof LEGAL_TOPICS)[number];

export type HomeUpdate = NewsUpdate | LegalUpdate;

export type LegalStatus = "시행 예정" | "시행 중";
export type LegalFilter = "전체" | LegalStatus;

/** 법령 더보기의 상태 선택 */
export const LEGAL_STATUSES: readonly LegalStatus[] = ["시행 중", "시행 예정"];
export const HOME_UPDATES_LIMIT = 5;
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

export const HOME_UPDATES: readonly HomeUpdate[] = [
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
    title: "주거용 확인·설명서에 공동관리비 금액 기재",
    summary:
      "주거용 중개대상물 확인·설명서의 관리에 관한 사항에 관리비 총액과 공동관리비 금액을 각각 기재하는 항목이 있습니다.",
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
    article: "별지 제20호서식(주거용 건축물) ⑥ 관리에 관한 사항",
    appliesTo: "주거용 건축물의 중개대상물 확인·설명서를 작성하는 경우",
    changes:
      "개정 서식에서 관리비 총액과 공동관리비 금액을 구분해 기재합니다. 공동관리비는 관리비 총액에서 세대별 사용량이나 비용을 확인할 수 있는 항목을 제외한 금액입니다.",
    preparation:
      "주거용 별지 제20호서식의 개정본을 사용하고, 관리비에 포함되는 항목과 세대별 사용량 또는 비용을 확인할 수 있는 항목을 구분해 확인하세요.",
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
    changes: "공식 개정 이유에 따르면 외국인이 주택을 매수하면 체류자격 등을 신고합니다.",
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
];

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

/** 시행일이 오늘부터 29일 전까지면 최근 시행으로 표시한다. */
export function isRecentlyEffective(item: LegalUpdate, today: string): boolean {
  return !!today && item.effectiveAt <= today && item.effectiveAt >= shiftDate(today, -29);
}

const CORE_KEYWORDS = ["공인중개", "중개사", "중개업", "전세사기", "허위매물", "임대차", "거래신고", "실거래", "토지거래"];
const KEYWORDS = ["주택", "부동산", "전세", "월세", "매매", "아파트", "오피스텔", "분양", "청약", "재건축", "재개발", "정비사업"];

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
  return getLegal(today, "전체", items).filter(
    (item) => item.addedAt === today || item.effectiveAt === today
  );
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
    return b.category === "legal" && a.lawId === b.lawId && a.effectiveAt === b.effectiveAt;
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
  for (const item of extra) {
    if (!merged.some((existing) => isSameUpdate(existing, item))) merged.push(item);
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
      article: text("article"),
      appliesTo: text("appliesTo"),
      changes: text("changes"),
      preparation: text("preparation"),
      effectiveAt: date("effectiveAt"),
      ...(raw.issueLabel === "발령" ? { issueLabel: "발령" as const } : {}),
      // 선택 필드: 없거나 형식이 다르면 항목은 두고 값만 버린다
      ...(LEGAL_TOPICS.includes(raw.topic as LegalTopic) ? { topic: raw.topic as LegalTopic } : {}),
      ...optionalText(raw, "agency"),
      ...optionalText(raw, "appliesFrom"),
      ...(typeof raw.officialNoticeUrl === "string" && isHttpsUrl(raw.officialNoticeUrl)
        ? { officialNoticeUrl: raw.officialNoticeUrl }
        : {}),
      ...(typeof raw.formUrl === "string" && isLawFormUrl(raw.formUrl)
        ? { formUrl: raw.formUrl }
        : {}),
    };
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

/** 법령은 가까운 시행 예정 먼저, 이어서 최근 시행순 */
export function getLegal(
  today: string,
  filter: LegalFilter = "전체",
  items: readonly HomeUpdate[] = HOME_UPDATES
): LegalUpdate[] {
  const legal = items.filter((item): item is LegalUpdate => item.category === "legal");
  const upcoming = legal
    .filter((item) => legalStatus(item, today) === "시행 예정")
    .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
  const inForce = legal
    .filter((item) => legalStatus(item, today) === "시행 중")
    .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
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
