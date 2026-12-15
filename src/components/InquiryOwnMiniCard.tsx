"use client";
import { PhoneHandsetIcon } from "@/components/PhoneLink";
import { InquiryGuideNotice } from "@/components/InquiryGuideNotice";

/** 채팅 헤더 우측 — 상대가 공개에 동의한 업체 전화와 기존 안내. 협업 카드는 InquiryMatchCards 가 맡는다. */
export function InquiryHeaderActions({ userId, phone }: { userId: string | null; phone: string | null }) {
  return <div className="flex shrink-0 items-center gap-1">
    {phone && /^[0-9]{8,11}$/.test(phone) ? <a href={`tel:${phone}`} aria-label="원터치 전화걸기" data-testid="chat-phone"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"><span className="flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]"><PhoneHandsetIcon className="h-[22px] w-[22px]"/></span></a> : null}
    <InquiryGuideNotice userId={userId} compact />
  </div>;
}
