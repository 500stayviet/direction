"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatManReadable } from "@/lib/format";
import {
  isBoundActive,
  parseAmountBound,
  sameBound,
  wideningNotices,
  type AmountBound,
  type MatchAmountFilter,
  type MatchFilterKind,
} from "@/lib/matchAmountFilter";
import type {
  ManualFilterBasis,
  ManualFilterField,
} from "@/lib/matchCustomerProperty";

type Texts = { depMin: string; depMax: string; rentMin: string; rentMax: string };

const txt = (n: number | undefined) => (n === undefined ? "" : String(n));

function fieldTexts(bound: AmountBound | null | undefined) {
  return [txt(bound?.min), txt(bound?.max)] as const;
}

function defaultTexts(basis: ManualFilterBasis): Texts {
  const [depMin, depMax] = fieldTexts(basis.deposit.prefill);
  const [rentMin, rentMax] = fieldTexts(basis.monthlyRent?.prefill);
  return { depMin, depMax, rentMin, rentMax };
}

/** 마지막 적용값을 채우되, 조정하지 않은 항목은 기본값을 채운다. */
function initialTexts(
  basis: ManualFilterBasis,
  saved: MatchAmountFilter | null
): Texts {
  const base = defaultTexts(basis);
  if (!saved) return base;
  const [depMin, depMax] = saved.deposit ? fieldTexts(saved.deposit) : [base.depMin, base.depMax];
  const [rentMin, rentMax] = saved.monthlyRent
    ? fieldTexts(saved.monthlyRent)
    : [base.rentMin, base.rentMax];
  return { depMin, depMax, rentMin, rentMax };
}

type FieldResult = { error?: string; bound?: AmountBound };

/** 입력값 → 저장할 경계. 비었거나 기본값과 같으면 조정하지 않은 항목(undefined) */
function resolveField(
  minText: string,
  maxText: string,
  field: ManualFilterField
): FieldResult {
  const parsed = parseAmountBound(minText, maxText);
  if (!parsed.ok) return { error: parsed.message };
  if (!isBoundActive(parsed.bound)) return {};
  if (field.prefill && sameBound(parsed.bound, field.prefill)) return {};
  return { bound: parsed.bound };
}

function MoneyRow({
  label,
  minValue,
  maxValue,
  onMin,
  onMax,
}: {
  label: string;
  minValue: string;
  maxValue: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
}) {
  const input =
    "min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-right text-[15px] text-gray-900 outline-none focus:border-[#3182F6]";
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-gray-800">{label}</p>
      <div className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${label} 최소`}
          placeholder="최소"
          value={minValue}
          onChange={(e) => onMin(e.target.value)}
          className={input}
        />
        <span className="shrink-0 text-gray-400">~</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${label} 최대`}
          placeholder="최대"
          value={maxValue}
          onChange={(e) => onMax(e.target.value)}
          className={input}
        />
        <span className="shrink-0 text-sm text-gray-500">만원</span>
      </div>
    </div>
  );
}

function ModalBody({
  detail,
  dealType,
  basis,
  saved,
  onApply,
  onClose,
}: {
  detail: MatchFilterKind;
  dealType: string;
  basis: ManualFilterBasis;
  saved: MatchAmountFilter | null;
  onApply: (filter: MatchAmountFilter | null) => void;
  onClose: () => void;
}) {
  const [texts, setTexts] = useState<Texts>(() => initialTexts(basis, saved));
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null);

  const isRent = dealType === "월세" && basis.monthlyRent !== null;
  const depositLabel = dealType === "매매" ? "매매가" : "보증금";

  const dep = resolveField(texts.depMin, texts.depMax, basis.deposit);
  const rent = isRent
    ? resolveField(texts.rentMin, texts.rentMax, basis.monthlyRent!)
    : ({} as FieldResult);
  const error = dep.error ?? rent.error ?? null;

  const notices = error
    ? []
    : [
        ...wideningNotices(dep.bound, basis.deposit.baseline).map((n) => ({
          label: depositLabel,
          ...n,
        })),
        ...(isRent
          ? wideningNotices(rent.bound, basis.monthlyRent!.baseline).map((n) => ({
              label: "월세",
              ...n,
            }))
          : []),
      ];

  // 금액이 바뀌면 확인 상태가 풀리도록 입력 전체를 확인 키로 쓴다.
  const inputKey = JSON.stringify(texts);
  const confirmed = confirmedKey === inputKey;
  const needsConfirm = notices.length > 0 && !confirmed;

  const set = (patch: Partial<Texts>) => setTexts((t) => ({ ...t, ...patch }));

  const apply = () => {
    if (error || needsConfirm) return;
    const filter: MatchAmountFilter = {};
    if (dep.bound) filter.deposit = dep.bound;
    if (rent.bound) filter.monthlyRent = rent.bound;
    onApply(isBoundActive(filter.deposit) || isBoundActive(filter.monthlyRent) ? filter : null);
    onClose();
  };

  return (
    <Modal
      open
      title="금액 조정"
      description={
        detail === "customer"
          ? "이 금액에 맞는 매물을 찾아요."
          : "이 금액으로 맞는 고객을 찾아요."
      }
      onClose={onClose}
      showClose={false}
      footer={
        <div className="flex flex-col gap-2">
          <Button type="button" fullWidth size="lg" disabled={!!error || needsConfirm} onClick={apply}>
            이 범위로 다시 찾기
          </Button>
          <Button type="button" variant="secondary" fullWidth size="lg" onClick={onClose}>
            닫기
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <MoneyRow
          label={depositLabel}
          minValue={texts.depMin}
          maxValue={texts.depMax}
          onMin={(v) => set({ depMin: v })}
          onMax={(v) => set({ depMax: v })}
        />
        {isRent ? (
          <MoneyRow
            label="월세"
            minValue={texts.rentMin}
            maxValue={texts.rentMax}
            onMin={(v) => set({ rentMin: v })}
            onMax={(v) => set({ rentMax: v })}
          />
        ) : null}

        <button
          type="button"
          onClick={() => {
            setTexts(defaultTexts(basis));
            setConfirmedKey(null);
          }}
          className="text-sm font-semibold text-[#3182F6]"
        >
          기본 금액으로 초기화
        </button>

        {error ? <p className="text-sm text-red-500">{error}</p> : null}

        {notices.length > 0 ? (
          <div className="space-y-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
            {notices.map((n) => (
              <p key={`${n.label}-${n.side}`}>
                {n.label} {n.side === "min" ? "최소" : "최대"}가 기본{" "}
                {detail === "customer" ? "조회" : "등록 금액 기준"} 범위(
                {formatManReadable(n.baseline)})보다 {formatManReadable(n.diff)}{" "}
                {n.side === "min" ? "낮아요" : "높아요"}.
              </p>
            ))}
            <Button
              type="button"
              variant={confirmed ? "primary" : "outline"}
              fullWidth
              onClick={() => setConfirmedKey(inputKey)}
            >
              {confirmed ? "확인했어요" : "입력한 금액으로 조회할게요"}
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function MatchAmountFilterModal(props: {
  open: boolean;
  detail: MatchFilterKind;
  dealType: string;
  basis: ManualFilterBasis;
  saved: MatchAmountFilter | null;
  onApply: (filter: MatchAmountFilter | null) => void;
  onClose: () => void;
}) {
  // 열 때마다 새로 마운트해 닫기(미적용 입력)가 버려지고 마지막 적용값으로 시작한다.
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
