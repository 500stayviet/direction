/** 연락 버튼과 폭을 공유하지 않는 목록·매칭 카드의 입주일 행. */
export function ListMoveIn({ label, days, done = false, testId }: {
  label: string;
  days?: number | null;
  done?: boolean;
  testId?: string;
}) {
  if (!label) return null;
  return (
    <p className={`mt-0.5 flex min-h-[17px] flex-wrap items-center gap-x-[5px] gap-y-px text-[12px] font-semibold leading-[1.15] ${done ? "text-gray-400" : "text-gray-600"}`}>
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
