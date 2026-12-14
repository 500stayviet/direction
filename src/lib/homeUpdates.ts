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
}

export type HomeUpdate = NewsUpdate | LegalUpdate;

export type LegalStatus = "시행 예정" | "시행 중";
export type LegalFilter = "전체" | LegalStatus;

export const LEGAL_FILTERS: readonly LegalFilter[] = ["전체", "시행 예정", "시행 중"];
export const HOME_UPDATES_LIMIT = 5;
export const CATEGORY_LABEL: Record<UpdateCategory, string> = {
  news: "뉴스",
  legal: "시행 법령",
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
    slug: "jeonse-fraud-suspicious-deals",
    title: "정부, 전세사기 의심거래 88건 적발…관련 혐의자 22명 수사의뢰",
    summary:
      "전세사기 의심거래 적발과 수사의뢰를 다룬 보도입니다. 의심·수사의뢰 단계이며 위법이 확정된 것은 아닙니다.",
    publishedAt: "2026-11-26",
    source: "뉴시스",
    reporter: "이인준",
    sourceUrl: "https://www.newsis.com/view/NISX20261126_0003884343",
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
    category: "legal",
    slug: "foreigner-home-purchase-report-form",
    title: "외국인 주택 매수 시 거래신고 서식 확인",
    summary:
      "국토교통부령 제1557호 부동산 거래신고 등에 관한 법률 시행규칙은 2026.2.6 공포, 2026.2.10 시행되었습니다. 외국인의 주택 매수 거래신고에 개정 서식이 적용됩니다.",
    publishedAt: "2026-02-06",
    effectiveAt: "2026-02-10",
    source: "국가법령정보센터",
    sourceUrl: "https://www.law.go.kr/lsInfoP.do?lsiSeq=283339",
    checkedAt: "2026-12-14",
    lawName: "부동산 거래신고 등에 관한 법률 시행규칙",
    lawNumber: "국토교통부령 제1557호",
    lawId: "283339",
    article: "제2조·별지 제1호서식",
    appliesTo: "2026.2.10 이후 체결한 거래계약 중 외국인이 주택을 매수하는 경우",
    changes: "공식 개정 이유에 따르면 외국인이 주택을 매수하면 체류자격 등을 신고합니다.",
    preparation:
      "거래신고 전에 개정된 별지 제1호서식을 사용하는지, 체류자격 등 신고 항목을 공식 원문에서 확인하세요.",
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

/** 뉴스는 최근 발행순 */
export function getNews(items: readonly HomeUpdate[] = HOME_UPDATES): NewsUpdate[] {
  return items
    .filter((item): item is NewsUpdate => item.category === "news")
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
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
