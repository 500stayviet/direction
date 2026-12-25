"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { AlertPreviewBoundary } from "./AlertPreviewBoundary";
import { AuthGate } from "@/components/AuthGate";
import { AccountSuspendedGate } from "@/components/AccountSuspendedGate";
import { BottomTabBar, isChatThreadPath } from "@/components/BottomTabBar";
import { USE_STEP_REGISTRATION } from "@/lib/registrationFlag";
import { needsStickySavePadding } from "@/lib/stickySavePath";
import { AdConsentNotice } from "@/components/ads/AdConsentNotice";
import { EntityListWarmup } from "@/components/EntityListWarmup";
import { EntityRealtimeSync } from "@/components/EntityRealtimeSync";
import { InquiryUnreadSync } from "@/components/InquiryUnreadSync";
import { TeamAlertsSync } from "@/components/TeamAlertsSync";
import { DailyAgendaPrompt } from "@/components/DailyAgendaPrompt";
import { AlertUxSync } from "@/components/AlertUxHost";
import { AlertAcknowledgementSync } from "@/components/AlertAcknowledgementSync";
import { ALERT_ACK_ENABLED_KINDS } from "@/lib/alertAcknowledgements";
import { NativeNotificationBadgeSync } from "@/components/NativeNotificationBadgeSync";
import { FeatureIntroHost } from "@/components/FeatureIntroHost";
import { AiAssistantButton } from "@/components/AiAssistantButton";
import { AI_ASSISTANT_UI_ENABLED } from "@/lib/constants/aiAssistant";
import { useAppScreenWakeLock } from "@/hooks/useScreenWakeLock";

/** 입력창과 탭을 같은 세로 흐름에 둔다. 키보드가 레이아웃 대신 보이는 영역만 줄이는 환경도 대응한다. */
function ChatViewport({ children }: { children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const node = frame.current;
    if (!viewport || !node) return;
    const sync = () => {
      if (viewport.scale !== 1) return;
      if (viewport.height < window.innerHeight - 1) {
        node.style.setProperty("--chat-height", viewport.height + "px");
      } else {
        node.style.removeProperty("--chat-height");
      }
      node.style.top = viewport.offsetTop + "px";
    };
    sync();
    window.addEventListener("resize", sync);
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      window.removeEventListener("resize", sync);
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, []);
  return (
    <div ref={frame} className="fixed inset-x-0 top-0 mx-auto flex h-[var(--chat-height,100dvh)] max-w-[430px] flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4">{children}</div>
      <BottomTabBar />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // 앱이 보일 때 약 10분만 화면 유지 (이후 슬립 허용)
  useAppScreenWakeLock();
  const isAdmin = pathname.startsWith("/admin");
  // 현장 리드·관리자에서는 탭바 숨김 (로그인·가입은 홈 탭으로 나갈 수 있게 표시)
  const isChatThread = isChatThreadPath(pathname);
  const hideTab =
    isAdmin ||
    (pathname.startsWith("/navi/") && pathname !== "/navi");
  // 하단 고정 CTA가 있는 화면 (스크롤 여유)
  const stickySave = needsStickySavePadding(pathname, USE_STEP_REGISTRATION);
  // 목록 공용 헤더가 safe-area 여백을 직접 책임진다(초기/스크롤 위치에서 중복 방지).
  const listHeaderPage = pathname === "/customers" || pathname === "/properties" || pathname === "/schedules";

  // 등록 화면은 끝까지 내렸을 때 마지막 버튼이 떠 있는 AI 비서 버튼보다 위에 오게 한다.
  const registerPage = pathname === "/customers/new" || pathname === "/properties/new";

  return (
    <div className="min-h-dvh bg-[#F9FAFB] text-gray-900">
      <div className={isAdmin
        ? "relative mx-auto min-h-dvh w-full max-w-[430px] lg:has-[.admin-workspace]:max-w-none"
        : "relative mx-auto min-h-dvh w-full max-w-[430px] bg-[#F9FAFB] shadow-[0_0_0_1px_rgba(0,0,0,0.04)]"}>
        {/* AuthGate 의 세션 키 재마운트 밖 — 로그아웃·계정 전환에도 배지 생명주기가 끊기지 않는다 */}
        <NativeNotificationBadgeSync />
        <AuthGate>
          <AlertPreviewBoundary>
          <AccountSuspendedGate>
          <EntityListWarmup />
          <EntityRealtimeSync />
          <TeamAlertsSync />
          <InquiryUnreadSync />
          <AlertUxSync />
          {ALERT_ACK_ENABLED_KINDS.length > 0 && <AlertAcknowledgementSync />}
          <DailyAgendaPrompt />
          {isChatThread ? <ChatViewport>{children}</ChatViewport> : (
            <>
              <div
                className={[
                  "min-h-dvh px-4",
                  isAdmin ? "has-[.admin-workspace]:p-0" : "",
                  listHeaderPage ? "pt-0" : "pt-[max(0.5rem,env(safe-area-inset-top))]",
                  isAdmin
                    ? "pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
                    : hideTab && stickySave
                      ? "pb-[calc(7.5rem+env(safe-area-inset-bottom))]"
                      : hideTab
                        ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))]"
                        : stickySave
                          ? "pb-[calc(10.5rem+env(safe-area-inset-bottom))]"
                          : registerPage
                            ? "pb-[calc(8rem+env(safe-area-inset-bottom))]"
                            : "pb-[calc(5rem+env(safe-area-inset-bottom))]",
                ].join(" ")}
              >
                {children}
              </div>
              {!hideTab && <BottomTabBar />}
              {!hideTab && <AdConsentNotice />}
            </>
          )}
          <FeatureIntroHost />
          {AI_ASSISTANT_UI_ENABLED && !isAdmin ? <AiAssistantButton /> : null}
          </AccountSuspendedGate>
          </AlertPreviewBoundary>
        </AuthGate>
      </div>
    </div>
  );
}
