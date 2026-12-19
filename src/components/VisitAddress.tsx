import type {Property} from "@/lib/types";
import {visitAddressLabel,visitBadge} from "@/lib/visitScheduleProperties";

export function VisitAddress({property}:{property:Property}) {
 const badge=visitBadge(property);
 return <>
  <span data-loaded-badge={badge} className={`mr-1 inline-block rounded px-1.5 py-0.5 align-middle text-[10px] font-bold leading-tight ${badge==="공동중개"?"bg-emerald-50 text-[#077361]":"bg-slate-100 text-slate-500"}`}>{badge}</span>
  {visitAddressLabel(property)}
 </>;
}
