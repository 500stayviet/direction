"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { NoticeIcon } from "@/components/RegNotice";
import { useRegLook } from "@/lib/regLookContext";

export function RequiredFieldWarnModal({
  open,
  message,
  onClose,
}: {
  open: boolean;
  message?: string;
  onClose: () => void;
}) {
  const navy = useRegLook();
  return (
    <Modal
      open={open}
      onClose={onClose}
      position="center"
      dense
      noticeIcon={<NoticeIcon tone="warn" />}
      title={message?.trim() || "칸 입력은 필수입니다."}
    >
      <Button
        fullWidth
        className={navy ? "" : "mt-1 !bg-red-400 hover:!bg-red-500"}
        data-tone="solid"
        onClick={onClose}
      >
        확인
      </Button>
    </Modal>
  );
}
