"use client";

import { type ReactElement, type ReactNode } from "react";
import unseenStyles from "@/components/CustomerUnseenBadge.module.css";
import { LastViewedBadge } from "@/components/CustomerDetailMatchCard";
import { PhoneChip } from "@/components/PhoneLink";
import { PropertyListAddress, PropertyListPlace } from "@/components/PropertyListAddress";
import { canRecheckSharedPhone, propertyListPhoneContacts } from "@/lib/propertyListContacts";
import { PropertyListNaviButton, PropertyListPhoneButton, PropertyListPhoneSelectButton } from "@/components/PropertyListPhoneButton";
import {
  dealTypeBarClass,
  dealTypeTextClass,
  EndedBadge,
} from "@/components/ListEdgeChips";
import { displayRoomType } from "@/lib/constants";
import {
  formatDepositRent,
  formatMoveInRangeNoYear,
  getPropertyMoveInLabel,
} from "@/lib/format";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import { propertyListBasicFacts, propertyListConditions, listCardBudgetText } from "@/lib/listCardPresentation";
import { ListCardInfo, ListMoveIn } from "@/components/ListMoveIn";
import { ConditionMarks, ListPageCard } from "@/components/ListPageCard";
import { ListConditionBadges } from "@/components/ListConditionBadges";
import { formatSavedDate } from "@/lib/date";
import { peekCurrentUser } from "@/lib/auth";
import { teamSharerLabel } from "@/lib/teamActionGuard";
import { formatCardAddress } from "@/lib/seoulRegions";
import { propertyListBaseAddress, propertyListPlaceLine, formatPropertyPlaceLine } from "@/lib/propertyRoomNo";
import { cardMoveInDays, getPropertyDeadlineLabel, getDeadlineBadgeSortAt } from "@/lib/deadline";
import {
  listCardAlertEffectFromBadges,
  listCardFrameClass,
  type AlertTab,
  type ListCardBadge,
} from "@/lib/teamAlerts";
import { ListCardAlertBadges } from "@/components/ListCardAlertBadges";
import { useListCardAlertBadges } from "@/hooks/useListCardAlertBadges";
import type { ListedProperty } from "@/lib/types";
import {
  resolveMatchAgencyContact,
  type MatchAgencyContact,
} from "@/lib/matchAgencyContact";

export function getPropertyListContact(p: ListedProperty): {
  label: string;
  phone: string;
} | null {
  if (p.hasPartnerAgency) {
    const partner = p.partnerAgency?.phone?.trim();
    if (partner) {
      const name = p.partnerAgency?.name?.trim();
      return { label: name || "협력부동산", phone: partner };
    }
  }
  const landlord = p.landlordPhone?.trim();
  if (landlord) return { label: "임대인", phone: landlord };
  const tenant = p.tenantPhone?.trim();
  if (tenant) return { label: "임차인", phone: tenant };
  return null;
}

export function getPropertyListAgencyContact(
  p: ListedProperty
): MatchAgencyContact {
  return resolveMatchAgencyContact(p);
}

interface PropertyListCardProps {
  property: ListedProperty;
  /** 칩 오른쪽 (팀 공유 버튼 등) */
  right?: ReactNode;
  /** 매칭 카드 전용: 하단 왼쪽 제외 버튼 등. 일반 목록은 그대로 유지한다. */
  matchFooter?: ReactNode;
  /** 카드 본문 감싸기 (스와이프 행 등). 기본은 카드 그대로 */
  renderCard?: (card: ReactElement) => ReactNode;
  className?: string;
  cardClassName?: string;
  /** false면 등록일 숨김 */
  showSavedDate?: boolean;
  /** true면 협력 사무소명 (조건 매칭용) */
  showAgencyBadge?: boolean;
  /** 사이트내 공유 매칭 — 등록 부동산 상호·동·전화 */
  matchPartnerContact?: boolean;
  alertTab?: AlertTab;
  showListAlerts?: boolean;
  inlineBadges?: ListCardBadge[];
  /** 현재 로그인 사용자 id. 넘기면 카드마다 세션을 다시 읽지 않음 */
  viewerId?: string;
  /** 고객 상세 전용 카드 — 있으면 기본 카드 대신 렌더링(기본 사용처는 영향 없음) */
  customCard?: ReactElement;
  /** page: 매물리스트 페이지 · list: 방문 매물 불러오기·AI 비서 등에서 쓰는 이전 목록 카드 · 기본은 기존 UI */
  variant?: "default" | "list" | "page";
  /** list 전용 — 삭제·제외를 뺀 유효 매칭 총수. undefined(로딩·실패)면 숫자를 보이지 않는다 */
  matchCount?: number;
  /** list 전용 — 키보드 Enter 로 카드 열기(탭과 같은 경로) */
  onOpen?: () => void;
  /** 목록 지번 터치 — 페이지 상위의 기존 네비 선택창을 열어 스와이프 영역에 갇히지 않게 한다. */
  onNavigate?: (address: string) => void;
  /** 복수 개인 전화번호의 선택창은 목록 상위에서 표시한다. */
  onPhoneChoice?: (propertyId: string) => void;
  onCall?: () => void;
  /** list 전용 — 고객 상세에서 가장 최근에 연 카드. 새 매칭 자리에 표시하고 미확인 강조는 끈다 */
  lastViewed?: boolean;
}

export function PropertyListCard({
  property: p,
  right,
  matchFooter,
  renderCard = (card) => card,
  className = "",
  cardClassName = "",
  showSavedDate = true,
  showAgencyBadge = false,
  matchPartnerContact = false,
  alertTab = "properties",
  showListAlerts = true,
  inlineBadges = [],
  viewerId,
  customCard,
  variant = "default",
  matchCount,
  onOpen,
  onNavigate,
  onPhoneChoice,
  onCall,
  lastViewed = false,
}: PropertyListCardProps) {
  const saved = showSavedDate ? formatSavedDate(p.createdAt) : "";
  const moneyLabel = formatDepositRent(
    p.dealType ?? "",
    p.deposit,
    p.monthlyRent
  ).trim();
  const address = formatCardAddress((p.address ?? "").trim()) || "주소 미입력";
  const room = formatPropertyPlaceLine(p) || "";
  const contact = matchPartnerContact ? null : getPropertyListContact(p);
  const agencyContact = matchPartnerContact
    ? getPropertyListAgencyContact(p)
    : null;
  const done = Boolean(p.contractCompleted);
  const sharer = matchPartnerContact
    ? ""
    : teamSharerLabel(
        p.createdByName,
        p.createdBy,
        viewerId ?? peekCurrentUser()?.id
      );
  const typeLabel = displayRoomType(p.roomType, p.buildingKind);
  const dealLabel = p.dealType?.trim() || "";
  const typeText = typeLabel && typeLabel !== "-" ? typeLabel : "유형";
  const moneyText = moneyLabel && moneyLabel !== "-" ? moneyLabel : "";
  const moveInText = getPropertyMoveInLabel(p);
  const deadlineLabel = done ? null : getPropertyDeadlineLabel(p);
  const moveInStart = p.moveInFrom || (/^\d{4}-\d{2}-\d{2}$/.test(p.moveInDate ?? "") ? p.moveInDate : null);
  const deadlineAt = deadlineLabel ? getDeadlineBadgeSortAt(moveInStart) : 0;
  const listBadges = useListCardAlertBadges({
    entity: p,
    tab: alertTab,
    id: p.id,
    deadlineLabel,
    deadlineAt,
  });
  const badges = showListAlerts ? listBadges : inlineBadges;
  const alertEffect = done ? null : listCardAlertEffectFromBadges(badges);
  const agencyText =
    showAgencyBadge && p.hasPartnerAgency
      ? p.partnerAgency?.name?.trim() || ""
      : "";

  if (variant !== "default" && !customCard) {
    const newMatchTotal = badges.reduce((sum, b) => {
      if (b.kind !== "match" && b.kind !== "newMatch") return sum;
      const n = Number(b.label.match(/\d+/)?.[0] ?? "1");
      return sum + (Number.isFinite(n) && n > 0 ? n : 1);
    }, 0);
    const hasNew = !lastViewed && !done && newMatchTotal > 0;
    // 미확인 매칭을 모두 확인한 뒤에만 확정 총수를 표시한다.
    const showMatchCount = !hasNew && matchCount !== undefined && !lastViewed;
    const amount = listCardBudgetText({ ...p, dealType: p.dealType ?? "" });
    const viewer = viewerId ?? peekCurrentUser()?.id;
    const listSharer = viewer && p.createdBy === viewer ? "나" : sharer;
    const showMeta = Boolean(saved || listSharer);
    const roomText = typeLabel && typeLabel !== "-" ? typeLabel : "";
    const rawMoveIn =
      p.moveInVacant || p.moveInDate === "공실"
        ? "공실"
        : p.moveInNegotiable || p.moveInDate === "협의가능"
          ? "협의가능"
          : formatMoveInRangeNoYear(p.moveInFrom, p.moveInTo, p.moveInDate);
    const moveInListText = rawMoveIn && rawMoveIn !== "-" ? `입주 ${rawMoveIn}` : "";
    // 입주는 별도 줄로 보이므로 핵심정보에서는 뺀다
    const facts = propertyListBasicFacts(p);
    const listContacts = matchPartnerContact ? [] : propertyListPhoneContacts(p);
    const blockBg = done ? "#64748B" : dealBlockColor(dealLabel);
    const hasTopLabels = Boolean(lastViewed || hasNew || showMatchCount || (!done && right));
    const days = done || p.roomType === "토지" || rawMoveIn === "공실" || rawMoveIn === "협의가능" || rawMoveIn === "협의 가능"
      ? null : cardMoveInDays(moveInStart);
    // 상세 화면의 매칭 카드(matchFooter)는 리스트 페이지와 같은 원형 버튼·기호를 쓴다. AI 비서·방문 매물 불러오기는 기존 모양
    const actionLook = variant === "page" || matchFooter ? "round" : "square";
    const actions = <>
      {onNavigate && propertyListBaseAddress(p.address) ? <PropertyListNaviButton look={actionLook} onNavigate={() => onNavigate(propertyListBaseAddress(p.address))} /> : null}
      {listContacts.length === 0 && !matchPartnerContact && canRecheckSharedPhone(p, viewer) && onPhoneChoice ? (
        <PropertyListPhoneSelectButton look={actionLook} label="공유 연락처 확인" onSelect={() => onPhoneChoice(p.id)} />
      ) : (
        <PropertyListPhoneButton look={actionLook} contacts={listContacts} onSelect={onPhoneChoice ? () => onPhoneChoice(p.id) : undefined} onCall={onCall} />
      )}
    </>;
    if (variant === "page") {
      return (
        <ListPageCard
          kind="property"
          dealLabel={dealLabel}
          dealColor={blockBg}
          typeLabel={roomText}
          done={done}
          newMatchTotal={newMatchTotal}
          matchCount={matchCount}
          share={done ? null : right}
          location={<>
            <PropertyListAddress look="page" address={p.address} done={done} />
            {!matchPartnerContact ? <PropertyListPlace look="page" place={propertyListPlaceLine(p)} done={done} /> : null}
          </>}
          actions={actions}
          facts={facts}
          moveInText={moveInListText}
          days={days}
          conditions={propertyListConditions(p)}
          amount={amount}
          saved={saved}
          sharer={listSharer}
          onOpen={onOpen}
          renderCard={renderCard}
          className={className}
        />
      );
    }
    const budget = amount ? (
      <p data-testid="property-card-budget" className={["mt-auto pt-[3px] min-w-0 max-w-full text-right text-[20px] font-extrabold leading-[1.1] tracking-tight break-keep [overflow-wrap:anywhere] max-[340px]:text-[17px]", done ? "text-gray-500" : "text-gray-900"].join(" ")}>{amount}</p>
    ) : null;
    return (
      <div className={["relative", hasTopLabels ? "pt-[11px]" : "", className].join(" ")}>
        {hasTopLabels ? (
          <div className="pointer-events-none absolute inset-x-3 top-0 z-[2] flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              {lastViewed ? <LastViewedBadge className="pointer-events-auto" /> : null}
              {hasNew ? (
                <span
                  data-testid="property-card-new"
                  className={[
                    "pointer-events-auto inline-flex h-[22px] shrink-0 items-center rounded-md bg-[#C2410C] px-2 text-[11px] font-extrabold leading-none text-white shadow-[0_0_0_2px_#F9FAFB]",
                    unseenStyles.shine,
                  ].join(" ")}
                >
                  {matchFooter ? "새 매칭" : `새 매칭 ${newMatchTotal}건`}
                </span>
              ) : null}
              {showMatchCount ? (
                <span
                  data-testid="property-card-match-count"
                  className="pointer-events-auto inline-flex h-[22px] shrink-0 items-center rounded-md border border-gray-300 bg-white px-2 text-[11px] font-bold leading-none text-gray-500 shadow-[0_0_0_2px_#F9FAFB]"
                >
                  {`매칭 ${matchCount}`}
                </span>
              ) : null}
            </div>
            {!done && right ? <div className="pointer-events-auto flex shrink-0">{right}</div> : null}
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
              cardClassName,
            ].join(" ")}
          >
            <div
              data-testid="property-card-conditions"
              style={{ backgroundColor: blockBg }}
              className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-2 text-center text-white"
            >
              {dealLabel ? (
                <span className="text-[20px] font-extrabold leading-none">{dealLabel}</span>
              ) : null}
              {roomText ? (
                <span
                  data-testid="property-card-room-type"
                  title={roomText}
                  className="max-w-full break-keep text-[12px] font-bold leading-tight [overflow-wrap:anywhere]"
                >
                  {roomText}
                </span>
              ) : null}
              {done ? <span className="text-[10px] font-bold leading-none">계약완료</span> : null}
            </div>
            <div className={["flex min-w-0 flex-1 flex-col px-2.5 pb-1", hasTopLabels ? "pt-3" : "pt-1.5"].join(" ")}>
              <ListCardInfo actions={actions}>
                <PropertyListAddress look="list" address={p.address} done={done} />
                {!matchPartnerContact ? <PropertyListPlace place={propertyListPlaceLine(p)} done={done} /> : null}
                {facts.length > 0 ? (
                  <p data-testid="property-card-facts" className={["mt-auto break-keep text-[12.5px] font-semibold leading-[1.15] [overflow-wrap:anywhere] max-[380px]:text-[12px]", done ? "text-gray-400" : "text-gray-600"].join(" ")}>
                    {facts.join(" · ")}
                  </p>
                ) : null}
              </ListCardInfo>
              <ListMoveIn label={moveInListText} days={days} done={done} testId="property-card-move-in" />
              {matchFooter ? <ConditionMarks rows={propertyListConditions(p)} done={done} /> : <ListConditionBadges rows={propertyListConditions(p)} done={done} />}
              {budget}
              {matchFooter ? (
                <div className="mt-px flex w-full min-w-0 items-center gap-1">
                  <div className="shrink-0 leading-none">{matchFooter}</div>
                  {showMeta ? (
                    <p
                      data-testid="property-card-meta"
                      className="flex min-w-0 flex-1 items-center justify-end gap-1 text-[9px] leading-none text-[#6B7280]"
                    >
                      {saved ? <span className="shrink-0">{saved}</span> : null}
                      {saved && listSharer ? <span className="shrink-0">·</span> : null}
                      {listSharer ? <span className="min-w-0 truncate">{listSharer}</span> : null}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {!matchFooter && showMeta ? (
                <p
                  data-testid="property-card-meta"
                  className="mt-px flex w-full min-w-0 items-center justify-end gap-1 text-[9px] leading-none text-[#6B7280]"
                >
                  {saved ? <span className="shrink-0">{saved}</span> : null}
                  {saved && listSharer ? <span className="shrink-0">·</span> : null}
                  {listSharer ? <span className="min-w-0 truncate">{listSharer}</span> : null}
                </p>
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
        cardClassName,
      ].join(" ")}
    >
      <div
        className={["w-1.5 shrink-0", dealTypeBarClass(p.dealType, done)].join(
          " "
        )}
        aria-hidden
      />
      <div
        className={[
          "min-w-0 flex-1 px-3 pb-2.5",
          deadlineLabel ? "pt-3.5" : "pt-2.5",
        ].join(" ")}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {done ? <EndedBadge /> : null}
              {dealLabel ? (
                <span
                  className={[
                    "text-[22px] font-extrabold leading-none tracking-tight",
                    dealTypeTextClass(p.dealType, done),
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
          {matchPartnerContact && agencyContact ? (
            <div className="flex min-w-0 max-w-[55%] shrink items-center justify-between gap-1">
              <span
                title={agencyContact.shopName}
                className={[
                  "min-w-0 truncate text-[12px] font-semibold",
                  done ? "text-gray-400" : "text-gray-500",
                ].join(" ")}
              >
                {agencyContact.shopName}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {agencyContact.dong ? (
                  <span className="shrink-0 rounded-md border border-gray-200 bg-white px-1 py-0.5 text-[10px] font-bold text-gray-500">
                    {agencyContact.dong}
                  </span>
                ) : null}
                <PhoneChip
                  phone={agencyContact.phone}
                  done={done}
                  className="!ml-0"
                />
              </span>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-1">
              {contact?.label ? (
                <span
                  className={[
                    "max-w-[4.5rem] truncate text-[12px] font-semibold",
                    done ? "text-gray-400" : "text-gray-500",
                  ].join(" ")}
                >
                  {contact.label}
                </span>
              ) : null}
              <PhoneChip phone={contact?.phone} done={done} className="!ml-0" />
            </div>
          )}
        </div>

        <p
          title={[address, room].filter(Boolean).join(" ")}
          className={[
            "mt-1.5 min-w-0 w-full overflow-hidden text-ellipsis whitespace-nowrap text-[16px] font-bold leading-snug",
            done ? "text-gray-500" : "text-gray-800",
          ].join(" ")}
        >
          {address}
          {room ? (
            <span
              className={[
                "ml-1.5 text-[13px] font-semibold",
                done ? "text-gray-400" : "text-gray-500",
              ].join(" ")}
            >
              {room}
            </span>
          ) : null}
        </p>
        {agencyText && agencyText !== contact?.label ? (
          <p
            className={[
              "mt-0.5 truncate text-[12px] font-semibold",
              done ? "text-gray-400" : "text-gray-500",
            ].join(" ")}
          >
            {agencyText}
          </p>
        ) : null}
        <div className="mt-0.5 flex items-center gap-2">
          <p
            className={[
              "min-w-0 flex-1 truncate text-[14px] font-semibold leading-snug",
              done ? "text-gray-500" : "text-gray-700",
            ].join(" ")}
          >
            {moveInText}
          </p>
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
      {customCard ? null : <ListCardAlertBadges badges={badges} />}
      {renderCard(customCard ?? card)}
    </div>
  );
}
