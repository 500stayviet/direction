"use client";

import { ShareSwitch, TeamShareChip } from "@/components/SiteShareUi";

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
  variant = "default",
  teamNew = false,
  foreignHintText,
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
  /** switch: 고객·매물리스트 페이지의 켜고 끄는 스위치 · label: 상세의 가로 이름표(켜짐 #0E7490 + 체크). 기본은 기존 UI */
  variant?: "default" | "label" | "switch";
  /** label 전용 — 새로 공유받아 미확인인 팀공유('신규 팀공유' + 파란 테두리) */
  teamNew?: boolean;
  /** label 전용 — 공유받은 카드의 해제 시도 경고 문구 */
  foreignHintText?: string;
}) {
  const showNetwork = !foreign && !done;
  if (variant === "switch") {
    return (
      <div className="flex items-center gap-2.5 max-[370px]:gap-[7px] max-[345px]:gap-[5px]">
        {showNetwork ? <ShareSwitch label="협업공유" on={networkShared} disabled={disabled || !canToggle} onToggle={onToggleNetwork} /> : null}
        {showTeam ? (
          <TeamShareChip
            shared={teamShared}
            done={done}
            disabled={disabled}
            locked={foreign}
            tone="switch"
            isNew={teamNew}
            hintText={foreignHintText}
            onToggle={onToggleTeam}
          />
        ) : null}
      </div>
    );
  }
  if (variant === "label") {
    return (
      <div className="flex items-center gap-1">
        {showNetwork ? (
          <button
            type="button"
            aria-pressed={networkShared}
            disabled={disabled || !canToggle}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (disabled || !canToggle) return;
              onToggleNetwork();
            }}
            className={[
              "inline-flex h-[22px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-2 text-[11px] font-bold leading-none transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
              networkShared
                ? "border border-[#0E7490] bg-[#0E7490] text-white"
                : "border border-gray-300 bg-white text-gray-500",
            ].join(" ")}
          >
            {networkShared ? "✓ 협업공유" : "협업공유"}
          </button>
        ) : null}
        {showTeam ? (
          <TeamShareChip
            shared={teamShared}
            done={done}
            disabled={disabled}
            locked={foreign}
            tone="label"
            isNew={teamNew}
            hintText={foreignHintText}
            onToggle={onToggleTeam}
          />
        ) : null}
      </div>
    );
  }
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
