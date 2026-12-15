"use client";

import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { PhoneLink, PhoneHandsetIcon } from "@/components/PhoneLink";
import { formatPhone } from "@/lib/format";
import type { PropertyListPhoneContact } from "@/lib/propertyListContacts";

/** 고객 상세의 회색 이름표와 청록 전화번호 버튼을 좁은 선택 모달에 맞춘다. */
export function PropertyPhoneChoiceModal({
  contacts,
  onClose,
  open,
  message,
  onCall,
}: {
  contacts: readonly PropertyListPhoneContact[];
  onClose: () => void;
  open?: boolean;
  message?: string;
  onCall?: () => void;
}) {
  return (
    <Modal
      open={open ?? contacts.length > 1}
      onClose={onClose}
      dense
      title="원터치 전화"
      description={message || "전화할 대상의 번호를 누르면 바로 연결됩니다."}
      descriptionClassName="text-[11px] leading-snug text-gray-500"
      className="!max-w-[360px] !px-3 !pt-3"
    >
      <div className="space-y-2" data-testid="property-phone-choices">
        {contacts.map((contact) => (
          <div key={contact.label} className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-md border border-gray-200 px-1.5 py-0.5 text-[11px] font-bold leading-none text-slate-500">
              {contact.label}
            </span>
            <PhoneLink
              phone={contact.phone}
              onCall={onCall}
              showIcon={false}
              className="!flex min-h-9 min-w-0 flex-1 !items-center !justify-center !gap-1.5 !rounded-lg !border-[1.5px] !border-[#0E7490] !bg-white !px-1.5 !py-1 !text-[16px] !font-extrabold !text-[#0E7490] tabular-nums active:!bg-[#ECFEFF]"
            >
              <PhoneHandsetIcon className="h-4 w-4" />
              <span className="min-w-0 whitespace-nowrap">{formatPhone(contact.phone)}</span>
            </PhoneLink>
          </div>
        ))}
        <Button variant="secondary" fullWidth className="!min-h-9 !py-1.5 !text-[13px] !rounded-lg" onClick={onClose}>취소</Button>
      </div>
    </Modal>
  );
}
