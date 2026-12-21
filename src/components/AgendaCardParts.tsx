import type { ReactNode } from "react";
import { formatPhone } from "@/lib/format";
import { PhoneHandsetIcon, PhoneLink } from "./PhoneLink";

export function AgendaCardTitle({ number, children }: { number?: number; children?: ReactNode }) {
  const tone = number ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-[#175AAA]";
  return (
    <div className={`-mx-3 -mt-3 mb-2 flex flex-wrap items-center justify-between gap-x-2 rounded-t-xl px-3 py-1.5 ${tone}`}>
      <h3 className="text-[16px] font-bold">{number ? `매물 ${number}` : "고객"}</h3>
      {children}
    </div>
  );
}

type PhoneAction = { label: string } & ({ phone: string; onClick?: never } | { phone?: never; onClick: () => void });

export function AgendaPhoneButton({ label, phone, onClick }: PhoneAction) {
  const style = "!inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#8CC7D4] bg-white !p-0 !text-[#0E7490] active:bg-cyan-50";
  const icon = <PhoneHandsetIcon className="h-5 w-5"/>;
  if (onClick) return <button type="button" className={style} aria-label={label} onClick={onClick}>{icon}</button>;
  if (!phone?.trim()) return null;
  return <PhoneLink phone={phone} showIcon={false} className={style}>{icon}<span className="sr-only">{label} 전화 {formatPhone(phone)}</span></PhoneLink>;
}

export function CustomerPhoneRow({ phone, linked, children }: { phone: string; linked?: boolean; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-end gap-2 text-right">
      <div data-agenda-linked-phone={linked || undefined} className="min-w-0 text-[15px] font-bold tabular-nums text-slate-900 [overflow-wrap:anywhere]">
        {children ?? formatPhone(phone)}
      </div>
      <AgendaPhoneButton phone={phone} label="고객"/>
    </div>
  );
}
