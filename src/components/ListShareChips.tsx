"use client";

import { TeamShareChip } from "@/components/SiteShareUi";

/** 리스트 카드 오른쪽 — 협업 공유 버튼과 기존 팀 공유 칩. 클릭이 카드 열기·스와이프로 번지지 않는다 */
export function ListShareChips({
  networkShared,
  teamShared,
  done,
  disabled,
  /** 팀원 소유 — 소유자만 바꿀 수 있고 팀 칩은 잠금 안내 */
  foreign,
  showTeam,
  canToggle,
  onToggleNetwork,
  onToggleTeam,
}: {
  networkShared: boolean;
  teamShared: boolean;
  done: boolean;
  disabled: boolean;
  foreign: boolean;
  showTeam: boolean;
  canToggle: boolean;
  onToggleNetwork: () => void;
  onToggleTeam: () => void;
}) {
  const showNetwork = !foreign && !done;
  return (
    <div className="flex flex-col items-end gap-1">
      {showNetwork ? (
        <button
          type="button"
          disabled={disabled || !canToggle}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (disabled || !canToggle) return;
            onToggleNetwork();
          }}
          className={[
            "inline-flex min-h-[28px] shrink-0 cursor-pointer items-center justify-center rounded-full px-2.5 text-[12px] font-semibold transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
            networkShared
              ? "bg-[#3182F6] text-white"
              : "border border-gray-300 bg-white text-gray-700",
          ].join(" ")}
        >
          {networkShared ? "협업 공유 중" : "협업 공유하기"}
        </button>
      ) : null}
      {showTeam ? (
        <TeamShareChip
          shared={teamShared}
          done={done}
          disabled={disabled}
          locked={foreign}
          tone="quiet"
          onToggle={onToggleTeam}
        />
      ) : null}
    </div>
  );
}
