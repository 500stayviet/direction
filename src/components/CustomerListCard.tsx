"use client";

import unseenStyles from "@/components/CustomerUnseenBadge.module.css";
import { Fragment, type ReactElement, type ReactNode } from "react";
import { PhoneChip, PhoneHandsetIcon } from "@/components/PhoneLink";
import {
  dealTypeBarClass,
  dealTypeTextClass,
  EndedBadge,
} from "@/components/ListEdgeChips";
import { displayRoomType } from "@/lib/constants";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import {
  formatPhone,
  getCustomerBudgetLabel,
  getCustomerBudgetListParts,
  getCustomerMoveInLabel,
  getCustomerMoveInListLabel,
  toTelHref,
} from "@/lib/format";
import { formatSavedDate } from "@/lib/date";
import { getContractDeadlineLabel, getCustomerMoveInTarget, getDeadlineBadgeSortAt } from "@/lib/deadline";
import { peekCurrentUser } from "@/lib/auth";
import { teamSharerLabel } from "@/lib/teamActionGuard";
import { formatPreferredLocationLabel } from "@/lib/preferredLocation";
import {
  listCardAlertEffectFromBadges,
  listCardFrameClass,
  type AlertTab,
  type ListCardBadge,
} from "@/lib/teamAlerts";
import { ListCardAlertBadges } from "@/components/ListCardAlertBadges";
import { useListCardAlertBadges } from "@/hooks/useListCardAlertBadges";
import type { Customer } from "@/lib/types";
import {
  resolveMatchAgencyContact,
  type MatchAgencyContact,
} from "@/lib/matchAgencyContact";

interface CustomerListCardProps {
  customer: Customer;
  /** 칩 오른쪽 (팀 공유 버튼 등) */
  right?: ReactNode;
  /** 카드 본문 감싸기 (스와이프 행 등). 기본은 카드 그대로 */
  renderCard?: (card: ReactElement) => ReactNode;
  className?: string;
  /** false면 계약마감(입주 45일 전) 표시 숨김 */
  showDeadline?: boolean;
  /** false면 등록일 숨김 */
  showSavedDate?: boolean;
  /** 리스트 알람 뱃지 (팀공유·매칭·새매칭·45일) */
  alertTab?: AlertTab;
  /** false면 리스트 알람 훅 비활성 (조건 매칭 패널 등) */
  showListAlerts?: boolean;
  /** showListAlerts=false일 때만 사용 */
  inlineBadges?: ListCardBadge[];
  /** 사이트내 공유 매칭 — 등록 부동산 상호·동·전화 */
  matchPartnerContact?: boolean;
  /** 현재 로그인 사용자 id. 넘기면 카드마다 세션을 다시 읽지 않음 */
  viewerId?: string;
  /** list: 고객 목록 전용 디자인(DESIGN-1). 기본은 기존 UI */
  variant?: "default" | "list";
  /** list 전용 — 삭제·제외를 뺀 유효 매칭 총수. undefined(로딩·실패)면 숫자를 보이지 않는다 */
  matchCount?: number;
  /** list 전용 — 키보드 Enter 로 카드 열기(탭과 같은 경로) */
  onOpen?: () => void;
}

function AgencyPhoneRow({
  moneyText,
  contact,
  done,
}: {
  moneyText: string;
  contact: MatchAgencyContact;
  done: boolean;
}) {
  return (
    <div className="mt-1.5 flex w-full items-center gap-2">
      {moneyText ? (
        <p
          title={moneyText}
          className={[
            "min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[22px] font-extrabold leading-none tracking-tight",
            done ? "text-gray-500" : "text-gray-900",
          ].join(" ")}
        >
          {moneyText}
        </p>
      ) : (
        <span className="min-w-0 flex-1" />
      )}
      <div className="flex min-w-0 max-w-[55%] shrink items-center justify-between gap-1">
        <span
          title={contact.shopName}
          className={[
            "min-w-0 truncate text-[12px] font-semibold",
            done ? "text-gray-400" : "text-gray-500",
          ].join(" ")}
        >
          {contact.shopName}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {contact.dong ? (
            <span className="shrink-0 rounded-md border border-gray-200 bg-white px-1 py-0.5 text-[10px] font-bold text-gray-500">
              {contact.dong}
            </span>
          ) : null}
          <PhoneChip phone={contact.phone} done={done} className="!ml-0" />
        </span>
      </div>
    </div>
  );
}

function MoneyPhoneRow({
  moneyText,
  phone,
  done,
}: {
  moneyText: string;
  phone: string;
  done: boolean;
}) {
  return (
    <div className="mt-1.5 flex w-full items-center gap-2">
      {moneyText ? (
        <p
          title={moneyText}
          className={[
            "min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[22px] font-extrabold leading-none tracking-tight",
            done ? "text-gray-500" : "text-gray-900",
          ].join(" ")}
        >
          {moneyText}
        </p>
      ) : (
        <span className="min-w-0 flex-1" />
      )}
      <div className="flex shrink-0 items-center gap-1">
        <span
          className={[
            "shrink-0 text-[12px] font-semibold",
            done ? "text-gray-400" : "text-gray-500",
          ].join(" ")}
        >
          고객
        </span>
        <PhoneChip phone={phone} done={done} className="!ml-0" />
      </div>
    </div>
  );
}

export function CustomerListCard({
  customer: c,
  right,
  renderCard = (card) => card,
  className = "",
  showDeadline = true,
  showSavedDate = true,
  alertTab = "customers",
  showListAlerts = true,
  inlineBadges = [],
  matchPartnerContact = false,
  viewerId,
  variant = "default",
  matchCount,
  onOpen,
}: CustomerListCardProps) {
  const saved = showSavedDate ? formatSavedDate(c.createdAt) : "";
  const done = Boolean(c.contractCompleted);
  const deadlineLabel =
    showDeadline && !done ? getContractDeadlineLabel(c) : null;
  const deadlineAt = deadlineLabel
    ? getDeadlineBadgeSortAt(getCustomerMoveInTarget(c))
    : 0;
  const listBadges = useListCardAlertBadges({
    tab: alertTab,
    id: c.id,
    deadlineLabel,
    deadlineAt,
  });
  const badges = showListAlerts ? listBadges : inlineBadges;
  const alertEffect = done ? null : listCardAlertEffectFromBadges(badges);
  const sharer = matchPartnerContact
    ? ""
    : teamSharerLabel(
        c.createdByName,
        c.createdBy,
        viewerId ?? peekCurrentUser()?.id
      );
  const isList = variant === "list";
  const preferredLabel = formatPreferredLocationLabel(
    c,
    isList ? { collapseFullGu: true } : undefined
  );
  const rawMoveIn =
    c.roomType === "토지"
      ? ""
      : isList
        ? getCustomerMoveInListLabel(c)
        : getCustomerMoveInLabel(c);
  const moveInLabel = isList && rawMoveIn === "-" ? "" : rawMoveIn;
  const typeLabel = displayRoomType(c.roomType, c.buildingKind);
  const dealLabel = c.dealType?.trim() || "";
  const moneyLabel = getCustomerBudgetLabel(c).trim();
  const typeText = typeLabel && typeLabel !== "-" ? typeLabel : "유형";
  const moneyText = moneyLabel && moneyLabel !== "-" ? moneyLabel : "";
  const agencyContact = matchPartnerContact
    ? resolveMatchAgencyContact(c)
    : null;

  if (variant === "list") {
    // 윗선 왼쪽 한 자리: 확인하지 않은 새 매칭이 있으면 '새 매칭 N건', 모두 확인하면 회색 매칭 N.
    // 새 팀공유 알림은 여기서 다루지 않고 팀공유 이름표('신규 팀공유')가 맡는다
    const newMatchTotal = badges.reduce((sum, b) => {
      if (b.kind !== "match" && b.kind !== "newMatch") return sum;
      const n = Number(b.label.match(/\d+/)?.[0] ?? "1");
      return sum + (Number.isFinite(n) && n > 0 ? n : 1);
    }, 0);
    const hasNew = !done && newMatchTotal > 0;
    const phone = c.phone?.trim() ?? "";
    // 윗선 왼쪽은 한 자리 — 새 매칭이 있으면 '새 매칭 N건'만, 없을 때만 회색 '매칭 N'
    const showMatchCount = matchCount !== undefined && !hasNew;
    const budgetParts = getCustomerBudgetListParts(c);
    // 등록자: 내가 등록한 카드는 이름 대신 '나', 팀원 카드는 기존 '공유자 이름'
    const viewer = viewerId ?? peekCurrentUser()?.id;
    const listSharer = viewer && c.createdBy === viewer ? "나" : sharer;
    const showMeta = Boolean(saved || listSharer);
    const dealBlockBg = done ? "#64748B" : dealBlockColor(dealLabel);
    const moveInText = moveInLabel
      ? moveInLabel === "비입주"
        ? moveInLabel
        : `입주 ${moveInLabel}`
      : "";
    const showChips = !done;
    return (
      <div className={["relative pt-[11px]", className].join(" ")}>
        {hasNew || showMatchCount || (showChips && right) ? (
          <div className="pointer-events-none absolute inset-x-3 top-0 z-[2] flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              {hasNew ? (
                <span
                  data-testid="customer-card-new"
                  className={[
                    "pointer-events-auto inline-flex h-[22px] shrink-0 items-center rounded-md bg-[#C2410C] px-2 text-[11px] font-extrabold leading-none text-white shadow-[0_0_0_2px_#F1F5F9]",
                    unseenStyles.shine,
                  ].join(" ")}
                >
                  {`새 매칭 ${newMatchTotal}건`}
                </span>
              ) : null}
              {showMatchCount ? (
                <span
                  data-testid="customer-card-match-count"
                  className="pointer-events-auto inline-flex h-[22px] shrink-0 items-center rounded-md border border-gray-300 bg-white px-2 text-[11px] font-bold leading-none text-gray-500 shadow-[0_0_0_2px_#F1F5F9]"
                >
                  {`매칭 ${matchCount}`}
                </span>
              ) : null}
            </div>
            {showChips && right ? <div className="pointer-events-auto shrink-0">{right}</div> : null}
          </div>
        ) : null}
        {renderCard(
          <article
            tabIndex={0}
            role="group"
            aria-label={`${[dealLabel, typeLabel && typeLabel !== "-" ? typeLabel : ""].filter(Boolean).join(" ")} 카드. Enter 키로 상세를 엽니다.`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target === e.currentTarget) {
                e.preventDefault();
                onOpen?.();
              }
            }}
            className={[
              "flex min-h-[104px] overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#0E7490]",
              done
                ? "border border-gray-200 bg-gray-50"
                : hasNew
                  ? "border border-[#EA580C] bg-white"
                  : "border border-gray-200 bg-white",
            ].join(" ")}
          >
            <div
              data-testid="customer-card-conditions"
              style={{ backgroundColor: dealBlockBg }}
              className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-3 text-center text-white"
            >
              {dealLabel ? (
                <span className="text-[20px] font-extrabold leading-none">{dealLabel}</span>
              ) : null}
              {typeLabel && typeLabel !== "-" ? (
                <span
                  data-testid="customer-card-room-type"
                  title={typeLabel}
                  className="max-w-full break-keep text-[12px] font-bold leading-tight [overflow-wrap:anywhere]"
                >
                  {typeLabel}
                </span>
              ) : null}
              {done ? <span className="text-[10px] font-bold leading-none">계약완료</span> : null}
            </div>
            <div className="relative flex min-w-0 flex-1 flex-col px-3 pb-px pt-3.5">
              {budgetParts.length > 0 ? (
                <p
                  data-testid="customer-card-budget"
                  className={[
                    "text-right text-[17px] font-extrabold leading-[1.3] tracking-tight max-[340px]:text-[15.5px]",
                    done ? "text-gray-500" : "text-gray-900",
                  ].join(" ")}
                >
                  {/* 한 줄에 들어가면 한 줄, 모자랄 때만 ' / ' 앞에서 줄바꿈 (항상 오른쪽 정렬) */}
                  {budgetParts.map((part, i) => (
                    <Fragment key={`${part.label}-${i}`}>
                      {i > 0 ? " " : null}
                      <span
                        className={[
                          "inline-block max-w-full",
                          "break-keep [overflow-wrap:anywhere]",
                        ].join(" ")}
                      >
                        {part.label ? (
                          <span className="mr-[3px] text-[0.62em] font-semibold">
                            {i > 0 ? `/ ${part.label}` : part.label}
                          </span>
                        ) : null}
                        {part.value}
                      </span>
                    </Fragment>
                  ))}
                </p>
              ) : null}
              {/* 전화 버튼(오른쪽 아래) 자리를 비워 두어 글자가 버튼 밑으로 들어가지 않는다 */}
              <div className={phone && !done ? "pr-[52px]" : ""}>
              {preferredLabel ? (
                <p
                  data-testid="customer-card-preferred"
                  title={`선호지역: ${preferredLabel}`}
                  className={[
                    "truncate text-[12.5px] font-semibold leading-snug",
                    budgetParts.length > 0 ? "mt-1.5" : "",
                    done ? "text-gray-500" : "text-gray-800",
                  ].join(" ")}
                >
                  {`선호지역: ${preferredLabel}`}
                </p>
              ) : null}
              {moveInText ? (
                <p
                  data-testid="customer-card-move-in"
                  className={[
                    "text-[12.5px] font-semibold leading-snug",
                    preferredLabel ? "mt-0.5" : "mt-1.5",
                    done ? "text-gray-400" : "text-gray-600",
                  ].join(" ")}
                >
                  {moveInText}
                </p>
              ) : null}
              </div>
              {phone && !done ? (
                <div className="absolute bottom-[18px] right-2 flex items-center">
                  <a
                    href={toTelHref(phone)}
                    aria-label={`전화 걸기 ${formatPhone(phone)}`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex h-11 w-11 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]">
                      <PhoneHandsetIcon className="h-[22px] w-[22px]" />
                    </span>
                  </a>
                </div>
              ) : null}
              {!phone && !done ? (
                <p className="mt-1 text-right text-[11px] font-medium text-gray-400">전화번호 미입력</p>
              ) : null}
              {showMeta ? (
                <>
                <div aria-hidden className="h-[3px] shrink-0" />
                <p
                  data-testid="customer-card-meta"
                  className="mt-auto flex w-full min-w-0 items-center justify-end gap-1 text-[9px] leading-none text-[#6B7280]"
                >
                  {saved ? <span className="shrink-0">{saved}</span> : null}
                  {saved && listSharer ? <span className="shrink-0">·</span> : null}
                  {listSharer ? <span className="min-w-0 truncate">{listSharer}</span> : null}
                </p>
                </>
              ) : null}
            </div>
          </article>
        )}
      </div>
    );
  }

  const card = (
    <article
      className={[
        "flex overflow-hidden rounded-xl",
        listCardFrameClass(done, alertEffect),
      ].join(" ")}
    >
      <div
        className={[
          "w-1.5 shrink-0",
          dealTypeBarClass(c.dealType, done),
        ].join(" ")}
        aria-hidden
      />
      <div
        className={[
          "min-w-0 flex-1 px-3 pb-2.5",
          deadlineLabel ? "pt-3.5" : "pt-2.5",
        ].join(" ")}
      >
        <div
          data-testid="customer-card-conditions"
          className="flex items-start gap-2"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {done ? <EndedBadge /> : null}
              {dealLabel ? (
                <span
                  className={[
                    "text-[22px] font-extrabold leading-none tracking-tight",
                    dealTypeTextClass(c.dealType, done),
                  ].join(" ")}
                >
                  {dealLabel}
                </span>
              ) : null}
              <span
                className={[
                  "inline-flex max-w-[8.5rem] shrink-0 truncate rounded-md border px-2 py-1 text-[16px] font-bold leading-none",
                  done
                    ? "border-gray-200 bg-gray-100 text-gray-400"
                    : "border-gray-200 bg-gray-50 text-gray-600",
                ].join(" ")}
              >
                {typeText}
              </span>
            </div>
          </div>
          {right ? (
            <div className="relative z-[1] -mt-1 shrink-0">{right}</div>
          ) : null}
        </div>

        {matchPartnerContact && agencyContact ? (
          <AgencyPhoneRow
            moneyText={moneyText}
            contact={agencyContact}
            done={done}
          />
        ) : (
          <MoneyPhoneRow moneyText={moneyText} phone={c.phone} done={done} />
        )}

        {preferredLabel ? (
          <p
            data-testid="customer-card-preferred"
            title={`선호지역: ${preferredLabel}`}
            className={[
              "mt-1.5 min-w-0 w-full overflow-hidden text-ellipsis whitespace-nowrap text-[14px] font-semibold leading-snug",
              done ? "text-gray-500" : "text-gray-700",
            ].join(" ")}
          >
            {`선호지역: ${preferredLabel}`}
          </p>
        ) : null}
        {moveInLabel || sharer || saved ? (
          <div
            className={[
              "flex items-center gap-2",
              preferredLabel ? "mt-0.5" : "mt-1.5",
            ].join(" ")}
          >
            {moveInLabel ? (
              <p
                className={[
                  "min-w-0 flex-1 truncate text-[14px] font-semibold leading-snug",
                  done ? "text-gray-500" : "text-gray-700",
                ].join(" ")}
              >
                {moveInLabel}
              </p>
            ) : (
              <span className="min-w-0 flex-1" />
            )}
            {sharer || saved ? (
              <p className="ml-auto flex shrink-0 items-center justify-end gap-1 text-[11px] text-gray-400">
                {sharer ? (
                  <span className="max-w-[5.5rem] truncate">{sharer}</span>
                ) : null}
                {sharer && saved ? <span className="shrink-0">·</span> : null}
                {saved ? <span className="shrink-0">{saved}</span> : null}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );

  return (
    <div
      className={[
        "relative",
        badges.length > 0 || deadlineLabel ? "pt-2" : "",
        className,
      ].join(" ")}
    >
      <ListCardAlertBadges badges={badges} />
      {renderCard(card)}
    </div>
  );
}
