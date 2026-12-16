import type { ReactNode } from "react";

/**
 * 상단 동작 버튼은 카드 우측 상단에 띄우고(float), 주소·부가정보 묶음은 버튼 왼쪽 열에 둔다.
 * 입주일은 같은 흐름 안에서 한 번만 렌더링한다 — 글 묶음이 버튼보다 짧고 입주일 전체가
 * 버튼 왼쪽 남는 폭에 들어가면 직전 정보 바로 아래에 붙고, 아니면 버튼 아래 전체 폭으로 내려간다.
 * 텍스트에는 최소 높이나 자동 밀어내기를 두지 않는다. 버튼이 없으면 빈 열도 만들지 않는다.
 */
export function ListCardInfo({ children, actions, moveIn }: {
  children: ReactNode;
  actions: ReactNode;
  /** ListMoveIn — 버튼 옆 남는 폭에 들어갈 때만 위로 올라간다 */
  moveIn?: ReactNode;
}) {
  return (
    <div data-testid="list-card-info" className="flow-root min-w-0">
      <div data-testid="list-card-actions" className="float-right ml-1 flex items-start empty:hidden">{actions}</div>
      {/* flex 열은 독립 서식 문맥이라 버튼 높이 동안 전체가 버튼 왼쪽 열 폭을 유지한다 */}
      <div data-testid="list-card-text" className="flex min-w-0 flex-col gap-px">{children}</div>
      {moveIn}
    </div>
  );
}

export function ListMoveIn({ label, days, done = false, testId }: {
  label: string;
  days?: number | null;
  done?: boolean;
  testId?: string;
}) {
  if (!label) return null;
  return (
    // w-max: 입주일 전체가 버튼 옆에 들어갈 때만 그 자리에 놓이고, 아니면 버튼 아래로 내려간다(쪼개지지 않음)
    <p data-testid="card-move-in-row" className={`mt-px flex w-max min-h-[17px] max-w-full flex-wrap items-center gap-x-[5px] gap-y-px text-[12px] font-semibold leading-[1.15] ${done ? "text-gray-400" : "text-gray-600"}`}>
      <span data-testid={testId} className="min-w-0 break-keep [overflow-wrap:anywhere]">{label}</span>
      {!done && days != null && (
        <span
          data-testid="card-move-in-countdown"
          aria-label={days === 0 ? "입주 당일" : `입주 ${days}일 전`}
          className={`whitespace-nowrap rounded-[5px] px-[5px] text-[11px] font-extrabold leading-[17px] ${days <= 7 ? "bg-[#FEF0F0] text-[#B91C1C]" : "bg-[#FFEDD5] text-[#B45309]"}`}
        >
          {days === 0 ? "D-Day" : `D-${days}`}
        </span>
      )}
    </p>
  );
}
