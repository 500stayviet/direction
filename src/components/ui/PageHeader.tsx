"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export type PageHeaderTitleTone = "customer" | "property" | "schedule" | "navi";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  /** backHref 대신 클릭 시 동작 (수정 모드 취소 등) */
  onBack?: () => void;
  right?: ReactNode;
  /** 제목을 뒤로가기 오른쪽(좌측 정렬). 기본은 가운데 */
  titleAlign?: "center" | "left";
  /** 제목 옆 보조 표시 */
  titleExtra?: ReactNode;
  /**
   * inline: 뒤로·제목·버튼을 한 줄 (기본, 전체 sticky)
   * below: 탑바만 고정 따라다님, 제목은 본문과 함께 스크롤 + 하단 구분선
   */
  titlePlacement?: "inline" | "below";
  /** 상세 페이지 구분 — 제목 글자색만 */
  titleTone?: PageHeaderTitleTone;
  /** navy: 고객 등록·수정(처음부터 끝까지 남색) · detailPage: 고객·매물 상세 조회 · customerDetail: 수정·등록의 청록·하늘색 톤(기본은 기존 스타일 그대로) */
  variant?: "default" | "customerDetail" | "detailPage" | "navy";
}

const titleToneText: Record<PageHeaderTitleTone, string> = {
  customer: "text-[#3182F6]",
  property: "text-violet-600",
  schedule: "text-orange-600",
  navi: "text-[#3182F6]",
};

export function PageHeader({
  title,
  subtitle,
  backHref,
  onBack,
  right,
  titleAlign = "center",
  titleExtra,
  titlePlacement = "inline",
  titleTone,
  variant = "default",
}: PageHeaderProps) {
  const detailPage = variant === "detailPage";
  const navy = variant === "navy";
  const customerDetail = variant === "customerDetail";
  const leftTitle = navy || titleAlign === "left";
  const titleBelow = titlePlacement === "below";
  const backClass = navy
    ? "-ml-[9px] flex h-11 w-9 shrink-0 items-center justify-center rounded-[10px] text-white outline-none focus-visible:ring-2 focus-visible:ring-white active:bg-white/15"
    : detailPage
    ? "-ml-[11px] flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-[#152944] outline-none focus-visible:ring-2 focus-visible:ring-[#4A7BF4] active:bg-[#DCE5EF]"
    : customerDetail
    ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-sky-200 bg-white text-[#0E7490] transition-colors hover:bg-[#E0F2FE] active:bg-[#E0F2FE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7490] focus-visible:ring-offset-1"
    : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-lg text-gray-700 shadow-sm active:scale-95 transition-all duration-150";
  const backIcon = customerDetail || detailPage || navy ? (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M15 5l-7 7 7 7" />
    </svg>
  ) : (
    "←"
  );

  const backControl = onBack ? (
    <button
      type="button"
      onClick={onBack}
      className={backClass}
      aria-label="뒤로"
    >
      {backIcon}
    </button>
  ) : backHref ? (
    <Link href={backHref} className={backClass} aria-label="뒤로">
      {backIcon}
    </Link>
  ) : leftTitle ? null : (
    <div className="w-11 shrink-0" />
  );

  const titleBlock = (
    <div
      className={[
        "min-w-0 flex-1",
        leftTitle ? "text-left" : "text-center",
      ].join(" ")}
    >
      <div
        className={[
          "flex min-w-0 items-center gap-1.5",
          leftTitle ? "justify-start" : "justify-center",
        ].join(" ")}
      >
        <h1
          className={[
            navy ? "truncate text-[19px] font-extrabold leading-[25px] tracking-[-0.04em] !text-white" : detailPage ? "truncate text-[19px] font-extrabold tracking-[-0.04em] !text-[#152944] max-[345px]:text-[17px]" : "truncate text-[17px] font-bold",
            titleTone ? titleToneText[titleTone] : "text-gray-900",
          ].join(" ")}
        >
          {title}
        </h1>
        {titleExtra}
      </div>
      {subtitle && (
        <p className={navy ? "truncate text-[12px] leading-4 text-[#DCE7F7] max-[345px]:text-[11px] max-[345px]:tracking-[-0.05em]" : "truncate text-[12px] text-gray-500"}>{subtitle}</p>
      )}
    </div>
  );

  const actions = titleBelow ? (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5">
      {right}
    </div>
  ) : (
    <>
      {titleBlock}
      <div className="flex min-w-11 shrink-0 justify-end gap-1.5">{right}</div>
    </>
  );

  if (titleBelow) {
    return (
      <>
        {/* 하단 탭바와 같이 fixed — 스크롤해도 탑바 버튼 유지 */}
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[35] flex justify-center">
          <div
            data-alert-anchor
            className="pointer-events-auto w-full max-w-[430px] border-b border-gray-200 bg-[#F9FAFB]/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-[#F9FAFB]/85"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            <div className="flex items-center gap-2 py-1.5">
              {backControl}
              {actions}
            </div>
          </div>
        </div>
        {/* fixed 탑바 높이만큼 본문 여백 (AppShell 상단 safe-area 패딩 상쇄) */}
        <div
          className="-mx-4 shrink-0"
          style={{
            marginTop: "calc(-1 * max(0.5rem, env(safe-area-inset-top)))",
            /* py-1.5(0.75) + h-11(2.75) + border — 여유 포함 */
            height: "calc(env(safe-area-inset-top) + 3.5rem)",
          }}
          aria-hidden
        />
        {/* 페이지 명칭 — 위·아래 선 사이 여유 있게, 가운데·검정 */}
        <div className="-mx-4 mb-3 border-b border-gray-200 bg-white px-4 py-3">
          <div className="flex items-center justify-center">
            <h1 className="truncate text-center text-[18px] font-bold leading-snug tracking-tight text-gray-900">
              {title}
            </h1>
            {titleExtra}
          </div>
          {subtitle ? (
            <p className="mt-1 truncate text-center text-[12px] leading-snug text-gray-500">
              {subtitle}
            </p>
          ) : null}
        </div>
      </>
    );
  }

  if (navy) {
    return (
      <header
        data-alert-anchor
        className="sticky top-0 z-20 -mx-3 mb-3 bg-[#23477F] px-3"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="flex min-h-[58px] items-center gap-1">
          {backControl}
          {titleBlock}
          <div className="flex shrink-0 justify-end gap-1.5">{right}</div>
        </div>
      </header>
    );
  }

  if (detailPage) {
    return (
      <header
        data-alert-anchor
        className="sticky top-0 z-20 -mx-3 mb-0.5 bg-[#EFF3F7] px-3"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="flex min-h-14 items-center">
          {backControl}
          {titleBlock}
          <div className="flex shrink-0 justify-end gap-1.5 max-[379px]:gap-1">{right}</div>
        </div>
      </header>
    );
  }

  return (
    <header
      data-alert-anchor
      className={[
        "sticky top-0 z-20 -mx-4 mb-3 px-4 backdrop-blur",
        customerDetail
          ? "bg-[#E0F2FE]/95 supports-[backdrop-filter]:bg-[#E0F2FE]/85"
          : "bg-[#F9FAFB]/95 supports-[backdrop-filter]:bg-[#F9FAFB]/85",
      ].join(" ")}
    >
      <div
        className={[
          "flex items-center gap-2 border-b py-2",
          customerDetail ? "border-sky-100" : "border-gray-200",
        ].join(" ")}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        {backControl}
        {actions}
      </div>
    </header>
  );
}
