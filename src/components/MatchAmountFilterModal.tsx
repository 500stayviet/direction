"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  AMOUNT_STAGES,
  AMOUNT_STAGE_LABELS,
  filterForStage,
  roundWishPriceRangeForDisplay,
  selectionForStage,
  stageOfFilter,
  stageRangeParts,
  type AmountStage,
  type MatchAmountFilter,
  type MatchAmountSelection,
  type MatchFilterKind,
  type StageFilterBasis,
  type StageFilterField,
} from "@/lib/matchAmountFilter";

const GRID = "grid grid-cols-[3.6rem_minmax(0,1fr)_minmax(0,1fr)]";

/** 한 줄에 안 들어가면 "~" 뒤에서만 줄을 나눈다(숫자·단위 중간에서는 나누지 않는다). */
function RangeText({ from, to }: ReturnType<typeof stageRangeParts>) {
  return (
    <>
      <span className="inline-block whitespace-nowrap">{from}</span>
      {to === null ? null : (
        <>
          <wbr />
          <span className="inline-block whitespace-nowrap">{to}</span>
        </>
      )}
    </>
  );
}

function AmountRow({
  id,
  label,
  field,
  stage,
  roundWishPrice = false,
}: {
  id: string;
  label: string;
  field: StageFilterField;
  stage: AmountStage;
  roundWishPrice?: boolean;
}) {
  const value = "py-3 px-1 text-right font-extrabold leading-[1.3] tracking-[-0.04em]";
  const base = stageRangeParts(field.wish);
  const range = field.stages[stage];
  const displayedRange = roundWishPrice ? roundWishPriceRangeForDisplay(range, field.wish.min) : range;
  const adjusted = stageRangeParts(displayedRange);
  if (displayedRange.min !== range.min || displayedRange.max !== range.max) {
    adjusted.from = `약\u00a0${adjusted.from}`;
  }
  // 긴 숫자도 열을 벗어나지 않도록 두 열에서 가장 긴 구간을 기준으로 같은 크기를 쓴다.
  const longest = Math.max(
    ...[base.from, base.to, adjusted.from, adjusted.to].map((part) => {
      if (!part) return 0;
      const digits = part.replace(/[^0-9]/g, "").length;
      const narrow = part.replace(/[^,\u00a0]/g, "").length;
      return digits * 0.62 + narrow * 0.32 + part.length - digits - narrow;
    })
  );
  const valueStyle = {
    fontSize: `min(clamp(15px, 5.1cqw, 19px), calc((50cqw - 1.8rem - 12px) / ${longest}))`,
  };
  return (
    <div data-testid={`amount-row-${id}`} className={`${GRID} items-center rounded-xl bg-[#f6f7f9]`}>
      <span className="whitespace-nowrap py-3 pl-2.5 text-[15px] font-extrabold text-gray-800">
        {label}
      </span>
      <span data-testid={`amount-base-${id}`} className={`${value} text-gray-600`} style={valueStyle}>
        <RangeText {...base} />
      </span>
      <span
        data-testid={`amount-range-${id}`}
        className={`${value} pr-2 text-[#1b64da]`}
        style={valueStyle}
      >
        <RangeText {...adjusted} />
      </span>
    </div>
  );
}

function stageNote(detail: MatchFilterKind, isRent: boolean): string {
  if (detail === "property") return "희망 금액 차이가 더 큰 고객도 함께 보여요.";
  return isRent
    ? "보증금이 낮은 매물은 월세가 높거나 상태가 다를 수 있어요."
    : "금액이 낮은 매물은 상태가 다를 수 있어요.";
}

function ModalBody({
  detail,
  dealType,
  basis,
  saved,
  selection,
  onApply,
  onClose,
}: {
  detail: MatchFilterKind;
  dealType: string;
  basis: StageFilterBasis;
  saved: MatchAmountFilter | null;
  selection?: MatchAmountSelection;
  onApply: (filter: MatchAmountFilter | null, selection?: MatchAmountSelection) => void;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<AmountStage>(() => stageOfFilter(basis, saved, selection));
  const depositLabel = dealType === "매매" ? "매매가" : "보증금";
  const hasRows = !!basis.deposit || !!basis.monthlyRent;

  const apply = () => {
    if (!hasRows) return;
    onApply(filterForStage(basis, stage), selectionForStage(basis, stage));
    onClose();
  };

  return (
    <Modal
      open
      title="금액 조정"
      onClose={onClose}
      showClose={false}
      footer={
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="min-w-0 flex-1 whitespace-nowrap" onClick={onClose}>
            닫기
          </Button>
          <Button
            type="button"
            className="flex-[2.2] whitespace-nowrap"
            disabled={!hasRows}
            onClick={apply}
          >
            이 범위로 다시 찾기
          </Button>
        </div>
      }
    >
      <div className="pb-2">
        <div
          role="radiogroup"
          aria-label="조회 범위 단계"
          className="mb-3 mt-1 flex gap-0.5 rounded-[10px] bg-gray-100 p-[3px]"
        >
          {AMOUNT_STAGES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === stage}
              data-testid={`amount-stage-${s}`}
              onClick={() => setStage(s)}
              className={[
                "h-8 flex-1 whitespace-nowrap rounded-[7px] px-2 text-[13px] transition-colors",
                s === stage
                  ? "bg-white font-extrabold text-[#3182F6] shadow-sm"
                  : "font-semibold text-gray-400",
              ].join(" ")}
            >
              {AMOUNT_STAGE_LABELS[s]}
            </button>
          ))}
        </div>

        {hasRows ? (
          <div className="flex flex-col gap-1.5" style={{ containerType: "inline-size" }}>
            <div className={`${GRID} -mb-0.5 text-[13px] font-bold`}>
              <span />
              <span className="px-1 text-right text-gray-500">기준금액</span>
              <span className="px-1 pr-2 text-right text-[#1b64da]">조정금액</span>
            </div>
            {basis.deposit ? (
              <AmountRow
                id="deposit"
                label={depositLabel}
                field={basis.deposit}
                stage={stage}
                roundWishPrice={detail === "property"}
              />
            ) : null}
            {basis.monthlyRent ? (
              <AmountRow id="rent" label="월세" field={basis.monthlyRent} stage={stage} />
            ) : null}
          </div>
        ) : (
          <p className="rounded-xl bg-[#f6f7f9] px-3 py-4 text-sm text-gray-500">
            기준이 되는 금액이 없어 조회 범위를 바꿀 수 없어요.
          </p>
        )}

        {stage > 1 && hasRows ? (
          <p className="mt-2.5 rounded-[9px] bg-amber-50 px-2.5 py-1.5 text-[11.5px] leading-[1.45] text-amber-900">
            {stageNote(detail, !!basis.monthlyRent)}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

export function MatchAmountFilterModal(props: {
  open: boolean;
  detail: MatchFilterKind;
  dealType: string;
  basis: StageFilterBasis;
  saved: MatchAmountFilter | null;
  selection?: MatchAmountSelection;
  onApply: (filter: MatchAmountFilter | null, selection?: MatchAmountSelection) => void;
  onClose: () => void;
}) {
  // 열 때마다 새로 마운트해 닫기(미적용 선택)가 버려지고 마지막 적용 단계로 시작한다.
  if (!props.open) return null;
  return <ModalBody {...props} />;
}

/** 매칭 제목 오른쪽 — 결과가 0건이어도 항상 같은 자리에 둔다. */
export function MatchAmountFilterButtons({
  active,
  onOpen,
  onShowDefault,
}: {
  active: boolean;
  onOpen: () => void;
  onShowDefault: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      {active ? (
        <button
          type="button"
          onClick={onShowDefault}
          className="text-xs font-semibold text-gray-500 underline"
        >
          기본 결과 보기
        </button>
      ) : null}
      <button
        type="button"
        onClick={onOpen}
        className={[
          "rounded-full border px-3 py-1 text-xs font-semibold",
          active
            ? "border-[#3182F6] bg-blue-50 text-[#3182F6]"
            : "border-gray-200 bg-white text-gray-700",
        ].join(" ")}
      >
        금액 조정
      </button>
    </div>
  );
}

export function DetailMatchHeading({
  title,
  count,
  countTestId,
  active,
  onOpen,
  onShowDefault,
}: {
  title: string;
  count: number | null;
  countTestId: string;
  active: boolean;
  onOpen: () => void;
  onShowDefault: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 px-1" data-testid="detail-match-heading">
      <div className="flex min-w-[165px] flex-1 items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-gray-800">{title}</h2>
        {count !== null ? (
          <span
            data-testid={countTestId}
            className="inline-flex h-[22px] shrink-0 items-center rounded-md border border-gray-300 bg-white px-2 text-[11px] font-bold leading-none text-gray-500"
          >
            {`총 매칭 ${count}건`}
          </span>
        ) : null}
      </div>
      <div className="ml-auto">
        <MatchAmountFilterButtons active={active} onOpen={onOpen} onShowDefault={onShowDefault} />
      </div>
    </div>
  );
}
