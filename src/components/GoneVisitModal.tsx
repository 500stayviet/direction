import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

/** 공유가 끝났거나 삭제된 방문 매물 안내. onRemove 가 없으면 확인만 한다. */
export function GoneVisitModal({ deletedByMe, busy = false, onClose, onRemove }: {
  deletedByMe: boolean;
  busy?: boolean;
  onClose: () => void;
  onRemove?: () => void;
}) {
  return <Modal open dense position="center" scheduleBackDismiss title={deletedByMe ? "삭제한 매물이에요." : "공유가 끝났거나 삭제된 매물이에요."} onClose={onClose}>
    {onRemove ? <>
      <p className="mb-3 text-[14px]">이 일정에서 제거할까요?</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onClose}>그대로 두기</Button>
        <Button disabled={busy} onClick={onRemove}>일정에서 제거</Button>
      </div>
    </> : <Button fullWidth variant="secondary" onClick={onClose}>확인</Button>}
  </Modal>;
}
