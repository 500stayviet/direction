"use client";

import type { Property } from "@/lib/types";
import { formatPropertyPlaceLine } from "@/lib/propertyRoomNo";
import {
  displayRoomType,
  skipsResidentialExtras,
  needsMaintenanceFee,
  formatUnitCountsLine,
  needsRoomBathCounts,
  isUnitRoomType,
} from "@/lib/constants";
import {
  formatDepositRent,
  formatMoney,
  formatParkingFeeText,
  getPropertyMoveInLabel,
  formatPhone,
  propertyInsuranceValue,
  propertyAvailValue,
  needsLoanFlag,
  needsJeonseInsurance,
  propertyElevatorLabel,
} from "@/lib/format";
import { formatLandAreaLine } from "@/lib/landArea";
import { formatDisplayTime } from "@/components/TimePicker";
import { Card } from "@/components/ui/Card";
import { DetailDealBadge } from "@/components/DetailDealBadge";
import { conditionToneClass } from "@/components/ListConditionBadges";
import { PhoneLink, PhoneHandsetIcon } from "@/components/PhoneLink";
import { DetailAmount, detailAmountBoxClass } from "@/components/DetailAmount";
import { DetailPhoneRow, detailContactBox, detailContactHint, detailContactLabel } from "@/components/DetailPhoneRow";
import { AddressLink } from "@/components/AddressLink";
import { toNaviAddress } from "@/lib/navi";
import { PasswordReveal } from "@/components/PasswordReveal";
import { SchedulePropertySwapModal } from "@/components/SchedulePropertySwapModal";
import { MatchAgencyContactBlock } from "@/components/MatchAgencyContactBlock";
import { resolveMatchAgencyContact } from "@/lib/matchAgencyContact";
import { dealTypeBarClass, dealTypeTextClass } from "@/components/ListEdgeChips";
import { notesWithDoorPasswords } from "@/lib/propertyPasswords";
import { MissingValue } from "@/components/MissingValue";
import { DetailAddressBox, DetailHeadCard, DetailInfoCard, DetailPhoneBox, type DetailCondition, type DetailField } from "@/components/DetailPageSheet";
import { useState, type ReactNode } from "react";

function NaviGlyph({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={["shrink-0", className].join(" ")}
      aria-hidden
    >
      <path d="M12 2.25c-3.9 0-7.05 3.05-7.05 6.8 0 4.95 6.2 11.55 6.46 11.82a.8.8 0 0 0 1.18 0c.26-.27 6.46-6.87 6.46-11.82 0-3.75-3.15-6.8-7.05-6.8Zm0 9.55a2.75 2.75 0 1 1 0-5.5 2.75 2.75 0 0 1 0 5.5Z" />
    </svg>
  );
}

/** 원터치 전화 — 임차인·임대인 등 역할 뱃지 */
const phoneRoleBadgeClass =
  "shrink-0 rounded-md border border-[#03B26C]/25 bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#03B26C]";

interface PropertyBriefProps {
  index: number;
  property: Property;
  /** 순서 변경용 전체 매물 (2개 이상일 때 제목 탭) */
  allProperties?: Property[];
  onSwapWith?: (targetIndex: number) => void;
  /** false면 「N번 매물」 제목 숨김 (매물 상세 등) */
  showTitle?: boolean;
  /** false면 방문 약속 칩 숨김 (매물 상세 등) */
  showArriveTime?: boolean;
  /** 바깥 카드·떠 있는 칩 없이 본문만 */
  embedded?: boolean;
  /** 비어 있는 선택 칸은 숨김 */
  omitEmpty?: boolean;
  /** 조건 매칭 모달 — 네비·전화 아이콘 없이 주소·번호 전체 표시 */
  matchPreview?: boolean;
  /** 사이트내 공유 매칭 — 임차인·임대인 대신 등록 부동산 연락처 */
  matchPartnerPreview?: boolean;
  /** page=매물 상세 화면 · detail=매칭 미리보기 팝업 · 기본=일정 등 그 밖의 기존 화면 */
  variant?: "default" | "detail" | "page";
  /** 매물 상세 전용 — 카드 위에 표시하는 공유 이름표 */
  topLabels?: ReactNode;
}

const chipBase =
  "inline-flex items-center rounded-full px-3 py-1.5 text-[14px] font-bold leading-none tracking-tight";
/** 상세 조건 칩 — 고객상세 CustomerBrief와 같은 여백 */
const detailChipBase =
  "inline-flex items-center rounded-full px-3.5 py-2 text-[14px] font-bold leading-none tracking-tight";

/** 원터치 네비·전화 안내 — 짧은 한 줄 */
const touchActionHintClass =
  "ml-auto min-w-0 max-w-full rounded px-0.5 py-px text-right text-[12px] font-semibold leading-snug text-amber-600";

function detailConditionTone(value: boolean | undefined): keyof typeof conditionToneClass {
  return value === undefined ? "neutral" : value ? "yes" : "no";
}

function StatusChip({
  label,
  value,
  active,
  detail,
  detailExtra,
}: {
  label: string;
  value: string;
  active: boolean;
  detail?: keyof typeof conditionToneClass;
  /** detail 전용 — 화면에 보이는 보조 설명(주차 비용 등) */
  detailExtra?: string;
}) {
  // 상세·미리보기 공통 색: 가능=초록(항목명만) · 불가=연빨강(불가/없음 덧붙임) · 미입력=회색
  const tone = detail ?? (active ? "yes" : "no");
  const negative = tone === "no" ? (label === "엘리베이터" ? "없음" : "불가") : tone === "neutral" ? "미입력" : "";
  return (
    <span className={`${detailChipBase} ${conditionToneClass[tone]}`}>
      {label}
      {negative ? <span> {negative}</span> : <span className="sr-only"> {value}</span>}
      {detailExtra ? ` · ${detailExtra}` : ""}
    </span>
  );
}

export function PropertyBrief({
  index,
  property,
  allProperties,
  onSwapWith,
  showTitle = true,
  showArriveTime = true,
  embedded = false,
  omitEmpty = false,
  matchPreview = false,
  matchPartnerPreview = false,
  variant = "default",
  topLabels,
}: PropertyBriefProps) {
  const detail = variant === "detail";
  const [moveOpen, setMoveOpen] = useState(false);
  const canReorder = Boolean(onSwapWith);
  const insuranceType = propertyInsuranceValue(property.insuranceType);
  const insuranceOn = insuranceType === "유";
  const showResidentialExtras =
    property.roomType !== "토지" &&
    property.roomType !== "건물" &&
    !skipsResidentialExtras(property.roomType);
  const loanValue = propertyAvailValue(property.loanAvailable);
  const loanOn = loanValue === "유";
  const parkingValue = propertyAvailValue(property.parkingType);
  const elevatorValue = propertyAvailValue(property.elevator);
  const moveInLabel = getPropertyMoveInLabel(property);
  const partnerLabel =
    property.partnerAgency?.name?.trim() || "협력부동산";

  const dealLabel =
    property.roomType === "건물" || property.roomType === "토지"
      ? "매매"
      : property.dealType;
  const amountText = formatDepositRent(
    dealLabel ?? "",
    property.deposit,
    property.monthlyRent
  );

  const showArriveChip = showArriveTime && Boolean(property.arriveTime);
  const visitTouchUi = showArriveTime && !matchPreview;
  const showPartnerContact =
    property.hasPartnerAgency && !matchPreview && !matchPartnerPreview;
  const agencyContact = resolveMatchAgencyContact(property);
  const showAgencyContact = matchPartnerPreview;
  const showPrivatePhoneSection =
    !matchPartnerPreview &&
    (Boolean(property.tenantPhone || property.landlordPhone) ||
      showPartnerContact);
  const showPhoneSection = showAgencyContact || showPrivatePhoneSection;
  const compactContacts = detail && !matchPreview && !matchPartnerPreview;
  const naviAddress = toNaviAddress(property.address);
  const placeLine = formatPropertyPlaceLine(property);
  const hasFloorPw = Boolean(property.floorPassword?.trim());
  const hasRoomPw = Boolean(
    (property.roomPassword || property.password)?.trim()
  );
  const showPasswords =
    !matchPartnerPreview &&
    showArriveTime &&
    property.roomType !== "토지" &&
    (hasFloorPw || hasRoomPw);
  const showMoveIn =
    property.roomType !== "토지" &&
    property.roomType !== "건물" &&
    (!omitEmpty || (Boolean(moveInLabel) && moveInLabel !== "-"));
  const showMaintenance = needsMaintenanceFee(
    dealLabel,
    property.roomType
  );

  const typeLabel = displayRoomType(property.roomType, property.buildingKind);
  const typeText = typeLabel && typeLabel !== "-" ? typeLabel : "유형";

  const memoText = matchPartnerPreview
    ? ""
    : showArriveTime
      ? property.notes?.trim() || ""
      : notesWithDoorPasswords(property);
  const hasNotes = Boolean(memoText);
  const showMemo = !matchPartnerPreview && (!omitEmpty || hasNotes);
  const summaryValueClass = "mt-1 text-[15px] font-extrabold leading-snug tracking-tight text-gray-900";
  const roomBathDetails = needsRoomBathCounts(property.roomType) ? (
    <div className="col-span-2 flex min-h-[40px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5">
      <p className="text-[11px] font-bold leading-none text-gray-400">방 · 화장실</p>
      <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
        방 {property.roomType === "투룸" ? 2 : property.roomCount ?? "-"}개{" · "}
        {property.bathroomCount ? `화장실 ${property.bathroomCount}개` : <MissingValue label="화장실" />}
      </p>
    </div>
  ) : null;

  if (variant === "page") {
    const can = (label: string, value: string | null, no = "불가", spoken = "가능"): DetailCondition => {
      const tone = value === null ? "neutral" as const : value === "유" ? "yes" as const : "no" as const;
      return { label, tone, suffix: tone === "no" ? no : undefined, spoken: tone === "yes" ? spoken : tone === "neutral" ? "입력 안 됨" : undefined };
    };
    const conditions: DetailCondition[] = [];
    if (needsLoanFlag(property.roomType) || (property.roomType === "상가" && loanValue !== null)) conditions.push(can("대출", loanValue ?? null));
    if (showResidentialExtras && needsJeonseInsurance(property.dealType, property.roomType, property.deposit)) conditions.push(can("보증보험", insuranceType ?? null));
    if (dealLabel !== "매매" && property.roomType !== "토지" && property.roomType !== "건물") {
      conditions.push({ ...can("주차", parkingValue ?? null), extra: formatParkingFeeText(property) ?? undefined });
    }
    if (property.roomType !== "토지") conditions.push(can("엘리베이터", elevatorValue ?? null, "없음", "있음"));
    if (showResidentialExtras) conditions.push(...(property.options ?? []).map((label): DetailCondition => ({ label, tone: "yes", spoken: "있음" })));

    const fields: DetailField[] = [];
    if (property.roomType === "토지") fields.push({
      label: ["대지면적", property.landCategory?.trim() ? "지목" : "", property.landUse?.trim() ? "용도지역" : ""].filter(Boolean).join(" · "),
      wide: true,
      value: [formatLandAreaLine(property.landArea), property.landCategory?.trim(), property.landUse?.trim()].filter(Boolean).join(" · ") || "-",
    });
    else if (property.roomType === "건물") fields.push({
      label: "총층",
      wide: true,
      value: [property.floorsBasement ? `지하 -${property.floorsBasement}` : "", property.floorsAbove ? `지상 ${property.floorsAbove}` : ""].filter(Boolean).join(" · ") || "-",
    });
    else if (showMaintenance) fields.push({
      label: "관리비",
      value: <>
        {formatMoney(property.maintenanceFee)}
        {!skipsResidentialExtras(property.roomType) && (property.maintenanceIncludes?.length ?? 0) > 0 ? (
          <span className="text-[12px] font-semibold text-[#5F6E84]"> ({property.maintenanceIncludes.join(", ")})</span>
        ) : null}
      </>,
    });
    if (property.roomType === "건물" && property.unitCounts) fields.push({ label: "상가수 및 주택수", wide: true, value: formatUnitCountsLine(property.unitCounts, property.buildingKind) || "-" });
    if (isUnitRoomType(property.roomType) && property.usableArea != null) fields.push({ label: "평형 (약)", value: formatLandAreaLine(property.usableArea).replace(/ (?=\S+$)/, "\u00a0") || "-" });
    if (needsRoomBathCounts(property.roomType)) fields.push({
      label: "방 · 화장실",
      value: <>방 {property.roomType === "투룸" ? 2 : property.roomCount ?? "-"}개{" · "}{property.bathroomCount ? `화장실 ${property.bathroomCount}개` : <MissingValue label="화장실" />}</>,
    });
    if (showMoveIn) fields.push({ label: "입주 가능", value: moveInLabel || "-" });
    const phones = [
      ...(property.tenantPhone ? [{ role: "임차인", phone: property.tenantPhone }] : []),
      ...(property.landlordPhone ? [{ role: "임대인", phone: property.landlordPhone }] : []),
    ];
    return (
      <div className="space-y-2.5" data-testid="property-detail-information">
        <DetailHeadCard dealType={dealLabel ?? ""} details={[typeText]} share={topLabels}>
          <DetailAddressBox address={property.address} shown={naviAddress} place={placeLine} />
          {showPartnerContact ? (
            <DetailPhoneBox role={partnerLabel} dong={property.partnerAgency?.dong?.trim()} phone={property.partnerAgency?.phone} />
          ) : phones.map((x) => <DetailPhoneBox key={x.role} {...x} half={phones.length === 2} />)}
        </DetailHeadCard>
        <DetailInfoCard amount={amountText.split(" · ")} fields={fields} conditions={conditions} note={memoText} />
      </div>
    );
  }

  const inner = (
    <>
        {showTitle ? (
          <div className="relative z-10 px-3 pt-3">
            {canReorder ? (
              <button
                type="button"
                onClick={() => setMoveOpen(true)}
                className="group flex min-h-[40px] min-w-0 items-center gap-1.5 text-left active:scale-[0.98] transition-transform"
              >
                <span className="truncate text-[22px] font-extrabold tracking-tight text-gray-900 underline decoration-gray-300 underline-offset-4 group-hover:decoration-[#3182F6]">
                  {index + 1}번 매물
                </span>
                <span className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-[#3182F6]">
                  순서 변경
                </span>
              </button>
            ) : (
              <p className="min-w-0 text-[22px] font-extrabold tracking-tight text-gray-900">
                {index + 1}번 매물
              </p>
            )}
          </div>
        ) : null}

        {canReorder ? (
          <SchedulePropertySwapModal
            open={moveOpen}
            onClose={() => setMoveOpen(false)}
            properties={allProperties ?? [property]}
            fromIndex={index}
            onSelect={(target) => onSwapWith?.(target)}
          />
        ) : null}

        <div
          className={[
            "space-y-2 px-3 pb-3",
            showTitle ? "pt-1.5" : "pt-3",
          ].join(" ")}
        >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {detail ? (
            <DetailDealBadge dealType={dealLabel ?? ""} details={[typeText]} />
          ) : (
            <>
              {dealLabel ? (
                <span
                  className={[
                    "text-[22px] font-extrabold leading-none tracking-tight",
                    dealTypeTextClass(dealLabel),
                  ].join(" ")}
                >
                  {dealLabel}
                </span>
              ) : null}
              <span className="inline-flex max-w-[8.5rem] shrink-0 truncate rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-[16px] font-bold leading-none text-gray-600">
                {typeText}
              </span>
            </>
          )}
        </div>
        {compactContacts ? (
          <div className="space-y-2.5 pt-0.5">
            {naviAddress ? (
              <div>
                <span className={detailContactHint}>아래 주소를 누르면 네비(지도) 앱으로 이동</span>
                <AddressLink
                  address={property.address}
                  showIcon={false}
                  showAddressInPicker
                  className={detailContactBox}
                >
                  <span className={detailContactLabel}>주소</span>
                  <span className="min-w-0 w-full px-7 text-center">
                    <span
                      data-testid="property-detail-address"
                      className="block truncate text-[clamp(13px,4.1vw,16px)] font-extrabold leading-tight tracking-tight"
                    >
                      {naviAddress}
                    </span>
                    {placeLine ? (
                      <span
                        data-testid="property-detail-place"
                        className="block text-[12px] font-bold leading-tight text-gray-600 [overflow-wrap:anywhere]"
                      >
                        {placeLine}
                      </span>
                    ) : null}
                  </span>
                </AddressLink>
              </div>
            ) : (
              <div className="relative flex min-h-[48px] flex-col items-center justify-center rounded-xl border border-gray-200 bg-white px-3 pb-1.5 pt-2.5 text-center">
                <span className={detailContactLabel}>주소</span>
                <p className="text-[13px] font-semibold text-gray-400">주소 없음</p>
                {placeLine ? (
                  <p className="text-[12px] font-bold text-gray-600 [overflow-wrap:anywhere]">
                    {placeLine}
                  </p>
                ) : null}
              </div>
            )}
            {showPartnerContact ? (
              <DetailPhoneRow
                role={partnerLabel}
                dong={property.partnerAgency?.dong?.trim()}
                phone={property.partnerAgency?.phone}
                outerHint
              />
            ) : showPrivatePhoneSection ? (
              <>
                {property.tenantPhone ? (
                  <DetailPhoneRow role="임차인" phone={property.tenantPhone} outerHint />
                ) : null}
                {property.landlordPhone ? (
                  <DetailPhoneRow role="임대인" phone={property.landlordPhone} outerHint />
                ) : null}
              </>
            ) : null}
          </div>
        ) : (
          <>
        {/* 원터치 네비 — 제목·안내 상단, 아이콘은 주소 옆 하단 */}
        <AddressLink
          address={property.address}
          showIcon={false}
          className="rounded-2xl bg-[#E8F3FF] px-3 py-3 ring-1 ring-inset ring-[#3182F6]/20"
        >
          <span className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="shrink-0 text-[14px] font-extrabold leading-none text-[#3182F6]">
              원터치 네비게이션
            </span>
            <span className={touchActionHintClass}>
              주소를 누르면 네비로 이동
            </span>
          </span>
          <span
            className={
              matchPreview || visitTouchUi
                ? "mt-2 block w-full"
                : "mt-2 flex w-full items-end gap-3"
            }
          >
            {!matchPreview && !visitTouchUi ? (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#3182F6] text-white shadow-sm">
                <NaviGlyph className="h-6 w-6" />
              </span>
            ) : null}
            <span
              className={
                matchPreview || visitTouchUi
                  ? "block w-full min-w-0 text-right"
                  : "min-w-0 flex-1 text-right"
              }
            >
              <span
                className={[
                  "text-[18px] font-extrabold leading-snug tracking-tight text-[#1B64DA] underline decoration-[#3182F6]/45 underline-offset-[3px]",
                  matchPreview
                    ? "block w-full break-words text-right"
                    : "inline-block",
                ].join(" ")}
              >
                {toNaviAddress(property.address) ||
                  property.address ||
                  "주소 없음"}
              </span>
              {formatPropertyPlaceLine(property) ? (
                <span
                  className={[
                    "mt-0.5 block text-[12px] font-bold leading-snug text-gray-700",
                    matchPreview ? "break-words" : "",
                  ].join(" ")}
                >
                  {formatPropertyPlaceLine(property)}
                </span>
              ) : null}
            </span>
          </span>
        </AddressLink>

        {/* 원터치 전화 — 제목 좌상단 · 안내 옆 · 상호/지역/번호 */}
        {showAgencyContact ? (
          <MatchAgencyContactBlock contact={agencyContact} />
        ) : showPhoneSection ? (
          <div className="rounded-2xl bg-[#E8F8F1] px-3 py-3 ring-1 ring-inset ring-[#03B26C]/20">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="shrink-0 text-[14px] font-extrabold leading-none text-[#03B26C]">
                원터치 전화
              </p>
              <span className={touchActionHintClass}>
                번호를 누르면 전화로 이동
              </span>
            </div>
            <div
              className={
                matchPreview || visitTouchUi
                  ? "mt-2 w-full"
                  : "mt-2 flex items-end gap-3"
              }
            >
              {!matchPreview && !visitTouchUi ? (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#03B26C] text-white shadow-sm">
                  <PhoneHandsetIcon className="h-5 w-5" />
                </span>
              ) : null}
              <div
                className={[
                  "min-w-0 flex-1",
                  property.hasPartnerAgency || !visitTouchUi
                    ? "divide-y divide-[#03B26C]/15"
                    : "flex flex-col items-end",
                ].join(" ")}
              >
                {showPartnerContact ? (
                  property.partnerAgency?.phone ? (
                    <PhoneLink
                      phone={property.partnerAgency.phone}
                      showIcon={false}
                      className={[
                        "!flex w-full gap-2 py-1.5 !text-[#03B26C] first:pt-0 last:pb-0",
                        matchPreview
                          ? "flex-wrap items-baseline"
                          : "items-center",
                      ].join(" ")}
                    >
                      <span
                        className={[
                          "min-w-0 flex-1 text-[13px] font-extrabold text-gray-900",
                          matchPreview ? "break-words" : "truncate",
                        ].join(" ")}
                      >
                        {partnerLabel}
                      </span>
                      {property.partnerAgency?.dong?.trim() ? (
                        <span className="shrink-0 rounded-md border border-gray-200 bg-white px-1 py-0.5 text-[10px] font-bold text-gray-500">
                          {property.partnerAgency.dong.trim()}
                        </span>
                      ) : null}
                      <span
                        className={[
                          "text-[19px] font-extrabold tabular-nums tracking-tight underline decoration-[#03B26C]/45 underline-offset-[3px]",
                          matchPreview
                            ? "min-w-0 break-all text-left"
                            : "shrink-0",
                        ].join(" ")}
                      >
                        {formatPhone(property.partnerAgency.phone)}
                      </span>
                    </PhoneLink>
                  ) : (
                    <div
                      className={[
                        "flex gap-2 py-1.5 first:pt-0 last:pb-0",
                        matchPreview ? "flex-wrap items-baseline" : "items-center",
                      ].join(" ")}
                    >
                      <p
                        className={[
                          "min-w-0 flex-1 text-[13px] font-extrabold text-gray-900",
                          matchPreview ? "break-words" : "truncate",
                        ].join(" ")}
                      >
                        {partnerLabel}
                      </p>
                      {property.partnerAgency?.dong?.trim() ? (
                        <span className="shrink-0 rounded-md border border-gray-200 bg-white px-1 py-0.5 text-[10px] font-bold text-gray-500">
                          {property.partnerAgency.dong.trim()}
                        </span>
                      ) : null}
                      <span className="shrink-0 text-[13px] font-medium text-gray-400">
                        전화번호 미입력
                      </span>
                    </div>
                  )
                ) : (
                  <>
                    {property.tenantPhone ? (
                      <PhoneLink
                        phone={property.tenantPhone}
                        showIcon={false}
                        className={[
                          visitTouchUi
                            ? "!inline-flex items-center gap-1.5 py-1.5 !text-[#03B26C]"
                            : "!flex w-full py-1.5 !text-[#03B26C] first:pt-0 last:pb-0",
                          matchPreview
                            ? "flex-wrap items-baseline gap-2"
                            : visitTouchUi
                              ? ""
                              : "items-baseline justify-between gap-3",
                        ].join(" ")}
                      >
                        <span
                          className={
                            visitTouchUi
                              ? phoneRoleBadgeClass
                              : "shrink-0 text-[14px] font-bold text-gray-600"
                          }
                        >
                          임차인
                        </span>
                        <span
                          className={[
                            "text-[20px] font-extrabold tabular-nums tracking-tight underline decoration-[#03B26C]/45 underline-offset-[3px]",
                            matchPreview ? "min-w-0 break-all text-left" : "",
                          ].join(" ")}
                        >
                          {formatPhone(property.tenantPhone)}
                        </span>
                      </PhoneLink>
                    ) : null}
                    {property.landlordPhone ? (
                      <PhoneLink
                        phone={property.landlordPhone}
                        showIcon={false}
                        className={[
                          visitTouchUi
                            ? [
                                "!inline-flex items-center gap-1.5 py-1.5 !text-[#03B26C]",
                                property.tenantPhone
                                  ? "border-t border-[#03B26C]/15"
                                  : "",
                              ].join(" ")
                            : "!flex w-full py-1.5 !text-[#03B26C] first:pt-0 last:pb-0",
                          matchPreview
                            ? "flex-wrap items-baseline gap-2"
                            : visitTouchUi
                              ? ""
                              : "items-baseline justify-between gap-3",
                        ].join(" ")}
                      >
                        <span
                          className={
                            visitTouchUi
                              ? phoneRoleBadgeClass
                              : "shrink-0 text-[14px] font-bold text-gray-600"
                          }
                        >
                          임대인
                        </span>
                        <span
                          className={[
                            "text-[20px] font-extrabold tabular-nums tracking-tight underline decoration-[#03B26C]/45 underline-offset-[3px]",
                            matchPreview ? "min-w-0 break-all text-left" : "",
                          ].join(" ")}
                        >
                          {formatPhone(property.landlordPhone)}
                        </span>
                      </PhoneLink>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}
          </>
        )}

        {/* 금액 · 관리비 · 입주 */}
        <div className="grid grid-cols-2 gap-1.5">
          {detail ? (
            <DetailAmount value={amountText} />
          ) : (
            <div
              className={[
                "flex min-h-[46px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5",
                property.roomType === "토지" ||
                property.roomType === "건물" ||
                showMaintenance
                  ? ""
                  : "col-span-2",
              ].join(" ")}
            >
              <p className="text-[11px] font-bold leading-none text-gray-400">
                금액
              </p>
              <p className={summaryValueClass}>{amountText}</p>
            </div>
          )}
          {property.roomType === "토지" ? (
            <div className="flex min-h-[46px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5">
              <p className="text-[11px] font-bold leading-none text-gray-400">
                대지면적
                {property.landCategory?.trim() ? " · 지목" : ""}
                {property.landUse?.trim() ? " · 용도지역" : ""}
              </p>
              <p className="mt-1 text-[15px] font-extrabold leading-snug tracking-tight text-gray-900">
                {[
                  formatLandAreaLine(property.landArea) || null,
                  property.landCategory?.trim() || null,
                  property.landUse?.trim() || null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "-"}
              </p>
            </div>
          ) : property.roomType === "건물" ? (
            <div className="flex min-h-[46px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5">
              <p className="text-[11px] font-bold leading-none text-gray-400">
                총층
              </p>
              <p className="mt-1 text-[15px] font-extrabold leading-snug tracking-tight text-gray-900">
                {[
                  property.floorsBasement
                    ? `지하 -${property.floorsBasement}`
                    : null,
                  property.floorsAbove ? `지상 ${property.floorsAbove}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "-"}
              </p>
            </div>
          ) : showMaintenance ? (
            <div className={detail ? detailAmountBoxClass : "flex min-h-[46px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5"}>
              <p className="text-[11px] font-bold leading-none text-gray-400">
                관리비
              </p>
              <p className={summaryValueClass}>
                {formatMoney(property.maintenanceFee)}
                {!skipsResidentialExtras(property.roomType) &&
                (property.maintenanceIncludes?.length ?? 0) > 0 ? (
                  <span className="ml-1 text-[12px] font-semibold text-gray-500">
                    ({property.maintenanceIncludes.join(", ")})
                  </span>
                ) : null}
              </p>
            </div>
          ) : null}
          {property.roomType === "건물" && property.unitCounts ? (
            <div className="col-span-2 flex min-h-[40px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5">
              <p className="text-[11px] font-bold leading-none text-gray-400">
                상가수 및 주택수
              </p>
              <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                {formatUnitCountsLine(
                  property.unitCounts,
                  property.buildingKind
                ) || "-"}
              </p>
            </div>
          ) : null}
          {!detail ? roomBathDetails : null}
          {isUnitRoomType(property.roomType) &&
          property.usableArea != null ? (
            <div className="col-span-2 flex min-h-[40px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5">
              <p className="text-[11px] font-bold leading-none text-gray-400">
                평형 (약)
              </p>
              <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                {formatLandAreaLine(property.usableArea) || "-"}
              </p>
            </div>
          ) : null}
          {detail ? roomBathDetails : null}
          {showMoveIn ? (
            <div className="col-span-2 flex min-h-[40px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5">
              <p className="text-[11px] font-bold leading-none text-gray-400">
                입주 가능
              </p>
              <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                {moveInLabel || "-"}
              </p>
            </div>
          ) : null}
        </div>

        {showPasswords ? (
          <div className="divide-y divide-gray-100 rounded-2xl bg-[#F9FAFB] px-3.5">
          {hasFloorPw ? (
          <div className="flex items-center justify-between gap-2 py-3">
            <span className="text-[14px] font-bold text-gray-500">
              현관 비밀번호
            </span>
            <PasswordReveal password={property.floorPassword} />
          </div>
          ) : null}
          {hasRoomPw ? (
          <div className="flex items-center justify-between gap-2 py-3">
            <span className="text-[14px] font-bold text-gray-500">
              호실 비밀번호
            </span>
            <PasswordReveal
              password={property.roomPassword || property.password}
            />
          </div>
          ) : null}
        </div>
        ) : null}

        {/* 조건 칩: 대출 → 보증보험 → 주차 → 엘리베이터 */}
        <div className={detail ? "flex flex-wrap gap-1" : "flex flex-wrap gap-1.5"}>
          {(needsLoanFlag(property.roomType) ||
            (property.roomType === "상가" && loanValue !== null)) &&
          (!omitEmpty || loanValue !== null) ? (
          <StatusChip
            detail={detailConditionTone(loanValue ? loanOn : undefined)}
            label="대출"
            value={loanOn ? "가능" : "불가"}
            active={loanOn}
          />
          ) : null}
          {showResidentialExtras &&
          needsJeonseInsurance(property.dealType, property.roomType, property.deposit) &&
          (!omitEmpty ||
            property.insuranceType === "유" ||
            property.insuranceType === "무") ? (
          <StatusChip
            detail={detailConditionTone(insuranceType ? insuranceOn : undefined)}
            label="보증보험"
            value={
              insuranceOn
                ? property.insuranceType &&
                  property.insuranceType !== "유"
                  ? property.insuranceType
                  : "가능"
                : "불가"
            }
            active={insuranceOn}
          />
          ) : null}
          {dealLabel !== "매매" &&
          property.roomType !== "토지" &&
          property.roomType !== "건물" &&
          (!omitEmpty || parkingValue !== null) ? (
          <StatusChip
            detail={detailConditionTone(parkingValue ? parkingValue === "유" : undefined)}
            label="주차"
            detailExtra={formatParkingFeeText(property) ?? undefined}
            value={parkingValue === "유" ? "가능" : "불가"}
            active={parkingValue === "유"}
          />
          ) : null}
          {property.roomType !== "토지" &&
          (!omitEmpty || elevatorValue !== null) ? (
          <StatusChip
            detail={detailConditionTone(elevatorValue ? elevatorValue === "유" : undefined)}
            label="엘리베이터"
            value={propertyElevatorLabel(elevatorValue ? elevatorValue === "유" : undefined)}
            active={elevatorValue === "유"}
          />
          ) : null}
          {showResidentialExtras &&
            (property.options ?? []).map((opt) => (
            <span key={opt} className={`${chipBase} ${conditionToneClass.yes}`}>
              {opt}
            </span>
          ))}
        </div>

        {showMemo ? (
        <div className="rounded-2xl bg-[#F9FAFB] px-3.5 py-3">
          <p className="text-[12px] font-bold text-gray-400">추가내용</p>
          <p className="mt-1 whitespace-pre-wrap text-[14px] font-medium leading-relaxed text-gray-800">
            {memoText || "-"}
          </p>
        </div>
        ) : null}
        </div>
    </>
  );

  if (embedded) {
    return <div className="space-y-2">{inner}</div>;
  }

  return (
    <div className="space-y-2">
      {!detail && topLabels ? (
        <div className="ml-auto flex w-fit max-w-full flex-col items-start px-3">{topLabels}</div>
      ) : null}
      {showArriveChip ? (
        <div className="inline-flex items-center gap-2 rounded-xl bg-[#3182F6] px-3 py-2 text-white">
          <span className="shrink-0 text-[12px] font-bold text-white/75">
            방문 약속
          </span>
          <span className="text-[16px] font-extrabold tabular-nums tracking-tight">
            {formatDisplayTime(property.arriveTime!)}
          </span>
        </div>
      ) : null}
      {/* 상세는 고객 상세처럼 협업공유 라벨을 카드 윗선 오른쪽에 걸친다 */}
      <div className={detail && topLabels ? "relative pt-3" : undefined}>
      {detail && topLabels ? (
        <div className="absolute inset-x-3 top-[1px] z-[2] flex items-center justify-end gap-1.5">
          {topLabels}
        </div>
      ) : null}
      <Card className="space-y-0 !overflow-hidden !p-0">
        <div className="flex">
          {/* 상세는 고객 상세처럼 거래색을 배지에만 쓴다 */}
          {detail ? null : (
            <div
              className={["w-1.5 shrink-0", dealTypeBarClass(dealLabel)].join(" ")}
              aria-hidden
            />
          )}
          <div className="min-w-0 flex-1">{inner}</div>
        </div>
      </Card>
      </div>
    </div>
  );
}
