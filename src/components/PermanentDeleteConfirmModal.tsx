"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

export type PermanentDeleteKind = "고객" | "매물" | "방문 일정";

interface Props {
  open: boolean;
  kind: PermanentDeleteKind;
  /** 함께 영구 삭제되는 연결 방문 일정 수 (고객 삭제 시) */
  linkedScheduleCount?: number;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** 소유자 영구 삭제 확인 — 삭제 버튼/스와이프 모두 이 모달을 거친다. 기본 초점은 취소. */
export function PermanentDeleteConfirmModal({
  open,
  kind,
  linkedScheduleCount = 0,
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onCancel}
      position="center"
      title={`${kind}을(를) 영구 삭제할까요?`}
      description={
        <>
          삭제하면 복구할 수 없습니다.
          {linkedScheduleCount > 0 ? (
            <>
              <br />
              연결된 방문 일정 {linkedScheduleCount}건도 함께 영구 삭제되며
              복구할 수 없습니다.
            </>
          ) : null}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" autoFocus disabled={busy} onClick={onCancel}>
          취소
        </Button>
        <Button
          disabled={busy}
          className="!bg-red-500 hover:!bg-red-600"
          onClick={onConfirm}
        >
          {busy ? "삭제 중…" : "영구 삭제"}
        </Button>
      </div>
    </Modal>
  );
}
