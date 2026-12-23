"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import {
  saveOutingRegisterPrefill,
  takeOutingRegisterOffer,
  type OutingRegisterOffer,
} from "@/lib/outingRegisterOffer";

/**
 * 임장 일정을 직접 입력한 주소로 저장하면 일정 화면에서 먼저 "등록되었습니다"를 보여 주고,
 * 이어서 내 매물에도 등록할지 묻는다. [등록하기]는 주소·번호를 채운 매물 등록 화면으로 간다.
 */
export function OutingRegisterPrompt() {
  const router = useRouter();
  const [offer, setOffer] = useState<OutingRegisterOffer | null>(null);
  const [step, setStep] = useState<"done" | "ask" | null>(null);

  useEffect(() => {
    const taken = takeOutingRegisterOffer();
    if (!taken) return;
    setOffer(taken);
    setStep("done");
  }, []);

  return (
    <>
      <SaveCompleteModal
        open={step === "done"}
        message="일정이 등록되었습니다"
        onClose={() => setStep("ask")}
      />
      <Modal
        open={step === "ask"}
        onClose={() => setStep(null)}
        position="center"
        dense
        title="내 매물에도 등록할까요?"
        description="방금 입력한 주소와 전화번호는 그대로 들어가고, 비어 있는 칸부터 이어서 입력해요."
      >
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" onClick={() => setStep(null)}>
            나중에
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (offer) saveOutingRegisterPrefill(offer);
              setStep(null);
              router.push("/properties/new");
            }}
          >
            등록하기
          </Button>
        </div>
      </Modal>
    </>
  );
}
