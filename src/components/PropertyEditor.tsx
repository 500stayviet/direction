"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Property, PropertyWithUnit, RoomType } from "@/lib/types";
import {
  MAINTENANCE_OPTIONS,
  PROPERTY_OPTIONS,
  BUILDING_KINDS,
  EMPTY_UNIT_COUNTS,
  createEmptyProperty,
  isBuildingType,
  isLandType,
  keptRoomBathCounts,
  isRoomCountFixed,
  roomCountOptionsForType,
  bathroomCountOptionsForType,
  needsRoomBathCounts,
  normalizeRoomType,
  pruneUnitCountsForKind,
  roomTypesForDeal,
  skipsResidentialExtras,
  propertySkipsParkingSelection,
  propertySkipsElevatorSelection,
  applyPropertyListingDefaults,
  canIncludeParkingInMaintenance,
  propertyHasParkingInMaintenance,
  needsMaintenanceFee,
  isUnitRoomType,
  listingFieldsForRoomTypeChange,
  normalizeBuildingKind,
} from "@/lib/constants";
import { Input, TextArea } from "@/components/ui/Input";
import { ManAmountInput } from "@/components/ManAmountInput";
import { ManWonInput } from "@/components/ManWonInput";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { PropertyBrief } from "@/components/PropertyBrief";
import { DealTypeToggle } from "@/components/DealTypeToggle";
import { applyDealTypeToMoney } from "@/lib/dealTypeMoney";
import {
  AVAIL_TOGGLE,
  ELEVATOR_TOGGLE,
  availFromYesNo,
  booleanFromElevator,
  elevatorFromBoolean,
  formatMoveInRange,
  formatPhoneInput,
  needsJeonseInsurance,
  onlyDigits,
  yesNoFromAvail,
} from "@/lib/format";
import { propertyNotesPlaceholder } from "@/lib/memoPlaceholders";
import {
  landUseZonesForCategory,
  needsLandUseZone,
  pruneLandUseForCategory,
} from "@/lib/landCategories";
import {
  foldDoorPasswordsIntoNotes,
  propertyHasDoorPasswords,
} from "@/lib/propertyPasswords";
import { ModalChoice } from "@/components/ModalChoice";
import { OptionToggle } from "@/components/OptionToggle";
import { DatePicker } from "@/components/DatePicker";
import { DateRangePicker } from "@/components/DateRangePicker";
import { TimePicker } from "@/components/TimePicker";
import { PhoneInput } from "@/components/PhoneInput";
import {
  BuildingLandFields,
} from "@/components/BuildingLandFields";
import {
  LandCategoryPicker,
  LandSelectPicker,
} from "@/components/LandCategoryPicker";
import { LandAreaDualFields } from "@/components/LandAreaDualFields";
import { InlineChoice } from "@/components/InlineChoice";
import {
  contactOtherRole,
  contactRoleLabel,
  optionsToggleState,
  showSecondContact,
  type ConditionId,
  type ContactFlowState,
  type ContactRole,
  type OptionsAnswer,
} from "@/lib/registrationFlow";
import { visiblePropertyConditions } from "@/lib/registrationReview";
import { SeoulAddressField } from "@/components/SeoulAddressField";
import { CircleCheck } from "@/components/ui/CircleCheck";
import { SchedulePropertySwapModal } from "@/components/SchedulePropertySwapModal";
import { composeRestAddress, composeUnitAddress, splitRestAddress, unitAddressHasContent } from "@/lib/propertyRoomNo";
import { PropertyUnitAddressField } from "@/components/PropertyUnitAddressField";
import { syncUnitAddress } from "@/lib/duplicateEntity";
import {
  applyListedToProperty,
  PropertyLoadPicker,
} from "@/components/PropertyLoadPicker";
import { SiteShareFormField } from "@/components/SiteShareUi";
import { TeamShareFormField } from "@/components/TeamShareFormField";
import {
  getMissingRequiredFields,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import { FixedRoomCount, RoomBathCountFields, RoomBathCountGrids } from "@/components/RoomBathCountFields";
import {
  isPlaceholderAddress,
  parseJibunDetail,
  parseSeoulAddress,
} from "@/lib/seoulRegions";
import { useHasTeam } from "@/hooks/useHasTeam";
import { useIntakeApply } from "@/hooks/useIntakeApply";
import { invalidLabelClass, requiredStarClass, invalidHintClass, controlStatusClass, idleChoiceClass, registrationSurfaceClass } from "@/lib/uiInvalid";
import { reselectHint, reselectHintClass } from "@/lib/choiceHint";
import { useRegLook } from "@/lib/regLookContext";
import { BATH_COUNT_LOOK, RegIcon, RegTick, ROOM_COUNT_LOOK, ROOM_LOOK } from "@/components/RegIcons";

/** 저장된 매물 수정(새 디자인)에서만 묶음마다 카드로 나눈다. 그 외에는 기존 구조 그대로다. */
function EditorGroup({
  card,
  className,
  children,
}: {
  card: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (card) return <Card data-step-card className="space-y-3">{children}</Card>;
  return className === undefined ? <>{children}</> : <div className={className}>{children}</div>;
}

/** 새 디자인에서 금액 칸을 세로로 쌓고 사이에 구분선을 둔다 */
const MONEY_STACK = "space-y-3 [&>*+*]:border-t [&>*+*]:border-[#E6EBF2] [&>*+*]:pt-3";

function ChipToggle({
  label,
  active,
  onClick,
  look = "option",
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  /** 새 디자인의 모양: 둥근 옵션 또는 네 칸으로 나란한 관리비 포함 항목 */
  look?: "option" | "fee";
}) {
  const navy = useRegLook();
  return (
    <button
      type="button"
      data-pick
      data-round={look === "option" ? "option" : undefined}
      data-fee={look === "fee" || undefined}
      data-on={active || undefined}
      aria-pressed={navy ? active : undefined}
      onClick={onClick}
      className={[
        "rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-all duration-150 active:scale-95",
        active
          ? "border border-transparent bg-[#3182F6] text-white"
          : `${idleChoiceClass} text-gray-600 hover:bg-gray-50`,
      ].join(" ")}
    >
      {navy && active && look === "option" ? <RegIcon name="check" strokeWidth={3} /> : null}
      {label}
      {navy && active && look === "fee" ? <RegTick /> : null}
    </button>
  );
}

/** 신규 등록 슬라이드에서 한 그룹만 보여줄 때 사용 */
export type PropertySlide =
  | "contact"
  | "type"
  | "deal"
  | "money"
  | "address"
  | "moveIn"
  | "conditions"
  | "buildingInfo"
  | "memo";

export type PropertyTypeQuestion =
  | "roomType"
  | "buildingKind"
  | "roomCount"
  | "bathroomCount"
  | "usableArea"
  | "landDetails";

type PropertyGroup = "contact" | "type" | "deal" | "place" | "extra";

const SLIDE_GROUP: Record<PropertySlide, PropertyGroup> = {
  contact: "contact",
  type: "type",
  deal: "deal",
  money: "deal",
  address: "place",
  moveIn: "place",
  conditions: "extra",
  buildingInfo: "extra",
  memo: "extra",
};

interface PropertyEditorProps {
  /** 지정하면 해당 입력 그룹만 렌더링 (기본: 전체 폼) */
  slide?: PropertySlide;
  /** 신규 매물 순차 입력에서 유형과 관련된 질문 하나만 렌더링한다. */
  typeQuestion?: PropertyTypeQuestion;
  /** 단일 선택이 확정되면 알린다 (슬라이드 자동 진행용) */
  onChoice?: (slide: PropertySlide) => void;
  index: number;
  property: Property;
  onChange: (property: Property) => void;
  onRemove?: () => void;
  canRemove?: boolean;
  /** 매물리스트에서 불러오기 */
  enableLoad?: boolean;
  /** false면 "N번 매물" 제목 숨김 (단독 매물 추가용) */
  showTitle?: boolean;
  /** false면 매물 방문 약속 시간 숨김 */
  showArriveTime?: boolean;
  /** 저장 검증 중 — 미입력 필드 빨간 테두리 */
  validationActive?: boolean;
  /** 스크롤 이동할 첫 미입력 필드 */
  focusField?: PropertyFieldKey;
  /** false면 동 필수 제외 (방문 일정). 기본 true */
  requireDong?: boolean;
  /** 신규 슬라이드 검증 기준(평형·화장실·월세 필수) */
  requireArea?: boolean;
  /** 평형·화장실 수를 필수로 본다(매물 수정) */
  requireSize?: boolean;
  /** 전체 매물 수 — 제목 탭으로 순서 변경할 때 사용 */
  propertyCount?: number;
  /** 순서 변경 모달에 보여줄 전체 매물 목록 */
  allProperties?: Property[];
  /** N번 매물 제목으로 다른 슬롯과 맞바꿀 때 */
  onSwapWith?: (targetIndex: number) => void;
  /** false면 팀공유 유무 숨김 (방문 일정 — 일정 단위로 공유) */
  showTeamShare?: boolean;
  /** 메시지·대화·사진으로 칸 채우기 (매물 등록/수정) */
  enableIntake?: boolean;
  /** 매물리스트에서 불러온 직후 — 빠진 필수 칸 빨간 테두리 */
  highlightLoaded?: boolean;
  /**
   * 월세에서 `보증금 없음`을 명시했는지(저장하지 않는 초안 상태).
   * onNoDepositChange와 함께 주면 부모가 상태를 소유하고, 없으면 에디터가 자체 상태를 쓴다.
   */
  noDeposit?: boolean;
  onNoDepositChange?: (next: boolean) => void;
  /**
   * 주거용 옵션의 `있음/없음` 응답(저장하지 않는 초안 상태). 옵션은 목록만 저장하므로
   * 빈 목록의 `없음`과 아직 고르지 않은 상태를 구분하려면 부모가 소유해야 뒤로 돌아와도 유지된다.
   * onOptionsAnswerChange와 함께 주면 부모가 소유하고, 없으면 에디터가 자체 상태를 쓴다.
   */
  optionsAnswer?: OptionsAnswer;
  onOptionsAnswerChange?: (next: OptionsAnswer) => void;
  /**
   * 구조화 주소(건물명·동·지상/지하·호) 입력 사용 — 신규 등록 및 구조 데이터가 있는 매물 수정에서만.
   * 값은 property.unitAddress 에 담고 buildingName·roomNo 는 함께 갱신한다.
   */
  structuredAddress?: boolean;
  /**
   * 고객·매물 등록/수정 화면의 흰색 미선택 표면(registrationSurfaceClass)을 켠다. 기본 false —
   * 일정 등록/수정처럼 같은 편집기를 쓰는 다른 화면은 기존 스타일을 유지한다.
   */
  registrationSurface?: boolean;
  /**
   * 신규 등록 연락처: 아는 역할을 먼저 고르고, 첫 번호 뒤에 다른 역할 칸을 연다.
   * 주면 슬라이드의 연락처가 이 단계형으로 표시된다(저장 필드는 기존 tenantPhone/landlordPhone).
   */
  contactFlow?: {
    state: ContactFlowState;
    onChange: (next: ContactFlowState) => void;
  };
}

export function PropertyEditor({
  slide,
  typeQuestion,
  onChoice,
  index,
  property,
  onChange,
  onRemove,
  canRemove,
  enableLoad = false,
  showTitle = true,
  showArriveTime = true,
  showTeamShare = true,
  enableIntake = false,
  validationActive = false,
  focusField,
  requireDong = true,
  requireArea = false,
  requireSize = false,
  propertyCount,
  allProperties,
  onSwapWith,
  highlightLoaded = false,
  noDeposit: noDepositProp,
  onNoDepositChange,
  optionsAnswer: optionsAnswerProp,
  onOptionsAnswerChange,
  structuredAddress = false,
  registrationSurface = false,
  contactFlow,
}: PropertyEditorProps) {
  const navy = useRegLook();
  /** 새 디자인의 저장된 매물 수정 */
  const navyEdit = navy && !slide;
  const fieldRefs = useRef<Partial<Record<PropertyFieldKey, HTMLDivElement | null>>>(
    {}
  );
  const [moveOpen, setMoveOpen] = useState(false);
  const [localOptionsAnswer, setLocalOptionsAnswer] = useState<OptionsAnswer>("");
  const optionsAnswer: OptionsAnswer =
    onOptionsAnswerChange !== undefined ? (optionsAnswerProp ?? "") : localOptionsAnswer;
  const setOptionsAnswer = (next: OptionsAnswer) => {
    if (onOptionsAnswerChange !== undefined) onOptionsAnswerChange(next);
    else setLocalOptionsAnswer(next);
  };
  const [lockHintOpen, setLockHintOpen] = useState(false);
  // 저장된 무보증 월세(보증금 0 + 월세액)는 다시 편집할 때 명시한 값으로 본다. 초기 0·공란은 미입력.
  const [localNoDeposit, setLocalNoDeposit] = useState(
    () =>
      property.dealType === "월세" &&
      property.deposit === 0 &&
      (property.monthlyRent ?? 0) > 0
  );
  const noDepositControlled = onNoDepositChange !== undefined;
  const noDepositOn =
    (noDepositControlled ? noDepositProp === true : localNoDeposit) &&
    property.dealType === "월세" &&
    property.deposit === 0;
  const setNoDeposit = (next: boolean) => {
    if (noDepositControlled) onNoDepositChange?.(next);
    else setLocalNoDeposit(next);
  };
  const lockedListedId = property.listedFromId?.trim() || "";
  const [roomTypeOpen, setRoomTypeOpen] = useState(false);
  const hasFloorPw = Boolean(property.floorPassword?.trim());
  const hasRoomPw = Boolean(
    (property.roomPassword || property.password)?.trim()
  );
  const propertyRef = useRef(property);
  const hasTeam = useHasTeam(showTeamShare);
  useEffect(() => {
    propertyRef.current = property;
  }, [property]);

  const foldedPasswordsRef = useRef("");
  useEffect(() => {
    if (showArriveTime) return;
    if (!propertyHasDoorPasswords(property)) return;
    if (foldedPasswordsRef.current === property.id) return;
    foldedPasswordsRef.current = property.id;
    onChange(foldDoorPasswordsIntoNotes(property));
  }, [onChange, property, showArriveTime]);

  const resetPropertyDraft = useCallback(() => {
    const empty = createEmptyProperty();
    onChange({
      ...empty,
      id: property.id,
    });
    setNoDeposit(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChange, property.id, noDepositControlled, onNoDepositChange]);

  const applyIntakeParsed = useCallback(
    (parsed: import("@/lib/intakeParse").IntakeParseResult) => {
      void import("@/lib/intakeParse").then(({ applyIntakeToProperty }) => {
        const applied = applyIntakeToProperty(propertyRef.current, parsed);
        if (!hasTeam) applied.workspaceShared = false;
        const next = structuredAddress ? syncUnitAddress(applied) : applied;
        onChange(next);
        // 명시한 무보증은 켜고, 양수 보증금이 들어오면 끈다. 월세액만 말한 경우는 그대로 둔다.
        if (parsed.depositNone) setNoDeposit(true);
        else if ((next.deposit ?? 0) > 0 || next.dealType !== "월세") setNoDeposit(false);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasTeam, onChange, noDepositControlled, onNoDepositChange, structuredAddress]
  );

  const intake = useIntakeApply({
    kind: "property",
    enabled: enableIntake,
    hasDraftContent: Boolean(
      highlightLoaded ||
        onlyDigits(property.tenantPhone ?? "").length >= 9 ||
        onlyDigits(property.landlordPhone ?? "").length >= 9 ||
        (property.notes ?? "").trim() ||
        (property.deposit ?? 0) > 0 ||
        noDepositOn ||
        (property.roomNo ?? "").trim() ||
        (property.buildingName ?? "").trim() ||
        !isPlaceholderAddress(property.address ?? "")
    ),
    onResetDraft: resetPropertyDraft,
    onApplyParsed: applyIntakeParsed,
    sourceClassName: "mb-3 space-y-1",
  });
  const showMissing = intake.filledFromIntake || highlightLoaded;

  const reorderList = allProperties ?? [];
  const canReorder =
    Boolean(onSwapWith) && (propertyCount ?? reorderList.length) > 1;

  const update = (patch: Partial<Property>) => {
    if (lockedListedId) {
      if (!("arriveTime" in patch) || Object.keys(patch).length !== 1) {
        setLockHintOpen(true);
        return;
      }
      onChange({ ...property, arriveTime: patch.arriveTime });
      return;
    }
    const next: Property = { ...property, ...patch };
    const parkingWasIncluded = propertyHasParkingInMaintenance(property);
    if (parkingWasIncluded &&
      (("parkingType" in patch && patch.parkingType !== "유") || patch.parkingFeeType === "별도")) {
      next.maintenanceIncludes = next.maintenanceIncludes.filter((item) => item !== "주차");
    }
    if (isBuildingType(next.roomType) || isLandType(next.roomType)) {
      next.dealType = "매매";
    }
    // 거래 유형이 바뀌거나 양수 보증금을 입력하면 무보증 확정은 해제한다.
    if (
      noDepositOn &&
      (property.dealType !== next.dealType || (next.deposit ?? 0) > 0)
    ) {
      setNoDeposit(false);
    }
    if (property.dealType !== next.dealType) {
      const money = applyDealTypeToMoney(
        property.dealType,
        next.dealType ?? "",
        {
          deposit: next.deposit,
          depositTo: next.deposit,
          monthlyRent: next.monthlyRent ?? 0,
          monthlyRentTo: next.monthlyRent ?? 0,
        }
      );
      next.deposit = money.deposit;
      next.monthlyRent = money.monthlyRent;
      if (!needsJeonseInsurance(next.dealType, next.roomType, next.deposit)) {
        next.insuranceType = undefined;
      }
      if (!needsMaintenanceFee(next.dealType, next.roomType)) {
        next.maintenanceFee = undefined;
        next.maintenanceIncludes = [];
      }
    } else if (next.dealType === "전세" || next.dealType === "매매") {
      next.monthlyRent = 0;
    }
    if (next.hasPartnerAgency) {
      next.tenantPhone = "";
      next.landlordPhone = "";
    }
    if (parkingWasIncluded && !propertyHasParkingInMaintenance(next) && !("parkingFeeType" in patch)) {
      next.parkingFeeType = "별도";
    }
    onChange(applyPropertyListingDefaults(next));
  };

  const updateAgency = (patch: Partial<Property["partnerAgency"]>) =>
    onChange({
      ...property,
      partnerAgency: { ...property.partnerAgency, ...patch },
    });

  const showContactFields = !property.hasPartnerAgency;
  // 신규 등록(slide)에서 매매·토지·건물(매매 고정)은 임대인 항목을 매도인으로 표시한다
  const sellerContactLabel =
    Boolean(slide) &&
    (property.dealType === "매매" ||
      property.roomType === "토지" ||
      property.roomType === "건물");
  const oneRoom = property.roomType === "원룸";
  const fixedRoomCount = oneRoom ? 1 : isRoomCountFixed(property.roomType) ? 2 : undefined;
  const countQuestion =
    typeQuestion === "roomCount" || typeQuestion === "bathroomCount"
      ? typeQuestion
      : !typeQuestion && slide === "type" && oneRoom ? "bathroomCount" : undefined;
  const showFixedCount = countQuestion === "bathroomCount" && fixedRoomCount !== undefined;
  const show = (group: PropertyGroup) => !slide || SLIDE_GROUP[slide] === group;
  const only = (id: PropertySlide) => !slide || slide === id;
  /** 신규 슬라이드 `조건` 장: 앞 질문을 마쳐야 아래에 다음 질문이 나타난다. */
  const visibleConds = slide === "conditions" ? visiblePropertyConditions(property) : [];
  const visibleCondKeys = visibleConds.join("|");
  const previousCondKeys = useRef(visibleCondKeys);
  useEffect(() => {
    const previous = previousCondKeys.current.split("|");
    previousCondKeys.current = visibleCondKeys;
    if (slide !== "conditions" || !previous.some(Boolean)) return;
    const added = visibleCondKeys.split("|").find((key) => key && !previous.includes(key));
    const field = added ? fieldRefs.current[added as PropertyFieldKey] : undefined;
    if (!field?.closest('[data-flow-current="true"]')) return;
    const frame = requestAnimationFrame(() => field.scrollIntoView({ block: "center", behavior: "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [slide, visibleCondKeys]);
  const cond = (id: ConditionId) =>
    !slide || (slide === "conditions" && visibleConds.includes(id));
  /** 기존 한 화면 폼의 그룹 구분선. 슬라이드에서는 구분선·위 여백을 쓰지 않는다. */
  const groupCls = navy
    ? "space-y-3"
    : slide
    ? "space-y-1.5"
    : "mt-2 space-y-1.5 border-t border-gray-200 pt-3";

  const toggleList = (key: "maintenanceIncludes" | "options", value: string) => {
    const current = property[key] ?? [];
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    update({ [key]: next });
    // 옵션을 고르면 응답은 있음 — 마지막 칩을 해제해도 이전 `없음`이 되살아나지 않고 미확정(있음, 옵션 필요)으로 남는다
    if (key === "options" && next.length > 0) setOptionsAnswer("있음");
  };

  const missingFields =
    validationActive || showMissing
      ? getMissingRequiredFields(property, {
          requireDong,
          requireArea,
          requireSize,
          noDepositConfirmed: noDepositOn,
          // 신규 단계형 등록에서만 옵션 있음/없음 응답을 필수로 본다(수정 화면의 저장된 빈 배열은 막지 않는다)
          requireOptionsAnswer: requireArea,
          requireMaintenance: requireArea,
          optionsNoneConfirmed: optionsToggleState(property.options, optionsAnswer).value === "없음",
        })
      : [];
  const isInvalid = (key: PropertyFieldKey) => missingFields.includes(key);

  useEffect(() => {
    if (!validationActive || !focusField) return;
    const el = fieldRefs.current[focusField];
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [validationActive, focusField]);

  const setFieldRef = (key: PropertyFieldKey) => (node: HTMLDivElement | null) => {
    fieldRefs.current[key] = node;
  };

  // 구조 주소 입력은 구·동과 실제 본번이 유효해진 뒤 같은 장 하단에 표시한다
  const [addressMain, setAddressMain] = useState(() =>
    parseJibunDetail(parseSeoulAddress(property.address).detail).main.trim()
  );
  const parsedAddress = parseSeoulAddress(property.address);
  const addressPicked = requireDong
    ? Boolean(parsedAddress.gu && parsedAddress.dong)
    : Boolean(parsedAddress.gu);
  const existingUnit = (property as PropertyWithUnit).unitAddress;
  // 자동 입력·기존 구조 주소·수정값이 이미 있으면 주소가 덜 채워져 있어도 감추지 않는다
  const unitHasContent = unitAddressHasContent(existingUnit);
  const showUnitFields = (addressPicked && Boolean(addressMain)) || unitHasContent;

  const moveInFrom =
    property.moveInFrom ||
    (property.moveInDate && /^\d{4}-\d{2}-\d{2}$/.test(property.moveInDate)
      ? property.moveInDate
      : "");
  const moveInSingle =
    property.moveInSingle ??
    Boolean(
      property.moveInFrom &&
        property.moveInTo &&
        property.moveInFrom === property.moveInTo
    );

  const isLand = isLandType(property.roomType);
  const isBuilding = isBuildingType(property.roomType);
  const hideResidentialExtras = skipsResidentialExtras(property.roomType);
  const showMaintenance = needsMaintenanceFee(
    isBuilding || isLand ? "매매" : property.dealType,
    property.roomType
  );
  const parkingIncludedInMaintenance = propertyHasParkingInMaintenance(property);
  const canIncludeParking = canIncludeParkingInMaintenance(property);
  const landUseZones = landUseZonesForCategory(property.landCategory);
  const landUseValue = property.landUse ?? "";
  const landUseOptions =
    landUseValue && !landUseZones.includes(landUseValue)
      ? [landUseValue, ...landUseZones]
      : landUseZones;

  const handleRoomTypeChange = (roomType: RoomType) => {
    // 신규 등록에서 같은 유형을 다시 고르면 기존 유효값을 지우지 않고 다음 질문으로만 이동한다.
    if (slide && typeQuestion === "roomType" && roomType === property.roomType) {
      onChoice?.("type");
      return;
    }
    const patch: Partial<Property> = {
      roomType,
      ...listingFieldsForRoomTypeChange(property.roomType, roomType),
    };
    if (roomType === "건물") {
      patch.unitCounts = property.unitCounts ?? { ...EMPTY_UNIT_COUNTS };
      patch.dealType = "매매";
      patch.monthlyRent = 0;
      patch.roomNo = "";
      patch.moveInFrom = "";
      patch.moveInTo = "";
      patch.moveInSingle = false;
      patch.moveInVacant = false;
      patch.moveInNegotiable = false;
      patch.moveInDate = "";
      patch.maintenanceIncludes = [];
    } else {
      patch.buildingKind = undefined;
    }
    if (skipsResidentialExtras(roomType)) {
      patch.maintenanceIncludes = [];
      patch.options = [];
      patch.petAllowed = "무";
      patch.loanAvailable = undefined;
      patch.insuranceType = undefined;
    }
    if (roomType === "토지") {
      patch.dealType = "매매";
      patch.roomNo = "";
      patch.parkingType = "유";
      patch.parkingFee = undefined;
      patch.moveInFrom = "";
      patch.moveInTo = "";
      patch.moveInSingle = false;
      patch.moveInVacant = false;
      patch.moveInNegotiable = false;
      patch.moveInDate = "";
    } else if (
      !slide &&
      roomType !== "건물" &&
      (isBuildingType(property.roomType) || isLandType(property.roomType))
    ) {
      patch.dealType = undefined;
    }
    if (needsRoomBathCounts(roomType)) {
      // 등록·수정 모두 고르지 않은 방·화장실 수는 채우지 않는다
      const kept = keptRoomBathCounts(roomType, property);
      patch.roomCount = kept.roomCount || undefined;
      patch.bathroomCount = kept.bathroomCount || undefined;
    } else if (typeQuestion === "roomType" && roomType === "원룸") {
      patch.roomCount = 1;
      patch.bathroomCount = property.roomType === roomType ? property.bathroomCount : undefined;
    } else {
      patch.roomCount = undefined;
      patch.bathroomCount = undefined;
    }
    if (!isUnitRoomType(roomType)) {
      patch.usableArea = undefined;
    }
    update(patch);
    if (typeQuestion === "roomType") onChoice?.("type");
  };

  const teamShareFields = showTeamShare ? (
    <>
      <TeamShareFormField
        value={property.workspaceShared}
        onChange={(next) => update({ workspaceShared: next })}
        hasTeam={hasTeam}
      />
      <SiteShareFormField
        value={property.partnerAgencyShared === true}
        onChange={(next) => update({ partnerAgencyShared: next })}
        siteShareBlocked={property.hasPartnerAgency}
      />
    </>
  ) : null;

  const memoField = (
    <TextArea
      label="추가내용"
      labelIcon={navy ? <RegIcon name="memo" /> : undefined}
      filledVariant={navy ? "field" : "plain"}
      value={property.notes ?? ""}
      onChange={(e) => update({ notes: e.target.value })}
      placeholder={propertyNotesPlaceholder(property.roomType)}
    />
  );

  const landFields = (
    <>
      <LandCategoryPicker
        value={property.landCategory ?? ""}
        onChange={(landCategory) =>
          update({
            landCategory,
            landUse: pruneLandUseForCategory(landCategory, property.landUse),
          })
        }
      />
      {needsLandUseZone(property.landCategory) ? (
        <LandSelectPicker
          label="용도지역"
          selectLabel="용도지역선택"
          title="용도지역 선택"
          description="지목에 맞는 용도지역을 선택하세요"
          value={landUseValue}
          options={landUseOptions}
          onChange={(landUse) => update({ landUse })}
        />
      ) : null}
      <LandAreaDualFields
        label="대지면적"
        pyeong={property.landArea}
        onChange={(landArea) => update({ landArea })}
      />
    </>
  );

  // 빨간 세로선은 지금 쓸 칸 하나에만 — 앞 금액을 마칠 때까지 뒤 칸은 기다린다
  const depositDone = (property.deposit ?? 0) > 0 || noDepositOn;
  const moneyDone = depositDone && (property.dealType !== "월세" || (property.monthlyRent ?? 0) > 0);

  const countValue = (count?: number) => (count ? `${count}개` : undefined);
  /** 새 디자인의 매물 정보 수정: 유형·방·화장실·평형을 창 없이 카드에서 바로 고른다 */
  const editTypeFields = navyEdit ? (
    <>
      <div ref={setFieldRef("roomType")}>
        <InlineChoice
          label="매물 유형"
          look={ROOM_LOOK}
          required
          withReselectHint
          keepOnReselect
          value={normalizeRoomType(property.roomType) ?? property.roomType}
          options={roomTypesForDeal(isBuilding || isLand ? "매매" : property.dealType ?? "")}
          onChange={handleRoomTypeChange}
          invalid={isInvalid("roomType")}
        />
      </div>
      {isBuilding ? (
        <div ref={setFieldRef("buildingKind")}>
          <InlineChoice
            label="건물 종류"
            required
            columns={1}
            keepOnReselect
            invalid={isInvalid("buildingKind")}
            value={normalizeBuildingKind(property.buildingKind) ?? property.buildingKind}
            options={BUILDING_KINDS}
            onChange={(next) =>
              update({
                buildingKind: next,
                unitCounts: pruneUnitCountsForKind(property.unitCounts, next),
              })
            }
          />
        </div>
      ) : null}
      {isLand ? <div className="space-y-3">{landFields}</div> : null}
      {needsRoomBathCounts(property.roomType) ? (
        <div className="grid grid-cols-2 items-start gap-2 [&>*:has([data-expanded-choices])]:col-span-full">
          <div ref={setFieldRef("roomCount")}>
            {isRoomCountFixed(property.roomType) ? (
              <FixedRoomCount count={2} required />
            ) : (
              <InlineChoice
                label="방 수"
                look={ROOM_COUNT_LOOK}
                required
                keepOnReselect
                compactSelected
                value={countValue(property.roomCount)}
                options={roomCountOptionsForType(property.roomType).map((count) => `${count}개`)}
                invalid={isInvalid("roomCount")}
                onChange={(next) => update({ roomCount: parseInt(next, 10) })}
              />
            )}
          </div>
          <div ref={setFieldRef("bathroomCount")}>
            <InlineChoice
              label="화장실 수"
              look={BATH_COUNT_LOOK}
              required={requireSize}
              keepOnReselect
              compactSelected
              value={countValue(property.bathroomCount)}
              options={bathroomCountOptionsForType(property.roomType).map((count) => `${count}개`)}
              invalid={isInvalid("bathroomCount")}
              onChange={(next) =>
                update({
                  bathroomCount: parseInt(next, 10),
                  ...(isRoomCountFixed(property.roomType) ? { roomCount: 2 } : {}),
                })
              }
            />
          </div>
        </div>
      ) : null}
      {isUnitRoomType(normalizeRoomType(property.roomType) ?? property.roomType) ? (
        <div ref={setFieldRef("usableArea")}>
          <LandAreaDualFields
            label="평형"
            labelNote="(약)"
            required={requireSize}
            invalid={isInvalid("usableArea")}
            pyeong={property.usableArea}
            onChange={(usableArea) => update({ usableArea })}
            pyeongPlaceholder="예) 10평"
          />
        </div>
      ) : null}
    </>
  ) : null;

  const schedulePasswordFields =
    showArriveTime && !isLand && (hasFloorPw || hasRoomPw) ? (
      <div className="grid grid-cols-2 gap-2">
        {hasFloorPw ? (
          <Input
            label="현관 비밀번호"
            value={property.floorPassword ?? ""}
            onChange={(e) => update({ floorPassword: e.target.value })}
            placeholder="예) 1234*"
          />
        ) : null}
        {hasRoomPw ? (
          <Input
            label="호실 비밀번호"
            value={property.roomPassword ?? property.password ?? ""}
            onChange={(e) =>
              update({ roomPassword: e.target.value, password: undefined })
            }
            placeholder="예) 5678*"
          />
        ) : null}
      </div>
    ) : null;

  const switchLabelClass = `flex min-h-[36px] items-center ${navy ? "gap-2 max-[349px]:gap-1.5" : "gap-1.5"} active:scale-95 transition-all duration-150`;
  const switchTextClass = navy
    ? "text-[14px] font-semibold tracking-[-0.03em] text-[#364962]"
    : "text-[13px] font-semibold text-gray-700";
  const negotiableSwitch = (
    <label className={switchLabelClass}>
      <CircleCheck
        checked={Boolean(property.moveInNegotiable)}
        onChange={(e) => {
          const on = e.target.checked;
          if (on) {
            update({
              moveInNegotiable: true,
              moveInVacant: false,
              moveInFrom: "",
              moveInTo: "",
              moveInSingle: false,
              moveInDate: "협의가능",
            });
            if (slide) onChoice?.("moveIn");
            return;
          }
          update({
            moveInNegotiable: false,
            moveInFrom: "",
            moveInTo: "",
            moveInSingle: false,
            moveInDate: "",
          });
        }}
      />
      <span className={switchTextClass}>
        협의가능
      </span>
    </label>
  );
  const singleSwitch = (
    <label className={switchLabelClass}>
      <CircleCheck
        checked={
          moveInSingle &&
          !property.moveInVacant &&
          !property.moveInNegotiable
        }
        onChange={(e) => {
          const on = e.target.checked;
          const to = on ? moveInFrom : "";
          update({
            moveInVacant: false,
            moveInNegotiable: false,
            moveInSingle: on,
            moveInFrom,
            moveInTo: to,
            moveInDate: formatMoveInRange(
              moveInFrom,
              to || undefined
            ),
          });
        }}
      />
      <span className={switchTextClass}>
        단일
      </span>
    </label>
  );
  const vacantSwitch = (
    <label className={switchLabelClass}>
      <CircleCheck
        checked={Boolean(property.moveInVacant)}
        onChange={(e) => {
          const on = e.target.checked;
          if (on) {
            update({
              moveInVacant: true,
              moveInNegotiable: false,
              moveInFrom: "",
              moveInTo: "",
              moveInSingle: false,
              moveInDate: "공실",
            });
            if (slide) onChoice?.("moveIn");
            return;
          }
          update({
            moveInVacant: false,
            moveInFrom: "",
            moveInTo: "",
            moveInSingle: false,
            moveInDate: "",
          });
        }}
      />
      <span className={switchTextClass}>
        공실
      </span>
    </label>
  );

  // 새 디자인에서는 단계 카드(등록)나 묶음 카드(수정)가 바탕이므로 카드를 겹치지 않는다
  const Shell = navy ? "div" : Card;

  if (lockedListedId) {
    return (
      <>
        <Card className="space-y-2.5 !border-2 !border-slate-300 !bg-slate-50 !p-3">
          {(showTitle || (canRemove && onRemove)) && (
            <div className="relative z-10 flex items-center justify-between gap-2">
              {showTitle ? (
                canReorder ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setMoveOpen(true);
                    }}
                    className="group relative z-10 flex min-h-[40px] items-center gap-1.5 rounded-xl px-1 py-0.5 text-left active:scale-[0.98] transition-transform"
                  >
                    <span className="text-lg font-bold text-gray-900 underline decoration-gray-300 underline-offset-4 group-hover:decoration-[#3182F6]">
                      {index + 1}번 매물
                    </span>
                    <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-[#3182F6]">
                      순서 변경
                    </span>
                  </button>
                ) : (
                  <h3 className="text-lg font-bold text-gray-900">
                    {index + 1}번 매물
                  </h3>
                )
              ) : (
                <span />
              )}
              {canRemove && onRemove ? (
                <Button type="button" variant="danger" onClick={onRemove}>
                  매물 삭제
                </Button>
              ) : null}
            </div>
          )}

          {canReorder ? (
            <SchedulePropertySwapModal
              open={moveOpen}
              onClose={() => setMoveOpen(false)}
              properties={reorderList.length > 0 ? reorderList : [property]}
              fromIndex={index}
              onSelect={(target) => onSwapWith?.(target)}
            />
          ) : null}

          {showArriveTime ? (
            <TimePicker
              label="물건예약시간"
              value={property.arriveTime ?? ""}
              onChange={(arriveTime) => update({ arriveTime })}
              timeFormat="hhmm"
            />
          ) : null}

          <button
            type="button"
            onClick={() => setLockHintOpen(true)}
            className="flex w-full items-start gap-2 rounded-xl border border-slate-300 bg-slate-200/70 px-3 py-2.5 text-left active:scale-[0.99] transition-transform"
          >
            <span
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-500 text-white"
              aria-hidden
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
                <path d="M17 9h-1V7a4 4 0 1 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2Zm-7-2a2 2 0 1 1 4 0v2h-4V7Zm7 12H7v-8h10v8Z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-extrabold text-slate-800">
                불러온 매물 · 수정할 수 없음
              </span>
              <span className="mt-0.5 block text-[12px] font-medium leading-snug text-slate-600">
                이 화면에서는 고칠 수 없습니다. 바꾸려면 매물 페이지에서 수정해
                주세요.
              </span>
            </span>
          </button>

          <div className="opacity-90">
            <PropertyBrief
              index={index}
              property={property}
              showTitle={false}
              showArriveTime={false}
              embedded
              omitEmpty
            />
          </div>
        </Card>

        <Modal
          open={lockHintOpen}
          onClose={() => setLockHintOpen(false)}
          position="center"
          dense
          title="수정할 수 없습니다"
          description="불러온 매물은 이 화면에서 고칠 수 없습니다. 내용을 바꾸려면 매물 페이지에서 수정해 주세요."
        >
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setLockHintOpen(false)}
            >
              닫기
            </Button>
            <Link href={`/properties/${lockedListedId}`} className="block">
              <Button type="button" fullWidth>
                매물 페이지로
              </Button>
            </Link>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <>
    {intake.overlay}
    {slide ? null : intake.sourceSection}
    <Shell
      className={
        navy
          ? "space-y-2.5"
          : [
              "space-y-2 !p-3",
              registrationSurface ? registrationSurfaceClass : "",
              showTitle
                ? "border-2 border-gray-200 shadow-md"
                : "",
            ].join(" ")
      }
    >
      {enableLoad && !slide && (
        <PropertyLoadPicker
          onSelect={(listed) => {
            intake.setFilledFromIntake(true);
            onChange(
              applyListedToProperty(
                property.id,
                listed,
                property.arriveTime ?? ""
              )
            );
          }}
        />
      )}

      {!slide && (showTitle || (canRemove && onRemove)) && (
        <div className="relative z-10 flex items-center justify-between gap-2">
          {showTitle ? (
            canReorder ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMoveOpen(true);
                }}
                className="group relative z-10 flex min-h-[40px] items-center gap-1.5 rounded-xl px-1 py-0.5 text-left active:scale-[0.98] transition-transform"
              >
                <span className="text-lg font-bold text-gray-900 underline decoration-gray-300 underline-offset-4 group-hover:decoration-[#3182F6]">
                  {index + 1}번 매물
                </span>
                <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-[#3182F6]">
                  순서 변경
                </span>
              </button>
            ) : (
              <h3 className="text-lg font-bold text-gray-900">
                {index + 1}번 매물
              </h3>
            )
          ) : (
            <span />
          )}
          {canRemove && onRemove && (
            <Button type="button" variant="danger" onClick={onRemove}>
              매물 삭제
            </Button>
          )}
        </div>
      )}

      {canReorder ? (
        <SchedulePropertySwapModal
          open={moveOpen}
          onClose={() => setMoveOpen(false)}
          properties={reorderList.length > 0 ? reorderList : [property]}
          fromIndex={index}
          onSelect={(target) => onSwapWith?.(target)}
        />
      ) : null}

      {showArriveTime && !slide && (
        <TimePicker
          label="물건예약시간"
          value={property.arriveTime ?? ""}
          onChange={(arriveTime) => update({ arriveTime })}
          timeFormat="hhmm"
          placeholder="00:00"
        />
      )}

      {show("contact") && (
      <EditorGroup card={navyEdit} className={navy ? "space-y-3" : "space-y-1.5"}>
        <label
          className={navy ? "flex items-center gap-2 border-b border-[#D3DEEC] pb-1.5" : [
            "flex min-h-[38px] items-center gap-3 rounded-xl border px-3.5",
            "active:scale-[0.99] transition-all duration-150",
            property.hasPartnerAgency
              ? "border-emerald-300 bg-emerald-50"
              : "border-gray-200 bg-[color:var(--idle-surface,var(--color-gray-50))]",
          ].join(" ")}
        >
          <CircleCheck
            accent="emerald"
            checked={property.hasPartnerAgency ?? false}
            onChange={(e) => {
              const on = e.target.checked;
              update({
                hasPartnerAgency: on,
                partnerAgency: on
                  ? property.partnerAgency
                  : { name: "", phone: "", dong: "" },
                ...(on
                  ? {
                      tenantPhone: "",
                      landlordPhone: "",
                      partnerAgencyShared: false,
                    }
                  : {}),
              });
            }}
          />
          <span
            className={navy ? "mr-auto flex items-center gap-1.5 text-[15px] font-bold tracking-[-0.03em] text-[#142D49]" : [
              "text-[15px] font-bold",
              property.hasPartnerAgency ? "text-emerald-800" : "text-gray-900",
            ].join(" ")}
          >
            {navy ? <RegIcon name="store" className="h-[18px] w-[18px] text-[#365D9A]" /> : null}
            협력 부동산 매물
          </span>
        </label>
        {property.hasPartnerAgency ? (
          <div className={navy ? "space-y-2.5" : "space-y-1.5"}>
            <div ref={setFieldRef("partnerName")}>
              <Input
                label="상호명"
                labelIcon={navy ? <RegIcon name="store" /> : undefined}
                className={navy ? "reg-pill" : undefined}
                required
                invalid={isInvalid("partnerName")}
                value={property.partnerAgency.name}
                onChange={(e) => updateAgency({ name: e.target.value })}
                placeholder="OO부동산"
                filledVariant="identity"
              />
            </div>
            <div className={navy ? "space-y-2.5" : "grid grid-cols-2 gap-2"}>
              <div ref={setFieldRef("partnerDong")} data-q-wait>
                <Input
                  label="소속 지역(동)"
                  labelIcon={navy ? <RegIcon name="pin" /> : undefined}
                  className={navy ? "reg-pill" : undefined}
                  value={property.partnerAgency.dong}
                  onChange={(e) => updateAgency({ dong: e.target.value })}
                  placeholder="성내동"
                  filledVariant="identity"
                />
              </div>
              <div ref={setFieldRef("partnerPhone")} data-q-wait={property.partnerAgency.name.trim() ? undefined : true}>
                <PhoneInput
                  label="연락처"
                  labelIcon={navy ? <RegIcon name="phone" /> : undefined}
                  required
                  invalid={isInvalid("partnerPhone")}
                  value={property.partnerAgency.phone}
                  onChange={(phone) => updateAgency({ phone })}
                  placeholder="02-1234-5678"
                  hint=""
                  filledVariant="identity"
                />
              </div>
            </div>
          </div>
        ) : null}

        {showContactFields ? (
          <div ref={setFieldRef("contacts")} className="space-y-1.5">
            <div className={navy ? undefined : "flex items-baseline gap-1.5"}>
              <p data-q-label className="shrink-0 text-[13px] font-semibold text-gray-600">
                {navy ? <RegIcon name="person" /> : null}
                연락처
                <span className={requiredStarClass}>*</span>
              </p>
              <p className={navy ? "text-[13px] font-semibold leading-[20px] tracking-[-0.03em] text-[#C32D31]" : "text-[11px] font-semibold leading-snug text-red-400"}>
                {slide && navy
                  ? `임차인 또는 ${sellerContactLabel ? "매도인" : "임대인"}을 선택해 주세요.`
                  : slide
                  ? `등록 전까지 임차인 또는 ${
                      sellerContactLabel ? "매도인" : "임대인"
                    } 중 한 곳이 필요합니다.`
                  : "임차인 또는 임대인 택1 필수 입니다."}
              </p>
            </div>
            {slide && contactFlow ? (
              (() => {
                const phones: Record<ContactRole, string | undefined> = {
                  tenant: property.tenantPhone,
                  landlord: property.landlordPhone,
                };
                const { state } = contactFlow;
                const phoneKey = (r: ContactRole) =>
                  r === "tenant" ? "tenantPhone" : "landlordPhone";
                const renderPhone = (r: ContactRole, placeholder: string) => (
                  <div key={r} data-registration-phone={r}>
                  <PhoneInput
                    labelIcon={navy ? <RegIcon name="phone" /> : undefined}
                    label={`${contactRoleLabel(r, sellerContactLabel)} 전화번호`}
                    value={formatPhoneInput(phones[r] ?? "")}
                    onChange={(v) => update({ [phoneKey(r)]: v })}
                    placeholder={placeholder}
                    invalid={isInvalid("contacts")}
                  />
                  </div>
                );
                const roles: ContactRole[] = ["tenant", "landlord"];
                return (
                  <div className="space-y-1.5">
                    <div
                      className="grid grid-cols-2 gap-1.5"
                      role="group"
                      aria-label="아는 연락처의 역할"
                    >
                      {roles.map((r) => {
                        const selected = state.first === r;
                        // 첫 번호를 이미 적은 뒤에는 역할을 바꿔 값이 뒤섞이지 않게 고정한다.
                        const locked =
                          state.first !== null &&
                          state.first !== r &&
                          (phones[state.first] ?? "").replace(/\D/g, "").length > 0;
                        return (
                          <button
                            key={r}
                            type="button"
                            aria-pressed={selected}
                            disabled={locked}
                            data-pick
                            data-round="yesno"
                            data-on={selected || undefined}
                            onClick={() =>
                              contactFlow.onChange({
                                first: r,
                                secondOpen: state.secondOpen && state.first === r,
                              })
                            }
                            className={[
                              "min-h-[44px] rounded-xl border px-3 text-[15px] font-bold transition-colors",
                              selected
                                ? "border-blue-500 bg-blue-50 text-blue-700"
                                : "border-gray-200 bg-white text-gray-800",
                              locked ? "opacity-40" : "",
                            ].join(" ")}
                          >
                            {navy && selected ? <RegIcon name="check" strokeWidth={3} /> : null}
                            {contactRoleLabel(r, sellerContactLabel)}
                          </button>
                        );
                      })}
                    </div>
                    {state.first
                      ? renderPhone(
                          state.first,
                          state.first === "tenant"
                            ? "예) 010-1234-5678"
                            : "예) 010-9876-5432"
                        )
                      : null}
                    {state.first && showSecondContact(state, phones) ? (
                      <>
                        <p className={navy ? "text-[13px] font-medium tracking-[-0.03em] text-[#52647C] [text-wrap:balance] [word-break:keep-all]" : "text-[12px] font-semibold text-gray-500"}>
                          다른 쪽 번호도 아시면 입력해 주세요. 없으면 비워 두세요.
                        </p>
                        {renderPhone(
                          contactOtherRole(state.first),
                          state.first === "tenant"
                            ? "예) 010-9876-5432"
                            : "예) 010-1234-5678"
                        )}
                      </>
                    ) : null}
                  </div>
                );
              })()
            ) : (
            <div className={navy ? "space-y-2.5" : "grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2"}>
              <PhoneInput
                labelIcon={navy ? <RegIcon name="phone" /> : undefined}
                label="임차인 전화번호"
                value={formatPhoneInput(property.tenantPhone ?? "")}
                onChange={(tenantPhone) => update({ tenantPhone })}
                placeholder="예) 010-1234-5678"
                invalid={isInvalid("contacts")}
              />
              <PhoneInput
                labelIcon={navy ? <RegIcon name="phone" /> : undefined}
                label={sellerContactLabel ? "매도인 전화번호" : "임대인 전화번호"}
                value={formatPhoneInput(property.landlordPhone ?? "")}
                onChange={(landlordPhone) => update({ landlordPhone })}
                placeholder="예) 010-9876-5432"
                invalid={isInvalid("contacts")}
              />
            </div>
            )}
            <p className={navy ? "px-[3px] text-[13px] font-medium leading-[19px] text-[#85511C] [text-wrap:balance] [word-break:keep-all]" : "rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold leading-snug text-amber-800"}>
              전화번호는 정확하지 않으면 원터치 전화 기능이 정상지원 되지
              않습니다.
            </p>
          </div>
        ) : null}
      </EditorGroup>
      )}

      {slide === "type" && (
      <div className="space-y-3">
        {(!typeQuestion || typeQuestion === "roomType") ? (
        <div ref={setFieldRef("roomType")}>
        <InlineChoice
          label="매물 유형"
          look={ROOM_LOOK}
          value={normalizeRoomType(property.roomType) ?? property.roomType}
          options={roomTypesForDeal(
            isBuilding || isLand ? "매매" : property.dealType ?? ""
          )}
          onChange={handleRoomTypeChange}
          invalid={isInvalid("roomType")}
          keepOnReselect={Boolean(typeQuestion)}
        />
        </div>
        ) : null}
        {isBuilding && (!typeQuestion || typeQuestion === "buildingKind") ? (
          <div ref={setFieldRef("buildingKind")}>
            <InlineChoice
              label="건물 종류"
              value={
                normalizeBuildingKind(property.buildingKind) ??
                property.buildingKind
              }
              options={BUILDING_KINDS}
              columns={1}
              keepOnReselect={Boolean(typeQuestion)}
              invalid={isInvalid("buildingKind")}
              onChange={(next) => {
                update({
                  buildingKind: next,
                  unitCounts: pruneUnitCountsForKind(property.unitCounts, next),
                });
                onChoice?.("type");
              }}
            />
          </div>
        ) : null}
        {isLand && (!typeQuestion || typeQuestion === "landDetails") ? (
          <div className="space-y-1.5">
            {landFields}
          </div>
        ) : null}
        {!typeQuestion && needsRoomBathCounts(property.roomType) ? (
          <div ref={setFieldRef("roomCount")}>
            <RoomBathCountGrids
              roomType={normalizeRoomType(property.roomType) ?? property.roomType}
              roomCount={property.roomCount}
              bathroomCount={property.bathroomCount}
              invalidRoomCount={isInvalid("roomCount")}
              noBathDefault
              onChange={({ roomCount, bathroomCount }) =>
                update({ roomCount, bathroomCount })
              }
            />
            {isInvalid("bathroomCount") ? (
              <p className={`mt-1 text-xs ${invalidHintClass}`}>
                화장실 수를 선택해 주세요
              </p>
            ) : null}
          </div>
        ) : null}
        {countQuestion ? (
          <div
            ref={setFieldRef(countQuestion)}
            className={showFixedCount ? "grid grid-cols-2 items-start gap-2 [&>[data-expanded-choices]]:col-span-full" : undefined}
          >
            {showFixedCount ? <FixedRoomCount count={fixedRoomCount} /> : null}
            <InlineChoice
              label={countQuestion === "roomCount" ? "방 수" : "화장실 수"}
              look={countQuestion === "roomCount" ? ROOM_COUNT_LOOK : BATH_COUNT_LOOK}
              value={property[countQuestion] ? `${property[countQuestion]}개` : undefined}
              options={(countQuestion === "roomCount" ? roomCountOptionsForType : bathroomCountOptionsForType)(
                property.roomType
              ).map((count) => `${count}개`)}
              invalid={isInvalid(countQuestion)}
              keepOnReselect
              compactSelected
              onChange={(value) => {
                update({ [countQuestion]: parseInt(value, 10) });
                if (typeQuestion) onChoice?.("type");
              }}
            />
          </div>
        ) : null}
        {isUnitRoomType(
          normalizeRoomType(property.roomType) ?? property.roomType
        ) &&
        (typeQuestion === "usableArea" || (!typeQuestion &&
          (!needsRoomBathCounts(property.roomType) || (property.bathroomCount ?? 0) > 0))) ? (
          <div ref={setFieldRef("usableArea")}>
            <LandAreaDualFields
              label="평형"
              labelNote="(약)"
              required
              invalid={isInvalid("usableArea")}
              pyeong={property.usableArea}
              onChange={(usableArea) => update({ usableArea })}
              pyeongPlaceholder="예) 10평"
            />
          </div>
        ) : null}
      </div>
      )}
      <EditorGroup card={navyEdit}>
      {editTypeFields}
      {!navyEdit && slide !== "type" && show("type") && (
      <div className={groupCls}>
        <div
          ref={setFieldRef("roomType")}
          className="space-y-1"
        >
        <div className="flex items-baseline justify-between gap-2">
          <p
            className={[
              "shrink-0 text-sm font-bold",
              isInvalid("roomType") ? invalidLabelClass : "text-gray-800",
            ].join(" ")}
          >
            매물유형
            <span className={requiredStarClass}>
              *
            </span>
          </p>
          {property.roomType ? (
            <p className={reselectHintClass}>
              {reselectHint(
                "매물유형",
                normalizeRoomType(property.roomType) ?? property.roomType
              )}
            </p>
          ) : null}
        </div>
        {isInvalid("roomType") ? (
          <p className={`text-xs ${invalidHintClass}`}>미입력</p>
        ) : null}
        <ModalChoice
          label="매물 유형"
          hideLabel
          invalid={isInvalid("roomType")}
          value={
            normalizeRoomType(property.roomType) ?? property.roomType
          }
          options={roomTypesForDeal(
            isBuilding || isLand ? "매매" : property.dealType ?? ""
          )}
          onChange={handleRoomTypeChange}
          columns={4}
          keepOpen={(type) => needsRoomBathCounts(type)}
          open={roomTypeOpen}
          onOpenChange={setRoomTypeOpen}
          extra={
            <RoomBathCountGrids
              roomType={
                normalizeRoomType(property.roomType) ?? property.roomType
              }
              roomCount={property.roomCount}
              bathroomCount={property.bathroomCount}
              invalidRoomCount={isInvalid("roomCount")}
              noBathDefault={requireSize}
              onChange={({ roomCount, bathroomCount }) =>
                update({ roomCount, bathroomCount })
              }
            />
          }
        />
        {isBuilding ? (
          <div ref={setFieldRef("buildingKind")} className="pt-1.5">
            <ModalChoice
              label="건물 종류"
              required
              invalid={isInvalid("buildingKind")}
              value={
                normalizeBuildingKind(property.buildingKind) ??
                property.buildingKind
              }
              options={BUILDING_KINDS}
              onChange={(next) => {
                update({
                  buildingKind: next,
                  unitCounts: pruneUnitCountsForKind(
                    property.unitCounts,
                    next
                  ),
                });
                onChoice?.("type");
              }}
              columns={1}
            />
          </div>
        ) : null}
        {isLand ? (
          <div className="space-y-1.5 pt-1.5">
            {landFields}
          </div>
        ) : null}
        </div>
      <div ref={(node) => { setFieldRef("roomCount")(node); setFieldRef("bathroomCount")(node); }}>
        <RoomBathCountFields
          roomType={
            normalizeRoomType(property.roomType) ?? property.roomType
          }
          roomCount={property.roomCount}
          bathroomCount={property.bathroomCount}
          invalidRoomCount={isInvalid("roomCount")}
          requireBathCount={requireSize}
          noBathDefault={requireSize}
          invalidBathCount={isInvalid("bathroomCount")}
          onEdit={() => setRoomTypeOpen(true)}
          onChange={({ roomCount, bathroomCount }) =>
            update({ roomCount, bathroomCount })
          }
        />
      </div>
      {isUnitRoomType(
        normalizeRoomType(property.roomType) ?? property.roomType
      ) ? (
        <div ref={setFieldRef("usableArea")}>
          <LandAreaDualFields
            label="평형"
            labelNote="(약)"
            required={requireSize}
            invalid={isInvalid("usableArea")}
            pyeong={property.usableArea}
            onChange={(usableArea) => update({ usableArea })}
            pyeongPlaceholder="예) 10평"
          />
        </div>
      ) : null}
      </div>
      )}

      {show("deal") && (
      <div className={groupCls}>
        {!slide && !navy && <p className="text-sm font-bold text-gray-800">금액 & 조건</p>}
        {only("deal") && !(slide && (isBuilding || isLand)) && (
        <div className={slide || navy ? undefined : "border-b border-gray-200 pb-3"}>
        <div ref={setFieldRef("dealType")}>
          <DealTypeToggle
            label="거래종류"
            required
            invalid={isInvalid("dealType")}
            value={
              isBuilding || isLand ? "매매" : property.dealType ?? ""
            }
            keepOnReselect={Boolean(slide) || navyEdit}
            onChange={(dealType) => {
              update({ dealType: dealType || undefined });
              // 신규 등록: 거래가 확정되면 다음 질문을 연다
              if (slide && dealType) onChoice?.("deal");
            }}
            types={
              isBuilding || isLand ? (["매매"] as const) : undefined
            }
          />
        </div>
        </div>
        )}
        {only("money") && (
        <EditorGroup card={false} className={navy ? MONEY_STACK : undefined}>
        <div
          className={
            navy
              ? MONEY_STACK
              : property.dealType === "월세" && !isBuilding && !isLand
              ? slide
                ? "space-y-3" // 신규 슬라이드: 보증금 위·월세 아래 전폭
                : "grid grid-cols-2 gap-2"
              : undefined
          }
        >
          <div ref={setFieldRef("deposit")}>
            <ManAmountInput
              single
              label={
                property.dealType === "매매" || isBuilding || isLand
                  ? "매매가"
                  : slide === "money" && !property.dealType
                    ? "금액"
                    : "보증금"
              }
              invalid={isInvalid("deposit")}
              value={property.deposit || 0}
              zeroMode={
                property.dealType === "월세" && !isBuilding && !isLand
                  ? { active: noDepositOn }
                  : undefined
              }
              onChange={(deposit, explicitZero) => {
                if (property.dealType === "월세" && !isBuilding && !isLand) {
                  // 명시적 0 입력만 무보증 확정 — 공란 삭제·양수 입력은 해제
                  update(
                    explicitZero
                      ? { deposit: 0, insuranceType: undefined }
                      : { deposit }
                  );
                  setNoDeposit(explicitZero);
                  return;
                }
                update({ deposit });
              }}
              placeholder="예) 1억 → 10000"
              required
            />
          </div>
          {property.dealType === "월세" && !isBuilding && !isLand && (
            <div ref={setFieldRef("monthlyRent")} data-q-wait={depositDone ? undefined : true}>
              <ManWonInput
                label="월세"
                required
                invalid={isInvalid("monthlyRent")}
                value={property.monthlyRent || undefined}
                onChange={(monthlyRent) =>
                  update({ monthlyRent: monthlyRent ?? 0 })
                }
                placeholder="예) 50"
              />
            </div>
          )}
        </div>
        {showMaintenance ? (
          <div ref={setFieldRef("maintenance")} data-q-wait={moneyDone ? undefined : true} className={navy ? undefined : "grid grid-cols-2 gap-2"}>
            <ManWonInput
              label="관리비"
              allowEmpty
              required={requireArea}
              invalid={isInvalid("maintenance")}
              value={property.maintenanceFee}
              onChange={(maintenanceFee) => {
                if (maintenanceFee == null) {
                  update({
                    maintenanceFee: undefined,
                    maintenanceIncludes: [],
                  });
                  return;
                }
                update({
                  maintenanceFee,
                  ...(maintenanceFee > 0 ? {} : { maintenanceIncludes: [] }),
                });
              }}
              placeholder="예) 10"
            />
          </div>
        ) : null}
        {showMaintenance &&
          !hideResidentialExtras &&
          (property.maintenanceFee ?? 0) > 0 && (
          <div data-q data-q-wait={moneyDone ? undefined : true} data-done={property.maintenanceIncludes.length > 0 || undefined}>
            <p data-q-label className="mb-1.5 text-[13px] font-semibold text-gray-600">
              관리비 포함 항목
            </p>
            <div className={navy ? "grid grid-cols-4 gap-1.5" : "flex flex-wrap gap-1.5"}>
              {MAINTENANCE_OPTIONS.map((opt) => (
                <ChipToggle
                  key={opt}
                  look="fee"
                  label={opt}
                  active={property.maintenanceIncludes.includes(opt)}
                  onClick={() => toggleList("maintenanceIncludes", opt)}
                />
              ))}
            </div>
          </div>
        )}
        </EditorGroup>
        )}
      </div>
      )}
      </EditorGroup>

      {show("place") && (
      <EditorGroup card={navyEdit} className={groupCls}>
        {!slide && !navy && <p className="text-sm font-bold text-gray-800">위치 / 현장</p>}
        {only("address") && (
        <>
        <div ref={setFieldRef("address")}>
          <SeoulAddressField
            required
            requireDong={requireDong}
            invalid={isInvalid("address")}
            value={property.address}
            onChange={(address) => update({ address })}
            onJibunMainChange={setAddressMain}
          />
        </div>
        <p className={navy ? "rounded-[11px] bg-[#FFF6E5] px-3 py-2 text-[13px] font-medium leading-[19px] text-[#7A4A0C] [text-wrap:balance] [word-break:keep-all]" : "rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold leading-snug text-amber-800"}>
          구·동·지번이 정확하지 않으면 원터치네비 기능이 정상지원 되지
          않습니다.
        </p>
        {showArriveTime && isBuilding ? schedulePasswordFields : null}
        </>
        )}
        {!isLand && !isBuilding && (
          <>
          {only("address") && structuredAddress && showUnitFields && (
          <div data-registration-unit-address>
          <PropertyUnitAddressField
            unit={(property as PropertyWithUnit).unitAddress}
            buildingName={property.buildingName}
            roomNo={property.roomNo}
            alwaysTextKeyboard={slide === "address"}
            keepDongInPlace={slide === "address"}
            validationActive={validationActive}
            onChange={(unit) => {
              const composed = composeUnitAddress(unit);
              onChange({
                ...property,
                ...composed,
                unitAddress: unit,
              } as PropertyWithUnit);
            }}
          />
          </div>
          )}
          {only("address") && !structuredAddress && (
          <Input
            label="나머지 주소"
            value={composeRestAddress(property.buildingName, property.roomNo)}
            onChange={(e) =>
              update({ roomNo: e.target.value, buildingName: "" })
            }
            onBlur={(e) => {
              const next = splitRestAddress(e.target.value);
              if (
                next.buildingName !== (property.buildingName ?? "") ||
                next.roomNo !== (property.roomNo ?? "")
              ) {
                update(next);
              }
            }}
            placeholder="예) 힐스테이트 ooo동 ooo호"
          />
          )}
          {schedulePasswordFields}
          {only("moveIn") && (
          <div
            ref={setFieldRef("moveIn")}
            className={slide ? undefined : navy ? "border-t border-[#E6EBF2] pt-3" : "border-t border-gray-200 pt-3"}
          >
          <div
            className="space-y-1"
            data-q
            data-done={property.moveInNegotiable || property.moveInVacant || moveInFrom ? true : undefined}
          >
            <div className={navy ? undefined : "flex flex-col gap-0.5 min-[380px]:flex-row min-[380px]:items-center min-[380px]:justify-between min-[380px]:gap-2"}>
              <p
                data-q-label
                className={[
                  "text-[13px] font-semibold",
                  isInvalid("moveIn") ? invalidLabelClass : "text-gray-600",
                ].join(" ")}
              >
                {slide ? "입주 가능일" : "임대희망일"}
                <span className={requiredStarClass}>*</span>
              </p>
              <div className={`flex flex-nowrap items-center justify-end whitespace-nowrap ${navy ? "gap-x-3.5 max-[349px]:gap-x-[11px]" : "gap-x-2.5"}`}>
                {negotiableSwitch}
                {navy ? vacantSwitch : singleSwitch}
                {navy ? singleSwitch : vacantSwitch}
              </div>
            </div>
            {isInvalid("moveIn") ? (
              <p className={`text-xs ${invalidHintClass}`}>미입력</p>
            ) : null}
            {property.moveInNegotiable ? (
              <div
                data-pick
                data-on
                className={[
                  "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px]",
                  controlStatusClass({ filled: true }),
                ].join(" ")}
              >
                협의가능
                {navy ? <RegTick /> : null}
              </div>
            ) : property.moveInVacant ? (
              <div
                data-pick
                data-on
                className={[
                  "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px]",
                  controlStatusClass({ filled: true }),
                ].join(" ")}
              >
                공실
                {navy ? <RegTick /> : null}
              </div>
            ) : moveInSingle ? (
              <DatePicker
                label=""
                required
                invalid={isInvalid("moveIn")}
                value={moveInFrom}
                onChange={(next) => {
                  update({
                    moveInVacant: false,
                    moveInNegotiable: false,
                    moveInSingle: true,
                    moveInFrom: next,
                    moveInTo: next,
                    moveInDate: next ? formatMoveInRange(next, next) : "",
                  });
                  // 날짜 선택기의 확정 콜백에서만 호출된다(후보 선택·취소는 해당 없음).
                  if (slide && next) onChoice?.("moveIn");
                }}
                placeholder="단일 날짜 선택"
              />
            ) : (
              <DateRangePicker
                label=""
                required
                invalid={isInvalid("moveIn")}
                placeholder="기간 선택 (시작일 ~ 종료일)"
                from={moveInFrom}
                to={property.moveInTo || ""}
                onChange={({ from, to }) => {
                  const single = Boolean(from && (!to || from === to));
                  const end = single ? from : to;
                  update({
                    moveInVacant: false,
                    moveInNegotiable: false,
                    moveInSingle: single,
                    moveInFrom: from,
                    moveInTo: end,
                    moveInDate: formatMoveInRange(from, end || undefined),
                  });
                  if (slide && from) onChoice?.("moveIn");
                }}
              />
            )}
          </div>
          </div>
          )}
          </>
        )}
      </EditorGroup>
      )}

      {show("extra") && (
      <>
      {isBuilding && (
        <EditorGroup card={navyEdit} className={groupCls}>
          {only("buildingInfo") && (
          <div data-q-wait>
          <BuildingLandFields
            property={property}
            onChange={update}
          />
          </div>
          )}
          <div className={navy ? "space-y-[11px]" : "mt-3 space-y-1.5"}>
            {cond("loan") && (
            <div ref={setFieldRef("loan")}>
              <OptionToggle
                label="대출"
                labelIcon={<RegIcon name="loan" />}
                required
                invalid={isInvalid("loan")}
                columns={2}
                keepLayout
                value={availFromYesNo(property.loanAvailable)}
                options={AVAIL_TOGGLE}
                onChange={(next) => {
                  update({ loanAvailable: yesNoFromAvail(next) || undefined });
                }}
              />
            </div>
            )}
            {cond("elevator") && (
            <div ref={setFieldRef("elevator")}>
            <OptionToggle
              label="엘리베이터"
              labelIcon={<RegIcon name="elevator" />}
              required
              invalid={isInvalid("elevator")}
              columns={2}
              keepLayout
              value={elevatorFromBoolean(property.elevator)}
              options={ELEVATOR_TOGGLE}
              onChange={(v) => {
                const next = booleanFromElevator(v);
                update({ elevator: next });
              }}
            />
            </div>
            )}
            {only("memo") && (
            <>
            <div>
              {memoField}
            </div>
            {teamShareFields}
            </>
            )}
          </div>
        </EditorGroup>
      )}

      {isLand && only("memo") && (
        <EditorGroup card={navyEdit} className={groupCls}>
          <div>
            {memoField}
          </div>
          {teamShareFields}
        </EditorGroup>
      )}

      {!isLand && !isBuilding && (
        <EditorGroup card={navyEdit} className={slide ? `flex flex-col ${navy ? "gap-[11px]" : "gap-1.5"}` : groupCls}>
          {!slide && <p className={navy ? "text-[16px] font-extrabold text-[#142D49]" : "text-sm font-bold text-gray-800"}>기타</p>}
          {!hideResidentialExtras && cond("options") && (
            <div data-condition="options" ref={setFieldRef("options")} className={slide ? "order-5 space-y-1.5" : undefined}>
              {slide ? (
                <OptionToggle
                  label="옵션"
                  labelIcon={<RegIcon name="options" />}
                  required={requireArea}
                  invalid={isInvalid("options")}
                  columns={2}
                  keepLayout
                  value={optionsToggleState(property.options, optionsAnswer).value}
                  options={["있음", "없음"] as const}
                  onChange={(next) => {
                    setOptionsAnswer(next as OptionsAnswer);
                    if (next === "없음") {
                      update({ options: [] });
                      onChoice?.("conditions");
                    }
                  }}
                />
              ) : (
                <p data-q-label className="mb-1.5 text-[13px] font-semibold text-gray-600">
                  {navy ? <RegIcon name="options" /> : null}
                  옵션
                </p>
              )}
              {!slide || optionsToggleState(property.options, optionsAnswer).showChips ? (
              <div className="flex flex-wrap gap-1.5">
                {PROPERTY_OPTIONS.map((opt) => (
                  <ChipToggle
                    key={opt}
                    label={opt}
                  active={property.options.includes(opt)}
                  onClick={() => toggleList("options", opt)}
                  />
                ))}
              </div>
              ) : null}
            </div>
          )}
          {!hideResidentialExtras && cond("loan") && (
            <div data-condition="loan" ref={setFieldRef("loan")} className={slide ? "order-1" : undefined}>
              <OptionToggle
                label="대출"
                labelIcon={<RegIcon name="loan" />}
                required
                invalid={isInvalid("loan")}
                columns={2}
                keepLayout
                value={availFromYesNo(property.loanAvailable)}
                options={AVAIL_TOGGLE}
                onChange={(next) => {
                  update({ loanAvailable: yesNoFromAvail(next) || undefined });
                }}
              />
            </div>
          )}
          {!hideResidentialExtras && cond("insurance") &&
            needsJeonseInsurance(property.dealType, property.roomType, property.deposit) && (
            <div data-condition="insurance" ref={setFieldRef("insurance")} className={slide ? "order-2" : undefined}>
              <OptionToggle
                label="전세보증보험 가입 가능 여부"
                labelIcon={<RegIcon name="insurance" />}
                required
                invalid={isInvalid("insurance")}
                columns={2}
                keepLayout
                value={availFromYesNo(property.insuranceType)}
                options={AVAIL_TOGGLE}
                onChange={(next) => {
                  update({ insuranceType: yesNoFromAvail(next) || undefined });
                }}
              />
            </div>
          )}
          {cond("parking") && (
          <div data-condition="parking" ref={setFieldRef("parking")} className={slide ? "order-3" : undefined}>
            {!propertySkipsParkingSelection(
              property.roomType,
              property.dealType
            ) ? (
            <OptionToggle
              label="주차"
              labelIcon={<RegIcon name="parking" />}
              required
              invalid={isInvalid("parking")}
              columns={2}
              keepLayout
              value={availFromYesNo(property.parkingType)}
              options={AVAIL_TOGGLE}
              onChange={(next) => {
                const parkingType = yesNoFromAvail(next);
                if (!parkingType) {
                  update({ parkingType: undefined, parkingFee: undefined });
                  return;
                }

                update({
                  parkingType,
                  parkingFeeType:
                    parkingType === "유"
                      ? property.parkingFee != null && property.parkingFee > 0
                        ? "별도"
                        : property.parkingFeeType === "포함"
                          ? "포함"
                          : "별도"
                      : property.parkingFeeType,
                  parkingFee:
                    parkingType === "유" ? property.parkingFee : undefined,
                });
              }}
            />
            ) : null}
          </div>
          )}
          {cond("parking") && property.parkingType === "유" &&
            !propertySkipsParkingSelection(
              property.roomType,
              property.dealType
            ) && (
            <div className={slide ? "order-3 space-y-1" : "space-y-1"} data-q data-q-wait>
              <div className="flex items-center justify-between gap-2">
                <p data-q-label className="text-[13px] font-semibold text-gray-600">
                  {navy ? <RegIcon name="card" /> : null}
                  주차비
                </p>
                {showMaintenance && !hideResidentialExtras ? (
                  <label className="flex items-center gap-2 active:scale-95 transition-all duration-150">
                    <CircleCheck
                      checked={parkingIncludedInMaintenance}
                      disabled={!canIncludeParking}
                      onChange={() => toggleList("maintenanceIncludes", "주차")}
                    />
                    <span className="text-[14px] font-semibold text-gray-700">
                      {canIncludeParking ? "관리비 포함" : "관리비 입력 후 포함 선택"}
                    </span>
                  </label>
                ) : null}
              </div>
              {parkingIncludedInMaintenance ? (
                <div
                  data-pick
                  data-on
                  className={[
                    "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px] font-medium",
                    controlStatusClass({ filled: true }),
                  ].join(" ")}
                >
                  관리비 포함
                  {navy ? <RegTick /> : null}
                </div>
              ) : (
                <ManWonInput
                  label=""
                  ariaLabel="주차비"
                  allowEmpty
                  value={property.parkingFee}
                  onChange={(parkingFee) =>
                    update({
                      parkingFeeType: "별도",
                      parkingFee,
                    })
                  }
                  placeholder={property.parkingFeeType === "포함" ? "별도 주차비 없음" : "예) 10"}
                />
              )}
            </div>
          )}
          {cond("elevator") && !propertySkipsElevatorSelection(property.roomType) ? (
          <div data-condition="elevator" ref={setFieldRef("elevator")} className={slide ? "order-4" : undefined}>
          <OptionToggle
            label="엘리베이터"
            labelIcon={<RegIcon name="elevator" />}
            required
            invalid={isInvalid("elevator")}
            columns={2}
            keepLayout
            value={elevatorFromBoolean(property.elevator)}
            options={ELEVATOR_TOGGLE}
            onChange={(v) => {
              const next = booleanFromElevator(v);
              update({ elevator: next });
            }}
          />
          </div>
          ) : null}
          {only("memo") && (
          <>
          <div>
            {memoField}
          </div>
          {teamShareFields}
          </>
          )}
        </EditorGroup>
      )}
      </>
      )}
    </Shell>
    {intake.modals}
    </>
  );
}
