"use client";

import { customerParkingMatters } from "@/lib/customerParking";
import type { ReactNode } from "react";
import { DetailAmount } from "@/components/DetailAmount";
import type { Customer } from "@/lib/types";
import {
  displayRoomType,
  needsRoomBathCounts,
  normalizeRoomType,
} from "@/lib/constants";
import {
  getCustomerBudgetLabel,
  getCustomerLoanLabel,
  getCustomerMoveInLabel,
  getCustomerParkingLabel,
  customerNeedLabel,
  customerNeedValue,
  needsJeonseInsurance,
  needsLoanFlag,
  insuranceDepositOf,
  formatPhone,
} from "@/lib/format";
import { Card } from "@/components/ui/Card";
import {
  DetailDealBadge,
  detailLabelBadgeClass,
} from "@/components/DetailDealBadge";
import { detailBudgetGroups } from "@/lib/customerDetailFormat";
import { PhoneLink } from "@/components/PhoneLink";
import { DetailPhoneRow } from "@/components/DetailPhoneRow";
import { dealTypeBarClass, dealTypeTextClass } from "@/components/ListEdgeChips";
import { CustomerPreferredLocationBlock } from "@/components/CustomerPreferredLocationBlock";
import { preferredLocationRows } from "@/lib/preferredLocation";
import { MatchAgencyContactBlock } from "@/components/MatchAgencyContactBlock";
import { resolveMatchAgencyContact } from "@/lib/matchAgencyContact";
import { conditionToneClass } from "@/components/ListConditionBadges";
import { MissingValue } from "@/components/MissingValue";
import { DetailHeadCard, DetailInfoCard, DetailNameBox, DetailPhoneBox, type DetailCondition, type DetailField } from "@/components/DetailPageSheet";

const chipBase =
  "inline-flex items-center rounded-full px-3.5 py-2 text-[14px] font-bold leading-none tracking-tight";
function customerDetailTone(value: string | null | undefined): keyof typeof conditionToneClass {
  // 고객 조건: 필요=초록, 무관=연파랑, 누락=회색(빨강은 매물 불가 전용)
  return value === "유" ? "yes" : value === "무" ? "any" : "neutral";
}

/** 원터치 전화 안내 — PropertyBrief와 동일 */
const touchActionHintClass =
  "ml-auto min-w-0 max-w-full rounded px-0.5 py-px text-right text-[12px] font-semibold leading-snug text-amber-600";

/** 고객 역할 뱃지 — 매물 협력부동산 동(성내동) 뱃지와 동일 */
const customerRoleLabelClass =
  "shrink-0 rounded-md border border-gray-200 bg-white px-1 py-0.5 text-[10px] font-bold text-gray-500";

const phoneNumberClass =
  "shrink-0 font-extrabold tabular-nums text-[#03B26C] underline decoration-[#03B26C]/45 underline-offset-[3px]";

/** 원터치 전화 행 — 이름 4자 초과 시 말줄임 (뱃지·번호와 겹침 방지) */
function formatCustomerTouchName(name: string, maxLen = 4): string {
  const trimmed = name.trim();
  if (!trimmed) return "이름 미입력";
  const chars = [...trimmed];
  if (chars.length <= maxLen) return trimmed;
  return `${chars.slice(0, maxLen).join("")}...`;
}

/** 고객 상세·매칭·네비 상세 공통 원터치 전화 블록 */
export function CustomerTouchPhoneBlock({
  customer,
  nameAddon,
}: {
  customer: Customer;
  nameAddon?: ReactNode;
}) {
  const name = customer.name.trim() || "이름 미입력";
  const displayName = formatCustomerTouchName(name);
  const phoneTextClass = `${phoneNumberClass} text-[17px] leading-none tracking-[-0.06em]`;

  const nameEl = (
    <span
      title={name !== displayName ? name : undefined}
      className="min-w-0 flex-1 shrink text-[18px] font-extrabold leading-none tracking-tight text-gray-900"
    >
      {displayName}
      {nameAddon}
    </span>
  );

  const roleEl = <span className={customerRoleLabelClass}>고객</span>;

  const phoneEl = customer.phone?.trim() ? (
    <span className={phoneTextClass}>{formatPhone(customer.phone)}</span>
  ) : (
    <span className="shrink-0 text-[13px] font-semibold text-gray-400">
      전화번호 미입력
    </span>
  );

  const contactRowClass =
    "flex w-full min-w-0 items-center justify-between gap-2";

  const rightGroup = (
    <span className="flex shrink-0 items-center gap-1">
      {roleEl}
      {phoneEl}
    </span>
  );

  return (
    <div className="rounded-2xl bg-[#E8F8F1] px-3 py-3 ring-1 ring-inset ring-[#03B26C]/20">
      <div className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <p className="shrink-0 text-[14px] font-extrabold leading-none text-[#03B26C]">
          원터치 전화
        </p>
        <span className={touchActionHintClass}>
          번호를 누르면 전화로 이동
        </span>
      </div>
      <div className="mt-2 w-full min-w-0">
        {customer.phone?.trim() ? (
          <PhoneLink
            phone={customer.phone}
            showIcon={false}
            className={`${contactRowClass} !text-[#03B26C]`}
          >
            {nameEl}
            {rightGroup}
          </PhoneLink>
        ) : (
          <div className={contactRowClass}>
            {nameEl}
            {rightGroup}
          </div>
        )}
      </div>
    </div>
  );
}

/** 상세·미리보기 공통 — 필요(초록, 항목명만)·무관(연파랑, 문구 덧붙임)·미입력(회색+입력 필요). */
function StatusChip({
  label,
  value,
  detailTone,
}: {
  label: string;
  value: string;
  detailTone: keyof typeof conditionToneClass;
}) {
  return (
    <span className={`${chipBase} ${conditionToneClass[detailTone]}`}>
      {label}{" "}
      {detailTone === "neutral" ? (
        // 기존 누락 자료: 무관과 혼동되지 않게 입력 필요를 명시
        <span className="text-[12px] font-semibold text-amber-600">입력 필요</span>
      ) : detailTone === "any" ? (
        <span>{value}</span>
      ) : (
        <span className="sr-only">{value}</span>
      )}
    </span>
  );
}

/** 매물 PropertyBrief와 같은 톤의 고객 상세 카드 */
export function CustomerBrief({
  customer,
  /** 원터치 전화 박스·안내 (고객 상세·조건 매칭) */
  showPhoneHint = false,
  /** 사이트내 공유 매칭 — 고객명·번호 대신 등록 부동산 연락처 */
  matchPartnerPreview = false,
  variant = "default",
  topLabels,
}: {
  customer: Customer;
  showPhoneHint?: boolean;
  matchPartnerPreview?: boolean;
  /** page=고객 상세 화면 · detail=매칭 미리보기 팝업 · 기본=그 밖의 기존 화면 */
  variant?: "default" | "detail" | "page";
  /** page·detail 전용 — 공유 표시. 없으면 표시하지 않음 */
  topLabels?: ReactNode;
}) {
  const roomNorm = normalizeRoomType(customer.roomType) ?? customer.roomType;
  const showRoomBath = needsRoomBathCounts(roomNorm);
  const preferredRows = preferredLocationRows(customer, {
    collapseFullGu: variant !== "default" && !matchPartnerPreview,
  });
  const showLoanInsurancePet = !(
    customer.roomType === "상가" ||
    customer.roomType === "사무실" ||
    customer.roomType === "토지" ||
    customer.roomType === "건물"
  );
  // 11-c: 토지·건물·매매 고객은 주차 행을 숨긴다
  const showParking = customerParkingMatters(customer);
  const showElevator = customer.roomType !== "토지";
  const parkingLabel = getCustomerParkingLabel(customer);
  const loanLabel = getCustomerLoanLabel(customer);
  const insurance = customerNeedValue(customer.insuranceNeeded);
  const elevator = customerNeedValue(customer.elevatorNeeded);
  const insuranceLabel = customerNeedLabel(insurance);
  const elevatorLabel = customerNeedLabel(elevator);
  const dealLabel = customer.dealType?.trim() || "";
  const typeLabel = displayRoomType(customer.roomType, customer.buildingKind);
  const typeText = typeLabel && typeLabel !== "-" ? typeLabel : "유형";

  if (variant === "page" && !matchPartnerPreview) {
    const need = (label: string, value: string | null | undefined): DetailCondition => {
      const tone = customerDetailTone(value);
      return { label, tone, suffix: tone === "any" ? "무관" : undefined, spoken: tone === "yes" ? "필요" : tone === "neutral" ? "입력 안 됨" : undefined };
    };
    const conditions: DetailCondition[] = [
      ...(needsLoanFlag(customer.roomType) ? [need("대출", loanLabel)] : []),
      ...(showLoanInsurancePet && needsJeonseInsurance(customer.dealType, customer.roomType, insuranceDepositOf(customer.deposit, customer.depositTo))
        ? [need("보증보험", insurance)] : []),
      ...(showParking ? [need("주차", parkingLabel)] : []),
      ...(showElevator ? [need("엘리베이터", elevator)] : []),
      ...(Array.isArray(customer.preferredOptions) ? customer.preferredOptions : []).map((label): DetailCondition => ({ label, tone: "yes", spoken: "희망 옵션" })),
    ];
    const fields: DetailField[] = [];
    if (preferredRows.length > 0) fields.push({
      label: "선호지역", wide: true, testId: "customer-brief-preferred",
      value: preferredRows.map((row) => <p key={row.gu}>{row.gu}{row.dongsLabel ? ` · ${row.dongsLabel}` : ""}</p>),
    });
    if (customer.roomType === "토지" && customer.landCategory?.trim()) fields.push({ label: "지목", value: customer.landCategory.trim(), testId: "customer-brief-land-category" });
    if (showRoomBath) fields.push({
      label: "방 · 화장실",
      value: <>방 {roomNorm === "투룸" ? 2 : customer.roomCount ?? "-"}개{" · "}{customer.bathroomCount ? `화장실 ${customer.bathroomCount}개` : <MissingValue label="화장실" />}</>,
    });
    if (customer.roomType !== "토지") fields.push({ label: "입주희망", value: getCustomerMoveInLabel(customer) || "-", testId: "customer-brief-movein" });
    return (
      <div className="space-y-2.5" data-testid="customer-detail-information">
        <DetailHeadCard
          dealType={dealLabel}
          details={[typeText, typeof customer.usableArea === "number" && customer.usableArea > 0 ? `${customer.usableArea}평` : ""]}
          share={topLabels}
        >
          <DetailNameBox name={customer.name.trim() || "이름 미입력"} />
          <DetailPhoneBox role="고객 전화" phone={customer.phone?.trim()} />
        </DetailHeadCard>
        <DetailInfoCard
          amount={detailBudgetGroups(customer)
            .map((g) => {
              const label = typeof customer.deposit === "number" && g.label === "월세" ? "월" : g.label;
              return label ? `${label} ${g.value}` : g.value;
            })}
          amountTestIds={{ box: "customer-brief-amount", value: "customer-brief-amount-value" }}
          fields={fields}
          fieldsTestId="customer-brief-meta"
          conditions={conditions}
          note={customer.notes?.trim() ?? ""}
        />
      </div>
    );
  }

  if (variant === "detail" && !matchPartnerPreview) {
    const rowClass =
      "flex items-baseline justify-between gap-2 rounded-xl bg-[#F8FAFC] px-3 py-1.5";
    const labelClass = "shrink-0 text-[12px] font-bold text-gray-400";
    const valueClass =
      "ml-auto min-w-0 text-right text-[14px] font-extrabold leading-snug tracking-tight text-gray-900";
    return (
      <div className={topLabels ? "pt-3" : undefined}>
        <Card
          data-testid="customer-detail-information"
          className="relative space-y-2 !px-3 !pb-3 !pt-4"
        >
          {topLabels ? (
            <div className="absolute inset-x-3 top-[-11px] z-[2] flex items-center justify-between gap-2">
              {topLabels}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <DetailDealBadge
              dealType={dealLabel}
              details={[
                typeText,
                typeof customer.usableArea === "number" && customer.usableArea > 0
                  ? `${customer.usableArea}평`
                  : "",
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span className={detailLabelBadgeClass}>고객명</span>
            <p
              data-testid="customer-detail-name"
              className="min-w-0 break-words text-[20px] font-extrabold leading-snug tracking-tight text-gray-900"
            >
              {customer.name.trim() || "이름 미입력"}
            </p>
          </div>
          {/* 번호가 있으면 안내 줄이 이름표 높이를 확보하므로 이름에 붙인다 */}
          <div className={customer.phone?.trim() ? "!mt-1" : "pt-1"}>
            <DetailPhoneRow role="고객 전화" phone={customer.phone?.trim()} outerHint />
          </div>

          <div className="space-y-1.5" data-testid="customer-brief-meta">
            <div className="grid grid-cols-2 gap-1.5">
              <DetailAmount
                testId="customer-brief-amount"
                valueTestId="customer-brief-amount-value"
                value={detailBudgetGroups(customer)
                  .map((g) => {
                    const label = typeof customer.deposit === "number" && g.label === "월세" ? "월" : g.label;
                    return label ? `${label} ${g.value}` : g.value;
                  })
                  .join(" · ")}
              />
            </div>
            {preferredRows.length > 0 ? (
              <div
                className="space-y-1 rounded-xl bg-[#F8FAFC] px-3 py-1.5"
                data-testid="customer-brief-preferred"
              >
                <p className={labelClass}>선호지역</p>
                <div className="min-w-0 space-y-0.5">
                  {preferredRows.map((row) => (
                    <p
                      key={row.gu}
                      className="break-keep text-[14px] font-extrabold leading-snug tracking-tight text-gray-900 [overflow-wrap:anywhere]"
                    >
                      <span>{row.gu}</span>
                      {row.dongsLabel ? <span>{`  ·  ${row.dongsLabel}`}</span> : null}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
            {customer.roomType === "토지" && customer.landCategory?.trim() ? (
              <div className={rowClass} data-testid="customer-brief-land-category">
                <p className={labelClass}>지목</p>
                <p className={valueClass}>{customer.landCategory.trim()}</p>
              </div>
            ) : null}
            {showRoomBath ? (
              <div className="space-y-1 rounded-xl bg-[#F8FAFC] px-3 py-1.5">
                <p className={labelClass}>방 · 화장실</p>
                <p className="text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                  방 {roomNorm === "투룸" ? 2 : customer.roomCount ?? "-"}개{" · "}
                  {customer.bathroomCount ? `화장실 ${customer.bathroomCount}개` : <MissingValue label="화장실" />}
                </p>
              </div>
            ) : null}
            {customer.roomType !== "토지" ? (
              <div
                className="space-y-1 rounded-xl bg-[#F8FAFC] px-3 py-1.5"
                data-testid="customer-brief-movein"
              >
                <p className={labelClass}>입주희망</p>
                <p className="max-w-full break-words text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                  {getCustomerMoveInLabel(customer) || "-"}
                </p>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1">
            {needsLoanFlag(customer.roomType) ? (
              <StatusChip
                detailTone={customerDetailTone(loanLabel)}
                label="대출"
                value={customerNeedLabel(loanLabel)}
              />
            ) : null}
            {showLoanInsurancePet &&
            needsJeonseInsurance(
              customer.dealType,
              customer.roomType,
              insuranceDepositOf(customer.deposit, customer.depositTo)
            ) ? (
              <StatusChip
                detailTone={customerDetailTone(insurance)}
                label="보증보험"
                value={insuranceLabel}
              />
            ) : null}
            {showParking ? (
              <StatusChip
                detailTone={customerDetailTone(parkingLabel)}
                label="주차"
                value={customerNeedLabel(parkingLabel)}
              />
            ) : null}
            {showElevator ? (
              <StatusChip
                detailTone={customerDetailTone(elevator)}
                label="엘리베이터"
                value={elevatorLabel}
              />
            ) : null}
          </div>

          {Array.isArray(customer.preferredOptions) && customer.preferredOptions.length > 0 ? (
            <div className="rounded-xl bg-[#F8FAFC] px-3 py-1.5">
              <p className="text-[12px] font-bold text-gray-400">희망 옵션</p>
              <p className="mt-0.5 break-words text-[14px] font-medium text-gray-800">
                {customer.preferredOptions.join(" · ")}
              </p>
            </div>
          ) : null}
          <div className="rounded-xl bg-[#F8FAFC] px-3 py-1.5">
            <p className="text-[12px] font-bold text-gray-400">추가내용</p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-[14px] font-medium leading-relaxed text-gray-800">
              {customer.notes?.trim() || "-"}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <Card className="space-y-0 !overflow-hidden !p-0">
      <div className="flex">
        <div
          className={["w-1.5 shrink-0", dealTypeBarClass(customer.dealType)].join(
            " "
          )}
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-3 px-4 pb-4 pt-3">
          <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
            {dealLabel ? (
              <span
                className={[
                  "text-[22px] font-extrabold leading-none tracking-tight",
                  dealTypeTextClass(customer.dealType),
                ].join(" ")}
              >
                {dealLabel}
              </span>
            ) : null}
            <span className="inline-flex max-w-[8.5rem] shrink-0 truncate rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-[16px] font-bold leading-none text-gray-600">
              {typeText}
            </span>
          </div>
          {showPhoneHint ? (
            matchPartnerPreview ? (
              <MatchAgencyContactBlock
                contact={resolveMatchAgencyContact(customer)}
              />
            ) : (
              <CustomerTouchPhoneBlock customer={customer} />
            )
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 flex-1 truncate text-[20px] font-extrabold leading-snug tracking-tight text-gray-900">
                {customer.name.trim() || "이름 미입력"}
              </p>
              {customer.phone?.trim() ? (
                <PhoneLink
                  phone={customer.phone}
                  className="!shrink-0 !text-[16px] !font-extrabold !text-[#03B26C]"
                />
              ) : (
                <span className="shrink-0 text-[13px] font-semibold text-gray-400">
                  전화번호 미입력
                </span>
              )}
            </div>
          )}

          {/* 금액 → 선호지역 → 지목 → 방 → 입주희망 */}
          <div
            className="grid grid-cols-2 gap-2"
            data-testid="customer-brief-meta"
          >
            <div
              className="col-span-2 flex min-h-[52px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-3 py-2"
              data-testid="customer-brief-amount"
            >
              <p className="text-[11px] font-bold leading-none text-gray-400">
                금액
              </p>
              <p className="mt-1 text-[15px] font-extrabold leading-snug tracking-tight text-gray-900">
                {getCustomerBudgetLabel(customer)}
              </p>
            </div>
            {preferredRows.length > 0 ? (
              <div
                className="col-span-2 flex min-h-[44px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-3 py-2"
                data-testid="customer-brief-preferred"
              >
                <CustomerPreferredLocationBlock customer={customer} />
              </div>
            ) : null}
            {customer.roomType === "토지" && customer.landCategory?.trim() ? (
              <div
                className="col-span-2 flex min-h-[44px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-3 py-2"
                data-testid="customer-brief-land-category"
              >
                <p className="text-[11px] font-bold leading-none text-gray-400">
                  지목
                </p>
                <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                  {customer.landCategory.trim()}
                </p>
              </div>
            ) : null}
            {showRoomBath ? (
              <div className="col-span-2 flex min-h-[44px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-3 py-2">
                <p className="text-[11px] font-bold leading-none text-gray-400">
                  방 · 화장실
                </p>
                <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                  방 {roomNorm === "투룸" ? 2 : customer.roomCount ?? "-"}개
                  {" · "}
                  {customer.bathroomCount ? `화장실 ${customer.bathroomCount}개` : <MissingValue label="화장실" />}
                </p>
              </div>
            ) : null}
            {customer.roomType !== "토지" ? (
            <div
              className="col-span-2 flex min-h-[44px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-3 py-2"
              data-testid="customer-brief-movein"
            >
              <p className="text-[11px] font-bold leading-none text-gray-400">
                입주희망
              </p>
              <p className="mt-1 text-[14px] font-extrabold leading-snug tracking-tight text-gray-900">
                {getCustomerMoveInLabel(customer) || "-"}
              </p>
            </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {needsLoanFlag(customer.roomType) ? (
              <StatusChip
                detailTone={customerDetailTone(loanLabel)}
                label="대출"
                value={customerNeedLabel(loanLabel)}
              />
            ) : null}
            {showLoanInsurancePet &&
            needsJeonseInsurance(customer.dealType, customer.roomType, insuranceDepositOf(customer.deposit, customer.depositTo)) ? (
              <StatusChip
                detailTone={customerDetailTone(insurance)}
                label="보증보험"
                value={insuranceLabel}
              />
            ) : null}
            {showParking ? (
              <StatusChip
                detailTone={customerDetailTone(parkingLabel)}
                label="주차"
                value={customerNeedLabel(parkingLabel)}
              />
            ) : null}
            {showElevator ? (
              <StatusChip
                detailTone={customerDetailTone(elevator)}
                label="엘리베이터"
                value={elevatorLabel}
              />
            ) : null}
          </div>

          {!matchPartnerPreview ? (
            <div className="rounded-2xl bg-[#F9FAFB] px-3.5 py-3">
              <p className="text-[12px] font-bold text-gray-400">추가내용</p>
              <p className="mt-1 whitespace-pre-wrap text-[14px] font-medium leading-relaxed text-gray-800">
                {customer.notes?.trim() || "-"}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
