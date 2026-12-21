"use client";
import { useScheduleNetworkProperties } from "@/hooks/useScheduleNetworkProperties";
import { ListedBadges, PropertyBadges } from "./VisitAddress";
import { selectedNetworkProperty, type NetworkScheduleKind } from "@/lib/scheduleNetworkProperties";
import { visitPriceLabel } from "@/lib/visitScheduleProperties";
import { agendaCustomerTitle } from "@/lib/scheduleAgenda";
import { useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { AppLoading } from "@/components/AppLoading";
import { useMatchAmountFilter } from "@/hooks/useMatchAmountFilter";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import {
  CUSTOMER_LOAD_TABS,
  LOAD_TAB_LABEL,
  PROPERTY_LOAD_TABS,
  customerLoadRow,
  customerLoadTabs,
  customerMatchesQuery,
  defaultLoadTab,
  propertyLoadRow,
  propertyLoadTabs,
  propertyMatchesQuery,
  type LoadRow,
  type LoadSheetTab,
} from "@/lib/scheduleLoadSheet";
import type { Customer, ListedProperty, Property } from "@/lib/types";

type CommonProps = { userId: string | null; onClose: () => void; loading?: boolean; failed?: boolean; onRetry?: () => void };
type PropertySheetProps = CommonProps & { kind: "property"; properties: ListedProperty[]; customer?: Customer; network?: { kind: NetworkScheduleKind; select: (p: Property) => void }; onSelect: (p: ListedProperty) => void };
type CustomerSheetProps = CommonProps & { kind: "customer"; customers: Customer[]; property?: ListedProperty; onSelect: (c: Customer) => void };

/** 시안 s3 — 매칭/내 것/팀(최근) 탭 하단 시트. 열 때마다 새로 마운트해 탭·검색·선택을 초기화한다. */
export function ScheduleLoadSheet(props: PropertySheetProps | CustomerSheetProps) {
  const { userId, onClose, loading = false, failed = false, onRetry } = props;
  const isProperty = props.kind === "property";
  const counterpart = props.kind === "property" ? props.customer : props.property;
  const { excluded } = useMatchExcludes();
  const { filter } = useMatchAmountFilter(isProperty ? "customer" : "property", counterpart?.id ?? "");
  const [tab, setTab] = useState<LoadSheetTab>(defaultLoadTab(Boolean(counterpart)));
  const [query, setQuery] = useState("");
  const network = props.kind === "property" ? props.network : undefined;
  const external = useScheduleNetworkProperties(network?.kind,
    props.kind === "property" ? props.customer : undefined, userId, filter, excluded);
  const [picked, setPicked] = useState<{ id: string; externalKey?: string } | null>(null);
  const reset = () => { external.cancel(); setPicked(null); };
  const close = () => { external.cancel(); onClose(); };

  const propertyItems = props.kind === "property" ? props.properties : undefined;
  const customerItems = props.kind === "customer" ? props.customers : undefined;
  const lists = useMemo((): Record<LoadSheetTab, ListedProperty[]> => {
    if (propertyItems) {
      const t = propertyLoadTabs({ properties: propertyItems, customer: counterpart as Customer | undefined, userId, excluded, filter });
      return { match: t.match, mine: t.mine, team: t.team, recent: [] as ListedProperty[] } as Record<LoadSheetTab, ListedProperty[]>;
    }
    const t = customerLoadTabs({ customers: customerItems ?? [], property: counterpart as ListedProperty | undefined, userId, excluded, filter });
    return { match: t.match, mine: t.mine, recent: t.recent, team: [] } as unknown as Record<LoadSheetTab, ListedProperty[]>;
  }, [propertyItems, customerItems, counterpart, userId, excluded, filter]);

  const tabs = isProperty ? PROPERTY_LOAD_TABS : CUSTOMER_LOAD_TABS;
  const rowsFor = (t: LoadSheetTab): { id: string; row: LoadRow; property?: ListedProperty }[] => {
    if (props.kind === "property") {
      return (lists[t] as ListedProperty[]).filter(p => propertyMatchesQuery(p, query)).map(p => ({ id: p.id, row: propertyLoadRow(p, userId), property:p }));
    }
    return (lists[t] as unknown as Customer[]).filter(c => customerMatchesQuery(c, query)).map(c => ({ id: c.id, row: customerLoadRow(c, userId) }));
  };
  const rows = rowsFor(tab);
  const showExternal = tab === "match" && external.allowed;
  const publicRows = showExternal ? external.rows.filter(p =>
    [p.region, p.agency.name].some(s => (s ?? "").toLowerCase().includes(query.trim().toLowerCase()))) : [];
  const count = (t: LoadSheetTab) => {
    const internal = lists[t].length;
    if (t !== "match" || !external.allowed) return internal;
    return external.status === "ready" ? internal + external.rows.length : internal + "+";
  };
  const valid = picked && (picked.externalKey !== undefined
    ? picked.externalKey === external.key && publicRows.some(p => p.publicId === picked.id)
    : rows.some(row => row.id === picked.id));
  const noun = isProperty ? "매물" : "고객";
  const confirm = () => {
    if (!picked || !valid || external.checking) return;
    if (picked.externalKey !== undefined) {
      if (network) void external.verify(picked.id, row => network.select(selectedNetworkProperty(row)));
      return;
    }
    if (props.kind === "property") {
      const p = props.properties.find(x => x.id === picked.id);
      if (p) props.onSelect(p);
    } else {
      const c = props.customers.find(x => x.id === picked.id);
      if (c) props.onSelect(c);
    }
  };
  const subtitle = counterpart
    ? isProperty
      ? `${agendaCustomerTitle((counterpart as Customer).name,(counterpart as Customer).phone)} 고객 조건 기준`
      : `${[(counterpart as ListedProperty).address, (counterpart as ListedProperty).roomNo].filter(Boolean).join(" ") || "선택한 매물"} 기준`
    : undefined;
  const emptyText = query.trim() ? `검색된 ${noun}이(가) 없습니다.` : tab === "match" ? `조건에 맞는 ${noun}이(가) 없습니다.` : `${noun}이(가) 없습니다.`;

  return (
    <Modal
      open
      onClose={close}
      dense
      dismissOnDrag
      scheduleBackDismiss
      showClose
      title={`${noun} 불러오기`}
      description={subtitle}
      footer={<Button type="button" fullWidth disabled={!valid || external.checking} onClick={confirm}>{isProperty ? "이 매물로 선택" : "이 고객으로 선택"}</Button>}
    >
      <div role="tablist" aria-label={`${noun} 구분`} className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {tabs.map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { reset(); setTab(t); }} className={`min-h-10 rounded-lg text-[13px] font-semibold ${tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
            {LOAD_TAB_LABEL[t][props.kind]} <span className={tab === t ? "text-[#3182F6]" : ""}>{count(t)}</span>
          </button>
        ))}
      </div>
      <input type="search" aria-label={isProperty ? "주소·건물명 검색" : "이름·전화번호 검색"} className="mt-1.5 w-full min-w-0 rounded-lg border border-gray-200 bg-slate-50 px-2.5 py-2 text-[13px] min-h-10" placeholder={isProperty ? "주소·건물명 검색" : "이름·전화번호 검색"} value={query} onChange={e => { reset(); setQuery(e.target.value); }} />
      <div role="radiogroup" aria-label={`${noun} 목록`} className="mt-1 max-h-[44vh] overflow-auto divide-y divide-slate-100">
        {loading && !rows.length ? <AppLoading compact /> : failed && !rows.length ? (
          <div role="alert" className="py-2 text-[12px] text-slate-500">{noun} 목록을 불러오지 못했습니다. <button type="button" className="min-h-9 font-semibold text-[#0E7490]" onClick={onRetry}>다시 시도</button></div>
        ) : rows.length ? rows.map(({ id, row, property }) => {
          const on = picked?.id === id && !picked.externalKey;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} onClick={() => { external.cancel(); setPicked({ id }); }} className="flex min-h-[64px] w-full items-center gap-2.5 py-2 text-left">
              <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold text-white ${isProperty ? "bg-[#2B6CA3]" : "bg-slate-500"}`}>{row.badge}</span>
              <span className="min-w-0 flex-1">
                {property && <ListedBadges property={property} viewer={userId}/>}
                <span className="flex min-w-0 items-center gap-1 text-[14px] font-bold leading-tight"><span className="min-w-0 break-words">{row.title}</span>{!property && row.team ? <span className="shrink-0 rounded bg-emerald-50 px-1 text-[10px] font-bold text-emerald-700">팀</span> : null}</span>
                {row.sub ? <span className="mt-0.5 block break-keep break-words text-[12px] leading-tight text-slate-500">{row.sub}</span> : null}
                {row.price ? <span className="mt-0.5 block break-words text-[13px] font-bold leading-tight">{row.price}</span> : null}
                {row.note ? <span className="mt-0.5 block break-words text-[12px] font-semibold leading-tight text-[#3182F6]">{row.note}</span> : null}
              </span>
              <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#3182F6]" : "border-slate-300"}`}>{on ? <span className="h-3 w-3 rounded-full bg-[#3182F6]" /> : null}</span>
            </button>
          );
        }) : !showExternal ? <p className="py-3 text-[12px] text-slate-500">{emptyText}</p> : null}
        {showExternal && <>
          <p className="py-1 text-[12px] font-bold text-violet-600">
            협업매물{external.status === "ready" ? " · " + publicRows.length + "건" : ""}
          </p>
          {external.status === "loading" ? <AppLoading compact /> : external.status !== "ready" ? (
            <div role="alert" className="py-2 text-[12px] text-slate-500">
              {external.status === "gone" ? "공개 상태가 바뀌었어요. 다시 확인해 주세요." : "협업매물을 확인할 수 없습니다."}
              <button type="button" className="min-h-9 font-semibold text-[#0E7490]" onClick={() => { reset(); external.retry(); }}>다시 시도</button>
            </div>
          ) : publicRows.length ? publicRows.map(p => {
            const on = picked?.externalKey === external.key && picked.id === p.publicId;
            return <button key={"network:" + p.publicId} type="button" role="radio" aria-checked={on}
              disabled={external.checking} onClick={() => setPicked({id:p.publicId, externalKey:external.key})}
              className="flex min-h-[64px] w-full items-center gap-2.5 py-2 text-left">
              <span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
                <PropertyBadges source="저장 사본" joint/>
                <span className="block text-[14px] font-bold leading-tight">{[p.region,p.roomType].filter(Boolean).join(" ") || "협업매물"}</span>
                <span className="mt-0.5 block text-[12px] text-slate-500">{visitPriceLabel(p)} <span className="text-violet-600">· {p.agency.name}</span></span>
              </span>
              <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#3182F6]" : "border-slate-300"}`}>{on ? <span className="h-3 w-3 rounded-full bg-[#3182F6]" /> : null}</span>
            </button>;
          }) : <p className="py-3 text-[12px] text-slate-500">조건에 맞는 협업매물이 없습니다.</p>}
          {external.checking && <p role="status" className="py-1 text-[12px] text-slate-500">공개 상태 확인 중…</p>}
        </>}
      </div>
    </Modal>
  );
}
