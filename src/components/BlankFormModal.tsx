"use client";

import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  buildCustomerBlankFormText,
  buildPropertyBlankFormText,
  customerBlankFormItems,
  propertyBlankFormItems,
} from "@/lib/blankIntakeForm";
import { useRegLook } from "@/lib/regLookContext";
import { RegIcon } from "@/components/RegIcons";
import type { User } from "@/lib/types";

type Kind = "customer" | "property";

interface BlankFormModalProps {
  open: boolean;
  kind: Kind;
  agent: Pick<User, "shopName" | "name" | "phone"> | null;
  onClose: () => void;
}

export function BlankFormModal({
  open,
  kind,
  agent,
  onClose,
}: BlankFormModalProps) {
  const navy = useRegLook();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setError("");
  }, [open]);

  const modalTitle =
    kind === "customer"
      ? "고객등록 양식 미리보기 (아파트 또는 주택, 원룸용)"
      : "매물등록 양식 미리보기";
  const text = useMemo(() => {
    return kind === "customer"
      ? buildCustomerBlankFormText(agent)
      : buildPropertyBlankFormText(agent);
  }, [agent, kind]);

  const handleCopy = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
        return;
      }
      setError(
        "이 기기에서는 복사를 지원하지 않습니다. 텍스트를 길게 눌러 복사해 주세요."
      );
    } catch {
      setError(
        "복사에 실패했습니다. 미리보기 텍스트를 길게 눌러 복사해 주세요."
      );
    } finally {
      setBusy(false);
    }
  };

  if (navy) {
    const customer = kind === "customer";
    const items = customer ? customerBlankFormItems(agent) : propertyBlankFormItems(agent);
    const formName = customer ? "고객등록 양식" : "매물등록 양식";
    return (
      <Modal
        open={open}
        onClose={onClose}
        position="center"
        dense
        className="!bg-[#F6F9FE]"
        title={
          customer ? (
            <>고객등록 양식 미리보기 <span className="block text-[13px] font-medium text-[#344F6A]">(아파트 또는 주택, 원룸용)</span></>
          ) : (
            <span className="flex items-center gap-2"><RegIcon name="document" className="h-[22px] w-[22px] text-[#365D9A]" />매물등록 양식 미리보기</span>
          )
        }
        description={`필요시 고객에게 전달하여 양식을 완성하세요. 그후 메시지로 입력으로 붙여넣기하여 ${customer ? "고객등록" : "매물등록"} 가능합니다.`}
        footer={
          <div>
            {copied ? (
              <p role="status" className="mb-2 text-center text-[14px] font-bold text-[#284C91]">양식 내용이 복사되었습니다.</p>
            ) : null}
            {error ? (
              <p role="alert" className="mb-2 text-center text-[13px] font-semibold text-red-600">{error}</p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                닫기
              </Button>
              <Button onClick={() => void handleCopy()} disabled={busy || !text}>
                {busy ? "복사 중..." : "복사하기"}
              </Button>
            </div>
          </div>
        }
      >
        <p className="mb-2 flex items-center gap-1.5 text-[15px] font-bold text-[#284C91]">
          {customer ? <RegIcon name="document" /> : null}
          {formName}
        </p>
        <ul className="select-text space-y-1.5 pr-1">
          {items.fields.map((item) => (
            <li key={item.label} className="rounded-[11px] border border-[#D7E1EE] bg-white px-3 py-2 text-[14px] leading-[22px] text-[#52647C]">
              <b className="font-bold text-[#142D49]">{item.label}</b> :
              <span className="block break-keep">{item.example}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 select-text pb-2 text-[14px] leading-[22px] text-[#52647C] [overflow-wrap:anywhere]">
          {items.footer.map((line, i) => <p key={i}>{line}</p>)}
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={modalTitle} dense>
      <div className="space-y-3">
        <p className="text-[13px] leading-snug text-gray-500">
          필요시 고객에게 전달하여 양식을 완성하세요. 그후 메시지로 입력으로
          붙여넣기하여{" "}
          {kind === "customer" ? "고객등록" : "매물등록"} 가능합니다.
        </p>

        <pre className="max-h-[50dvh] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-[#F9FAFB] px-3.5 py-3 text-[13px] font-medium leading-relaxed text-gray-800 ring-1 ring-inset ring-gray-100">
          {text}
        </pre>

        {copied ? (
          <p className="text-center text-[13px] font-bold text-[#3182F6]">
            양식 내용이 복사되었습니다.
          </p>
        ) : null}
        {error ? (
          <p className="text-center text-[13px] font-semibold text-red-600">
            {error}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            닫기
          </Button>
          <Button onClick={() => void handleCopy()} disabled={busy || !text}>
            {busy ? "복사 중..." : "복사하기"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
