"use client";

import {
  useEffect,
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
  getLegal,
  getNews,
  HOME_UPDATES_LIMIT,
  isRecentlyEffective,
  kstDate,
  LEGAL_FILTERS,
  legalStatus,
  newsAge,
  parseHomeUpdate,
  retainCurrentUpdates,
  type HomeUpdate,
  type LegalFilter,
  type LegalStatus,
  type NewsUpdate,
  type UpdateCategory,
} from "@/lib/homeUpdates";

const AUTO_ADVANCE_MS = 15_000;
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

/** 서버에서 숨김 상태를 확인한 목록만 표시한다 */
export function useHomeUpdates(): readonly HomeUpdate[] {
  const [items, setItems] = useState<readonly HomeUpdate[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch("/api/home-updates");
        if (!response.ok) return;
        const body = (await response.json()) as { items?: unknown };
        if (!Array.isArray(body.items)) return;
        // 빈 목록도 반영한다 — 전부 숨긴 경우 초기 자료가 남으면 안 된다
        const next = body.items.flatMap((value) => parseHomeUpdate(value) ?? []);
        if (!cancelled) setItems(next);
      } catch {
        /* 기존 목록 유지 */
      }
    };
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return items;
}

export const LEGAL_STATUS_CLASS: Record<LegalStatus, string> = {
  "시행 중": "text-[#1B64DA]",
  "시행 예정": "text-orange-700",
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
const NEWS_AGE = {
  today: {
    label: "오늘 뉴스",
    line: "border-l-[#3182F6]",
    badge: "bg-blue-50 text-[#1B64DA]",
  },
  yesterday: {
    label: "어제 뉴스",
    line: "border-l-[#EA580C]",
    badge: "bg-orange-50 text-orange-800",
  },
  older: {
    label: "이전 뉴스",
    line: "border-l-[#9CA3AF]",
    badge: "bg-gray-100 text-gray-600",
  },
} as const;
const UPDATE_ROW_CLASS =
  "rounded-none border-b border-b-gray-200 border-l-2 px-2 py-2.5 hover:bg-gray-50 active:bg-gray-100";

function UpdateRows({
  items,
  today,
  onLinkClick,
}: {
  items: readonly HomeUpdate[];
  today: string;
  onLinkClick?: LinkClick;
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
        const line = age ? NEWS_AGE[age].line : recentLaw ? "border-l-[#059669]" : "border-l-[#9CA3AF]";
        return (
          <li key={item.slug}>
            <Link
              href={`/updates/${item.category}/${item.slug}`}
              prefetch={false}
              draggable={false}
              onClick={onLinkClick}
              data-news-age={age ?? undefined}
              className={`flex min-h-11 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3182F6] ${UPDATE_ROW_CLASS} ${line}`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold leading-tight tracking-tight text-gray-950">
                  {item.title}
                  {age ? (
                    <span
                      className={`ml-1.5 inline-block whitespace-nowrap rounded px-1 py-0.5 align-middle text-[10px] font-bold ${NEWS_AGE[age].badge}`}
                    >
                      {NEWS_AGE[age].label}
                    </span>
                  ) : null}
                  {recentLaw ? (
                    <span className="ml-1.5 inline-block whitespace-nowrap rounded bg-emerald-50 px-1 py-0.5 align-middle text-[10px] font-bold text-emerald-800">
                      최근 시행
                    </span>
                  ) : null}
                </p>
                {item.category === "legal" ? (
                  <>
                    <p className="mt-0.5 text-[12px] font-semibold leading-snug text-gray-700">
                      {item.article}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-snug text-gray-500">
                      {today ? (
                        <>
                          <span className={`font-semibold ${LEGAL_STATUS_CLASS[legalStatus(item, today)]}`}>
                            {legalStatus(item, today)}
                          </span>
                          {" · "}
                        </>
                      ) : null}
                      {item.source}
                      {today ? ` · ${effectiveDateLabel(item, today)}` : ""}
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

/** 홈의 바로가기 · 뉴스 · 시행 법령 공용 슬라이드 */
export function HomeUpdatesCarousel({
  items,
  prefetch,
  onLinkClick,
}: {
  items: readonly HomeUpdate[];
  prefetch: boolean;
  /** 로그인·정지 계정 확인. 막을 때는 preventDefault */
  onLinkClick: LinkClick;
}) {
  // 같은 탭을 다시 선택해도 새 객체가 되어 타이머가 새로 시작된다
  const [slide, setSlide] = useState({ index: 0, delay: AUTO_ADVANCE_MS });
  const { index } = slide;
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
          index: (current.index + 1) % TABS.length,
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
                    className="flex h-[60px] w-full items-center gap-3.5 rounded-xl bg-[#3069B1] px-3 text-white transition-colors hover:bg-[#2B5E9F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3182F6] active:bg-[#255189]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center">
                      <svg
                        viewBox="0 0 24 24"
                        className="h-6 w-6"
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
              <UpdateRows
                items={
                  active === "news"
                    ? getHomeNews(items, today)
                    : getLegal(today, "전체", items).slice(0, HOME_UPDATES_LIMIT)
                }
                today={today}
                onLinkClick={onLinkClick}
              />
              <div className="flex justify-end">
                <Link
                  href={`/updates/${active}`}
                  prefetch={false}
                  draggable={false}
                  onClick={onLinkClick}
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
  category,
  items,
  paging,
  lastSuccessAt,
}: {
  category: UpdateCategory;
  items: readonly HomeUpdate[];
  /** 뉴스 더보기의 발행일 페이지 */
  paging?: { before?: string; nextBefore: string | null };
  lastSuccessAt?: string | null;
}) {
  const today = useKstToday();
  const [filter, setFilter] = useState<LegalFilter>("전체");
  const back = useBack("/");

  let content: ReactNode;
  if (category === "news") {
    content = <UpdateRows items={getNews(today ? retainCurrentUpdates(items, today) : items)} today={today} />;
  } else if (!today) {
    content = null;
  } else if (filter !== "전체") {
    content = <UpdateRows items={getLegal(today, filter, items)} today={today} />;
  } else {
    const groups = (["시행 예정", "시행 중"] as const).filter(
      (status) => getLegal(today, status, items).length > 0
    );
    content = groups.length ? (
      groups.map((status) => (
        <section key={status} className="mb-3">
          <h2 className="px-1 pt-2 text-[12px] font-bold text-gray-500">
            {status === "시행 예정" ? "가까운 시행 예정" : "최근 시행"}
          </h2>
          <UpdateRows items={getLegal(today, status, items)} today={today} />
        </section>
      ))
    ) : (
      <UpdateRows items={[]} today={today} />
    );
  }

  return (
    <main>
      <PageHeader title={CATEGORY_LABEL[category]} onBack={back} />
      {category === "legal" ? (
        <div role="group" aria-label="시행 상태" className="mb-2 flex gap-1.5">
          {LEGAL_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`min-h-11 rounded-full border px-4 text-[13px] font-semibold ${
                filter === value
                  ? "border-[#3182F6] bg-blue-50 text-[#1B64DA]"
                  : "border-gray-200 bg-white text-gray-600"
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      ) : null}
      {lastSuccessAt ? (
        <p className="px-1 text-[12px] text-gray-500">
          {category === "news" ? "국토교통부" : "국가법령정보센터"} 자료 마지막 확인 {formatKstDateTime(lastSuccessAt)}
        </p>
      ) : null}
      {content}
      {paging && (paging.before || paging.nextBefore) ? (
        <nav aria-label="뉴스 페이지" className="flex justify-between">
          {paging.before ? (
            <Link href="/updates/news" prefetch={false} className={PAGE_LINK_CLASS}>
              ‹ 최신 뉴스
            </Link>
          ) : (
            <span />
          )}
          {paging.nextBefore ? (
            <Link
              href={`/updates/news?before=${paging.nextBefore}`}
              prefetch={false}
              className={PAGE_LINK_CLASS}
            >
              이전 뉴스 ›
            </Link>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}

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
              <span className={`font-semibold ${LEGAL_STATUS_CLASS[legalStatus(item, today)]}`}>
                {legalStatus(item, today)}
              </span>
              {` · ${effectiveDateLabel(item, today)}`}
            </>
          ) : null}
          {" · "}최종 확인 {formatUpdateDate(item.checkedAt)}
        </p>
        <div className="mt-4">
          <DetailSection title="요약">{item.summary}</DetailSection>
          {item.category === "legal" ? (
            <>
              <DetailSection title="법령">
                {item.lawName} ({item.lawNumber}, 법령 식별자 {item.lawId})
              </DetailSection>
              <DetailSection title="적용 대상">{item.appliesTo}</DetailSection>
              <DetailSection title="변경 내용">{item.changes}</DetailSection>
              <DetailSection title="준비 사항">{item.preparation}</DetailSection>
              <DetailSection title="참고 조문">{item.article}</DetailSection>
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
        <a
          href={item.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-[#3182F6] bg-white text-[14px] font-bold text-[#1B64DA]"
        >
          {item.source} 원문 보기
        </a>
      </article>
    </main>
  );
}
