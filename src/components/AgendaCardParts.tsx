import type { ReactNode } from "react";
import { agendaCustomerLines, agendaListSummary, agendaSubject, scheduleKindOf, SCHEDULE_CHIP, SCHEDULE_LABEL, SCHEDULE_SHORT_LABEL } from "@/lib/scheduleAgenda";
import type { Customer, Schedule } from "@/lib/types";
import { formatPhone } from "@/lib/format";
import { PhoneHandsetIcon, PhoneLink } from "./PhoneLink";
import { Modal } from "@/components/ui/Modal";

/** 거래 종류 뱃지 색(월세 파랑·전세 초록·매매 주황). 모르는 값은 회색 */
const DEAL_BADGE: Record<string, string> = {
  월세: "bg-[#E8F0FF] text-[#175AAA]",
  전세: "bg-[#E3F6EC] text-[#0F7A43]",
  매매: "bg-[#FFEBE2] text-[#B8480F]",
};
/** 거래 종류는 뱃지로 보이므로 금액 줄 앞의 "월세 · "를 뺀다 */
export function splitDealLine(line: string): { deal: string; terms: string } {
  const m = /^(월세|전세|매매) · (.*)$/.exec(line);
  if (!m) return { deal: "", terms: line };
  const terms = m[1] === "매매" && m[2] && !m[2].startsWith("매매가") ? `매매가 ${m[2]}` : m[2];
  return { deal: m[1], terms };
}
export const stripDealLabel = (line: string) => splitDealLine(line).terms;
/** 일정 목록 카드의 금액 줄: 거래 종류 뱃지를 금액 바로 왼쪽에 둔다 */
export function AgendaAmountLine({ text }: { text: string }) {
  const { deal, terms } = splitDealLine(text);
  return (
    <p data-agenda-amount className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-right text-[14px] font-extrabold leading-[19px] text-[#175AAA]">
      {deal ? <DealBadge deal={deal} size="sm" /> : null}
      <span className="min-w-0 break-keep [overflow-wrap:anywhere]">{terms}</span>
    </p>
  );
}
export function DealBadge({ deal, size = "lg" }: { deal: string; size?: "lg" | "sm" }) {
  const dims = size === "sm" ? "h-6 px-2.5 text-[13px]" : "h-8 min-w-[54px] px-3.5 text-[16px]";
  return <span data-agenda-deal-badge className={`inline-flex ${dims} shrink-0 items-center justify-center whitespace-nowrap rounded-lg font-extrabold ${DEAL_BADGE[deal] ?? "bg-slate-100 text-slate-600"}`}>{deal}</span>;
}
/** 고객·매물 카드 제목 줄. 거래 종류(deal)가 있으면 왼쪽에 큰 뱃지를 두고, 매물은 "n번 매물"을 오른쪽 끝에 둔다. */
export function AgendaCardTitle({ number, deal, children }: { number?: number; deal?: string; children?: ReactNode }) {
  const tone = number ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-[#175AAA]";
  const label = number ? `${number}번 매물` : "고객";
  const wrap = `-mx-3 -mt-3 mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-t-xl px-3 py-1.5 ${tone}`;
  if (!deal) {
    return (
      <div className={wrap}>
        <h3 className="text-[16px] font-bold">{label}</h3>
        {children}
      </div>
    );
  }
  return (
    <div className={wrap}>
      <DealBadge deal={deal} />
      {number ? (
        <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-bold">
          <h3 className="shrink-0 text-[14px] font-bold">{label}</h3>
          {children ? <><span aria-hidden>·</span>{children}</> : null}
        </div>
      ) : (
        <>
          <h3 className="sr-only">{label}</h3>
          {children}
        </>
      )}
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

/** 일정 목록 카드의 본문(시각·종류·이름·주소·금액). 일정 화면과 AI 비서 창이 같은 모양을 쓴다 */
export function AgendaListCardBody({ s, customer, upcomingMode = true, children }: { s: Schedule; customer?: Customer; upcomingMode?: boolean; children?: ReactNode }) {
  const kind = scheduleKindOf(s);
  const chip = SCHEDULE_CHIP[kind];
  const summary = agendaListSummary(s, customer);
  const notes = s.scheduleKind === "other" ? s.notes?.trim() ?? "" : "";
  const jointLine = summary.joint;
  return (
    <div className="flex min-w-0 flex-col gap-1 break-keep [overflow-wrap:anywhere] max-[340px]:gap-0.5">
      <time className="-mb-[2px] block text-[16px] font-extrabold leading-5 tracking-[-0.03em] text-[#175AAA] tabular-nums">{s.visitTime||"미정"}</time>
      <div className="flex items-start gap-[5px]">
        <span className="inline-flex h-[22px] min-w-[34px] shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] px-[6px] text-[12px] font-bold" style={{backgroundColor:chip.bg,color:chip.fg}} title={SCHEDULE_LABEL[kind]}>{kind==="other"?SCHEDULE_LABEL[kind]:SCHEDULE_SHORT_LABEL[kind]}</span>
        <p className={`min-w-0 flex-1 text-[15px] font-bold leading-[22px] ${kind==="other"?"truncate":"break-words [overflow-wrap:anywhere]"} ${upcomingMode?"":"text-[#586E86]"}`}>{agendaSubject(s,customer)}</p>
      </div>
      {kind==="other"&&notes?<p className="-mt-[3px] truncate text-[14px] font-medium leading-[20px] text-[#586E86]">{notes.replace(/\s+/g," ")}</p>:null}
      {summary.address||summary.detail||summary.propertyCount?<div className={`break-keep [overflow-wrap:anywhere] ${kind==="other"&&notes?"mt-1":"-mt-[3px]"}`}>
      {summary.address?<p className={`${kind==="other"?"truncate":"break-keep"} text-[14px] font-bold leading-[19px] text-[#243B56] [overflow-wrap:anywhere]`} data-agenda-address title={summary.address}>{summary.address}</p>:null}
      {summary.detail||summary.propertyCount?<p className="break-keep text-[13px] font-semibold leading-[18px] text-[#243B56] [overflow-wrap:anywhere]" data-agenda-building>{summary.detail}{summary.propertyCount?<span className="font-bold text-[#226EDF]">{summary.detail?" ":""}{summary.propertyCount}</span>:null}</p>:null}
      </div>:null}
      {summary.condition?<AgendaAmountLine text={summary.condition}/>:null}
      {summary.amount?<AgendaAmountLine text={summary.amount}/>:null}
      {jointLine?<p className="break-keep [overflow-wrap:anywhere] max-[360px]:tracking-[-0.04em] text-[12.5px] font-semibold leading-[17px] text-[#077361]">{jointLine}</p>:null}
      {children}
    </div>
  );
}
