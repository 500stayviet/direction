/** 입력되지 않은 계약 조건 — 회색 점과 회색 항목명만 보여 준다(docs/UI_GUIDELINES.md 2절) */
export function MissingValue({ label }: { label: string }) {
  return (
    <span className="text-gray-400">
      <span aria-hidden>● </span>
      {label}
      <span className="sr-only"> 입력 안 됨</span>
    </span>
  );
}
