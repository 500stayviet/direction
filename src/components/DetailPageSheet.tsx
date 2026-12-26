"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { AddressLink } from "@/components/AddressLink";
import { dealTint } from "@/components/DetailDealBadge";
import { RoundActionIcon } from "@/components/ListPageCard";
import { PhoneHandsetIcon, PhoneLink } from "@/components/PhoneLink";
import { formatPhone } from "@/lib/format";
import type { ConditionTone } from "@/lib/listCardPresentation";

/** 고객 상세·매물 상세 페이지 전용 조각. 미리보기 팝업과 일정 화면은 CustomerBrief·PropertyBrief 의 기존 모양을 쓴다. */

const cardClass = "rounded-[16px] bg-white shadow-[0_1px_2px_rgba(25,48,80,.03)]";
const boxClass = "relative w-full min-w-0 rounded-[11px] bg-[#DDEBF8] px-[9px] py-1.5 text-left text-[#102846]";
const boxLabelClass = "block text-[13px] font-semibold leading-[17px] tracking-[-0.02em] text-[#344F6A]";
const labelClass = "text-[13px] font-semibold leading-[17px] tracking-[-0.03em] text-[#55677E]";
const valueClass = "break-keep text-[15px] font-bold leading-[21px] tracking-[-0.025em] text-[#152944] [overflow-wrap:anywhere]";
const pressClass = "outline-none focus-visible:ring-2 focus-visible:ring-[#4A7BF4] active:!scale-[0.99] active:bg-[#CFE1F3]";

/** 거래 배지 · 유형 · 공유 스위치와 연락처 칸 */
export function DetailHeadCard({ dealType, details, share, children, testId }: {
  dealType: string;
  details: string[];
  share?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  const tint = dealTint(dealType);
  const shown = details.filter(Boolean);
  return (
    <section data-testid={testId} className={`${cardClass} p-1.5`}>
      <div className="flex min-h-[42px] flex-wrap items-center gap-x-2 gap-y-0.5 pb-1 pl-[9px] pr-[9px]">
        <p data-testid="detail-deal-badge" className="flex min-w-0 items-center gap-1 text-[14px] font-semibold leading-5 tracking-[-0.03em] text-[#465871]">
          {dealType ? (
            <b style={{ backgroundColor: tint.bg, color: tint.fg }} className="shrink-0 rounded-md px-1.5 text-[15px] font-extrabold leading-[25px]">{dealType}</b>
          ) : null}
          {" "}
          {shown.length ? <span className="min-w-0 break-keep">{dealType ? "· " : ""}{shown.join(" · ")}</span> : null}
        </p>
        {share ? <div className="ml-auto flex shrink-0">{share}</div> : null}
      </div>
      <div className="grid grid-cols-2 gap-1.5">{children}</div>
    </section>
  );
}

export function DetailNameBox({ name }: { name: string }) {
  return (
    <div className={`${boxClass} col-span-2`}>
      <span className={boxLabelClass}>고객명</span>
      <p data-testid="customer-detail-name" className="mt-0.5 text-[22px] font-extrabold leading-[28px] tracking-[-0.03em] [overflow-wrap:anywhere]">{name}</p>
    </div>
  );
}

/** 칸 전체가 전화 버튼. half 면 두 번호를 나란히 놓고, 좁은 화면에서는 한 줄씩 쓴다 */
export function DetailPhoneBox({ role, dong, phone, half = false }: { role: string; dong?: string; phone?: string; half?: boolean }) {
  const span = half ? "max-[385px]:col-span-2" : "col-span-2";
  const text = (
    <span className="block min-w-0">
      <span className={`${boxLabelClass} break-keep [overflow-wrap:anywhere]`}>{role}{dong ? ` · ${dong}` : ""}</span>
      <span className={`mt-[3px] block whitespace-nowrap font-bold tabular-nums ${phone
        ? half ? "text-[clamp(14px,3.8vw,17px)] leading-[25px] tracking-[-0.045em] max-[385px]:text-[19px] max-[385px]:tracking-[-0.01em]" : "text-[19px] leading-[25px] tracking-[-0.01em]"
        : "text-[14px] leading-[25px] text-[#5F7288]"}`}>
        {phone ? formatPhone(phone) : "전화번호 미입력"}
      </span>
    </span>
  );
  if (!phone) return <div className={`${boxClass} ${span}`}>{text}</div>;
  return (
    <PhoneLink
      phone={phone}
      showIcon={false}
      className={`${boxClass} ${pressClass} ${span} ${half ? "!pr-1.5 max-[385px]:!pr-[9px]" : ""} !flex min-h-[60px] !justify-between !gap-1 !text-[#102846]`}
    >
      {text}
      <RoundActionIcon tone="phone"><PhoneHandsetIcon className="h-[18px] w-[18px]" /></RoundActionIcon>
    </PhoneLink>
  );
}

/** 125-37 처럼 붙임표가 든 지번이 두 줄로 갈라지지 않게 한다 */
function keepTogether(text: string): ReactNode {
  return text.split(/(\d+-\d+)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}

export function DetailAddressBox({ address, shown, place }: { address: string; shown: string; place?: string }) {
  const text = (
    <span className="block min-w-0 flex-1">
      <span className={boxLabelClass}>주소</span>
      <span data-testid="property-detail-address" className={`mt-0.5 block break-keep [overflow-wrap:anywhere] ${shown
        ? "text-[18px] font-extrabold leading-[25px] tracking-[-0.035em]" : "text-[14px] font-bold leading-[25px] text-[#5F7288]"}`}>{shown ? keepTogether(shown) : "주소 없음"}</span>
      {place ? <span data-testid="property-detail-place" className="mt-px block break-keep text-[14px] font-bold leading-5 tracking-[-0.02em] text-[#2C4765] [overflow-wrap:anywhere]">{keepTogether(place)}</span> : null}
    </span>
  );
  if (!shown) return <div className={`${boxClass} col-span-2`}>{text}</div>;
  return (
    <div className="col-span-2 min-w-0">
      <AddressLink address={address} showIcon={false} showAddressInPicker className={`${boxClass} ${pressClass} min-h-[60px] !flex-row !items-center gap-1.5 !text-[#102846]`}>
        {text}
        <RoundActionIcon tone="navi">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-[17px] w-[17px]" aria-hidden="true"><path d="M18 2 11 18l-2.4-6.6L2 9 18 2Z" /></svg>
        </RoundActionIcon>
      </AddressLink>
    </div>
  );
}

export type DetailField = { label: string; value: ReactNode; wide?: boolean; testId?: string };
export type DetailCondition = {
  label: string;
  tone: ConditionTone;
  /** 화면에 덧붙이는 상태(불가·없음·무관) */
  suffix?: string;
  /** 화면에는 기호로만 보이는 상태를 읽어 주는 말 */
  spoken?: string;
  /** 주차비처럼 옆에 붙는 값 */
  extra?: string;
};

const TONE: Record<ConditionTone, { box: string; path: string | null }> = {
  yes: { box: "bg-[#EDF7F2] text-[#08724D]", path: "m1.2 6.2 2.6 2.8L8.8 2" },
  no: { box: "bg-[#FDECEA] text-[#B52B26]", path: "m1.4 1.8 7.2 7.4M8.6 1.8 1.4 9.2" },
  any: { box: "bg-[#EAF1FF] text-[#215FD1]", path: "M1 5.5h8" },
  neutral: { box: "bg-[#F1F4F8] text-[#5F6E84]", path: null },
};

/** 금액 · 항목 두 칸 · 조건 네 칸 · 추가내용 */
export function DetailInfoCard({ amount, amountTestIds, fields, fieldsTestId, conditions, note }: {
  /** 보증금·월세처럼 나뉘는 금액. 좁으면 항목 사이에서만 줄을 바꾼다 */
  amount: string[];
  amountTestIds?: { box: string; value: string };
  fields: DetailField[];
  fieldsTestId?: string;
  conditions: DetailCondition[];
  note: string;
}) {
  // 짝 없이 혼자 남는 마지막 칸은 한 줄을 다 써서 긴 날짜가 갈라지지 않게 한다
  const narrowTail = fields.length - 1 - fields.findLastIndex((f) => f.wide);
  const loneLast = narrowTail % 2 === 1 ? fields.length - 1 : -1;
  return (
    <section className={`${cardClass} px-[15px] pb-3.5 pt-3`}>
      <div data-testid={fieldsTestId} className="grid grid-cols-2 gap-x-3 gap-y-[9px]">
        <div data-testid={amountTestIds?.box} className="col-span-2 flex items-baseline justify-between gap-2 pb-[3px]">
          <p className={`${labelClass} shrink-0`}>금액</p>
          <p data-testid={amountTestIds?.value} className="min-w-0 break-keep text-right text-[21px] font-extrabold leading-[26px] tracking-[-0.035em] text-[#153254] [overflow-wrap:anywhere] max-[345px]:text-[19px]">
            {amount.map((x, i) => <Fragment key={x}>{i ? " " : null}<span className="inline-block">{x}{i < amount.length - 1 ? " ·" : ""}</span></Fragment>)}
          </p>
        </div>
        {fields.map((f, i) => (
          <div key={f.label} data-testid={f.testId} className={`min-w-0 ${f.wide || i === loneLast ? "col-span-2" : ""}`}>
            <p className={labelClass}>{f.label}</p>
            <div className={`${valueClass} mt-px`}>{f.value}</div>
          </div>
        ))}
      </div>
      {conditions.length ? (
        <div data-testid="detail-conditions" className="mt-3.5 grid grid-flow-row-dense grid-cols-4 gap-1.5 max-[385px]:grid-cols-3 max-[359px]:grid-cols-2">
          {conditions.map((c) => {
            const tone = TONE[c.tone];
            // 네 칸 폭에 들어가지 않는 글자는 두 칸을 쓴다
            const long = [...(c.label + (c.suffix ?? ""))].length > 5;
            return (
              <span
                key={c.label}
                className={`flex min-h-8 items-center justify-center gap-[3px] rounded-lg px-0.5 py-[3px] text-center text-[14px] font-bold leading-[19px] tracking-[-0.035em] ${tone.box} ${c.extra ? "col-span-2" : long ? "col-span-2 max-[359px]:col-span-1" : ""}`}
              >
                {tone.path ? (
                  <svg viewBox="0 0 10 11" className="h-[11px] w-[10px] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={tone.path} /></svg>
                ) : <span aria-hidden="true" className="mr-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {c.label}{c.suffix ? ` ${c.suffix}` : ""}
                  {c.spoken ? <span className="sr-only"> {c.spoken}</span> : null}
                </span>
                {c.extra ? <span className="ml-1 border-l border-[#107655]/25 pl-[7px] leading-[15px]">{c.extra}</span> : null}
              </span>
            );
          })}
        </div>
      ) : null}
      <div className="mt-[11px] flex gap-3">
        <p className={`${labelClass} w-[51px] shrink-0 pt-0.5`}>추가내용</p>
        <p className="min-w-0 flex-1 whitespace-pre-wrap text-[14px] font-medium leading-[21px] tracking-[-0.02em] text-[#394D65] [overflow-wrap:anywhere]">{note || "-"}</p>
      </div>
    </section>
  );
}

/** 남색 제목줄과 흰 바탕 하나로 매칭 목록을 묶는다. 안쪽 카드는 기존 매칭 카드를 그대로 쓴다 */
export function DetailMatchPanel({ title, count, countTestId, active, onOpen, onShowDefault, children }: {
  title: string;
  count: number | null;
  countTestId: string;
  active: boolean;
  onOpen: () => void;
  onShowDefault: () => void;
  children: ReactNode;
}) {
  return (
    <section className={cardClass}>
      <div data-testid="detail-match-heading" className="flex min-h-12 flex-wrap items-center gap-x-1.5 rounded-t-[16px] bg-[#19385E] px-[15px] py-1.5">
        <h2 className="text-[17px] font-extrabold leading-6 tracking-[-0.04em] text-white">{title}</h2>
        {count !== null ? <span data-testid={countTestId} className="shrink-0 text-[13px] font-semibold tracking-[-0.03em] text-[#BDD7FF]">{`총 매칭 ${count}건`}</span> : null}
        <div className="ml-auto flex shrink-0 items-center">
          {active ? <button type="button" onClick={onShowDefault} className="min-h-9 px-2 text-[12px] font-semibold text-[#DCE9FF] underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-white">기본 결과 보기</button> : null}
          <button
            type="button"
            onClick={onOpen}
            className={`min-h-[34px] rounded-[9px] border px-2.5 text-[13px] font-bold tracking-[-0.03em] outline-none focus-visible:ring-2 focus-visible:ring-white ${active ? "border-white bg-white text-[#19385E]" : "border-white/25 bg-white/[0.07] text-white"}`}
          >
            금액 조정
          </button>
        </div>
      </div>
      <div className="space-y-3 px-[15px] pb-3 pt-[9px] [&_[data-match-empty]]:!rounded-none [&_[data-match-empty]]:!border-0 [&_[data-match-empty]]:!bg-transparent [&_[data-match-empty]]:!px-1 [&_[data-match-empty]]:!py-0 [&_[data-match-empty]]:!shadow-none">
        {children}
      </div>
    </section>
  );
}

const FOLD_IDLE_MS = 350;

/** 세로로 움직이는 동안 true, 멈추고 350ms 뒤 false. 안쪽에 초점이 있으면 접지 않는다 */
export function useFoldOnScroll(enabled: boolean, hasFocus: () => boolean): boolean {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let lastY = window.scrollY;
    let timer = 0;
    const show = () => { window.clearTimeout(timer); setFolded(false); };
    const onScroll = () => {
      const y = window.scrollY;
      if (y === lastY) return;
      lastY = y;
      if (hasFocus()) return;
      setFolded(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(show, FOLD_IDLE_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pageshow", show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pageshow", show);
    };
  }, [enabled, hasFocus]);
  return enabled && folded;
}
