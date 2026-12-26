"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { reuseScheduleHref } from "@/lib/scheduleReuse";
import type { Schedule } from "@/lib/types";

/** 지난 방문일정 아래의 다시 쓰기 버튼. 원래 일정은 바꾸지 않는다. */
export function ScheduleReuseButtons({ schedule }: { schedule: Schedule }) {
  const router = useRouter();
  const customer = Boolean(schedule.customerId || schedule.guestName?.trim());
  const properties = Boolean(schedule.properties?.length);
  if (!customer && !properties) return null;
  return (
    <div className="grid grid-cols-2 gap-2" data-schedule-reuse>
      {customer ? <Button onClick={() => router.push(reuseScheduleHref(schedule.id, "customer"))}>이 고객으로 새 일정</Button> : null}
      {properties ? <Button onClick={() => router.push(reuseScheduleHref(schedule.id, "properties"))}>이 매물들로 새 일정</Button> : null}
    </div>
  );
}
