"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RegIcon } from "@/components/RegIcons";
import { useRegLook } from "@/lib/regLookContext";
import { MESSAGE_INTAKE_MAX_LENGTH } from "@/lib/blankIntakeForm";

const AREA_MIN_PX = 144;
const AREA_MAX_PX = 280;

export function IntakeMessageModal({
  open,
  busy = false,
  error = "",
  onClose,
  onApply,
}: {
  open: boolean;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onApply: (text: string) => void;
}) {
  const navy = useRegLook();
  const [text, setText] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const resizeArea = () => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, AREA_MIN_PX), AREA_MAX_PX)}px`;
  };

  useEffect(() => {
    if (!open) return;
    setText("");
    const focus = () => {
      const el = areaRef.current;
      if (!el) return;
      el.focus();
      el.select();
      resizeArea();
    };
    const id = window.setTimeout(focus, 80);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    resizeArea();
  }, [text]);

  return (
    <Modal
      open={open && !busy}
      onClose={onClose}
      position={navy ? "center" : "bottom"}
      followKeyboard={navy}
      title={navy ? <span className="flex items-center gap-2"><RegIcon name="message" className="h-[21px] w-[21px] text-[#284C91]" />메시지로 입력</span> : "메시지로 입력"}
      description="메시지를 작성 또는 내용을 가져와 붙여넣으세요. AI로 내용을 분석하여 반영합니다."
      descriptionClassName="text-[12px] font-medium leading-snug"
      dense
      overlayClassName="z-50 overflow-x-hidden"
      className={navy ? "max-h-[min(82dvh,640px,100%)]" : "max-h-[min(82dvh,640px)]"}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" fullWidth onClick={onClose}>
            취소
          </Button>
          <Button
            fullWidth
            disabled={!text.trim()}
            onClick={() => onApply(text)}
          >
            반영하기
          </Button>
        </div>
      }
    >
      {error ? <p role="alert" className="mb-2 text-[13px] font-semibold text-red-500">{error}</p> : null}
      <div className={navy ? "rounded-[13px] border-[1.5px] border-[#284C91] bg-[#F2F6FD] px-1 pb-2 pt-1.5" : "-mx-2 rounded-2xl bg-gray-50 px-1 py-1.5"}>
        <textarea
          ref={areaRef}
          value={text}
          onChange={(e) =>
            setText(e.target.value.slice(0, MESSAGE_INTAKE_MAX_LENGTH))
          }
          maxLength={MESSAGE_INTAKE_MAX_LENGTH}
          aria-label="메시지"
          autoFocus
          rows={6}
          className={navy
            ? "w-full resize-none overflow-y-auto bg-transparent px-2.5 py-1.5 leading-[1.55] text-[#142D49] outline-none"
            : "w-full resize-none overflow-y-auto rounded-xl border border-blue-400 bg-white p-2 text-[15px] font-bold leading-snug text-gray-800 outline-none"}
        />
        <p className={navy ? "px-2.5 text-right text-[13px] tabular-nums text-[#52647C]" : "mt-1 px-2 text-right text-[11px] font-medium tabular-nums text-gray-400"}>
          {text.length}/{MESSAGE_INTAKE_MAX_LENGTH}
        </p>
      </div>
    </Modal>
  );
}
