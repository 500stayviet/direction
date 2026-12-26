"use client";

import type { ReactElement, ReactNode } from "react";
import type { ConditionTone, ListConditionRows } from "@/lib/listCardPresentation";

/** 원형 연락 버튼 — 지름 38px, 누르는 영역은 바깥 버튼의 44px. 네비 파랑 · 전화 청록 */
export function RoundActionIcon({ tone, children }: { tone: "navi" | "phone"; children: ReactNode }) {
  return (
    <span
      className={[
        "flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border",
        tone === "navi" ? "border-[rgba(40,90,216,.14)] text-[#285AD8]" : "border-[rgba(11,132,119,.14)] text-[#06796F]",
      ].join(" ")}
    >
      {children}
    </span>
  );
}

const TONE: Record<ConditionTone, { text: string; path: string | null }> = {
  yes: { text: "text-[#087446]", path: "m1.2 6.2 2.6 2.8L8.8 2" },
  no: { text: "bg-[#FDE9E7] text-[#BA2E29]", path: "m1.4 1.8 7.2 7.4M8.6 1.8 1.4 9.2" },
  any: { text: "text-[#215FD1]", path: "M1 5.5h8" },
  neutral: { text: "text-[#5F6E84]", path: null },
};

/** 색과 함께 ✓ 필요·가능 / ✕ 불가 / − 무관 / 점 미입력 기호로 구분한다. 계약완료는 기호 없이 회색 */
export function ConditionMarks({ rows, done = false }: { rows: ListConditionRows; done?: boolean }) {
  const items = rows.flat();
  if (!items.length) return null;
  return (
    <div data-testid="list-condition-badges" className="-ml-0.5 mt-[3px] flex flex-wrap gap-x-[5px] gap-y-0.5 max-[370px]:gap-x-px">
      {items.map((c) => {
        const tone = TONE[done ? "neutral" : c.tone];
        return (
          <span
            key={c.label}
            className={`inline-flex h-5 min-w-10 shrink-0 items-center justify-center gap-0.5 whitespace-nowrap rounded-[5px] px-0.5 text-[12.5px] font-bold leading-none tracking-[-0.035em] max-[370px]:min-w-[38px] max-[370px]:text-[12px] ${tone.text}`}
          >
            {done ? null : tone.path ? (
              <svg viewBox="0 0 10 11" className="h-[11px] w-[10px] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={tone.path} /></svg>
            ) : (
              <span aria-hidden="true" className="mr-0.5 h-1 w-1 shrink-0 rounded-full bg-current" />
            )}
            <span>{c.label}</span>
            <span className="sr-only"> {c.value}</span>
          </span>
        );
      })}
    </div>
  );
}

export type ListPageCardProps = {
  kind: "customer" | "property";
  dealLabel: string;
  dealColor: string;
  typeLabel: string;
  done: boolean;
  /** 미확인 새 매칭 건수. 0이면 matchCount를 보인다 */
  newMatchTotal: number;
  /** undefined(로딩·실패)면 숫자를 보이지 않는다 */
  matchCount?: number;
  /** 공유 스위치. 안내 창을 함께 띄우므로 밀리는 카드 바깥에 겹쳐 둔다 */
  share?: ReactNode;
  /** 선호지역 또는 주소·건물명 */
  location: ReactNode;
  actions?: ReactNode;
  facts: string[];
  moveInText: string;
  /** 입주까지 남은 날. null이면 표시하지 않는다 */
  days?: number | null;
  conditions: ListConditionRows;
  missingPhone?: boolean;
  amount: string;
  saved: string;
  sharer: string;
  onOpen?: () => void;
  renderCard: (card: ReactElement) => ReactNode;
  className?: string;
};

/** 고객리스트·매물리스트 페이지 전용 카드. 같은 뜻의 정보가 두 목록에서 같은 자리에 온다. */
export function ListPageCard({
  kind, dealLabel, dealColor, typeLabel, done, newMatchTotal, matchCount, share, location, actions, facts,
  moveInText, days, conditions, missingPhone = false, amount, saved, sharer, onOpen, renderCard, className = "",
}: ListPageCardProps) {
  const id = (name: string) => `${kind}-card-${name}`;
  const hasNew = !done && newMatchTotal > 0;
  const showCount = !hasNew && matchCount !== undefined;
  // ‘건물 · 상가주택’처럼 긴 유형은 스위치와 겹치므로 스위치를 다음 줄로 내린다
  const stacked = Boolean(share) && !done && typeLabel.length > 5;
  const segment = "flex h-full shrink-0 items-center justify-center whitespace-nowrap";
  return (
    <div className={`relative ${className}`}>
      {share ? (
        <div className={`pointer-events-none absolute right-[13px] z-[2] flex h-[26px] items-center max-[370px]:right-[10px] ${stacked ? "top-[34px]" : "top-[5px]"}`}>
          <div className="pointer-events-auto flex">{share}</div>
        </div>
      ) : null}
      {renderCard(
        <article
          tabIndex={0}
          role="group"
          aria-label={`${[dealLabel, typeLabel].filter(Boolean).join(" ")} 카드. Enter 키로 상세를 엽니다.`}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target === e.currentTarget) {
              e.preventDefault();
              onOpen?.();
            }
          }}
          className={[
            "rounded-[15px] border px-3 pb-[5px] pt-1 text-[#102643] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4A7BF4] max-[370px]:px-[9px]",
            done ? "border-[#D8E0E9] bg-[#F8FAFC]" : hasNew ? "border-[#F3A16F] bg-white" : "border-[#D8E0E9] bg-white",
          ].join(" ")}
        >
          <div className="flex h-[26px]">
            <div
              data-testid={id("conditions")}
              className="flex h-full min-w-0 max-w-full overflow-hidden rounded-[7px] bg-[#EDF2F7] text-[12px] font-bold leading-none tracking-[-0.02em]"
            >
              {dealLabel ? (
                <span style={{ backgroundColor: dealColor }} className={`${segment} w-[41px] text-[15px] font-extrabold text-white max-[370px]:w-[35px] max-[370px]:text-[14px]`}>{dealLabel}</span>
              ) : null}
              {typeLabel ? (
                <span data-testid={id("room-type")} title={typeLabel} className={`${segment} min-w-14 px-1.5 max-[370px]:min-w-[53px] max-[370px]:px-1 max-[345px]:min-w-[44px] max-[345px]:px-0.5 ${done ? "text-[#697586]" : "text-[#34465C]"}`}>{typeLabel}</span>
              ) : null}
              {done ? <span className={`${segment} pr-2 text-[11px] text-[#697586]`}>계약완료</span> : null}
              {hasNew ? (
                <span data-testid={id("new")} className={`${segment} min-w-[75px] bg-[#FFEDDF] px-1.5 text-[#B23C04] max-[370px]:min-w-[66px] max-[370px]:px-1 max-[370px]:text-[11.5px] max-[345px]:min-w-[60px]`}>
                  {`새 매칭 ${newMatchTotal}건`}
                </span>
              ) : null}
              {showCount ? (
                <span className="flex h-full items-center">
                  <span aria-hidden="true" className="h-[15px] w-px bg-[#CFD9E6]" />
                  <span data-testid={id("match-count")} className={`${segment} min-w-[74px] gap-1 px-1.5 max-[370px]:min-w-[65px] max-[370px]:px-1 max-[370px]:text-[11.5px] max-[345px]:min-w-[62px] max-[345px]:gap-0.5 ${done ? "text-[#697586]" : "text-[#45628B]"}`}>
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.8-1.7" /></svg>
                    {`매칭 ${matchCount}`}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className={`flex items-start gap-1 ${stacked ? "mt-[35px]" : "mt-1.5"}`}>
            <div className="min-w-0 flex-1">
              {location}
              {facts.length || moveInText ? (
                // 자리가 있으면 한 줄, 없으면 입주일이 다음 줄로 간다. 줄이 바뀌면 구분선은 왼쪽 밖으로 잘린다.
                <div className="mt-0.5 flex flex-wrap items-center overflow-hidden text-[13px] leading-[19px]">
                  {facts.length ? (
                    <p data-testid={id("facts")} className={`mr-[7px] min-w-[116px] max-w-full break-keep pr-[5px] font-semibold tracking-[-0.025em] [overflow-wrap:anywhere] ${done ? "text-[#697586]" : "text-[#465C73]"}`}>{facts.join(" · ")}</p>
                  ) : null}
                  {moveInText ? (
                    <p className={`relative flex min-w-0 flex-wrap items-center gap-x-1 font-semibold tracking-[-0.02em] before:absolute before:-left-[7px] before:top-[3px] before:h-[13px] before:w-px before:bg-[#CFD9E6] ${done ? "text-[#697586]" : "text-[#263F5A]"}`}>
                      <span data-testid={id("move-in")} className="min-w-0 break-keep [overflow-wrap:anywhere]">{moveInText}</span>
                      {!done && days != null ? (
                        <span
                          data-testid="card-move-in-countdown"
                          aria-label={days === 0 ? "입주 당일" : `입주 ${days}일 전`}
                          className={`whitespace-nowrap rounded-[5px] px-[5px] text-[11px] font-extrabold leading-[17px] ${days <= 7 ? "bg-[#FEF0F0] text-[#B91C1C]" : "bg-[#FFEDD5] text-[#B45309]"}`}
                        >
                          {days === 0 ? "D-Day" : `D-${days}`}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
            {/* 버튼 높이가 짧은 카드의 줄 간격을 벌리지 않게 아래 여백을 상쇄한다 */}
            <div className="-mb-1 flex shrink-0 items-start gap-0.5 empty:hidden">{actions}</div>
          </div>

          <ConditionMarks rows={conditions} done={done} />
          {missingPhone || amount ? (
            <div className="mt-px flex min-w-0 items-center justify-between gap-2">
              {missingPhone ? <p className="shrink-0 text-[11px] font-medium text-[#627188]">전화번호 미입력</p> : null}
              {amount ? (
                <p data-testid={id("budget")} className={`ml-auto min-w-0 break-keep text-right text-[20px] font-extrabold leading-[22px] tracking-[-0.04em] [overflow-wrap:anywhere] max-[345px]:text-[18px] ${done ? "text-[#697586]" : ""}`}>{amount}</p>
              ) : null}
            </div>
          ) : null}
          {saved || sharer ? (
            <p data-testid={id("meta")} className="flex w-full min-w-0 items-center justify-end gap-1 text-[11px] font-medium leading-[13px] text-[#657188]">
              {saved ? <span className="shrink-0">{saved}</span> : null}
              {saved && sharer ? <span className="shrink-0">·</span> : null}
              {sharer ? <span className="min-w-0 [overflow-wrap:anywhere]">{sharer}</span> : null}
            </p>
          ) : null}
        </article>
      )}
    </div>
  );
}
