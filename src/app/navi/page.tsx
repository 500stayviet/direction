"use client";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ListCardAlertBadges } from "@/components/ListCardAlertBadges";
import { PhoneChip } from "@/components/PhoneLink";
import { ListPageHeader } from "@/components/ListPageHeader";
import { agendaLabel, agendaSections, groupAgenda, scheduleDate, scheduleKindOf, SCHEDULE_COLOR } from "@/lib/scheduleAgenda";
import { useRouter } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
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
  isEntityListEmptyConfirmed,
  useCustomersList,
  useSchedulesList,
} from "@/hooks/useEntityList";
import { TeamShareChip } from "@/components/SiteShareUi";
import type { Customer, Schedule } from "@/lib/types";

type PendingAction = { id: string; type: "complete" | "delete" };

export default function NaviEntryPage() {
  const router = useRouter();
  const {
    items: schedules,
    status,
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
    return [agendaLabel(s,name),s.title,s.location,s.notes,...s.properties.map(p=>p.address)].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  const sections = agendaSections(filtered,today);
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
    <main className="-mx-4 min-h-dvh bg-[#F9FAFB] px-4 pb-4">
      <ListScrollShareTarget idPrefix="list-navi" />
      <ListPageHeader kind="schedule" count={schedules.length} loading={loading} />
      <input aria-label="일정 검색" placeholder="일정명 · 고객 · 장소 검색" className="w-full min-h-11 rounded-xl border border-gray-200 bg-white px-3 text-[14px] mb-2" value={query} onChange={e=>setQuery(e.target.value)} />
      {failed ? <ListLoadFailedNotice onRetry={retry} /> : null}
      {loading ? <Card><p className="text-sm text-gray-400">불러오는 중…</p></Card> : !filtered.length && !failed ? <Card><p className="text-sm text-gray-500">{isEntityListEmptyConfirmed(status,schedules.length)?"저장된 일정이 없습니다.":"표시할 일정이 없습니다."}</p></Card> : null}
      {([{label:"오늘부터 7일",items:sections.week},{label:"이후 일정",items:sections.later},{label:"지난 미완료 일정",items:sections.past},{label:"완료 일정",items:sections.completed}]).map((section,si)=>section.items.length||si===0?<section key={section.label} className="mb-3 space-y-1">
        <h2 className="text-[13px] font-bold text-slate-500">{section.label}</h2>
        {!section.items.length?<p className="rounded-xl bg-white border border-slate-100 p-3 text-[13px] text-slate-400">예정된 일정이 없습니다.</p>:null}
        {groupAgenda(section.items).map(group=><div key={group[0].id} className="rounded-xl bg-white border border-slate-200 px-3 py-2">
          <div className="flex items-baseline gap-2 text-[13px] font-bold text-slate-700"><span>{group[0].visitDate===today?"오늘":group[0].visitDate||"날짜 미정"}</span><span className="text-[#0E7490]">{group[0].visitTime}</span></div>
          {group.map((s,index)=>{
            const done=isScheduleEnded(s),href=`/schedules/${s.id}?from=navi`,unseen=isShareUnseen("navi",s.id);
            return <div key={s.id} id={`list-navi-${s.id}`}>
              <PrefetchHref href={href}/>
              <SwipeRevealRow hintNudge={nudgeFirstCard&&si===0&&index===0&&s.id===sections.week[0]?.id} leftActionLabel={done?"복구/수정":"종료"} onTap={()=>{if(unseen)markShareSeen("navi",s.id);router.push(href);}} onSwipeLeft={()=>{if(done){markShareSeen("navi",s.id);router.push(href+"&restore=1");}else setPending({id:s.id,type:"complete"});}} onSwipeRight={()=>{if(!isForeignTeamItem(s.createdBy,myId)&&s.workspaceShared){alert("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setPending({id:s.id,type:"delete"});}}>
                <div className="flex items-center gap-1.5 min-h-10 py-0.5 bg-white">
                  <span aria-hidden style={{color:SCHEDULE_COLOR[scheduleKindOf(s)]}}>●</span>
                  <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold leading-tight break-words">{agendaLabel(s,customers[s.customerId??""]?.name)} </p>
                  {!done?<ListCardAlertBadges floating={false} badges={getListCardAlertBadges({tab:"navi",id:s.id})}/>:null}
                  <p className="text-[12px] leading-tight text-gray-500 break-words">{[s.endTime?"~"+s.endTime:"",s.location||s.properties[0]?.address,s.properties.length?s.properties.length+"개 매물":"",teamSharerLabel(s.createdByName,s.createdBy,myId)].filter(Boolean).join(" · ")}</p></div>
                  {s.customerId&&customers[s.customerId]?.phone?<PhoneChip phone={customers[s.customerId]?.phone} done={done}/>:null}
                  {s.workspaceId?<TeamShareChip shared={Boolean(s.workspaceShared)} done={done} disabled={busy} locked={isForeignTeamItem(s.createdBy,myId)} tone="quiet" onToggle={()=>void toggleTeamShare(s)}/>:null}
                </div>
              </SwipeRevealRow>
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
