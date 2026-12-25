"use client";

import { memo, useEffect, useRef } from "react";
import { customerAsksParking } from "@/lib/customerParking";
import type { DealType, RoomType } from "@/lib/types";
import {
  BUILDING_KINDS,
  bathroomCountOptionsForType,
  isRoomCountFixed,
  isUnitRoomType,
  needsRoomBathCounts,
  normalizeBuildingKind,
  roomCountOptionsForType,
  roomTypesForDeal,
} from "@/lib/constants";
import { customerMemoPlaceholder } from "@/lib/memoPlaceholders";
import type { CustomerFieldKey } from "@/lib/customerValidation";
import {
  CUSTOMER_NEED_TOGGLE,
  needFromYesNo,
  needsJeonseInsurance,
  insuranceDepositOf,
  yesNoFromNeed,
} from "@/lib/format";
import {
  customerCanSelectOptions,
  isCustomerLandOrBuilding,
  type CustomerFormDraft,
  type YesNoBlank,
} from "@/lib/customerFormDraft";
import { Input, TextArea } from "@/components/ui/Input";
import { ManAmountInput } from "@/components/ManAmountInput";
import { SiteShareFormField } from "@/components/SiteShareUi";
import { TeamShareFormField } from "@/components/TeamShareFormField";
import { DealTypeToggle } from "@/components/DealTypeToggle";
import { FixedRoomCount, RoomBathCountFields, RoomBathCountGrids } from "@/components/RoomBathCountFields";
import { CircleCheck } from "@/components/ui/CircleCheck";
import { ModalChoice } from "@/components/ModalChoice";
import { OptionToggle } from "@/components/OptionToggle";
import { DatePicker } from "@/components/DatePicker";
import { DateRangePicker } from "@/components/DateRangePicker";
import { PhoneInput } from "@/components/PhoneInput";
import { LandCategoryPicker } from "@/components/LandCategoryPicker";
import { InlineChoice } from "@/components/InlineChoice";
import { visibleConditions } from "@/lib/registrationFlow";
import { customerConditions } from "@/lib/registrationReview";
import { LandAreaDualFields } from "@/components/LandAreaDualFields";
import { PreferredLocationPicker } from "@/components/PreferredLocationPicker";
import { CustomerOptionsField } from "@/components/CustomerOptionsField";
import { requiredStarClass, invalidHintClass, invalidLabelClass, controlStatusClass } from "@/lib/uiInvalid";

type FieldRef = (key: CustomerFieldKey) => (node: HTMLDivElement | null) => void;

/** 신규 등록 유형 카드의 질문 단위. roomType이 부모이고 나머지는 같은 카드의 하위 질문이다. */
export type CustomerTypeQuestion = "roomType" | "roomCount" | "bathroomCount" | "usableArea";

export const CustomerFormIdentityFields = memo(function CustomerFormIdentityFields({
  name,
  phone,
  phoneNonce,
  nameInvalid,
  phoneInvalid,
  duplicateHint,
  setFieldRef,
  onNameChange,
  onPhoneChange,
  part,
}: {
  /** 지정하면 해당 입력만 렌더링 (등록 슬라이드용) */
  part?: "name" | "phone";
  name: string;
  phone: string;
  phoneNonce: number;
  nameInvalid: boolean;
  phoneInvalid: boolean;
  duplicateHint: boolean;
  setFieldRef: FieldRef;
  onNameChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
}) {
  return (
    <>
      {!part || part === "name" ? (
      <div ref={setFieldRef("name")}>
        <Input
          label="고객명 또는 명칭"
          invalid={nameInvalid}
          filledVariant="identity"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="예) 홍길동"
        />
      </div>
      ) : null}
      {!part || part === "phone" ? (
      <div ref={setFieldRef("phone")} className="space-y-1.5">
        <PhoneInput
          key={phoneNonce}
          label="고객 전화번호"
          required
          invalid={phoneInvalid}
          value={phone}
          onChange={onPhoneChange}
          placeholder="예) 010-1234-5678"
          labelRight={duplicateHint ? "동일 고객이 존재합니다" : undefined}
          hint=""
        />
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold leading-snug text-amber-800">
          전화번호는 정확하지 않으면 원터치 전화 기능이 정상지원 되지
          않습니다.
        </p>
      </div>
      ) : null}
    </>
  );
});

/** 신규 슬라이드: 유형 선택지를 카드에 바로 펼치고 후속 입력을 순서대로 보여준다. */
function CustomerTypeInline({
  draft,
  effectiveDealType,
  isInvalid,
  onRoomType,
  onPatch,
  typeQuestion,
}: {
  draft: Pick<
    CustomerFormDraft,
    | "roomType"
    | "buildingKind"
    | "roomCount"
    | "bathroomCount"
    | "landCategory"
    | "usableArea"
  >;
  effectiveDealType: DealType | "";
  isInvalid: (key: CustomerFieldKey) => boolean;
  onRoomType: (next: RoomType) => void;
  onPatch: (patch: Partial<CustomerFormDraft>) => void;
  /** 신규 등록의 질문 단위 입력: 지정한 하위 질문 하나만 렌더링한다. */
  typeQuestion?: CustomerTypeQuestion;
}) {
  const { roomType } = draft;
  if (typeQuestion === "roomCount" || typeQuestion === "bathroomCount") {
    const isRoom = typeQuestion === "roomCount";
    const value = isRoom ? draft.roomCount : draft.bathroomCount;
    const fixed = !isRoom && isRoomCountFixed(roomType);
    return (
      <div className={fixed ? "grid grid-cols-2 items-start gap-2 [&>[data-expanded-choices]]:col-span-full" : undefined}>
        {fixed ? <FixedRoomCount count={2} /> : null}
        <InlineChoice
          label={isRoom ? "방 수" : "화장실 수"}
          value={value ? `${value}개` : undefined}
          options={(isRoom ? roomCountOptionsForType : bathroomCountOptionsForType)(roomType).map(
            (count) => `${count}개`
          )}
          invalid={isInvalid(typeQuestion)}
          keepOnReselect
          compactSelected
          onChange={(next) =>
            onPatch(
              isRoom
                ? { roomCount: parseInt(next, 10) }
                : {
                    bathroomCount: parseInt(next, 10),
                    ...(isRoomCountFixed(roomType) ? { roomCount: 2 } : {}),
                  }
            )
          }
        />
      </div>
    );
  }
  if (typeQuestion === "usableArea") {
    return (
      <LandAreaDualFields
        label="평형"
        labelNote="(약)"
        required
        invalid={isInvalid("usableArea")}
        pyeong={draft.usableArea}
        onChange={(next) => onPatch({ usableArea: next })}
        pyeongPlaceholder="예) 10평"
      />
    );
  }
  if (typeQuestion === "roomType") {
    return (
      <div className="space-y-3">
        <InlineChoice
          label="매물 유형"
          value={roomType}
          options={roomTypesForDeal(effectiveDealType)}
          onChange={onRoomType}
          invalid={isInvalid("roomType")}
          keepOnReselect
        />
        {roomType === "건물" ? (
          <InlineChoice
            label="건물 종류"
            value={normalizeBuildingKind(draft.buildingKind) ?? draft.buildingKind}
            options={BUILDING_KINDS}
            onChange={(next) => onPatch({ buildingKind: next })}
            columns={1}
            keepOnReselect
            invalid={isInvalid("buildingKind")}
          />
        ) : null}
        {roomType === "토지" ? (
          <LandCategoryPicker
            value={draft.landCategory}
            onChange={(next) => onPatch({ landCategory: next })}
          />
        ) : null}
      </div>
    );
  }
  const hasCounts = needsRoomBathCounts(roomType);
  const showArea =
    Boolean(roomType) &&
    isUnitRoomType(roomType) &&
    (!hasCounts || draft.bathroomCount > 0);
  return (
    <div className="space-y-3">
      <InlineChoice
        label="매물 유형"
        value={roomType}
        options={roomTypesForDeal(effectiveDealType)}
        onChange={onRoomType}
        invalid={isInvalid("roomType")}
      />
      {roomType === "건물" ? (
        <InlineChoice
          label="건물 종류"
          value={normalizeBuildingKind(draft.buildingKind) ?? draft.buildingKind}
          options={BUILDING_KINDS}
          onChange={(next) => onPatch({ buildingKind: next })}
          columns={1}
          invalid={isInvalid("buildingKind")}
        />
      ) : null}
      {roomType === "토지" ? (
        <LandCategoryPicker
          value={draft.landCategory}
          onChange={(next) => onPatch({ landCategory: next })}
        />
      ) : null}
      {hasCounts ? (
        <div>
          <RoomBathCountGrids
            roomType={roomType}
            roomCount={draft.roomCount}
            bathroomCount={draft.bathroomCount}
            invalidRoomCount={isInvalid("roomCount")}
            noBathDefault
            onChange={({ roomCount, bathroomCount }) =>
              onPatch({ roomCount, bathroomCount })
            }
          />
          {isInvalid("bathroomCount") ? (
            <p className={`mt-1 text-xs ${invalidHintClass}`}>
              화장실 수를 선택해 주세요
            </p>
          ) : null}
        </div>
      ) : null}
      {showArea ? (
        <LandAreaDualFields
          label="평형"
          labelNote="(약)"
          required
          invalid={isInvalid("usableArea")}
          pyeong={draft.usableArea}
          onChange={(next) => onPatch({ usableArea: next })}
          pyeongPlaceholder="예) 10평"
        />
      ) : null}
    </div>
  );
}

export const CustomerFormTypeMoneyFields = memo(function CustomerFormTypeMoneyFields({
  draft,
  effectiveDealType,
  isLandOrBuilding,
  isInvalid,
  setFieldRef,
  roomTypeOpen,
  onRoomTypeOpenChange,
  onRoomType,
  onDealType,
  keepDealOnReselect = false,
  onPatch,
  part,
  typeQuestion,
}: {
  /** 신규 등록 전용 — 거래종류를 다시 눌러도 확정값을 지우지 않고 선택지만 펼친다 */
  keepDealOnReselect?: boolean;
  /** 신규 등록 전용 — 유형 카드의 하위 질문 하나만 렌더링한다 */
  typeQuestion?: CustomerTypeQuestion;
  /** 지정하면 해당 입력만 렌더링 (등록 슬라이드용) */
  part?: "type" | "deal" | "money";
  draft: Pick<
    CustomerFormDraft,
    | "roomType"
    | "buildingKind"
    | "roomCount"
    | "bathroomCount"
    | "deposit"
    | "depositTo"
    | "depositSingle"
    | "depositNone"
    | "depositToNone"
    | "monthlyRent"
    | "monthlyRentTo"
    | "monthlyRentSingle"
    | "landCategory"
    | "usableArea"
  >;
  effectiveDealType: DealType | "";
  isLandOrBuilding: boolean;
  isInvalid: (key: CustomerFieldKey) => boolean;
  setFieldRef: FieldRef;
  roomTypeOpen: boolean;
  onRoomTypeOpenChange: (open: boolean) => void;
  onRoomType: (next: RoomType) => void;
  onDealType: (next: DealType | "") => void;
  onPatch: (patch: Partial<CustomerFormDraft>) => void;
}) {
  const {
    roomType,
    buildingKind,
    roomCount,
    bathroomCount,
    deposit,
    depositTo,
    depositSingle,
    depositNone,
    depositToNone,
    monthlyRent,
    monthlyRentTo,
    monthlyRentSingle,
    landCategory,
    usableArea,
  } = draft;
  // 월세 보증금은 공란과 명시적 0을 구분한다(별도 `보증금 없음` 체크 없음).
  const isRentDeal = effectiveDealType === "월세" && !isLandOrBuilding;
  const patchDepositInput = (
    boundary: "from" | "to",
    next: number,
    explicitZero: boolean
  ) => {
    const zero = isRentDeal && explicitZero && next === 0;
    if (boundary === "to") {
      onPatch({ depositTo: next, depositToNone: zero });
      return;
    }
    onPatch({
      deposit: next,
      depositNone: zero,
      ...(depositSingle ? { depositTo: next, depositToNone: zero } : {}),
      ...(zero ? { insuranceNeeded: "" as const } : {}),
    });
  };

  const showType = !part || part === "type";
  // 신규 슬라이드: `deal` 장은 거래종류만, `money` 장은 금액만 보여준다(거래종류 → 유형 → 금액).
  const showDeal = !part || (part === "deal" && !isLandOrBuilding);
  const showMoney = !part || part === "money";

  if (part === "type") {
    return (
      <CustomerTypeInline
        draft={draft}
        effectiveDealType={effectiveDealType}
        isInvalid={isInvalid}
        onRoomType={onRoomType}
        onPatch={onPatch}
        typeQuestion={typeQuestion}
      />
    );
  }

  return (
    <>
      {showType ? (
      <>
      <div ref={setFieldRef("roomType")}>
        <ModalChoice
          label="매물 유형"
          required
          invalid={isInvalid("roomType")}
          value={roomType || undefined}
          options={roomTypesForDeal(effectiveDealType)}
          onChange={onRoomType}
          columns={4}
          keepOpen={(type) => needsRoomBathCounts(type)}
          open={roomTypeOpen}
          onOpenChange={onRoomTypeOpenChange}
          extra={
            <RoomBathCountGrids
              roomType={roomType}
              roomCount={roomCount}
              bathroomCount={bathroomCount}
              invalidRoomCount={isInvalid("roomCount")}
              noBathDefault
              onChange={({ roomCount: nextRooms, bathroomCount: nextBaths }) => {
                onPatch({ roomCount: nextRooms, bathroomCount: nextBaths });
              }}
            />
          }
        />
      </div>

      {roomType === "건물" ? (
        <div ref={setFieldRef("buildingKind")}>
          <ModalChoice
            label="건물 종류"
            required
            invalid={isInvalid("buildingKind")}
            value={
              normalizeBuildingKind(buildingKind) ??
              (buildingKind || undefined)
            }
            options={BUILDING_KINDS}
            onChange={(next) => onPatch({ buildingKind: next })}
            columns={1}
          />
        </div>
      ) : null}

      {roomType === "토지" ? (
        <LandCategoryPicker
          value={landCategory}
          onChange={(next) => onPatch({ landCategory: next })}
        />
      ) : null}

      <div ref={(node) => { setFieldRef("roomCount")(node); setFieldRef("bathroomCount")(node); }}>
        <RoomBathCountFields
          roomType={roomType}
          roomCount={roomCount}
          bathroomCount={bathroomCount}
          invalidRoomCount={isInvalid("roomCount")}
          requireBathCount
          invalidBathCount={isInvalid("bathroomCount")}
          noBathDefault
          onEdit={() => onRoomTypeOpenChange(true)}
          onChange={({ roomCount: nextRooms, bathroomCount: nextBaths }) => {
            onPatch({ roomCount: nextRooms, bathroomCount: nextBaths });
          }}
        />
      </div>

      {isUnitRoomType(roomType) ? (
        <div ref={setFieldRef("usableArea")}>
          <LandAreaDualFields
            label="평형"
            labelNote="(약)"
            required
            invalid={isInvalid("usableArea")}
            pyeong={usableArea}
            onChange={(next) => onPatch({ usableArea: next })}
            pyeongPlaceholder="예) 10평"
          />
        </div>
      ) : null}
      </>
      ) : null}

      {showDeal ? (
      <div ref={setFieldRef("dealType")}>
        <DealTypeToggle
          label="거래종류"
          required
          invalid={isInvalid("dealType")}
          value={effectiveDealType}
          onChange={onDealType}
          keepOnReselect={keepDealOnReselect}
          types={isLandOrBuilding ? (["매매"] as const) : undefined}
        />
      </div>
      ) : null}

      {showMoney ? (
      <div className="space-y-2">
        <div
          className={
            effectiveDealType === "월세"
              ? part
                ? "space-y-3" // 신규 슬라이드: 보증금 위·월세 아래 전폭
                : "grid grid-cols-2 gap-2"
              : undefined
          }
        >
          <div
            className="space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <p
                className={[
                  "flex min-w-0 flex-1 items-baseline gap-1 text-[13px] font-semibold",
                  isInvalid("deposit") || isInvalid("depositTo")
                    ? invalidLabelClass
                    : "text-gray-600",
                ].join(" ")}
              >
                <span className="shrink-0">
                  {effectiveDealType === "매매" ? "매매가" : "보증금"}
                  <span className={requiredStarClass}>*</span>
                </span>
                {effectiveDealType === "매매" ? (
                  <span className="min-w-0 truncate font-medium text-gray-400">
                    예: 5억 → 50000
                  </span>
                ) : effectiveDealType === "전세" ? (
                  <span className="min-w-0 truncate font-medium text-gray-400">
                    예: 1억 → 10000
                  </span>
                ) : null}
              </p>
              <label className="flex shrink-0 items-center gap-2 active:scale-95 transition-all duration-150">
                <CircleCheck
                  checked={depositSingle}
                  onChange={(e) => {
                    const on = e.target.checked;
                    onPatch({
                      depositSingle: on,
                      ...(on && (deposit || depositNone)
                        ? { depositTo: deposit, depositToNone: depositNone }
                        : {}),
                    });
                  }}
                />
                <span className="text-[14px] font-semibold text-gray-700">
                  단일
                </span>
              </label>
            </div>
            {isInvalid("deposit") || isInvalid("depositTo") ? (
              <p className={`text-xs ${invalidHintClass}`}>미입력</p>
            ) : null}
            {depositSingle ? (
              <div ref={setFieldRef("deposit")}>
                <ManAmountInput
                  label=""
                  required
                  invalid={isInvalid("deposit")}
                  value={deposit}
                  zeroMode={isRentDeal ? { active: depositNone } : undefined}
                  onChange={(next, zero) => patchDepositInput("from", next, zero)}
                  placeholder="예) 1억 → 10000"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div ref={setFieldRef("deposit")}>
                  <ManAmountInput
                    label="부터"
                    required
                    invalid={isInvalid("deposit")}
                    value={deposit}
                    zeroMode={isRentDeal ? { active: depositNone } : undefined}
                    onChange={(next, zero) => patchDepositInput("from", next, zero)}
                    placeholder="예) 1억 → 10000"
                  />
                </div>
                <div ref={setFieldRef("depositTo")}>
                  <ManAmountInput
                    label="까지"
                    required
                    invalid={isInvalid("depositTo")}
                    value={depositTo}
                    zeroMode={isRentDeal ? { active: depositToNone } : undefined}
                    onChange={(next, zero) => patchDepositInput("to", next, zero)}
                    placeholder="예) 1억 → 10000"
                  />
                </div>
              </div>
            )}
          </div>

          {effectiveDealType === "월세" ? (
            <div
              className="space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <p
                  className={[
                    "text-[13px] font-semibold",
                    isInvalid("monthlyRent") || isInvalid("monthlyRentTo")
                      ? invalidLabelClass
                      : "text-gray-600",
                  ].join(" ")}
                >
                  월세
                  <span className={requiredStarClass}>*</span>
                </p>
                <label className="flex items-center gap-2 active:scale-95 transition-all duration-150">
                  <CircleCheck
                    checked={monthlyRentSingle}
                    onChange={(e) => {
                      const on = e.target.checked;
                      onPatch({
                        monthlyRentSingle: on,
                        ...(on && monthlyRent
                          ? { monthlyRentTo: monthlyRent }
                          : {}),
                      });
                    }}
                  />
                  <span className="text-[14px] font-semibold text-gray-700">
                    단일
                  </span>
                </label>
              </div>
              {isInvalid("monthlyRent") || isInvalid("monthlyRentTo") ? (
                <p className={`text-xs ${invalidHintClass}`}>미입력</p>
              ) : null}
              {monthlyRentSingle ? (
                <div ref={setFieldRef("monthlyRent")}>
                  <ManAmountInput
                    label=""
                    required
                    invalid={isInvalid("monthlyRent")}
                    value={monthlyRent}
                    onChange={(next) => {
                      onPatch({ monthlyRent: next, monthlyRentTo: next });
                    }}
                    placeholder="예) 50"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div ref={setFieldRef("monthlyRent")}>
                    <ManAmountInput
                      label="부터"
                      required
                      invalid={isInvalid("monthlyRent")}
                      value={monthlyRent}
                      onChange={(next) => onPatch({ monthlyRent: next })}
                      placeholder="예) 40"
                    />
                  </div>
                  <div ref={setFieldRef("monthlyRentTo")}>
                    <ManAmountInput
                      label="까지"
                      required
                      invalid={isInvalid("monthlyRentTo")}
                      value={monthlyRentTo}
                      onChange={(next) => onPatch({ monthlyRentTo: next })}
                      placeholder="예) 60"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
      ) : null}
    </>
  );
});

export const CustomerFormLocationMoveInFields = memo(
  function CustomerFormLocationMoveInFields({
    preferredGus,
    preferredDongs,
    moveInFrom,
    moveInTo,
    moveInSingle,
    nonOccupancy,
    effectiveDealType,
    showMoveIn,
    locationInvalid,
    moveInInvalid,
    setFieldRef,
    onPreferredChange,
    onPatch,
    onMoveInConfirm,
    onLocationConfirm,
    part,
  }: {
    /** 지정하면 해당 입력만 렌더링 (등록 슬라이드용) */
    part?: "location" | "moveIn";
    /** 신규 등록 전용 — 날짜 확정(선택 완료)·비입주 활성화 때 한 번 알린다 */
    onMoveInConfirm?: () => void;
    onLocationConfirm?: () => void;
    preferredGus: string[];
    preferredDongs: string[];
    moveInFrom: string;
    moveInTo: string;
    moveInSingle: boolean;
    nonOccupancy: boolean;
    effectiveDealType: DealType | "";
    showMoveIn: boolean;
    locationInvalid: boolean;
    moveInInvalid: boolean;
    setFieldRef: FieldRef;
    onPreferredChange: (next: {
      preferredGus: string[];
      preferredDongs: string[];
    }) => void;
    onPatch: (patch: Partial<CustomerFormDraft>) => void;
  }) {
    const showNonOccupancyToggle =
      effectiveDealType === "매매" && showMoveIn;

    return (
      <>
        {!part || part === "location" ? (
        <div ref={setFieldRef("preferredLocation")}>
          <PreferredLocationPicker
            preferredGus={preferredGus}
            preferredDongs={preferredDongs}
            invalid={locationInvalid}
            onChange={onPreferredChange}
            onConfirm={onLocationConfirm}
          />
        </div>
        ) : null}

        {showMoveIn && (!part || part === "moveIn") ? (
          <div
            ref={setFieldRef("moveIn")}
            className="space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <p
                className={[
                  "text-[13px] font-semibold",
                  moveInInvalid ? invalidLabelClass : "text-gray-600",
                ].join(" ")}
              >
                입주희망일
                <span className={requiredStarClass}>*</span>
              </p>
              <div className="flex shrink-0 items-center gap-3">
                {showNonOccupancyToggle ? (
                  <label className="flex items-center gap-2 active:scale-95 transition-all duration-150">
                    <CircleCheck
                      checked={nonOccupancy}
                      onChange={(e) => {
                        const on = e.target.checked;
                        onPatch({
                          nonOccupancy: on,
                          ...(on
                            ? {
                                moveInFrom: "",
                                moveInTo: "",
                                moveInSingle: false,
                              }
                            : {}),
                        });
                        if (on) onMoveInConfirm?.();
                      }}
                    />
                    <span className="text-[14px] font-semibold text-gray-700">
                      비입주
                    </span>
                  </label>
                ) : null}
                <label
                  className={[
                    "flex items-center gap-2 active:scale-95 transition-all duration-150",
                    nonOccupancy ? "pointer-events-none opacity-40" : "",
                  ].join(" ")}
                >
                  <CircleCheck
                    checked={moveInSingle}
                    disabled={nonOccupancy}
                    onChange={(e) => {
                      const on = e.target.checked;
                      onPatch({
                        moveInSingle: on,
                        ...(on && moveInFrom
                          ? { moveInTo: moveInFrom }
                          : !on
                            ? { moveInTo: "" }
                            : {}),
                      });
                    }}
                  />
                  <span className="text-[14px] font-semibold text-gray-700">
                    단일
                  </span>
                </label>
              </div>
            </div>
            {moveInInvalid ? (
              <p className={`text-xs ${invalidHintClass}`}>미입력</p>
            ) : null}
            {nonOccupancy ? (
              <div
                className={[
                  "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px] font-medium text-gray-700",
                  controlStatusClass({ filled: true }),
                ].join(" ")}
              >
                비입주
              </div>
            ) : moveInSingle ? (
              <DatePicker
                label=""
                required
                invalid={moveInInvalid}
                value={moveInFrom}
                onChange={(next) => {
                  onPatch({ moveInFrom: next, moveInTo: next });
                  if (next) onMoveInConfirm?.();
                }}
                placeholder="단일 날짜 선택"
              />
            ) : (
              <DateRangePicker
                label=""
                required
                singleWhenNoEnd={part === "moveIn"}
                invalid={moveInInvalid}
                placeholder="기간 선택 (시작일 ~ 종료일)"
                from={moveInFrom}
                to={moveInTo}
                onChange={({ from, to }) => {
                  const single = Boolean(from && (!to || from === to));
                  onPatch({
                    moveInSingle: single,
                    moveInFrom: from,
                    moveInTo: single ? from : to,
                  });
                  if (from) onMoveInConfirm?.();
                }}
              />
            )}
          </div>
        ) : null}
      </>
    );
  }
);

export const CustomerFormExtraFields = memo(function CustomerFormExtraFields({
  roomType,
  dealType,
  deposit,
  depositTo,
  loanNeeded,
  insuranceNeeded,
  parkingType,
  elevatorNeeded,
  preferredOptions = [],
  optionsNone = false,
  onConditionsComplete,
  notes,
  workspaceShared,
  hasTeam,
  isInvalid,
  setFieldRef,
  onPatch,
  part,
}: {
  /** 지정하면 해당 입력만 렌더링 (등록 슬라이드용) */
  part?: "conditions" | "memo";
  roomType: RoomType | "";
  dealType: DealType | "";
  loanNeeded: YesNoBlank;
  insuranceNeeded: YesNoBlank;
  parkingType: YesNoBlank;
  elevatorNeeded: YesNoBlank;
  preferredOptions?: string[];
  optionsNone?: boolean;
  onConditionsComplete?: () => void;
  deposit?: number;
  depositTo?: number;
  notes: string;
  workspaceShared: boolean;
  hasTeam: boolean;
  isInvalid: (key: CustomerFieldKey) => boolean;
  setFieldRef: FieldRef;
  onPatch: (patch: Partial<CustomerFormDraft>) => void;
}) {
  // 신규 슬라이드 `조건` 장: 앞 질문을 마쳐야 아래에 다음 질문이 나타난다.
  const conditionSpecs = customerConditions(roomType, dealType, insuranceDepositOf(deposit, depositTo));
  const filled = {
    loan: loanNeeded === "유" || loanNeeded === "무",
    insurance: insuranceNeeded === "유" || insuranceNeeded === "무",
    parking: parkingType === "유" || parkingType === "무",
    elevator: elevatorNeeded === "유" || elevatorNeeded === "무",
    options: preferredOptions.length > 0 || optionsNone,
  };
  const visibleIds =
    part === "conditions"
      ? visibleConditions(conditionSpecs, filled)
      : null;
  const visibleSignature = visibleIds?.join("|") ?? "";
  const previousSignature = useRef(visibleSignature);
  const conditionRoot = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const previous = previousSignature.current.split("|");
    previousSignature.current = visibleSignature;
    if (part !== "conditions" || !previous.some(Boolean)) return;
    const added = visibleSignature.split("|").find((key) => key && !previous.includes(key));
    const root = conditionRoot.current;
    if (!added || !root?.closest('[data-flow-current="true"]')) return;
    const field = root.querySelector('[data-condition="' + added + '"]');
    if (!field) return;
    const frame = requestAnimationFrame(() => field.scrollIntoView({ block: "center", behavior: "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [part, visibleSignature]);
  const setCondition = (
    id: "loan" | "insurance" | "parking" | "elevator",
    key: "loanNeeded" | "insuranceNeeded" | "parkingType" | "elevatorNeeded",
    value: YesNoBlank
  ) => {
    onPatch({ [key]: value });
    if (value && conditionSpecs.at(-1)?.id === id) onConditionsComplete?.();
  };
  const inPart = (id: "loan" | "insurance" | "parking" | "elevator" | "options") =>
    part === undefined || (visibleIds?.includes(id) ?? false);
  const hideLoanInsurance =
    roomType === "상가" ||
    roomType === "사무실" ||
    isCustomerLandOrBuilding(roomType);
  const showInsurance =
    !hideLoanInsurance &&
    needsJeonseInsurance(dealType, roomType, insuranceDepositOf(deposit, depositTo));

  return (
    <div
      ref={conditionRoot}
      className={
        part ? "space-y-1.5" : "mt-2 space-y-1.5 border-t border-gray-200 pt-3"
      }
    >
      {!part && <p className="text-sm font-bold text-gray-800">기타</p>}
      {!hideLoanInsurance && inPart("loan") && (
        <div data-condition="loan" ref={setFieldRef("loan")}>
          <OptionToggle
            label="대출"
            required
            invalid={isInvalid("loan")}
            columns={2}
            keepLayout
            value={needFromYesNo(loanNeeded)}
            options={CUSTOMER_NEED_TOGGLE}
            onChange={(next) => setCondition("loan", "loanNeeded", yesNoFromNeed(next))}
          />
        </div>
      )}
      {showInsurance && inPart("insurance") && (
        <div data-condition="insurance" ref={setFieldRef("insurance")}>
          <OptionToggle
            label="전세보증보험"
            required
            invalid={isInvalid("insurance")}
            columns={2}
            keepLayout
            value={needFromYesNo(insuranceNeeded)}
            options={CUSTOMER_NEED_TOGGLE}
            onChange={(next) =>
              setCondition("insurance", "insuranceNeeded", yesNoFromNeed(next))
            }
          />
        </div>
      )}
      {customerAsksParking(roomType, dealType) &&
        inPart("parking") && (
        <div data-condition="parking" ref={setFieldRef("parking")}>
          <OptionToggle
            label="주차"
            required
            invalid={isInvalid("parking")}
            columns={2}
            keepLayout
            value={needFromYesNo(parkingType)}
            options={CUSTOMER_NEED_TOGGLE}
            onChange={(next) => setCondition("parking", "parkingType", yesNoFromNeed(next))}
          />
        </div>
      )}
      {roomType !== "토지" && inPart("elevator") && (
        <div data-condition="elevator" ref={setFieldRef("elevator")}>
          <OptionToggle
            label="엘리베이터"
            required
            invalid={isInvalid("elevator")}
            columns={2}
            keepLayout
            value={needFromYesNo(elevatorNeeded)}
            options={CUSTOMER_NEED_TOGGLE}
            onChange={(next) => setCondition("elevator", "elevatorNeeded", yesNoFromNeed(next))}
          />
        </div>
      )}
      {customerCanSelectOptions(roomType) && inPart("options") ? (
        <div data-condition="options">
          <CustomerOptionsField
            options={preferredOptions}
            guided={part === "conditions"}
            none={optionsNone}
            onNoneChange={(none) => onPatch({ optionsNone: none })}
            onChange={(options) => onPatch(options.length ? { preferredOptions: options, optionsNone: false } : { preferredOptions: options })}
            onConfirm={onConditionsComplete}
          />
        </div>
      ) : null}
      {!part || part === "memo" ? (
        <>
          <div>
            <TextArea
              label="추가내용"
              filledVariant="plain"
              value={notes}
              onChange={(e) => onPatch({ notes: e.target.value })}
              placeholder={customerMemoPlaceholder(roomType, dealType)}
            />
          </div>
          <TeamShareFormField
            value={workspaceShared}
            onChange={(next) => onPatch({ workspaceShared: next })}
            hasTeam={hasTeam}
          />
          <SiteShareFormField value={false} onChange={() => {}} />
        </>
      ) : null}
    </div>
  );
});
