"use client";

import { useEffect, useState } from "react";
import { AppLoading } from "@/components/AppLoading";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RegIcon } from "@/components/RegIcons";
import { useRegLook } from "@/lib/regLookContext";

export type ShareChoice = { networkShared: boolean; workspaceShared: boolean };

function SwitchRow({
  label,
  icon,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  icon: "company" | "team";
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const navy = useRegLook();
  if (navy) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`flex min-h-[52px] w-full items-center gap-2.5 rounded-[13px] border-2 px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#284C91] ${checked ? "border-[#284C91] bg-[#EDF4FF] text-[#284C91]" : "border-transparent text-[#142D49]"}`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#EDF4FF] text-[#2C5BB0]"><RegIcon name={icon} className="h-[19px] w-[19px]" /></span>
        <span className="min-w-0 flex-1 text-[16px] font-bold">{label}</span>
        <span aria-hidden className={`relative h-[21px] w-9 shrink-0 rounded-full transition-colors duration-150 ${checked ? "bg-[#284C91]" : "bg-[#BFCBDA]"}`}>
          <span className={`absolute top-[3px] h-[15px] w-[15px] rounded-full bg-white shadow transition-all duration-150 ${checked ? "left-[18px]" : "left-[3px]"}`} />
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-2 text-left disabled:opacity-60"
    >
      <span className="text-[15px] font-semibold text-gray-800">{label}</span>
      <span
        aria-hidden
        className={[
          "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150",
          checked ? "bg-[#3182F6]" : "bg-gray-300",
        ].join(" ")}
      >
        <span
          className={[
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-150",
            checked ? "left-[22px]" : "left-0.5",
          ].join(" ")}
        />
      </span>
    </button>
  );
}

/**
 * 신규 등록 마지막 단계의 공유 범위 선택. 스위치를 만지는 동안은 선택 상태만 바뀌고,
 * `등록하기`에서 두 값을 한 번에 넘긴다. 닫기·취소는 초안을 그대로 두고 돌아간다.
 * 저장 중에는 재제출과 닫기를 막는다. 실패하면 모달과 선택을 유지해 재시도할 수 있다.
 */
export function NetworkShareConfirmModal({
  open,
  hasTeam,
  saving = false,
  teamStatus = "ready",
  onRetryTeam,
  onClose,
  onConfirm,
  description = "등록 후에도 목록과 상세에서 바꿀 수 있어요.",
  confirmLabel = "등록하기",
  savingLabel = "등록 중...",
}: {
  open: boolean;
  /** 팀 공유 자격 — 없으면 팀 스위치를 숨기고 false 로 제출 */
  hasTeam: boolean;
  saving?: boolean;
  teamStatus?: "pending" | "ready" | "failed";
  onRetryTeam?: () => void;
  onClose: () => void;
  onConfirm: (choice: ShareChoice) => void;
  /** 복구 저장 등 다른 흐름에서 문구만 바꿔 재사용한다 */
  description?: string;
  confirmLabel?: string;
  savingLabel?: string;
}) {
  const navy = useRegLook();
  const [network, setNetwork] = useState(false);
  const [team, setTeam] = useState(false);

  // 열 때마다 기본값 OFF (저장 실패 후에는 열린 채 유지되므로 선택이 보존된다)
  useEffect(() => {
    if (!open) return;
    setNetwork(false);
    setTeam(false);
  }, [open]);

  const close = () => {
    if (saving) return;
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      position="center"
      dense
      title={navy ? undefined : "공유 범위 선택"}
      description={navy ? undefined : description}
      className={navy ? "!overflow-hidden !rounded-[22px]" : undefined}
    >
      {navy ? (
        <div className="-mx-4 -mt-4 bg-[#23477F] px-5 pb-4 pt-[18px]">
          <h2 className="text-[20px] font-bold leading-snug !text-white">공유 범위 선택</h2>
          <p className="mt-0.5 text-[14px] leading-snug text-[#DCE7F7] [word-break:keep-all]">{description}</p>
        </div>
      ) : null}
      {teamStatus === "pending" ? <AppLoading compact/> : teamStatus === "failed" ? <div role="alert" className="text-center text-sm text-slate-600">팀 공유 상태를 확인하지 못했습니다. <button type="button" className="min-h-11 text-[#0E7490] font-semibold" onClick={onRetryTeam}>다시 시도</button></div> : null}
      <div className={navy ? "-mx-1 mt-3 space-y-[7px]" : "mt-3 space-y-2"}>
        <SwitchRow
          label="협업업체에 공유"
          icon="company"
          checked={network}
          disabled={saving}
          onChange={setNetwork}
        />
        {navy && hasTeam ? <div aria-hidden className={`mx-2 h-px ${network || team ? "bg-transparent" : "bg-[#DCE5F1]"}`} /> : null}
        {hasTeam ? (
          <SwitchRow
            label="팀에 공유"
            icon="team"
            checked={team}
            disabled={saving}
            onChange={setTeam}
          />
        ) : null}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" disabled={saving} onClick={close}>
          취소
        </Button>
        <Button
          type="button"
          disabled={saving || teamStatus !== "ready"}
          onClick={() =>
            onConfirm({ networkShared: network, workspaceShared: hasTeam && team })
          }
        >
          {navy && saving ? <span aria-hidden className="h-[18px] w-[18px] animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none" /> : null}
          {saving ? savingLabel : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
