"use client";

import unseenStyles from "@/components/CustomerUnseenBadge.module.css";
import { type ReactElement, type ReactNode } from "react";
import { PhoneChip, PhoneHandsetIcon } from "@/components/PhoneLink";
import {
  dealTypeBarClass,
  dealTypeTextClass,
  EndedBadge,
} from "@/components/ListEdgeChips";
import { displayRoomType } from "@/lib/constants";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import { customerListBasicFacts, customerListConditions, listCardBudgetText } from "@/lib/listCardPresentation";
import { ListCardInfo, ListMoveIn } from "@/components/ListMoveIn";
import { ConditionMarks, ListPageCard, RoundActionIcon } from "@/components/ListPageCard";
import { ListConditionBadges } from "@/components/ListConditionBadges";
import {
  formatPhone,
  getCustomerBudgetLabel,
  getCustomerMoveInLabel,
  getCustomerMoveInListLabel,
  toTelHref,
} from "@/lib/format";
import { formatSavedDate } from "@/lib/date";
import { cardMoveInDays, getContractDeadlineLabel, getCustomerMoveInTarget, getDeadlineBadgeSortAt } from "@/lib/deadline";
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
  /** 기존 계약마감 알림만 제어한다. 목록의 입주일 카운트다운과는 별개다. */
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
  /** page: 고객리스트 페이지 · list: AI 비서 등에서 쓰는 이전 목록 카드 · 기본은 기존 UI */
  variant?: "default" | "list" | "page";
  /** list 전용 — 삭제·제외를 뺀 유효 매칭 총수. undefined(로딩·실패)면 숫자를 보이지 않는다 */
  matchCount?: number;
  /** list 전용 — 키보드 Enter 로 카드 열기(탭과 같은 경로) */
  onOpen?: () => void;
  onCall?: () => void;
  matchFooter?: ReactNode;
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
  onCall,
  matchFooter,
}: CustomerListCardProps) {
  const saved = showSavedDate ? formatSavedDate(c.createdAt) : "";
  const done = Boolean(c.contractCompleted);
  const deadlineLabel =
    showDeadline && !done ? getContractDeadlineLabel(c) : null;
  const deadlineAt = deadlineLabel
    ? getDeadlineBadgeSortAt(getCustomerMoveInTarget(c))
    : 0;
  const listBadges = useListCardAlertBadges({
    entity: c,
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
  const isList = variant !== "default";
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

  if (isList) {
    // 새 팀공유 알림은 여기서 다루지 않고 팀공유 이름표('신규 팀공유')가 맡는다
    const newMatchTotal = badges.reduce((sum, b) => {
      if (b.kind !== "match" && b.kind !== "newMatch") return sum;
      const n = Number(b.label.match(/\d+/)?.[0] ?? "1");
      return sum + (Number.isFinite(n) && n > 0 ? n : 1);
    }, 0);
    const hasNew = !done && newMatchTotal > 0;
    const phone = c.phone?.trim() ?? "";
    // 미확인 매칭을 모두 확인한 뒤에만 확정 총수를 표시한다.
    const showMatchCount = !hasNew && matchCount !== undefined;
    const amount = listCardBudgetText(c);
    const facts = customerListBasicFacts(c);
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
    if (variant === "page") {
      return (
        <ListPageCard
          kind="customer"
          dealLabel={dealLabel}
          dealColor={dealBlockBg}
          typeLabel={typeLabel && typeLabel !== "-" ? typeLabel : ""}
          done={done}
          newMatchTotal={newMatchTotal}
          matchCount={matchCount}
          share={done ? null : right}
          location={preferredLabel ? (
            <p data-testid="customer-card-preferred" title={`선호지역: ${preferredLabel}`}
              className={`min-w-0 break-keep text-[18px] font-extrabold leading-[21px] tracking-[-0.035em] [overflow-wrap:anywhere] ${done ? "text-[#697586]" : ""}`}>{preferredLabel}</p>
          ) : null}
          actions={phone && !done ? (
            <a href={toTelHref(phone)} aria-label={`전화 걸기 ${formatPhone(phone)}`}
              onClick={(e) => { e.stopPropagation(); onCall?.(); }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#4A7BF4]">
              <RoundActionIcon tone="phone"><PhoneHandsetIcon className="h-[21px] w-[21px]" /></RoundActionIcon>
            </a>
          ) : null}
          facts={facts}
          moveInText={moveInText}
          days={cardMoveInDays(getCustomerMoveInTarget(c))}
          conditions={customerListConditions(c)}
          missingPhone={!phone && !done}
          amount={amount}
          saved={saved}
          sharer={listSharer}
          onOpen={onOpen}
          renderCard={renderCard}
          className={className}
        />
      );
    }
    const showChips = !done;
    const hasTopLabels = Boolean(hasNew || showMatchCount || (!done && right));
    return (
      <div className={["relative", hasTopLabels ? "pt-[11px]" : "", className].join(" ")}>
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
                  {matchFooter ? "새 매칭" : `새 매칭 ${newMatchTotal}건`}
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
            {showChips && right ? <div className="pointer-events-auto flex shrink-0">{right}</div> : null}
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
              "flex min-h-[96px] overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#0E7490]",
              done
                ? "border border-gray-200 bg-gray-50"
                : hasNew
                  ? `border bg-white ${unseenStyles.unseenCard}`
                  : "border border-gray-200 bg-white",
            ].join(" ")}
          >
            <div
              data-testid="customer-card-conditions"
              style={{ backgroundColor: dealBlockBg }}
              className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-2 text-center text-white"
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
            <div className={["flex min-w-0 flex-1 flex-col px-2.5 pb-1", hasTopLabels ? "pt-3" : "pt-1.5"].join(" ")}>
              <ListCardInfo actions={phone && !done ? (
                <a href={toTelHref(phone)} aria-label={`전화 걸기 ${formatPhone(phone)}`}
                  onClick={(e) => { e.stopPropagation(); onCall?.(); }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9]">
                  {/* 상세 화면의 매칭 카드(matchFooter)는 리스트 페이지와 같은 원형 버튼·기호를 쓴다 */}
                  {matchFooter ? <RoundActionIcon tone="phone"><PhoneHandsetIcon className="h-[21px] w-[21px]" /></RoundActionIcon> : (
                    <span className="flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]"><PhoneHandsetIcon className="h-[22px] w-[22px]" /></span>
                  )}
                </a>
              ) : null}>
                {preferredLabel ? (
                  <p data-testid="customer-card-preferred" title={`선호지역: ${preferredLabel}`}
                    className={["min-w-0 break-keep text-[17px] font-extrabold leading-[1.15] [overflow-wrap:anywhere]", done ? "text-gray-500" : "text-gray-900"].join(" ")}>{preferredLabel}</p>
                ) : null}
                {facts.length ? <p data-testid="customer-card-facts" className="mt-auto break-keep text-[12.5px] font-semibold leading-[1.15] text-gray-600">{facts.join(" · ")}</p> : null}
              </ListCardInfo>
              <ListMoveIn
                label={moveInText}
                days={cardMoveInDays(getCustomerMoveInTarget(c))}
                done={done}
                testId="customer-card-move-in"
              />
              {matchFooter ? <ConditionMarks rows={customerListConditions(c)} done={done} /> : <ListConditionBadges rows={customerListConditions(c)} done={done} />}
              {!phone && !done ? <p className="text-right text-[11px] font-medium text-gray-400">전화번호 미입력</p> : null}
              {amount ? (
                <p data-testid="customer-card-budget" className={["mt-auto pt-[3px] text-right text-[20px] font-extrabold leading-[1.1] tracking-tight break-keep [overflow-wrap:anywhere] max-[340px]:text-[17px]", done ? "text-gray-500" : "text-gray-900"].join(" ")}>{amount}</p>
              ) : null}
              {showMeta || matchFooter ? (
                <div
                  data-testid="customer-card-meta"
                  className="mt-px flex w-full min-w-0 items-center justify-end gap-1 text-[9px] leading-none text-[#6B7280]"
                >
                  {matchFooter ? <div className="mr-auto shrink-0">{matchFooter}</div> : null}
                  {saved ? <span className="shrink-0">{saved}</span> : null}
                  {saved && listSharer ? <span className="shrink-0">·</span> : null}
                  {listSharer ? <span className="min-w-0 truncate">{listSharer}</span> : null}
                </div>
              ) : null}
            </div>
          </article>
        )}
      </div>
    );
  }

  // 매칭 카드(showListAlerts=false)의 미확인 강조 — 목록 알람 테두리와는 분리한다
  const unseenMatch =
    !showListAlerts && !done && badges.some((b) => b.kind === "match" || b.kind === "newMatch");

  const card = (
    <article
      className={[
        "flex overflow-hidden rounded-xl",
        unseenMatch ? `border bg-white ${unseenStyles.unseenCard}` : listCardFrameClass(done, alertEffect),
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
        {matchPartnerContact ? <div className="mt-1"><ListConditionBadges rows={customerListConditions(c)} done={done} /></div> : null}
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
