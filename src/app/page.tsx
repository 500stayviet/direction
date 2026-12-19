"use client";

import { Fragment, useEffect, useMemo, useState, useSyncExternalStore, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  HomeUpdatesCarousel,
  useHomeUpdates,
  useKstToday,
} from "@/components/HomeUpdatesCarousel";
import { getNewLegal, newLegalLabel, rememberHomeUpdateTab } from "@/lib/homeUpdates";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RequireAuthModal } from "@/components/RequireAuthModal";
import { useAccountSuspended } from "@/components/AccountSuspendedGate";
import { BrandIcon } from "@/components/BrandIcon";
import {
  getAuthEpoch,
  getCurrentUser,
  hardRedirectHome,
  logoutUser,
  peekCurrentUser,
  subscribeAuthChange,
} from "@/lib/auth";
import { getDailyGreeting, greetingChunks } from "@/lib/dailyGreeting";
import { todayISO } from "@/lib/date";
import {
  CONTRACT_DEADLINE_DAYS,
  getContractDeadlineLabel,
  isContractDeadlineActive,
} from "@/lib/deadline";
import {
  useCustomersList,
  usePropertiesList,
  useSchedulesList,
} from "@/hooks/useEntityList";
import type { User } from "@/lib/types";
import { AdBanner } from "@/components/ads/AdBanner";
import { SiteFooter } from "@/components/SiteFooter";

/** 세션 변경(로그인·만료·정지·로그아웃)에 맞춰 홈 상단 상태를 동기화 */
function useAuthUser(): User | null {
  const epoch = useSyncExternalStore(
    subscribeAuthChange,
    getAuthEpoch,
    () => 0
  );
  const user = useSyncExternalStore(
    subscribeAuthChange,
    peekCurrentUser,
    () => null
  );
  // epoch: 업장명 보정처럼 같은 세션을 고쳐도 다시 그림. 첫 화면은 null로 SSR과 맞춤
  void epoch;
  return user;
}

function deadlineModalKey(userId: string) {
  return `realty_deadline_modal_${userId}_${todayISO()}`;
}

/** 이 브라우저 탭 세션에서 비로그인 안내를 확인했는지 (영구 숨김 키는 더 이상 쓰지 않는다) */
const FREE_NOTICE_SEEN_KEY = "realty_home_free_notice_seen";

/** 홈 헤더 전용 로고 초안. false 면 기존 BrandIcon 으로 복구 (선행 상표 검토 전) */
const HOME_LOGO_DRAFT_ENABLED = true;

export default function HomePage() {
  const user = useAuthUser();
  const { suspended, blockOrExplain } = useAccountSuspended();
  // 홈에서 고객·매물·네비를 같이 워밍 — 리스트 진입 시 빈 화면 깜빡임 방지
  const { items: customers } = useCustomersList();
  usePropertiesList();
  useSchedulesList();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [deadlineModalOpen, setDeadlineModalOpen] = useState(false);
  const [freeNoticeOpen, setFreeNoticeOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      await getCurrentUser();
      if (cancelled) return;
      if (peekCurrentUser()) {
        setFreeNoticeOpen(false);
        return;
      }
      try {
        if (sessionStorage.getItem(FREE_NOTICE_SEEN_KEY) !== "1") {
          setFreeNoticeOpen(true);
        }
      } catch {
        setFreeNoticeOpen(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // 고객 캐시가 채워지면 계약 마감 모달
  useEffect(() => {
    if (!user) return;
    const due = customers.filter((c) => isContractDeadlineActive(c));
    if (due.length === 0) return;
    const key = deadlineModalKey(user.id);
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    setDeadlineModalOpen(true);
  }, [user, customers]);

  const closeFreeNotice = () => {
    try {
      sessionStorage.setItem(FREE_NOTICE_SEEN_KEY, "1");
    } catch {
      /* ignore */
    }
    setFreeNoticeOpen(false);
  };

  const deadlineCustomers = useMemo(
    () => customers.filter((c) => isContractDeadlineActive(c)),
    [customers]
  );
  // SSR은 고정값, hydration 이후 로컬 날짜 인사 (mismatch 방지)
  const dailyGreeting = useSyncExternalStore(
    () => () => {},
    () => getDailyGreeting(),
    () => "오늘도 현장 화이팅"
  );

  const onMenuClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (user) {
      if (blockOrExplain()) event.preventDefault();
      return;
    }
    event.preventDefault();
    setAuthModalOpen(true);
  };

  const closeDeadlineModal = () => setDeadlineModalOpen(false);

  const { items: updates, loading: updatesLoading } = useHomeUpdates();
  const today = useKstToday();
  const newLegal = user ? getNewLegal(today, updates)[0] : undefined;

  return (
    <main className="flex min-h-[calc(100dvh-6.5rem)] flex-col pt-6">
      <div className="relative isolate mb-3 px-1" data-alert-anchor>
        <div
          className="pointer-events-none absolute -right-4 bottom-0 top-8 -z-10 w-[72%]"
          style={{
            maskImage:
              "linear-gradient(to left, #000 40%, transparent), linear-gradient(to bottom, transparent, #000 20%, #000 55%, transparent)",
            maskComposite: "intersect",
          }}
          aria-hidden
        >
          <Image
            src="/home-greeting.webp"
            alt=""
            fill
            priority
            sizes="310px"
            className="object-cover object-right"
          />
        </div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {HOME_LOGO_DRAFT_ENABLED ? (
                <Image
                  src="/home-logo-draft.webp"
                  alt=""
                  width={32}
                  height={32}
                  loading="eager"
                  className="h-8 w-8 object-contain"
                  data-home-logo
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-xl shadow-sm">
                  <BrandIcon size={32} />
                </span>
              )}
              <p className="text-[13px] font-bold tracking-tight text-[#3182F6]">
                현장동선
              </p>
            </div>
            {user?.shopName?.trim() &&
            user.shopName.trim() !== "현장동선" ? (
              <p className="mt-3 text-[14px] font-extrabold leading-none tracking-tight text-[#3182F6]">
                {user.shopName.trim()}
              </p>
            ) : null}
          </div>
          {user ? (
            <div className="flex shrink-0 items-center gap-2.5 pt-1">
              {suspended ? (
                <button
                  type="button"
                  onClick={() => blockOrExplain()}
                  className="text-[13px] font-semibold text-[#3182F6] active:scale-95 transition-all duration-150"
                >
                  내정보
                </button>
              ) : (
                <Link
                  href="/account"
                  className="text-[13px] font-semibold text-[#3182F6] active:scale-95 transition-all duration-150"
                >
                  내정보
                </Link>
              )}
              <span className="text-[12px] text-gray-300" aria-hidden>
                |
              </span>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    await logoutUser();
                    hardRedirectHome();
                  })();
                }}
                className="text-[13px] font-semibold text-gray-500 active:scale-95 transition-all duration-150"
              >
                로그아웃
              </button>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-2.5 pt-1">
              <Link
                href="/login"
                className="text-[13px] font-semibold text-gray-500 active:scale-95 transition-all duration-150"
              >
                로그인
              </Link>
              <span className="text-[12px] text-gray-300" aria-hidden>
                |
              </span>
              <Link
                href="/signup"
                className="text-[13px] font-semibold text-[#3182F6] active:scale-95 transition-all duration-150"
              >
                회원가입
              </Link>
            </div>
          )}
        </div>
        <h1
          className={`${
            user?.shopName?.trim() && user.shopName.trim() !== "현장동선"
              ? "mt-0"
              : "mt-2"
          } text-[30px] font-bold leading-[1.25] tracking-tight text-gray-900`}
        >
          {user ? (
            <>
              {user.name || user.username}님,
              <br />
              <span
                className="whitespace-nowrap max-[390px]:whitespace-normal"
                data-daily-greeting
              >
                {greetingChunks(dailyGreeting).map((chunk, i) => (
                  <Fragment key={i}>
                    {i > 0 ? " " : null}
                    <span className="inline-block whitespace-nowrap">{chunk}</span>
                  </Fragment>
                ))}
              </span>
            </>
          ) : (
            <>
              고객 브리핑부터
              <br />
              동선 관리까지
            </>
          )}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-gray-500">
          {newLegal ? (
            <Link
              data-new-legal
              href={`/updates/legal/${newLegal.slug}`}
              prefetch={false}
              onClick={onMenuClick}
              onNavigate={() => rememberHomeUpdateTab(window.history, "legal")}
              className="block"
            >
              <span className={`block font-bold ${newLegal.effectiveAt > today ? "text-orange-700" : "text-emerald-700"}`}>
                {newLegalLabel(newLegal, today)}
              </span>
              <span className="block truncate font-semibold text-gray-800">{newLegal.title}</span>
              <span className="block">아래 신규 법령을 참고하세요.</span>
            </Link>
          ) : user ? (
            <>
              전화·네비는 원클릭으로.
              <br />
              부동산 업무를 더 빠르고 가볍게.
            </>
          ) : (
            <>
              전화·네비는 원클릭으로.
              <br />
              회원가입 후 바로 시작해 보세요.
            </>
          )}
        </p>
      </div>

      <HomeUpdatesCarousel
        items={updates}
        loading={updatesLoading}
        prefetch={Boolean(user) && !suspended}
        onLinkClick={onMenuClick}
      />

      <AdBanner slot="home" className="mt-3" />

      <SiteFooter compact />

      <RequireAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      <Modal
        open={freeNoticeOpen && !user}
        onClose={closeFreeNotice}
        position="center"
        dense
        className="!max-w-[300px] !bg-[#E8F3FF] !p-4 ring-1 ring-inset ring-[#3182F6]/25"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl shadow-sm">
            <BrandIcon size={40} />
          </span>
          <p className="text-[13px] font-extrabold text-[#3182F6]">현장동선</p>
          <p className="text-[16px] font-bold leading-snug tracking-tight text-[#1B64DA]">
            회원가입 후
            <br />
            서비스를 이용할 수 있습니다.
          </p>
          <div className="mt-1 w-full">
            <Button className="w-full !text-[15px]" onClick={closeFreeNotice}>
              확인
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={deadlineModalOpen && deadlineCustomers.length > 0}
        onClose={() => {}}
        position="center"
        title="마지막 계약 데드라인"
        description={`희망 입주 시작일 기준 ${CONTRACT_DEADLINE_DAYS}일 전인 고객만 표시해요 · 단일은 그날, 기간은 시작~끝까지 보여요`}
      >
        <div className="max-h-52 space-y-1.5 overflow-y-auto">
          {deadlineCustomers.map((c) => (
            <Link
              key={c.id}
              href={`/customers/${c.id}`}
              prefetch
              onClick={closeDeadlineModal}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5 text-left active:scale-[0.99] transition-all duration-150"
            >
              <span className="truncate text-[15px] font-bold text-gray-900">
                {c.name}
              </span>
              <span className="shrink-0 text-[11px] font-bold text-amber-700">
                {getContractDeadlineLabel(c)}
              </span>
            </Link>
          ))}
        </div>
        <Button fullWidth className="mt-4" onClick={closeDeadlineModal}>
          확인
        </Button>
      </Modal>
    </main>
  );
}
