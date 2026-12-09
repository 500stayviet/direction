"use client";

/** 목록 최초 조회 실패 안내 — 정상 빈 목록과 구분, 다시 시도 버튼 */
export function ListLoadFailedNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-gray-200 bg-white px-4 py-6 text-center"
    >
      <p className="text-[15px] font-semibold text-gray-600">
        목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 min-h-[44px] rounded-full border border-gray-300 bg-white px-5 text-[14px] font-semibold text-gray-700"
      >
        다시 시도
      </button>
    </div>
  );
}
