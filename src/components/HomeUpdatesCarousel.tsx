"use client";

import {
  useEffect,
  useOptimistic,
  useTransition,
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  CATEGORY_LABEL,
  effectiveDateLabel,
  formatKstDateTime,
  formatUpdateDate,
  getHomeNews,
  mergeHomeUpdates,
  getNews,
  isFileDownloadUrl,
  isRecentlyEffective,
  kstDate,
  LEGAL_STATUSES,
  legalDisplayStatus,
  legalBadges,
  newsAge,
  parseHomeUpdate,
  readHomeUpdateTab,
  rememberHomeUpdateTab,
  retainCurrentUpdates,
  selectHomeLegal,
  type HomeUpdate,
  type HomeUpdateTab,
  type LegalStatus,
  type LegalUpdate,
  type LegalDisplayStatus,
  type NewsUpdate,
  type UpdateCategory,
} from "@/lib/homeUpdates";

const AUTO_ADVANCE_MS = 7_000;
/** 탭 선택·스와이프 직후 첫 자동 전환까지의 대기 */
const SELECTED_ADVANCE_MS = 10_000;
const SWIPE_MIN_PX = 48;
const TABS = [
  { key: "shortcuts", label: "바로가기" },
  { key: "news", label: CATEGORY_LABEL.news },
  { key: "legal", label: CATEGORY_LABEL.legal },
] as const;

const SHORTCUTS = [
  {
    href: "/customers/new?from=home",
    title: "고객 등록",
    // 연락처 카드 +
    icon: (
      <>
        <rect x="3" y="5" width="14" height="14" rx="2" />
        <circle cx="10" cy="10" r="2.2" />
        <path d="M6.5 16c.6-1.8 1.9-2.6 3.5-2.6s2.9.8 3.5 2.6M19.5 8v6M16.5 11h6" />
      </>
    ),
  },
  {
    href: "/properties/new?from=home",
    title: "매물 등록",
    // 아파트 건물 +
    icon: (
      <>
        <path d="M3 21h13M4.5 21V4.5h10V21M7.5 8h1M10.5 8h1M7.5 12h1M10.5 12h1M8.5 21v-4h2v4M19 8v6M16 11h6" />
      </>
    ),
  },
  {
    href: "/schedules/new?from=home",
    title: "일정 만들기",
    // 날짜 칸이 있는 달력 +
    icon: (
      <>
        <path d="M11 20H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v4M3 10h15M7 3v4M14 3v4M6.5 13.5h1M10 13.5h1M13.5 13.5h1M6.5 17h1M10 17h1M18.5 14v7M15 17.5h7" />
      </>
    ),
  },
] as const;

/** 화면을 오가는 동안만 쓰는 메모리 캐시. 저장소에는 남기지 않는다 */
let confirmedPreview: { etag: string | null; items: readonly HomeUpdate[] } | null = null;
let previewRequest: Promise<readonly HomeUpdate[]> | null = null;

async function fetchHomePreview(): Promise<readonly HomeUpdate[]> {
  if (previewRequest) return previewRequest;
  previewRequest = (async () => {
    const cached = confirmedPreview;
    const response = await fetch("/api/home-updates?view=preview", {
      cache: "no-store", headers: cached?.etag ? { "If-None-Match": cached.etag } : undefined,
    });
    if (response.status === 304 && cached) return cached.items;
    if (!response.ok) throw new Error("home-preview");
    const body = (await response.json()) as { items?: unknown };
    if (!Array.isArray(body.items)) throw new Error("home-preview");
    const items = body.items.flatMap(value => parseHomeUpdate(value) ?? []);
    confirmedPreview = { etag: response.headers.get("etag"), items };
    return items;
  })();
  try { return await previewRequest; }
  catch (error) {
    // 화면을 떠난 뒤 실패해도 다음 복귀 때 다시 보여주지 않는다
    confirmedPreview = null;
    throw error;
  }
  finally { previewRequest = null; }
}

const NO_UPDATES: readonly HomeUpdate[] = [];

/** 직전 확인분을 먼저 보여주고 곧바로 승인·숨김 상태를 다시 확인한다. */
export function useHomeUpdates(): { items: readonly HomeUpdate[]; loading: boolean } {
  const [items, setItems] = useState<readonly HomeUpdate[] | null>(() => confirmedPreview?.items ?? null);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const next = await fetchHomePreview();
        if (!cancelled) setItems(next);
      } catch {
        /* 숨김 재확인 실패 시 과거 응답을 다시 표시하지 않는다. */
        if (!cancelled) setItems([]);
      }
    };
    const onVisible = () => { if (!document.hidden) void load(); };
    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  return { items: items ?? NO_UPDATES, loading: items === null };
}

export const LEGAL_STATUS_CLASS: Record<LegalDisplayStatus, string> = {
  "시행 중": "text-[#1B64DA]",
  "시행 예정": "text-orange-700",
  "시행 이력": "text-gray-600",
  "기간 종료": "text-gray-600",
};

/** 한국 시간 날짜. SSR·hydration 시점에는 빈 문자열 */
export function useKstToday(): string {
  return useSyncExternalStore(
    (notify) => {
      const timer = window.setInterval(notify, 10_000);
      document.addEventListener("visibilitychange", notify);
      return () => {
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", notify);
      };
    },
    () => kstDate(new Date()),
    () => ""
  );
}

function usePageHidden(): boolean {
  return useSyncExternalStore(
    (notify) => {
      document.addEventListener("visibilitychange", notify);
      return () => document.removeEventListener("visibilitychange", notify);
    },
    () => document.hidden,
    () => false
  );
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(REDUCED_MOTION);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );
}

type LinkClick = (event: MouseEvent<HTMLAnchorElement>) => void;

/** 원문 발행일에 따른 뉴스 색상 */
const NEWS_AGE_LINE = {
  today: "bg-[#3182F6]",
  yesterday: "bg-[#EA580C]",
  older: "bg-[#9CA3AF]",
} as const;

function UpdateRows({
  items,
  today,
  onLinkClick,
  onNavigate,
}: {
  items: readonly HomeUpdate[];
  today: string;
  onLinkClick?: LinkClick;
  onNavigate?: () => void;
}) {
  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-[13px] text-gray-500">
        확인된 소식이 아직 없어요
      </p>
    );
  }
  return (
    <ul className="px-1 pb-1">
      {items.map((item) => {
        const age = newsAge(item, today);
        const recentLaw = item.category === "legal" && isRecentlyEffective(item, today);
        const upcomingLaw = item.category === "legal" && !!today && legalDisplayStatus(item, today) === "시행 예정";
        const line = age ? NEWS_AGE_LINE[age] : upcomingLaw ? "bg-[#EA580C]" : recentLaw ? "bg-[#059669]" : "bg-[#9CA3AF]";
        return (
          <li key={item.slug}>
            <Link
              href={`/updates/${item.category}/${item.slug}`}
              prefetch={false}
              draggable={false}
              onClick={onLinkClick}
              onNavigate={onNavigate}
              data-news-age={age ?? undefined}
              className="relative flex min-h-14 items-center gap-3 border-b border-gray-200 py-3 pr-2 pl-5.5 hover:bg-gray-50 active:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3182F6]"
            >
              <span
                aria-hidden="true"
                data-update-line
                className={`pointer-events-none absolute inset-y-3 left-1 w-1 rounded-full ${line}`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-extrabold leading-snug tracking-tight text-gray-950">
                  {item.title}
                  {age === "today" ? (
                    <span className="ml-1.5 inline-block whitespace-nowrap rounded bg-blue-50 px-1 py-0.5 align-middle text-[10px] font-bold text-blue-800">
                      오늘 뉴스
                    </span>
                  ) : null}
                  {item.category === "legal" && legalBadges(item, today).map((badge) => (
                    <span key={badge} className={`ml-1.5 inline-block whitespace-nowrap rounded px-1 py-0.5 align-middle text-[10px] font-bold ${badge === "새로 추가" ? "bg-blue-50 text-blue-800" : "bg-emerald-50 text-emerald-800"}`}>
                      {badge}
                    </span>
                  ))}
                </p>
                {item.category === "legal" ? (
                  <>
                    <p className="mt-0.5 text-[12px] font-semibold leading-snug text-gray-700">
                      {item.selection === "auto"
                        ? ["자동 선별", item.group, "개정 이유 원문"].filter(Boolean).join(" · ")
                        : item.article}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-snug text-gray-500">
                      {today ? (
                        <>
                          <span className={`font-semibold ${LEGAL_STATUS_CLASS[legalDisplayStatus(item, today)]}`}>
                            {legalDisplayStatus(item, today)}
                          </span>
                          {" · "}
                        </>
                      ) : null}
                      {[item.topic, item.agency, today ? effectiveDateLabel(item, today) : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-[12px] leading-snug text-gray-500">
                    {item.source} · {formatUpdateDate(item.publishedAt)}
                  </p>
                )}
              </div>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4 shrink-0 text-gray-900"
              >
                <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const initialHomeSlides: Record<HomeUpdateTab, { index: number; delay: number }> = {
  shortcuts: { index: 0, delay: AUTO_ADVANCE_MS },
  news: { index: 1, delay: SELECTED_ADVANCE_MS },
  legal: { index: 2, delay: SELECTED_ADVANCE_MS },
};

function subscribeHomeHistory(notify: () => void) {
  window.addEventListener("popstate", notify);
  return () => window.removeEventListener("popstate", notify);
}

/** 홈의 바로가기 · 뉴스 · 시행 법령 공용 슬라이드 */
export function HomeUpdatesCarousel({
  items,
  loading = false,
  prefetch,
  onLinkClick,
}: {
  items: readonly HomeUpdate[];
  /** 첫 응답을 기다리는 중 */
  loading?: boolean;
  prefetch: boolean;
  /** 로그인·정지 계정 확인. 막을 때는 preventDefault */
  onLinkClick: LinkClick;
}) {
  // 같은 탭을 다시 선택해도 새 객체가 되어 타이머가 새로 시작된다
  const restoredTab = useSyncExternalStore(
    subscribeHomeHistory,
    () => readHomeUpdateTab(window.history.state),
    () => "shortcuts" as HomeUpdateTab,
  );
  const [selectedSlide, setSlide] = useState<{ index: number; delay: number } | null>(null);
  const slide = selectedSlide ?? initialHomeSlides[restoredTab];
  const { index } = slide;

  // 브라우저가 홈 컴포넌트를 재사용해도 복귀 시 기록에 저장된 탭으로 맞춘다.
  useEffect(() => {
    const restore = () => {
      if (window.location.pathname === "/") setSlide(null);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const hidden = usePageHidden();
  const reducedMotion = useReducedMotion();
  const today = useKstToday();
  const panelRef = useRef<HTMLDivElement>(null);
  const direction = useRef(0);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const autoBlocked = keyboardFocus || hidden || reducedMotion;

  // 마지막 입력부터 delay 만큼 기다린다. 누르는 동안에는 예약하지 않는다.
  useEffect(() => {
    if (autoBlocked) return;
    let timer: number | undefined;
    const cancel = () => window.clearTimeout(timer);
    const arm = () => {
      cancel();
      timer = window.setTimeout(() => {
        direction.current = 1;
        setSlide((current) => ({
          index: ((current ?? slide).index + 1) % TABS.length,
          delay: AUTO_ADVANCE_MS,
        }));
      }, slide.delay);
    };
    const events = [
      ["pointerdown", cancel],
      ["pointerup", arm],
      ["pointercancel", arm],
      ["keydown", arm],
      ["wheel", arm],
      ["scroll", arm],
    ] as const;
    for (const [name, handler] of events) window.addEventListener(name, handler, true);
    arm();
    return () => {
      cancel();
      for (const [name, handler] of events) window.removeEventListener(name, handler, true);
    };
  }, [slide, autoBlocked]);

  useEffect(() => {
    if (!direction.current || reducedMotion) return;
    panelRef.current?.animate(
      [
        { opacity: 0, transform: `translateX(${direction.current * 24}px)` },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 220, easing: "ease-out" }
    );
  }, [index, reducedMotion]);

  const go = (next: number) => {
    if (next < 0 || next >= TABS.length) return;
    if (next !== index) direction.current = next > index ? 1 : -1;
    setSlide({ index: next, delay: SELECTED_ADVANCE_MS });
  };

  const onPointerDown = (event: PointerEvent) => {
    swiped.current = false;
    gesture.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
  };

  const onPointerUp = (event: PointerEvent) => {
    const start = gesture.current;
    gesture.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    // 스와이프 끝의 click 이 링크를 열지 않게 한다
    swiped.current = true;
    window.setTimeout(() => {
      swiped.current = false;
    }, 0);
    go(index + (dx < 0 ? 1 : -1));
  };

  const active = TABS[index].key;

  return (
    <section
      aria-label="바로가기와 새 소식"
      data-home-updates
      className="pb-2"
      onPointerDownCapture={() => setKeyboardFocus(false)}
      onKeyDown={() => setKeyboardFocus(true)}
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) setKeyboardFocus(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false);
      }}
    >
      <div className="border-b border-gray-200">
        <div role="tablist" aria-label="홈 슬라이드" className="grid min-w-0 flex-1 grid-cols-3">
          {TABS.map((tab, i) => (
            <button
              key={tab.key}
              id={`home-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-controls="home-tabpanel"
              onClick={() => go(i)}
              onKeyDown={(event) => {
                const step =
                  event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                if (!step) return;
                event.preventDefault();
                const next = (i + step + TABS.length) % TABS.length;
                go(next);
                document.getElementById(`home-tab-${TABS[next].key}`)?.focus();
              }}
              className={`-mb-px min-h-11 whitespace-nowrap border-b-2 text-[14px] font-bold ${
                i === index
                  ? "border-[#3182F6] text-[#1B64DA]"
                  : "border-transparent text-gray-500"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="min-h-[240px] select-none overflow-hidden"
        style={{ touchAction: "pan-y" }}
        data-home-swipe
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          gesture.current = null;
        }}
        onClickCapture={(event) => {
          if (!swiped.current) return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div
          ref={panelRef}
          id="home-tabpanel"
          role="tabpanel"
          aria-labelledby={`home-tab-${active}`}
        >
          {active === "shortcuts" ? (
            <ul className="grid gap-2 px-1 py-2">
              {SHORTCUTS.map((menu) => (
                <li key={menu.href}>
                  <Link
                    href={menu.href}
                    prefetch={prefetch}
                    draggable={false}
                    onClick={onLinkClick}
                    onNavigate={() => rememberHomeUpdateTab(window.history, "shortcuts")}
                    className="flex h-[60px] w-full items-center gap-3.5 rounded-xl bg-[#3069B1] px-3 text-white transition-colors hover:bg-[#2B5E9F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3182F6] active:bg-[#255189]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center">
                      <svg
                        viewBox="0 0 24 24"
                        className="h-8 w-8"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        {menu.icon}
                      </svg>
                    </span>
                    <span className="min-w-0 flex-1 text-[17px] font-bold tracking-tight">
                      {menu.title}
                    </span>
                    <span className="text-2xl" aria-hidden>
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <>
              {loading ? (
                <div role="status" aria-label="소식을 불러오는 중" data-home-updates-loading className="px-1 pb-1">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="my-3 h-11 animate-pulse rounded-lg bg-gray-100 motion-reduce:animate-none" />
                  ))}
                </div>
              ) : (
                <UpdateRows
                  items={active === "news" ? getHomeNews(items, today) : selectHomeLegal(today, items)}
                  today={today}
                  onLinkClick={onLinkClick}
                  onNavigate={() => rememberHomeUpdateTab(window.history, active)}
                />
              )}
              <div className="flex justify-end">
                <Link
                  href={`/updates/${active}`}
                  prefetch={false}
                  draggable={false}
                  onClick={onLinkClick}
                  onNavigate={() => rememberHomeUpdateTab(window.history, active)}
                  className="inline-flex min-h-11 items-center pr-0.5 pl-3 text-[13px] font-semibold text-[#1B64DA]"
                >
                  {CATEGORY_LABEL[active]} 더보기 ›
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** 직전 화면이 있으면 돌아가고, 바로 진입했으면 fallback */
function useBack(fallback: string) {
  const router = useRouter();
  return () => {
    if (window.history.length > 1) router.back();
    else router.replace(fallback);
  };
}

const PAGE_LINK_CLASS =
  "inline-flex min-h-11 items-center px-1 text-[13px] font-semibold text-[#1B64DA]";

export function UpdatesList({
  category, items, paging, lastSuccessAt,
}: {
  category: UpdateCategory;
  items: readonly HomeUpdate[];
  paging?: { before?: string; nextBefore: string | null };
  lastSuccessAt?: string | null;
}) {
  const today = useKstToday();
  const back = useBack("/");
  return (
    <main>
      <PageHeader title={CATEGORY_LABEL[category]} onBack={back} />
      {lastSuccessAt ? <p className="px-1 text-[12px] text-gray-500">국토교통부 자료 마지막 확인 {formatKstDateTime(lastSuccessAt)}</p> : null}
      <UpdateRows items={getNews(today ? retainCurrentUpdates(items, today) : items)} today={today} />
      {paging && (paging.before || paging.nextBefore) ? (
        <nav aria-label="뉴스 페이지" className="flex justify-between">
          {paging.before ? <Link href="/updates/news" prefetch={false} className={PAGE_LINK_CLASS}>‹ 최신 뉴스</Link> : <span />}
          {paging.nextBefore ? <Link href={`/updates/news?before=${paging.nextBefore}`} prefetch={false} className={PAGE_LINK_CLASS}>이전 뉴스 ›</Link> : null}
        </nav>
      ) : null}
    </main>
  );
}

type LegalListPage = {
  items: LegalUpdate[]; nextCursor: string | null; agencies: string[];
  total?: number | null; unavailable?: boolean;
};
const LEGAL_LIST_HISTORY_KEY = "directionLegalList";
function legalListUrl(status: LegalStatus, agency: string) {
  return `/updates/legal?${new URLSearchParams({ status, ...(agency ? { agency } : {}) })}`;
}
async function loadLegalPage(status: LegalStatus, agency: string, cursor: string, signal: AbortSignal) {
  const query = new URLSearchParams({ view: "legal", status, agency, cursor });
  const response = await fetch(`/api/home-updates?${query}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("legal-page");
  const result = await response.json();
  if (result.ok !== true || !Array.isArray(result.items) ||
      !(result.nextCursor === null || (typeof result.nextCursor === "string" && result.nextCursor !== cursor))) throw new Error("legal-page");
  return { items: result.items.flatMap((value: unknown) => {
    const item = parseHomeUpdate(value);
    return item?.category === "legal" ? [item] : [];
  }) as LegalUpdate[], nextCursor: result.nextCursor as string | null };
}

export function LegalUpdatesList({ status, agency, initial, lastSuccessAt }: {
  status: LegalStatus;
  agency: string;
  initial: LegalListPage;
  lastSuccessAt?: string | null;
}) {
  const router = useRouter();
  const back = useBack("/");
  // 주소가 바뀌기 전의 연속 선택도 직전 선택을 이어받는다
  const [choice, setChoice] = useOptimistic({ status, agency });
  const [, startTransition] = useTransition();
  const select = (patch: Partial<typeof choice>) => {
    const next = { ...choice, ...patch };
    startTransition(() => {
      setChoice(next);
      router.replace(legalListUrl(next.status, next.agency), { scroll: false });
    });
  };
  return (
    <main>
      <PageHeader
        title="시행 법령"
        onBack={back}
        titleExtra={typeof initial.total === "number"
          ? <span data-legal-total className="shrink-0 text-[13px] font-semibold text-gray-500">{initial.total}건</span>
          : undefined}
      />
      <div className="mb-2 flex items-center gap-2">
        <div role="group" aria-label="시행 상태" className="flex shrink-0 gap-1.5">
          {LEGAL_STATUSES.map(value => (
            <button key={value} type="button" aria-pressed={choice.status === value}
              onClick={() => select({ status: value })}
              className={`min-h-11 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold ${choice.status === value ? "border-[#3182F6] bg-blue-50 text-[#1B64DA]" : "border-gray-200 bg-white text-gray-600"}`}>
              {value}
            </button>
          ))}
        </div>
        <div className="relative ml-auto min-w-0">
          <select aria-label="관련 기관" value={choice.agency}
            onChange={event => select({ agency: event.target.value })}
            className="min-h-11 w-full max-w-full appearance-none truncate rounded-full border border-gray-200 bg-white pr-7 pl-3 text-[13px] font-semibold text-gray-600">
            <option value="">관련 기관 전체</option>
            {initial.agencies.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[12px] text-gray-500">▾</span>
        </div>
      </div>
      <LegalListBody key={JSON.stringify([status, agency])} status={status} agency={agency} initial={initial} lastSuccessAt={lastSuccessAt} />
    </main>
  );
}

/** 법령은 20건씩 조회, 스크롤 끝에서 자동 이어보기 및 버튼 재시도. 필터가 바뀌면 새로 만든다. */
function LegalListBody({ status, agency, initial, lastSuccessAt }: {
  status: LegalStatus;
  agency: string;
  initial: LegalListPage;
  lastSuccessAt?: string | null;
}) {
  const router = useRouter();
  const today = useKstToday();
  const [items, setItems] = useState(initial.items);
  const [next, setNext] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(!!initial.unavailable);
  const busy = useRef(false);
  const sentinel = useRef<HTMLButtonElement>(null);
  const controller = useRef<AbortController | null>(null);
  const nextRef = useRef(initial.nextCursor);
  // 뒤로 복귀할 때 이전에 로드한 페이지 수와 스크롤 위치를 복원한다.
  useEffect(() => {
    const saved = window.history.state?.[LEGAL_LIST_HISTORY_KEY];
    if (!saved || saved.status !== status || saved.agency !== agency || !Number.isSafeInteger(saved.count)) return;
    if (saved.count <= initial.items.length) {
      if (!Number.isFinite(saved.scrollY)) return;
      const frame = requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
      return () => cancelAnimationFrame(frame);
    }
    const aborter = new AbortController();
    controller.current = aborter;
    busy.current = true;
    void (async () => {
      // 상태 변경을 다음 마이크로태스크에서 수행한다.
      await Promise.resolve();
      if (aborter.signal.aborted) return;
      setLoading(true);
      let accumulated = initial.items;
      let offset = initial.nextCursor;
      try {
        while (offset !== null && accumulated.length < saved.count && !aborter.signal.aborted) {
          const page = await loadLegalPage(status, agency, offset, aborter.signal);
          accumulated = mergeHomeUpdates(accumulated, page.items) as LegalUpdate[];
          offset = page.nextCursor;
        }
        if (aborter.signal.aborted) return;
        setItems(accumulated);
        setNext(offset);
        nextRef.current = offset;
        if (Number.isFinite(saved.scrollY)) requestAnimationFrame(() => {
          if (!aborter.signal.aborted) window.scrollTo(0, saved.scrollY);
        });
      } catch { if (!aborter.signal.aborted) setError(true); }
      finally { busy.current = false; if (!aborter.signal.aborted) setLoading(false); }
    })();
    return () => aborter.abort();
  }, [status, agency, initial]);
  useEffect(() => () => controller.current?.abort(), []);
  const more = useCallback(async () => {
    const offset = nextRef.current;
    if (busy.current || offset === null) return;
    busy.current = true;
    const aborter = new AbortController();
    controller.current = aborter;
    setLoading(true);
    setError(false);
    try {
      const page = await loadLegalPage(status, agency, offset, aborter.signal);
      if (aborter.signal.aborted) return;
      setItems(current => mergeHomeUpdates(current, page.items) as LegalUpdate[]);
      nextRef.current = page.nextCursor;
      setNext(page.nextCursor);
    } catch { if (!aborter.signal.aborted) setError(true); }
    finally { busy.current = false; if (!aborter.signal.aborted) setLoading(false); }
  }, [status, agency]);
  useEffect(() => {
    if (next === null || error || loading || !sentinel.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void more();
    }, { rootMargin: "120px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [next, error, loading, more]);
  const rememberList = () => {
    try {
      window.history.replaceState({ ...window.history.state, [LEGAL_LIST_HISTORY_KEY]: {
        status, agency, count: items.length, scrollY: window.scrollY,
      } }, "");
    } catch { /* 상세 이동은 유지 */ }
  };
  return (
    <>
      {lastSuccessAt ? <p className="px-1 text-[12px] text-gray-500">국가법령정보센터 자료 마지막 확인 {formatKstDateTime(lastSuccessAt)}</p> : null}
      {status === "시행 중" ? <p className="px-1 text-[12px] text-gray-500">종료·후속 개정된 법령은 이력으로 표시합니다.</p> : null}
      <UpdateRows items={items} today={today} onNavigate={rememberList} />
      {error ? <p role="status" className="py-2 text-center text-[12px] text-gray-600">일부 목록을 불러오지 못했습니다. 다시 확인해 주세요.</p> : null}
      {initial.unavailable ? <button type="button" onClick={() => router.refresh()} className="min-h-11 w-full text-[#1B64DA]">다시 확인</button> : next !== null ? <button ref={sentinel} type="button" disabled={loading} onClick={() => void more()}
        className="my-2 min-h-11 w-full rounded-lg border border-gray-200 text-[13px] font-semibold text-[#1B64DA]">
        {loading ? "불러오는 중…" : error ? "다시 불러오기" : "다음 법령 20건 더보기"}
      </button> : error ? <button type="button" onClick={() => router.refresh()} className="min-h-11 w-full text-[#1B64DA]">다시 확인</button> : null}
    </>
  );
}

const SOURCE_LINK_CLASS =
  "mt-2 flex min-h-11 items-center justify-center rounded-xl border border-[#3182F6] bg-white text-[14px] font-bold text-[#1B64DA]";

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-gray-200 py-3">
      <h3 className="text-[12px] font-bold text-gray-500">{title}</h3>
      <p className="mt-1 text-[14px] leading-relaxed text-gray-800">{children}</p>
    </section>
  );
}

export function UpdateDetail({
  item,
  related = [],
}: {
  item: HomeUpdate;
  /** 같은 이슈의 공식 자료 */
  related?: readonly NewsUpdate[];
}) {
  const today = useKstToday();
  const back = useBack(`/updates/${item.category}`);
  // 법령인데 원문 주소가 첨부 파일이면 본문 링크로 표시하지 않는다
  const sourceIsFile = item.category === "legal" && isFileDownloadUrl(item.sourceUrl);
  const formUrl = item.category === "legal" ? item.formUrl : undefined;

  return (
    <main className="pb-4">
      <PageHeader title={CATEGORY_LABEL[item.category]} onBack={back} />
      <article className="px-1">
        <h2 className="text-[20px] font-bold leading-snug text-gray-900">{item.title}</h2>
        <p className="mt-2 text-[12px] leading-relaxed text-gray-500">
          {item.source}
          {item.category === "news" && item.reporter ? ` · ${item.reporter} 기자` : ""}
          {" · "}
          {item.category === "news" ? "발행" : (item.issueLabel ?? "공포")}{" "}
          {formatUpdateDate(item.publishedAt)}
          {item.category === "legal" && today ? (
            <>
              {" · "}
              <span className={`font-semibold ${LEGAL_STATUS_CLASS[legalDisplayStatus(item, today)]}`}>
                {legalDisplayStatus(item, today)}
              </span>
              {` · ${effectiveDateLabel(item, today)}`}
            </>
          ) : null}
          {item.category === "legal" && item.addedAt ? ` · 최초 공개 ${formatUpdateDate(item.addedAt)}` : null}
          {" · "}최종 확인 {formatUpdateDate(item.checkedAt)}
        </p>
        <div className="mt-4">
          <DetailSection title="요약">
            {item.summary}
            {item.category === "legal" && item.selection !== "auto" && !sourceIsFile ? (
              <span className="mt-1 block text-[12px] text-gray-500">
                직접 정리한 요약입니다. 전문은 법령 원문에서 확인하세요.
              </span>
            ) : null}
          </DetailSection>
          {item.category === "legal" ? (
            <>
              <DetailSection title="법령">
                {item.lawName} ({item.lawNumber}, 법령 식별자 {item.lawId})
              </DetailSection>
              {item.topic ? <DetailSection title="주제">{item.topic}</DetailSection> : null}
              {item.agency ? <DetailSection title="관련 기관">{item.agency}</DetailSection> : null}
              {item.endsAt || item.supersededAt || item.historyNote || item.successorUrl ? (
                <DetailSection title="적용 기간·후속 개정">
                  {item.endsAt ? <p>적용 종료일 {formatUpdateDate(item.endsAt)}</p> : null}
                  {item.supersededAt ? <p>후속 개정 시행일 {formatUpdateDate(item.supersededAt)}</p> : null}
                  {item.historyNote ? <p>{item.historyNote}</p> : null}
                  {item.successorUrl ? <a href={item.successorUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#1B64DA]">후속 공식 원문 보기</a> : null}
                </DetailSection>
              ) : null}
              {item.selection === "auto" ? (
                <DetailSection title="개정 이유 (원문 인용 · 자동 선별)">{item.quote}</DetailSection>
              ) : (
                <>
                  <DetailSection title="변경 내용">{item.changes}</DetailSection>
                  <DetailSection title="적용 대상">{item.appliesTo}</DetailSection>
                </>
              )}
              <DetailSection title="실제 적용 기준일">
                {item.appliesFrom ??
                  `시행일 ${formatUpdateDate(item.effectiveAt)} · 실제 적용 기준은 공식 원문 부칙에서 확인하세요.`}
              </DetailSection>
              {item.selection === "auto" ? null : (
                <>
                  <DetailSection title="확인할 사항">{item.preparation}</DetailSection>
                  <DetailSection title="참고 조문">{item.article}</DetailSection>
                </>
              )}
              {item.officialNoticeUrl ? (
                <DetailSection title="관련 공식 공고">
                  <a href={item.officialNoticeUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#1B64DA]">
                    토지거래허가구역 재지정 공고 보기
                  </a>
                  <span className="mt-1 block">공고 원문에서 적용 주소와 기간을 확인하세요.</span>
                </DetailSection>
              ) : null}
            </>
          ) : null}
          {related.length > 0 ? (
            <section className="border-t border-gray-200 py-3">
              <h3 className="text-[12px] font-bold text-gray-500">같은 이슈의 공식 자료</h3>
              {related.map((other) => (
                <a
                  key={other.slug}
                  href={other.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center text-[14px] font-semibold leading-snug text-[#1B64DA]"
                >
                  {other.title} · {other.source}
                </a>
              ))}
            </section>
          ) : null}
        </div>
        {sourceIsFile && item.sourceUrl === formUrl ? null : (
          <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className={SOURCE_LINK_CLASS}>
            {item.category === "news"
              ? `${item.source} 원문 보기`
              : sourceIsFile
                ? "첨부 파일 받기"
                : item.issueLabel === "공고" ? "공고 원문 보기" : "법령 원문 보기"}
          </a>
        )}
        {formUrl ? (
          <a href={formUrl} target="_blank" rel="noopener noreferrer" className={SOURCE_LINK_CLASS}>
            개정 서식 받기 (PDF)
          </a>
        ) : null}
      </article>
    </main>
  );
}
