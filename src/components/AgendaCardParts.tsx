import type { ReactNode } from "react";
import { agendaCustomerLines } from "@/lib/scheduleAgenda";
import { formatPhone } from "@/lib/format";
import { PhoneHandsetIcon, PhoneLink } from "./PhoneLink";
import { Modal } from "@/components/ui/Modal";

export function AgendaCardTitle({ number, children }: { number?: number; children?: ReactNode }) {
  const tone = number ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-[#175AAA]";
  return (
    <div className={`-mx-3 -mt-3 mb-2 flex flex-wrap items-center justify-between gap-x-2 rounded-t-xl px-3 py-1.5 ${tone}`}>
      <h3 className="text-[16px] font-bold">{number ? `매물 ${number}` : "고객"}</h3>
      {children}
    </div>
  );
}
export function Fold({label,open,onToggle,children,className=""}:{label:string;open:boolean;onToggle:()=>void;children?:ReactNode;className?:string}) {
  return <>
    <button type="button" aria-expanded={open} onClick={onToggle}
      className={`mt-0.5 inline-flex min-h-11 shrink-0 items-center gap-1 text-[13px] font-bold text-[#3182F6] ${className}`}>
      {label}<span aria-hidden>{open?"▴":"▾"}</span>
    </button>
    {open ? children : null}
  </>;
}

export function PriceAuthor({name}:{name?:string}) {
  return name ? <span className="text-[12px] font-normal text-violet-600 [overflow-wrap:anywhere]"> · {name}</span> : null;
}

export function AgendaConditions({item,author,large=false}:{item:Parameters<typeof agendaCustomerLines>[0];author?:string;large?:boolean}) {
  const {wish,terms}=agendaCustomerLines(item);
  if (!wish && !terms && !author) return null;
  return <span data-agenda-facts className={`mt-1 block min-w-0 break-keep ${large?"text-[15px]":"text-[13px]"} leading-snug text-slate-600 [overflow-wrap:anywhere]`}>
    {wish && <span className="block font-semibold text-[#243B56]">{wish}</span>}
    {(terms || author) && <span data-agenda-terms className="block text-right font-semibold text-[#243B56]">{terms}<PriceAuthor name={author}/></span>}
  </span>;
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

export function CustomerPhoneModal({ name, phone, onClose }: { name: string; phone: string; onClose: () => void }) {
  return (
    <Modal open dense scheduleBackDismiss onClose={onClose}>
      <div data-customer-contact>
        <h2 className="min-w-0 break-keep text-[15px] font-bold [overflow-wrap:anywhere]">{name}</h2>
        <p className="mb-3 mt-1 text-[12px] text-slate-500">고객에게 전화합니다</p>
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-slate-50 p-3">
          <div className="min-w-0 flex-1"><p className="text-[12px] font-semibold text-slate-500">고객</p><p className="text-[18px] font-bold">{formatPhone(phone)}</p></div>
          <AgendaPhoneButton phone={phone} label="고객" />
        </div>
        <button type="button" className="min-h-11 w-full text-[14px] font-bold text-slate-500" onClick={onClose}>닫기</button>
      </div>
    </Modal>
  );
}
