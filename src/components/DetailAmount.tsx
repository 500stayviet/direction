/** 매물·고객 상세 공용 금액 박스 — 배경·패딩·최소 46px·라벨 11px·값 15px */
export const detailAmountBoxClass =
  "col-span-2 flex min-h-[46px] flex-col justify-center rounded-xl bg-[#F9FAFB] px-2.5 py-1.5";

export function DetailAmount({
  value,
  testId,
  valueTestId,
}: {
  value: string;
  testId?: string;
  valueTestId?: string;
}) {
  return (
    <div className={detailAmountBoxClass} data-testid={testId}>
      <p className="text-[11px] font-bold leading-none text-gray-400">금액</p>
      <p
        className="mt-1 break-words text-[15px] font-extrabold leading-snug tracking-tight text-gray-900 [overflow-wrap:anywhere]"
        data-testid={valueTestId}
      >
        {value}
      </p>
    </div>
  );
}
