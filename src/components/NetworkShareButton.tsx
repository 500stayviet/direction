"use client";

import { DetailHeaderButton } from "@/components/DetailHeaderButton";

/** 상세의 협업업체 공유 ON/OFF — 팀 공유 버튼과 별개로 현재 상태를 표시한다 */
export function NetworkShareButton({
  active,
  disabled,
  onToggle,
}: {
  active: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <DetailHeaderButton
      tone={active ? "teamOn" : "team"}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (disabled) return;
        onToggle();
      }}
    >
      {active ? "협업업체 공유 중" : "협업업체 공유"}
    </DetailHeaderButton>
  );
}
