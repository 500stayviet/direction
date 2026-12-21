"use client";

import { useAgendaReturn, type AgendaPosition } from "@/hooks/useAgendaReturn";
import { AppLoading, RoutePendingNotice } from "@/components/AppLoading";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, useSyncExternalStore } from "react";
import { ListCardAlertBadges } from "@/components/ListCardAlertBadges";
import { ListPageHeader } from "@/components/ListPageHeader";
import { agendaWeekCardHeight, agendaDayGroups, agendaMonthGroups, agendaMonthLabel, agendaDateBlock, agendaWeekDates, agendaLabel, agendaJointBrokerageLabel, agendaSubject,agendaDateTone, agendaNewHref, agendaListSummary, agendaUpcomingList, agendaRecords, scheduleDate, scheduleKindOf, validDate, SCHEDULE_CHIP, SCHEDULE_LABEL, SCHEDULE_SHORT_LABEL } from "@/lib/scheduleAgenda";
import { useScheduleHistory } from "@/hooks/useScheduleHistory";
import { baseKoreanHolidays, type HolidayMap } from "@/lib/koreanHolidays";
import { useRouter } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { isScheduleEnded } from "@/lib/date";
import { deleteSchedule, setScheduleWorkspaceShared, upsertSchedule } from "@/lib/storage";
import { peekCurrentUser } from "@/lib/auth";
import {
  confirmForeignTeamEdit, teamSharerLabel,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import {
  getListCardAlertBadges,
  getTeamAlertsSnapshot,
  markShareRowSeen,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  useCustomersList,
  useSchedulesList,
} from "@/hooks/useEntityList";
import { blockScheduleShare } from "@/lib/scheduleNetworkPolicy";
import { TeamShareChip } from "@/components/SiteShareUi";
import type { Customer, Schedule } from "@/lib/types";

type PendingAction = { id: string; type: "complete" | "delete" };
const HISTORY_CLOSE_DELAY_MS = 4_000;

function timelineTop(view: HTMLElement, item: HTMLElement) {
  return item.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop;
}

export default function SchedulesPage() {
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
  useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );

  const today = scheduleDate();
  const needle = query.trim().toLowerCase();
  const matches = useCallback((s: Schedule) => {
    const customer = customers[s.customerId ?? ""];
    return [agendaLabel(s,customer),s.title,s.location,s.notes,agendaJointBrokerageLabel(s),...s.properties.map(p=>p.address)].join(" ").toLowerCase().includes(needle);
  }, [customers, needle]);
  const upcoming = agendaUpcomingList(schedules.filter(matches),today);
  const upcomingTotal = agendaUpcomingList(schedules,today).length;

  // 지난 일정: 검색 중에도 날짜별 기록을 함께 찾는다.
  const [historyOpen,setHistoryOpen]=useState(false);
  const searching=needle!=="";
  const showHistory=historyOpen||searching;
  const hist=useScheduleHistory({open:historyOpen&&!searching,today,query});
  const historyItems=agendaRecords(searching?hist.searchRecords:hist.records,schedules,today).filter(matches);
  const datedHistory=historyItems.filter(s=>s.visitDate&&validDate(s.visitDate)&&s.visitDate<=today);
  const otherHistory=historyItems.filter(s=>!s.visitDate||!validDate(s.visitDate)||s.visitDate>today);
  const viewRef=useRef<HTMLDivElement|null>(null);
  const upcomingRef=useRef<HTMLElement|null>(null);
  const [areaHeight,setAreaHeight]=useState(0);
  const agendaReturn=useAgendaReturn();
  const [restore,setRestore]=useState<AgendaPosition|null>(null);
  const [returnDate,setReturnDate]=useState("");
  useLayoutEffect(()=>{
    const position=agendaReturn?.current;
    if(!position)return;
    agendaReturn.current=null;
    if(position.userId!==peekCurrentUser()?.id)return;
    setQuery(position.query);
    setHistoryOpen(position.historyOpen);
    setRestore(position);
    if(position.key.startsWith("upcoming:"))setReturnDate(position.key.slice("upcoming:".length));
  },[agendaReturn]);
  function rememberDay(key:string){
    const view=viewRef.current,userId=peekCurrentUser()?.id;
    if(!view||!agendaReturn||!userId)return;
    const day=Array.from(view.querySelectorAll<HTMLElement>("[data-agenda-key]")).find(el=>el.dataset.agendaKey===key);
    if(day)agendaReturn.current={userId,key,pageY:window.scrollY,top:day.getBoundingClientRect().top-view.getBoundingClientRect().top,historyOpen,query};
  }
  const [barMonth,setBarMonth]=useState(today.slice(0,7));
  const [weekCardHeight,setWeekCardHeight]=useState(56);
  const weekDates=agendaWeekDates(today);
  const upcomingDays=agendaDayGroups(upcoming,weekDates);
  // 마지막 일정을 삭제/완료한 경우에도 돌아갈 날짜 한 칸은 이번 목록에서 유지한다.
  if(!searching&&returnDate>weekDates[6]&&validDate(returnDate)&&!upcomingDays.some(d=>d.date===returnDate)){
    upcomingDays.push({date:returnDate,items:[]});
    upcomingDays.sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999"));
  }
  const anchorRef=useRef<{key:string;top:number}|null>(null);
  const previewPreviousDate=useRef(false);
  const historyCloseTimer=useRef<number|null>(null);
  const upcomingScrollTop=useRef(0);
  useEffect(()=>{
    const view=viewRef.current;
    if(!view)return;
    const nav=document.querySelector<HTMLElement>("[data-bottom-tab-bar]");
    const header=document.querySelector<HTMLElement>("[data-list-header]");
    let frame=0;
    const measure=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const top=view.getBoundingClientRect().top+window.scrollY;
        const bottom=nav?.getBoundingClientRect().height??64;
        setAreaHeight(Math.max(200,Math.floor(window.innerHeight-top-bottom-8)));
        setWeekCardHeight(agendaWeekCardHeight(window.innerHeight,top,bottom,0));
      });
    };
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    if(nav)observer?.observe(nav);
    if(header)observer?.observe(header);
    window.addEventListener("resize",measure);
    measure();
    return()=>{observer?.disconnect();cancelAnimationFrame(frame);window.removeEventListener("resize",measure);};
  },[loading,failed]);

  const syncBar=useCallback(()=>{
    const view=viewRef.current;
    if(!view)return;
    const edge=view.getBoundingClientRect().top;
    const first=[...view.querySelectorAll<HTMLElement>("[data-agenda-month]")].find(el=>el.getBoundingClientRect().bottom>edge+2);
    const month=first?.dataset.agendaMonth;
    if(month!==undefined)setBarMonth(prev=>prev===month?prev:month);
  },[]);
  const clearHistoryClose=useCallback(()=>{
    if(historyCloseTimer.current===null)return;
    window.clearTimeout(historyCloseTimer.current);
    historyCloseTimer.current=null;
  },[]);
  useEffect(()=>clearHistoryClose,[clearHistoryClose,historyOpen,searching]);

  const openHistory=useCallback(()=>{
    previewPreviousDate.current=true;
    setHistoryOpen(true);
  },[]);
  const closeHistory=useCallback(()=>{
    clearHistoryClose();
    previewPreviousDate.current=false;
    const view=viewRef.current,section=upcomingRef.current;
    upcomingScrollTop.current=view&&section?Math.max(0,view.scrollTop-timelineTop(view,section)):0;
    setHistoryOpen(false);
  },[clearHistoryClose]);

  const scheduleHistoryClose=()=>{
    const view=viewRef.current,section=upcomingRef.current;
    if(view&&section)upcomingScrollTop.current=Math.max(0,view.scrollTop-timelineTop(view,section));
    if(historyCloseTimer.current!==null)return;
    historyCloseTimer.current=window.setTimeout(()=>{
      historyCloseTimer.current=null;
      const view=viewRef.current,section=upcomingRef.current;
      if(view&&section&&view.scrollTop>=timelineTop(view,section)-2)closeHistory();
    },HISTORY_CLOSE_DELAY_MS);
  };
  const captureAnchor=useCallback((todayDate: string)=>{
    const view=viewRef.current;
    if(!view)return;
    const edge=view.getBoundingClientRect().top;
    const visible=[...view.querySelectorAll<HTMLElement>("[data-agenda-key]")].filter(el=>{
      const rect=el.getBoundingClientRect();
      return rect.bottom>edge+2&&rect.top<edge+view.clientHeight;
    });
    const first=visible.find(el=>{
      const date=el.dataset.agendaRecordDate;
      return date&&date<=todayDate;
    })??visible[0];
    anchorRef.current=first?{key:first.dataset.agendaKey??"",top:first.getBoundingClientRect().top-edge}:null;
  },[]);
  useLayoutEffect(()=>{
    const view=viewRef.current;
    if(!view||(!searching&&showHistory))return;
    view.scrollTop=searching?0:upcomingScrollTop.current;
    upcomingScrollTop.current=0;
    syncBar();
  },[searching,showHistory,syncBar]);
  // 처음 펼칠 때는 오늘과 맞닿은 지난 날짜만 보여 준다.
  useLayoutEffect(()=>{
    const view=viewRef.current,section=upcomingRef.current;
    if(!view||!section||!historyOpen||searching||!previewPreviousDate.current)return;
    const dates=[...view.querySelectorAll<HTMLElement>("[data-agenda-record-date]")];
    const nearest=dates.reverse().find(item=>{
      const date=item.dataset.agendaRecordDate;
      return date&&date<today;
    });
    if(!nearest)return;
    previewPreviousDate.current=false;
    view.scrollTop=Math.floor(timelineTop(view,nearest));
    syncBar();
  },[historyItems.length,historyOpen,searching,syncBar,today]);
  // 오래된 날짜를 위에 붙인 뒤, 보던 첫 날짜가 같은 자리에 있도록 스크롤을 보정한다
  useLayoutEffect(()=>{
    const view=viewRef.current,anchor=anchorRef.current;
    if(!view||!anchor)return;
    const el=[...view.querySelectorAll<HTMLElement>("[data-agenda-key]")].find(item=>item.dataset.agendaKey===anchor.key);
    if(el)view.scrollTop+=el.getBoundingClientRect().top-view.getBoundingClientRect().top-anchor.top;
    anchorRef.current=null;
    syncBar();
  },[hist.records,syncBar]);
  useLayoutEffect(()=>{
    const view=viewRef.current,section=upcomingRef.current;
    if(historyCloseTimer.current===null||!view||!section)return;
    view.scrollTop=timelineTop(view,section)+upcomingScrollTop.current;
  },[historyItems.length,hist.loading]);
  useLayoutEffect(()=>{syncBar();},[upcoming.length,historyItems.length,syncBar]);

  // 첫 측정 전에는 날짜 카드 높이가 임시값이다. 실제 높이와 목록이 모두 준비된 후 한 번만 복귀한다.
  useLayoutEffect(()=>{
    const view=viewRef.current;
    if(!view||!restore||!areaHeight||loading||hist.loading||hist.searching||!hist.searchReady)return;
    const day=Array.from(view.querySelectorAll<HTMLElement>("[data-agenda-key]")).find(el=>el.dataset.agendaKey===restore.key);
    const target=restore.key.slice("history:".length);
    if(!day&&restore.key.startsWith("history:")&&target<today&&!hist.failed&&hist.canLoadOlder()&&
       hist.records.every(s=>!s.visitDate||s.visitDate>target)){
      void hist.loadOlder();
      return;
    }
    if(day){
      // 고정 헤더 아래에서 목록 바깥 페이지도 조금 스크롤될 수 있다.
      window.scrollTo({top:restore.pageY,behavior:"instant"});
      view.scrollTop=timelineTop(view,day)-restore.top;
      syncBar();
    }
    setRestore(null);
  },[areaHeight,restore,loading,hist,syncBar,today]);

  const live=useRef({searching,hist,historyOpen,today});
  live.current={searching,hist,historyOpen,today};
  // 맨 위에서 위로 계속 움직이면 이전 영역을 열고, 열린 상태에서는 더 오래된 날짜를 붙인다
  useEffect(()=>{
    const view=viewRef.current;
    if(!view)return;
    const pull=()=>{
      const cur=live.current;
      if(view.scrollTop>2||cur.searching)return false;
      if(!cur.historyOpen){openHistory();return true;}
      // 동기 판정으로 중복 요청을 막아, 진행 중 요청의 앵커를 덮어쓰거나 지우지 않는다
      if(cur.hist.canLoadOlder()){
        captureAnchor(cur.today);
        void cur.hist.loadOlder().then(ok=>{if(!ok)anchorRef.current=null;});
        return true;
      }
      return false;
    };
    let touchStart:number|null=null;
    const onWheel=(e:WheelEvent)=>{if(e.deltaY<0&&pull())e.preventDefault();};
    const onTouchStart=(e:TouchEvent)=>{touchStart=view.scrollTop<=2?e.touches[0].clientY:null;};
    const onTouchEnd=(e:TouchEvent)=>{if(touchStart!==null&&e.changedTouches[0].clientY-touchStart>=32)pull();touchStart=null;};
    const onKey=(e:KeyboardEvent)=>{if(["ArrowUp","PageUp","Home"].includes(e.key)&&pull())e.preventDefault();};
    view.addEventListener("wheel",onWheel,{passive:false});
    view.addEventListener("touchstart",onTouchStart,{passive:true});
    view.addEventListener("touchend",onTouchEnd,{passive:true});
    view.addEventListener("keydown",onKey);
    return()=>{view.removeEventListener("wheel",onWheel);view.removeEventListener("touchstart",onTouchStart);view.removeEventListener("touchend",onTouchEnd);view.removeEventListener("keydown",onKey);};
  },[captureAnchor,openHistory]);
  const onTimelineScroll=()=>{
    const view=viewRef.current,section=upcomingRef.current;
    if(view&&section&&historyOpen&&!searching&&view.scrollTop>=timelineTop(view,section)-2){
      previewPreviousDate.current=false;
      scheduleHistoryClose();
    }else clearHistoryClose();
    syncBar();
  };
  const toggleHistory=()=>{
    if(!showHistory){openHistory();return;}
    if(searching){
      setQuery("");
      closeHistory();
      upcomingScrollTop.current=0;
      return;
    }
    const view=viewRef.current,section=upcomingRef.current;
    if(!view||!section)return;
    previewPreviousDate.current=false;
    clearHistoryClose();
    view.scrollTop=timelineTop(view,section);
    scheduleHistoryClose();
    syncBar();
  };
  const barLabel=barMonth?agendaMonthLabel(barMonth):"날짜 미정";

  const [officialHolidays,setOfficialHolidays]=useState<HolidayMap>({});
  const yearKey=[...new Set([today.slice(0,4),...agendaWeekDates(today).map(d=>d.slice(0,4)),...schedules.flatMap(s=>s.visitDate&&validDate(s.visitDate)?[s.visitDate.slice(0,4)]:[]),...historyItems.flatMap(s=>s.visitDate&&validDate(s.visitDate)?[s.visitDate.slice(0,4)]:[])])].filter(year=>/^20\d{2}$/.test(year)).slice(0,8).join(",");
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
    ? (schedules.find((s) => s.id === pending.id) ?? historyItems.find((s) => s.id === pending.id))
    : undefined;
  const pendingForeign = Boolean(
    pendingSchedule &&
      isForeignTeamItem(pendingSchedule.createdBy, peekCurrentUser()?.id)
  );
  const pendingName = pendingSchedule
    ? agendaLabel(pendingSchedule, customers[pendingSchedule.customerId ?? ""])
    : "";

  const closePending = () => {
    if (busy) return;
    setPending(null);
  };

  const myId = peekCurrentUser()?.id;

  const toggleTeamShare = async (s: Schedule) => {
    if (busy || blockScheduleShare(s)) return;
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
      setPending(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "처리에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const addIcon=<svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M5 12h14M12 5v14"/></svg>;
  /** 예정·지난 일정에 같은 날짜 구성과 조작을 사용한다. */
  const renderMonths=(months:ReturnType<typeof agendaMonthGroups>,mode:"upcoming"|"history")=>months.map((month,index)=><div key={month.month||"undated"} className="space-y-1">
    {index>0||!month.month?<h2 className="text-[12px] font-bold leading-[15px] text-slate-500 pt-0.5">{agendaMonthLabel(month.month)}</h2>:null}
    {month.days.map(day=>{
      const upcomingMode=mode==="upcoming";
      const holiday=holidays[day.date];
      const date=agendaDateBlock(day.date,today,holiday);
      const tone=upcomingMode?agendaDateTone(day.date,today,holiday):{bg:"#E1E4EA",ink:"#4B5563"};
      // 오늘 이후 예정 구역의 날짜에만 추가 버튼을 둔다. 로딩·실패·이전 기록·날짜 미정에는 표시하지 않는다.
      const canAdd=upcomingMode&&validDate(day.date)&&day.date>=today&&!loading&&!failed;
      const addLabel=`${Number(day.date.slice(8,10))}일 일정 추가`;
      const goTo=(href:string)=>{
        if(routePending)return;
        rememberDay(mode+":"+day.date);
        startRoute(()=>router.push(href));
      };
      const goAdd=()=>goTo(agendaNewHref(day.date));
      return <div key={day.date||"unscheduled"} {...(upcomingMode?{"data-agenda-date":day.date}:{"data-agenda-record-date":day.date})} data-agenda-key={`${mode}:${day.date}`} data-agenda-month={day.date.slice(0,7)} style={upcomingMode&&weekDates.includes(day.date)?{minHeight:weekCardHeight}:undefined} className="flex min-h-[43px] overflow-hidden rounded-[11px] bg-white">
        <div className="w-[46px] shrink-0 flex flex-col items-center justify-center px-0.5 py-[3px] text-center" style={{backgroundColor:tone.bg,color:tone.ink}}>
          <span className="font-extrabold tabular-nums text-[21px] leading-[22px]">{date.number}</span>
          <span className="text-[10px] font-bold leading-[11px]">{date.weekday}</span>
          {holiday?<span className="text-[8px] leading-[9px] break-keep tracking-[-0.3px]" title={holiday}>{holiday}</span>:null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center px-[8px]">
          {upcomingMode&&!day.items.length&&!loading&&!failed&&(query.trim()||!canAdd)?<span className="py-[5px] text-[11px] leading-[12px] text-slate-400">{query.trim()?"검색 결과 없음":"일정 없음"}</span>:null}
          {!day.items.length&&canAdd&&!query.trim()?<button type="button" data-agenda-add={day.date} aria-label={addLabel} onClick={goAdd} className="flex min-h-[44px] w-full flex-1 items-center justify-center gap-1 text-[13px] font-bold text-[#1B65CA] active:bg-sky-50">{addIcon}일정 추가</button>:null}
          {day.items.map((s,index)=>{
            const kind=scheduleKindOf(s),chip=SCHEDULE_CHIP[kind];
            const done=isScheduleEnded(s),href=`/schedules/${s.id}?from=schedules`;
            const summary=agendaListSummary(s,s.customerId?customers[s.customerId]:undefined),notes=s.scheduleKind==="other"?s.notes?.trim()??"":"",sharer=isForeignTeamItem(s.createdBy,myId)?teamSharerLabel(s.createdByName,s.createdBy,myId):"";
            const jointLine=summary.joint;
            return <div key={s.id} id={`list-navi-${s.id}`} >
              {index?<div aria-hidden data-agenda-gap className="-mx-[8px] h-2 bg-[#EAF0F8]"/>:null}
              <PrefetchHref href={href}/>
              <SwipeRevealRow leftActionLabel={done?"복구/수정":"종료"} onTap={()=>{markShareRowSeen("navi",s,myId);goTo(href);}} onSwipeLeft={()=>{if(done){markShareRowSeen("navi",s,myId);goTo(href+"&restore=1");}else setPending({id:s.id,type:"complete"});}} onSwipeRight={()=>{if(!isForeignTeamItem(s.createdBy,myId)&&s.workspaceShared){alert("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setPending({id:s.id,type:"delete"});}}>
                <div className={`bg-white ${upcomingMode?"min-h-[52px] py-2":"min-h-11 py-1.5"}`} data-agenda-row={s.id}>
                  <div className="flex min-w-0 flex-col gap-1 break-keep [overflow-wrap:anywhere] max-[340px]:gap-0.5">
                    <time className="-mb-[2px] block text-[16px] font-extrabold leading-5 tracking-[-0.03em] text-[#175AAA] tabular-nums">{s.visitTime||"미정"}</time>
                    <div className="flex items-start gap-[5px]">
                      <span className="inline-flex h-[22px] min-w-[34px] shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] px-[6px] text-[12px] font-bold" style={{backgroundColor:chip.bg,color:chip.fg}} title={SCHEDULE_LABEL[kind]}>{kind==="other"?SCHEDULE_LABEL[kind]:SCHEDULE_SHORT_LABEL[kind]}</span>
                      <p className={`min-w-0 flex-1 text-[15px] font-bold leading-[22px] ${kind==="other"?"truncate":"break-words [overflow-wrap:anywhere]"} ${upcomingMode?"":"text-[#586E86]"}`}>{agendaSubject(s,customers[s.customerId??""])}</p>
                    </div>
                    {kind==="other"&&notes?<p className="-mt-[3px] truncate text-[14px] font-medium leading-[20px] text-[#586E86]">{notes.replace(/\s+/g," ")}</p>:null}
                    {summary.address||summary.detail||summary.propertyCount?<div className={`break-keep [overflow-wrap:anywhere] ${kind==="other"&&notes?"mt-1":"-mt-[3px]"}`}>
                    {summary.address?<p className={`${kind==="other"?"truncate":"break-keep"} text-[14px] font-bold leading-[19px] text-[#243B56] [overflow-wrap:anywhere]`} data-agenda-address title={summary.address}>{summary.address}</p>:null}
                    {summary.detail||summary.propertyCount?<p className="break-keep text-[13px] font-semibold leading-[18px] text-[#243B56] [overflow-wrap:anywhere]" data-agenda-building>{summary.detail}{summary.propertyCount?<span className="font-bold text-[#226EDF]">{summary.detail?" ":""}{summary.propertyCount}</span>:null}</p>:null}
                    </div>:null}
                    {summary.condition?<p className="break-keep text-right text-[14px] font-extrabold leading-[19px] text-[#175AAA] [overflow-wrap:anywhere]" data-agenda-amount>{summary.condition}</p>:null}
                    {summary.amount?<p className="text-right text-[14px] font-extrabold leading-[19px] text-[#175AAA]" data-agenda-amount>{summary.amount}</p>:null}
                    {jointLine?<p className="break-keep [overflow-wrap:anywhere] max-[360px]:tracking-[-0.04em] text-[12.5px] font-semibold leading-[17px] text-[#077361]">{jointLine}</p>:null}
                    {sharer?<p className="text-[11px] leading-[15px] text-[#7A8CA2] break-words">{sharer}</p>:null}
                    {!done?<ListCardAlertBadges floating={false} badges={getListCardAlertBadges({tab:"navi",id:s.id,entity:s})}/>:null}
                  </div>
                  {s.workspaceId&&!blockScheduleShare(s)?<div className="mt-[4px] flex justify-end"><TeamShareChip shared={Boolean(s.workspaceShared)} done={done} disabled={busy} locked={isForeignTeamItem(s.createdBy,myId)} tone="quiet" onToggle={()=>void toggleTeamShare(s)}/></div>:null}
                </div>
              </SwipeRevealRow>
            </div>;
          })}
        </div>
        {day.items.length&&canAdd?<button type="button" data-agenda-add={day.date} aria-label={addLabel} onClick={goAdd} className="grid w-[41px] shrink-0 self-stretch place-items-center border-l border-[#EEF3F8] text-[#226EDF] active:bg-sky-50">{addIcon}</button>:null}
      </div>;
    })}
  </div>);

  return (
    <main className="-mx-4 bg-[#E0F2FE] px-4 pb-2" style={{minHeight:"calc(100dvh - 5rem - env(safe-area-inset-bottom))"}}>
      {routePending ? <RoutePendingNotice/> : null}
      <ListScrollShareTarget idPrefix="list-navi" />
      <ListPageHeader kind="schedule" count={upcomingTotal} loading={loading} countPrefix="예정">
        <input aria-label="일정 검색" placeholder="일정명 · 고객 · 장소 검색" className="mt-1 block w-full min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-[14px]" value={query} onChange={e=>setQuery(e.target.value)} />
        <div className="flex items-end justify-between gap-2">
          <h2 data-agenda-bar-month className="pb-1 text-[14px] font-extrabold text-[#465D76]">{barLabel}</h2>
          <button type="button" data-agenda-history-toggle aria-controls="schedule-history" aria-expanded={showHistory} onClick={toggleHistory} className="inline-flex min-h-11 items-end pb-1 pl-[10px] pr-[3px] text-[14px] font-medium text-[#175AAA] active:opacity-70">{showHistory?"오늘로 이동":"지난 일정"}</button>
        </div>
      </ListPageHeader>
      <div ref={viewRef} data-agenda-scroll tabIndex={0} aria-label="날짜별 일정" onScroll={onTimelineScroll} className="relative [&::-webkit-scrollbar]:hidden" style={{height:areaHeight||360,overflowY:"auto",overflowAnchor:"none",overscrollBehavior:"contain",scrollbarWidth:"none"}}>
      {failed ? <ListLoadFailedNotice onRetry={retry} /> : null}
      {showHistory?<section id="schedule-history" aria-label="지난 일정" data-agenda-history className="mb-1">
        <h2 className="mb-1 ml-px text-[13px] font-semibold text-[#394F68]">지난 일정</h2>
        {(searching?hist.searching:hist.loading&&!hist.records.length)?<AppLoading compact/>:null}
        {(searching?hist.searchFailed:hist.failed)?<ListLoadFailedNotice onRetry={()=>{if(searching)hist.retrySearch();else if(hist.records.length)void hist.loadOlder();else hist.retry();}}/>:null}
        {!historyItems.length&&!(searching?hist.searching:hist.loading)&&!(searching?hist.searchFailed:hist.failed)?<p className="rounded-[11px] bg-white p-[14px] text-center text-[#536B84]">{searching?"검색 결과 없음":"지난 일정이 없습니다."}</p>:null}
        {otherHistory.length?<div className="mb-1">{renderMonths(agendaMonthGroups(agendaDayGroups(otherHistory)),"history")}</div>:null}
        {renderMonths(agendaMonthGroups(agendaDayGroups(datedHistory)),"history")}
      </section>:null}
      {loading ? <AppLoading compact/> : null}
      <section ref={upcomingRef} data-agenda-upcoming aria-label="오늘부터 예정된 일정" className={showHistory?"mb-2 min-h-full":"mb-2"}>
        {renderMonths(agendaMonthGroups(upcomingDays),"upcoming")}
      </section>
      </div>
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
              : `${pendingName} 일정을 종료 처리합니다. 지난 일정에서 확인할 수 있습니다.`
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
