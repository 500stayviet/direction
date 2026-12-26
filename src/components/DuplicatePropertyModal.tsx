"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { NoticeIcon } from "@/components/RegNotice";
import { useRegLook } from "@/lib/regLookContext";

const LEAD = "같은 지번·동·호수의 매물이 이미 있습니다.";
const QUESTION = "중복 매물이 아닌가요?";

export function DuplicatePropertyModal({
  open,
  onCancel,
  onConfirm,
  confirmLabel = "그래도 등록",
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** 저장된 매물을 고칠 때는 `그래도 저장` */
  confirmLabel?: string;
}) {
  const navy = useRegLook();
  return (
    <Modal
      open={open}
      onClose={onCancel}
      position="center"
      dense
      noticeIcon={<NoticeIcon tone="warn" />}
      title={navy ? <><small>{LEAD} </small>{QUESTION}</> : QUESTION}
      description={navy ? undefined : LEAD}
    >
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" data-tone="line" onClick={onCancel}>
          취소
        </Button>
        <Button type="button" data-tone="solid" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
