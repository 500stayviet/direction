/** 고객·매물 상세 공용 — 작은 이름표(고객명·주소·연락처 역할) 톤 */
export const detailLabelBadgeClass =
  "rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] font-bold leading-none text-slate-500";

export function dealTint(dealType: string) {
  if (dealType === "월세") return { bg: "#E3EEF7", fg: "#2F6F9F" };
  if (dealType === "전세") return { bg: "#DFF1EE", fg: "#2D7A6E" };
  if (dealType === "매매") return { bg: "#ECE9F7", fg: "#6458A8" };
  return { bg: "#F1F5F9", fg: "#475569" };
}

/** 고객·매물 상세 공용 거래 배지 — 「거래 · 유형」을 한 배지로 표시 */
export function DetailDealBadge({
  dealType,
  details,
}: {
  dealType: string;
  /** 거래유형 뒤에 이어 붙일 항목(방 유형·평수 등). 빈 값은 생략 */
  details: string[];
}) {
  const tint = dealTint(dealType);
  return (
    <span
      data-testid="detail-deal-badge"
      className="rounded-lg px-2.5 py-1.5 text-[15px] font-extrabold leading-none"
      style={{ backgroundColor: tint.bg, color: tint.fg }}
    >
      {[dealType, ...details].filter(Boolean).join(" · ")}
    </span>
  );
}
