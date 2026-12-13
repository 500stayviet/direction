"use client";

import { AppLoading, RoutePendingNotice } from "@/components/AppLoading";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { useEffect, useMemo, useRef, useState, useTransition, useSyncExternalStore } from "react";
import { ListCardAlertBadges } from "@/components/ListCardAlertBadges";
import { ScheduleDot,ScheduleIcon } from "@/components/ScheduleIcons";
import { PhoneChip } from "@/components/PhoneLink";
import { ListPageHeader } from "@/components/ListPageHeader";
import { agendaWeekCardHeight, agendaDayGroups, agendaMonthGroups, agendaMonthLabel, agendaDateBlock, agendaWeekDates, agendaLabel, agendaJointBrokerageLabel, agendaSections, groupAgenda, scheduleDate, validDate } from "@/lib/scheduleAgenda";
import { baseKoreanHolidays, type HolidayMap } from "@/lib/koreanHolidays";
import { useRouter } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { isScheduleEnded } from "@/lib/date";
import { consumeListSwipeNudge } from "@/lib/customerSwipeHint";
import { deleteSchedule, setScheduleWorkspaceShared, upsertSchedule } from "@/lib/storage";
import { peekCurrentUser } from "@/lib/auth";
import {
  confirmForeignTeamEdit, teamSharerLabel,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import {
  getListCardAlertBadges,
  getTeamAlertsSnapshot,
  isShareUnseen,
  markShareSeen,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  useCustomersList,
  useSchedulesList,
} from "@/hooks/useEntityList";
import { TeamShareChip } from "@/components/SiteShareUi";
import type { Customer, Schedule } from "@/lib/types";

type PendingAction = { id: string; type: "complete" | "delete" };

export default function NaviEntryPage() {
  const router = useRouter();
  const [routePending, startRoute] = useTransition();
  const {
    items: schedules,
    loading,
    failed,
    retry,
    setItems: setSchedules,
  } = useSchedulesList();
  const { items: customerList } = useCustomersList();
  const customers = useMemo(() => {
    const map: Record<string, Customer> = {};
    for (const c of customerList) map[c.id] = c;
    return map;
  }, [customerList]);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [nudgeFirstCard, setNudgeFirstCard] = useState(false);
  useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );

  useEffect(() => {
    if (schedules.length === 0) return;
    if (consumeListSwipeNudge("navi")) setNudgeFirstCard(true);
  }, [schedules.length]);

  const today = scheduleDate();
  const filtered = schedules.filter(s => {
    const name = customers[s.customerId ?? ""]?.name;
    return [agendaLabel(s,name),s.title,s.location,s.notes,agendaJointBrokerageLabel(s),...s.properties.map(p=>p.address)].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  const sections = agendaSections(filtered,today);
  const upcomingRef=useRef<HTMLElement|null>(null);
  const [weekCardHeight,setWeekCardHeight]=useState(56);
  const weekDates=agendaWeekDates(today);
  const weekMonthCount=new Set(weekDates.map(d=>d.slice(0,7))).size;
  useEffect(()=>{
    const section=upcomingRef.current;
    if(!section)return;
    const nav=document.querySelector<HTMLElement>("[data-bottom-tab-bar]");
    const header=document.querySelector<HTMLElement>("[data-list-header]");
    const search=document.querySelector<HTMLElement>('[aria-label="일정 검색"]');
    let frame=0;
    const measure=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const top=section.getBoundingClientRect().top+window.scrollY;
        const bottom=nav?.getBoundingClientRect().height??64;
        setWeekCardHeight(agendaWeekCardHeight(window.innerHeight,top,bottom,weekMonthCount));
      });
    };
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    if(nav)observer?.observe(nav);
    if(header)observer?.observe(header);
    if(search)observer?.observe(search);
    window.addEventListener("resize",measure);
    measure();
    return()=>{observer?.disconnect();cancelAnimationFrame(frame);window.removeEventListener("resize",measure);};
  },[weekMonthCount,loading,failed]);

  const [officialHolidays,setOfficialHolidays]=useState<HolidayMap>({});
  const yearKey=[...new Set([today.slice(0,4),...agendaWeekDates(today).map(d=>d.slice(0,4)),...schedules.flatMap(s=>s.visitDate&&validDate(s.visitDate)?[s.visitDate.slice(0,4)]:[])])].filter(year=>/^20\d{2}$/.test(year)).slice(0,8).join(",");
  useEffect(()=>{
    const controller=new AbortController();
    for(const year of yearKey.split(",").filter(Boolean)){
      void fetch(`/api/korean-holidays?year=${year}`,{signal:controller.signal})
        .then(r=>r.ok?r.json():null)
        .then(data=>{if(!controller.signal.aborted&&data?.ok&&data.holidays)setOfficialHolidays(prev=>({...prev,...data.holidays}));})
        .catch(()=>undefined);
    }
    return()=>controller.abort();
  },[yearKey]);
  const holidays={...baseKoreanHolidays("2026"),...baseKoreanHolidays("2027"),...officialHolidays};

  const pendingSchedule = pending
    ? schedules.find((s) => s.id === pending.id)
    : undefined;
  const pendingForeign = Boolean(
    pendingSchedule &&
      isForeignTeamItem(pendingSchedule.createdBy, peekCurrentUser()?.id)
  );
  const pendingName = pendingSchedule
    ? agendaLabel(pendingSchedule, customers[pendingSchedule.customerId ?? ""]?.name)
    : "";

  const closePending = () => {
    if (busy) return;
    setPending(null);
  };

  const myId = peekCurrentUser()?.id;

  const toggleTeamShare = async (s: Schedule) => {
    if (busy) return;
    if (isForeignTeamItem(s.createdBy, myId)) return;
    const prevShared = Boolean(s.workspaceShared);
    const nextShared = !prevShared;
    setSchedules((prev) =>
      prev.map((item) =>
        item.id === s.id
          ? { ...item, workspaceShared: nextShared }
          : item
      )
    );
    setBusy(true);
    try {
      const updated = await setScheduleWorkspaceShared(s.id, nextShared);
      if (updated) {
        setSchedules((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      }
    } catch (err: unknown) {
      setSchedules((prev) =>
        prev.map((item) =>
          item.id === s.id
            ? { ...item, workspaceShared: prevShared }
            : item
        )
      );
      alert(err instanceof Error ? err.message : "팀 공유 변경에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const confirmPending = async () => {
    if (!pending || !pendingSchedule || busy) return;
    const myId = peekCurrentUser()?.id;
    const foreign = isForeignTeamItem(pendingSchedule.createdBy, myId);
    // 삭제(숨김)는 모달에서 이미 확인했으므로 같은 확인을 반복하지 않는다
    if (foreign && pending.type !== "delete") {
      if (!confirmForeignTeamEdit("일정")) return;
    }
    setBusy(true);
    try {
      if (pending.type === "delete") {
        await deleteSchedule(pendingSchedule.id);
        setSchedules((prev) =>
          prev.filter((s) => s.id !== pendingSchedule.id)
        );
      } else {
        const next = await upsertSchedule({
          ...pendingSchedule,
          visitCompleted: true,
          updatedAt: new Date().toISOString(),
        });
        setSchedules(next);
      }
      setNudgeFirstCard(false);
      setPending(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "처리에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="-mx-4 bg-[#E0F2FE] px-4 pb-4" style={{minHeight:"calc(100dvh - 5rem - env(safe-area-inset-bottom))"}}>
      {routePending ? <RoutePendingNotice/> : null}
      <ListScrollShareTarget idPrefix="list-navi" />
      <ListPageHeader kind="schedule" count={schedules.length} loading={loading} />
      <input aria-label="일정 검색" placeholder="일정명 · 고객 · 장소 검색" className="w-full min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-[14px] mb-0.5" value={query} onChange={e=>setQuery(e.target.value)} />
      {failed ? <ListLoadFailedNotice onRetry={retry} /> : null}
      {loading ? <AppLoading compact/> : null}
      {([{label:"",items:[...sections.week,...sections.later]},{label:"지난 미완료 일정",items:sections.past},{label:"완료 일정",items:sections.completed}]).map((section,si)=>section.items.length||si===0?<section key={section.label||"upcoming"} ref={si===0?upcomingRef:undefined} className="mb-2">
        {section.label?<h2 className="mt-1 mb-0.5 text-[12px] font-bold text-slate-500">{section.label}</h2>:null}
        {agendaMonthGroups(agendaDayGroups(section.items,si===0?agendaWeekDates(today):[])).map(month=><div key={month.month||"undated"} className="space-y-1">
          <h2 className="text-[12px] font-bold leading-[15px] text-slate-500 pt-0.5">{agendaMonthLabel(month.month)}</h2>
          {month.days.map(day=>{
            const holiday=holidays[day.date];
            const date=agendaDateBlock(day.date,today,holiday);
            return <div key={day.date||"unscheduled"} data-agenda-date={day.date} style={si===0&&weekDates.includes(day.date)?{minHeight:weekCardHeight}:undefined} className="flex overflow-hidden rounded-[9px] bg-white min-h-[43px]">
              <div className="w-[55px] shrink-0 flex flex-col items-center justify-center px-0.5 py-[3px] text-white text-center" style={{backgroundColor:date.color}}>
                <span className="font-extrabold tabular-nums text-[23px] leading-[24px]">{date.number}</span>
                <span className="text-[10px] leading-[11px]">{date.weekday}</span>
                {holiday?<span className="text-[8px] leading-[9px] break-keep tracking-[-0.3px]" title={holiday}>{holiday}</span>:null}
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center px-[7px] py-[5px]">
                {!day.items.length&&!loading&&!failed?<span className="text-[10px] leading-[12px] text-slate-400">{query.trim()?"검색 결과 없음":"일정 없음"}</span>:null}
                {groupAgenda(day.items).map((group,gi)=><div key={group[0].id} className={gi?"border-t border-slate-100 mt-[3px] pt-[3px]":""}>
                  <div className="font-bold text-[12px] leading-[14px] tabular-nums" style={{color:date.color}}>{group[0].visitTime||"시간 미정"}</div>
                  {group.map((s,index)=>{
                    const done=isScheduleEnded(s),href=`/schedules/${s.id}?from=navi`,unseen=isShareUnseen("navi",s.id);
                    const location=s.location?.trim()??"";
                    const propertyAddresses=s.properties.map(p=>[p.address,p.buildingName&&!(p.address??"").includes(p.buildingName)?p.buildingName:"",p.roomNo&&!(p.address??"").includes(p.roomNo)?p.roomNo:""].filter(Boolean).join(" "));
                    const addresses=[...new Set([location,...propertyAddresses.filter(address=>!location.includes(address))].filter(Boolean))];
                    const details=[s.endTime?"~"+s.endTime:"",...addresses,s.scheduleKind==="other"?s.notes:"",teamSharerLabel(s.createdByName,s.createdBy,myId)].filter(Boolean).join(" · ");
                    return <div key={s.id} id={`list-navi-${s.id}`}>
                      <PrefetchHref href={href}/>
                      <SwipeRevealRow hintNudge={nudgeFirstCard&&si===0&&index===0&&s.id===sections.week[0]?.id} leftActionLabel={done?"복구/수정":"종료"} onTap={()=>{if(unseen)markShareSeen("navi",s.id);if(!routePending)startRoute(()=>router.push(href));}} onSwipeLeft={()=>{if(done){markShareSeen("navi",s.id);router.push(href+"&restore=1");}else setPending({id:s.id,type:"complete"});}} onSwipeRight={()=>{if(!isForeignTeamItem(s.createdBy,myId)&&s.workspaceShared){alert("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setPending({id:s.id,type:"delete"});}}>
                        <div className="flex items-center gap-1 bg-white">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start gap-1"><span className="mt-1"><ScheduleDot schedule={s}/></span><p className="text-[13px] font-bold leading-[15px] break-words">{agendaLabel(s,customers[s.customerId??""]?.name)}</p></div>
                            {details?<p className="pl-[11px] text-[11px] leading-[12px] text-slate-500 whitespace-pre-wrap break-words">{details}</p>:null}
                            {agendaJointBrokerageLabel(s)?<p className="pl-[11px] text-[10px] leading-[12px] text-[#0E7490] break-words">{agendaJointBrokerageLabel(s)}</p>:null}
                            {!done?<ListCardAlertBadges floating={false} badges={getListCardAlertBadges({tab:"navi",id:s.id})}/>:null}
                          </div>
                          {s.customerId&&customers[s.customerId]?.phone?<PhoneChip phone={customers[s.customerId]?.phone} done={done}/>:null}
                          {s.workspaceId?<TeamShareChip shared={Boolean(s.workspaceShared)} done={done} disabled={busy} locked={isForeignTeamItem(s.createdBy,myId)} tone="quiet" onToggle={()=>void toggleTeamShare(s)}/>:null}
                          <ScheduleIcon kind="chevron" className="h-3.5 w-3.5 shrink-0 text-slate-400"/>
                        </div>
                      </SwipeRevealRow>
                    </div>;
                  })}
                </div>)}
              </div>
            </div>;
          })}
        </div>)}
      </section>:null)}
      <Modal
        open={Boolean(pending)}
        onClose={closePending}
        title={
          pending?.type === "delete"
            ? pendingForeign
              ? "내 목록에서 숨길까요?"
              : "일정을 영구 삭제할까요?"
            : "일정을 종료할까요?"
        }
        description={
          pendingSchedule
            ? pending?.type === "delete"
              ? pendingForeign
                ? `${pendingName} 일정은 팀원의 일정이라 내 목록에서만 숨깁니다. 원본은 삭제되지 않습니다.`
                : `${pendingName} 일정을 삭제합니다. 삭제하면 복구할 수 없습니다.`
              : `${pendingName} 일정을 종료 처리합니다. 목록 하단으로 이동합니다.`
            : pending?.type === "delete"
              ? "이 일정을 삭제합니다. 삭제하면 복구할 수 없습니다."
              : "이 일정을 종료 처리합니다."
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={closePending}
          >
            {pending?.type === "delete" ? "취소" : "아니오"}
          </Button>
          <Button
            disabled={busy}
            className={
              pending?.type === "delete"
                ? "!bg-red-500 hover:!bg-red-600"
                : undefined
            }
            onClick={() => void confirmPending()}
          >
            {busy
              ? "처리 중…"
              : pending?.type === "delete"
                ? pendingForeign
                  ? "숨기기"
                  : "영구 삭제"
                : "예"}
          </Button>
        </div>
      </Modal>
    </main>
  );
}
