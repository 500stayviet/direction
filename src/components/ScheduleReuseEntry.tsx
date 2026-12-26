"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppLoading } from "@/components/AppLoading";
import { ScheduleAgendaComposer } from "@/components/ScheduleAgendaComposer";
import { Button } from "@/components/ui/Button";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { findScheduleInCache, subscribeEntityCache } from "@/lib/entityCache";
import { reuseSeed, type ReuseMode } from "@/lib/scheduleReuse";
import { loadScheduleDetail } from "@/lib/storage";

/** 지난 일정의 고객 또는 매물을 채운 새 일정 입력 화면 */
export function ScheduleReuseEntry({ id, mode }: { id: string; mode: ReuseMode }) {
  const viewer = useAuthUserId();
  const item = useSyncExternalStore(subscribeEntityCache, () => findScheduleInCache(id), () => undefined);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState<number>();
  const missing = !item;
  useEffect(() => {
    if (!viewer || !missing) return;
    const controller = new AbortController();
    loadScheduleDetail(id, controller.signal)
      .then((found) => { if (!found && !controller.signal.aborted) setFailed(attempt); })
      .catch(() => { if (!controller.signal.aborted) setFailed(attempt); });
    return () => controller.abort();
  }, [id, viewer, missing, attempt]);
  if (!viewer) return <AppLoading />;
  if (!item) {
    if (failed !== attempt) return <AppLoading />;
    return <main className="space-y-3 p-4">
      <p role="alert">지난 일정을 불러오지 못했어요.</p>
      <Button onClick={() => setAttempt((n) => n + 1)}>다시 시도</Button>
      <Link href="/schedules">일정 목록으로</Link>
    </main>;
  }
  return <ScheduleAgendaComposer preset={reuseSeed(item, mode)} />;
}
