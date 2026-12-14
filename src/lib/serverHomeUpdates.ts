/** 서버 전용 — home_update_feed 읽기·쓰기. 클라이언트에서 import 하지 않는다. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  excludeHidden,
  filterByAgency,
  getLegal,
  getLegalAgencies,
  publicLegal,
  selectHomePreview,
  LEGAL_PAGE_SIZE,
  type LegalStatus,
  type LegalCursor,
  afterLegalCursor,
  legalCursor,
  type LegalUpdate,
  HOME_UPDATES,
  kstDate,
  mergeHomeUpdates,
  oldestNewsDate,
  paginateNews,
  relatedOfficialNews,
  retainCurrentUpdates,
  shiftDate,
  updatesFromRows,
  type HomeUpdate,
  type NewsUpdate,
  type UpdateCategory,
} from "@/lib/homeUpdates";
import { LEGAL_STATUS_KEY, NEWS_STATUS_KEY, type FeedItem, type FeedStore } from "@/lib/homeUpdatesIngest";

const TABLE = "home_update_feed";
const HIDDEN_TABLE = "home_update_hidden";
const STATUS_TABLE = "home_update_source_status";
const COLUMNS = "slug, category, payload, approved, published_on, added_on";
/** 홈·API가 읽는 최근 뉴스 행 수. 더보기와 상세는 별도로 조회한다 */
const RECENT_NEWS_LIMIT = 100;
const NEWS_PAGE_ROWS = 200;
const BATCH = 500;
const READ_TIMEOUT_MS = 3_000;

const timeout = () => AbortSignal.timeout(READ_TIMEOUT_MS);

/** 설정이 없으면 null */
function adminOrNull(): SupabaseClient | null {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

function approvedRows(admin: SupabaseClient, category: UpdateCategory) {
  return admin
    .from(TABLE)
    .select(COLUMNS)
    .eq("category", category)
    .eq("approved", true)
    .order("published_on", { ascending: false })
    .order("collected_at", { ascending: false });
}

/** 숨김 상태를 확인하지 못하면 게시물을 공개하지 않는다 */
async function readHidden(admin: SupabaseClient): Promise<{ keys: string[]; reliable: boolean }> {
  try {
    const keys: string[] = [];
    for (let from = 0; ; from += BATCH) {
      const { data, error } = await admin
        .from(HIDDEN_TABLE)
        .select("key")
        .order("key")
        .range(from, from + BATCH - 1)
        .abortSignal(timeout());
      // 045 적용 전에는 숨긴 항목이 없다
      if (error?.code === "42P01" || error?.code === "PGRST205") break;
      if (error) throw new Error("hidden-read");
      keys.push(...data.map((row) => String(row.key)));
      if (data.length < BATCH) break;
    }
    return { keys, reliable: true };
  } catch {
    return { keys: [], reliable: false };
  }
}

/** 공개 대상 법령. 주제별 최신·전체 건수·커서가 어긋나지 않게 승인분을 한 번에 읽는다 */
async function readLegal(admin: SupabaseClient, today: string, hidden: string[]): Promise<HomeUpdate[]> {
  const stored: HomeUpdate[] = [];
  for (let from = 0; ; from += BATCH) {
    // 고시·공고 승인분은 발령일이 오래돼도 남아야 해서 공포일로 좁히지 않는다
    const { data, error } = await admin.from(TABLE)
      .select(COLUMNS).eq("category", "legal").eq("approved", true)
      .order("slug").range(from, from + BATCH - 1).abortSignal(timeout());
    if (error) throw new Error("legal-read");
    stored.push(...updatesFromRows(data));
    if (data.length < BATCH) break;
  }
  const base = HOME_UPDATES.filter((item) => item.category === "legal");
  return publicLegal(today, excludeHidden(mergeHomeUpdates(base, stored), hidden));
}

export interface LegalPage {
  items: LegalUpdate[];
  nextCursor: string | null;
  agencies: string[];
  /** 커서와 무관한 조건 전체 건수. 첫 화면이 아니거나 확인하지 못하면 null */
  total: number | null;
  unavailable?: boolean;
}

/** 제한은 한 페이지에만 적용한다. 이전 자료까지 모두 볼 수 있다. */
export async function getLegalPage(status: LegalStatus, agency: string, cursor?: LegalCursor, includeAgencies = true): Promise<LegalPage> {
  const today = kstDate(new Date());
  const admin = adminOrNull();
  const hidden = admin ? await readHidden(admin) : { keys: [], reliable: true };
  if (!hidden.reliable) return { items: [], nextCursor: null, agencies: [], total: null, unavailable: true };
  const base = publicLegal(today, excludeHidden(HOME_UPDATES, hidden.keys));
  const end = LEGAL_PAGE_SIZE;
  const paginate = (items: LegalUpdate[]) => ({ items: items.slice(0, end), nextCursor: items.length > end ? legalCursor(items[end - 1]) : null });
  const initial = () => filterByAgency(getLegal(today, status, base), agency);
  const afterCursor = (items: LegalUpdate[]) => items.filter(item => afterLegalCursor(item, status, cursor));
  try {
    if (!admin) {
      const all = initial();
      return {
        ...paginate(afterCursor(all)),
        agencies: includeAgencies ? getLegalAgencies(base) : [],
        total: includeAgencies ? all.length : null,
      };
    }
    const legal = await readLegal(admin, today, hidden.keys);
    const all = filterByAgency(getLegal(today, status, legal), agency);
    return {
      ...paginate(afterCursor(all)),
      agencies: includeAgencies ? getLegalAgencies(legal) : [],
      total: includeAgencies ? all.length : null,
    };
  } catch {
    return { ...paginate(afterCursor(initial())), agencies: getLegalAgencies(base), total: null, unavailable: true };
  }
}

/** 홈에서 필요한 미리보기와 오늘 안내만 조회한다. 숨김·승인 상태는 매번 확인한다. */
export async function getPublicHomePreview(): Promise<HomeUpdate[]> {
  const today = kstDate(new Date());
  const current = retainCurrentUpdates(HOME_UPDATES, today);
  const initial = [...current.filter((item) => item.category === "news"), ...publicLegal(today, current)];
  const admin = adminOrNull();
  if (!admin) return selectHomePreview(initial, today);
  const hidden = await readHidden(admin);
  if (!hidden.reliable) return [];
  const base = excludeHidden(initial, hidden.keys);
  try {
    const [news, legal] = await Promise.all([
      approvedRows(admin, "news").gte("published_on", oldestNewsDate(today)).limit(RECENT_NEWS_LIMIT).abortSignal(timeout()),
      readLegal(admin, today, hidden.keys),
    ]);
    if (news.error) throw new Error("preview-read");
    const allNews = mergeHomeUpdates(base.filter(item => item.category === "news"), updatesFromRows(news.data ?? []));
    return selectHomePreview([...allNews, ...legal], today);
  } catch {
    return selectHomePreview(base, today);
  }
}

export interface NewsPage {
  items: NewsUpdate[];
  nextBefore: string | null;
  /** 자동 수집 출처의 마지막 성공 시각(ISO). 기록이 없으면 null */
  lastSuccessAt: string | null;
}

/** 더보기 뉴스 한 화면. before 는 검증된 YYYY-MM-DD */
export async function getNewsPage(before?: string): Promise<NewsPage> {
  const today = kstDate(new Date());
  const initial = retainCurrentUpdates(HOME_UPDATES, today);
  const admin = adminOrNull();
  if (!admin) return { ...paginateNews(initial, before), lastSuccessAt: null };

  const hidden = await readHidden(admin);
  if (!hidden.reliable) return { items: [], nextBefore: null, lastSuccessAt: null };
  let page = paginateNews(excludeHidden(initial, hidden.keys), before);
  let lastSuccessAt: string | null = null;
  try {
    [page, lastSuccessAt] = await Promise.all([
      readNewsPage(admin, hidden.keys, today, initial, before),
      readSourceStatus(admin, NEWS_STATUS_KEY),
    ]);
  } catch {
    /* 초기 자료만 */
  }
  return { ...page, lastSuccessAt };
}

async function readNewsPage(
  admin: SupabaseClient,
  hidden: string[],
  today: string,
  initial: HomeUpdate[],
  before?: string
) {
  const stored: HomeUpdate[] = [];
  const oldest = oldestNewsDate(today);
  for (let from = 0; ; from += NEWS_PAGE_ROWS) {
    let query = approvedRows(admin, "news")
      .gte("published_on", oldest)
      .order("slug")
      .range(from, from + NEWS_PAGE_ROWS - 1);
    // 직전 페이지 끝에 실린 이슈와 중복인지 판정하는 데 필요한 범위다.
    if (before) query = query.lte("published_on", shiftDate(before, 2));
    const { data, error } = await query.abortSignal(timeout());
    if (error) throw new Error("news-read");
    stored.push(...updatesFromRows(data));
    const visible = excludeHidden(retainCurrentUpdates(mergeHomeUpdates(initial, stored), today), hidden);
    const page = paginateNews(visible, before);
    if (data.length < NEWS_PAGE_ROWS) return page;
    // 경계 행의 발행일보다 앞에서 페이지가 끝날 때만 다음 화면을 내보낸다.
    const lastDate = data.at(-1)?.published_on;
    if (lastDate && page.nextBefore && lastDate < page.nextBefore) return page;
  }
}

async function readSourceStatus(admin: SupabaseClient, source: string): Promise<string | null> {
  const { data } = await admin
    .from(STATUS_TABLE)
    .select("last_success_at")
    .eq("source", source)
    .abortSignal(timeout())
    .maybeSingle();
  return typeof data?.last_success_at === "string" ? data.last_success_at : null;
}

export async function getLegalSourceStatus(): Promise<string | null> {
  const admin = adminOrNull();
  return admin ? readSourceStatus(admin, LEGAL_STATUS_KEY) : null;
}

/** 상세 1건과 같은 이슈의 공식 자료. 숨김·미승인·내용이 빈 항목은 null */
export async function getPublicUpdate(
  category: UpdateCategory,
  slug: string
): Promise<{ item: HomeUpdate; related: NewsUpdate[] } | null> {
  const today = kstDate(new Date());
  const admin = adminOrNull();
  const hidden = admin ? await readHidden(admin) : { keys: [], reliable: true };
  if (!hidden.reliable) return null;
  const database = admin;

  if (category === "legal") {
    // 목록과 같은 기준(2년·주제별 최신·숨김)을 통과한 것만 연다
    let legal: HomeUpdate[] = publicLegal(today, excludeHidden(HOME_UPDATES, hidden.keys));
    if (database) {
      try {
        legal = await readLegal(database, today, hidden.keys);
      } catch {
        /* 저장소 조회 실패 시 초기 자료만 */
      }
    }
    const found = legal.find((entry) => entry.slug === slug);
    return found ? { item: found, related: [] } : null;
  }

  let item = HOME_UPDATES.find((entry) => entry.category === category && entry.slug === slug);
  if (!item && database) {
    try {
      const { data } = await approvedRows(database, category)
        .eq("slug", slug)
        .limit(1)
        .abortSignal(timeout());
      item = updatesFromRows(data ?? [])[0];
    } catch {
      return null;
    }
  }
  if (!item || !excludeHidden([item], hidden.keys).length) return null;
  if (item.category !== "news") return { item, related: [] };
  if (item.publishedAt < oldestNewsDate(today)) return null;

  let nearby: HomeUpdate[] = [];
  if (database) {
    try {
      const { data } = await approvedRows(database, "news")
        .gte("published_on", shiftDate(item.publishedAt, -2))
        .lte("published_on", shiftDate(item.publishedAt, 2))
        .limit(NEWS_PAGE_ROWS)
        .abortSignal(timeout());
      nearby = updatesFromRows(data ?? []);
    } catch {
      /* 공식 자료 연결만 생략 */
    }
  }
  const candidates = excludeHidden(retainCurrentUpdates(mergeHomeUpdates(HOME_UPDATES, nearby), today), hidden.keys);
  return { item, related: relatedOfficialNews(item, candidates) };
}

export function createFeedStore(admin: SupabaseClient): FeedStore {
  return {
    async readSuccess(sources) {
      const { data, error } = await admin.from(STATUS_TABLE).select("source,last_success_at")
        .in("source", [...sources]).abortSignal(timeout());
      if (error) throw new Error("status-read");
      return Object.fromEntries((data ?? []).map(row => [row.source, row.last_success_at]));
    },
    async recordLawCheckpoints(sources, at) {
      const { error } = await admin.from(STATUS_TABLE)
        .upsert(sources.map(source => ({ source, last_success_at: at })), { onConflict: "source" })
        .abortSignal(timeout());
      if (error) throw new Error("checkpoint-write");
    },
    async deleteExpiredNews(before) {
      const { error } = await admin
        .from(TABLE)
        .delete()
        .eq("category", "news")
        .lt("published_on", before)
        .abortSignal(timeout());
      if (error) throw new Error("news-delete");
    },
    async listNews(since) {
      const { data, error } = await admin
        .from(TABLE)
        .select("payload")
        .eq("category", "news")
        .gte("published_on", since)
        .limit(500)
        .abortSignal(timeout());
      if (error) throw new Error("feed-read");
      return (data ?? []).map((row) => row.payload as FeedItem);
    },
    async insertNew(rows) {
      // 기존 행의 승인 상태·정정 내용·첫 등록일은 덮어쓰지 않는다
      let inserted = 0;
      for (let from = 0; from < rows.length; from += 250) {
        const { data, error } = await admin
          .from(TABLE)
          .upsert(rows.slice(from, from + 250), { onConflict: "slug", ignoreDuplicates: true })
          .select("slug")
          .abortSignal(timeout());
        if (error) throw new Error("feed-write");
        inserted += data?.length ?? 0;
      }
      return inserted;
    },
    async recordSuccess(source, at) {
      const { error } = await admin.rpc("record_home_update_success", {
        source_key: source,
        succeeded_at: at,
      }).abortSignal(timeout());
      if (error) throw new Error("status-write");
    },
  };
}
