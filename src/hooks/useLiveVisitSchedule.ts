"use client";

import { useCallback } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { usePropertiesList } from "@/hooks/useEntityList";
import { liveVisitSchedule } from "@/lib/visitPropertySource";
import type { Schedule } from "@/lib/types";

/** 일정의 연결 매물을 원본 최신값으로 읽는 함수(표시 전용) */
export function useLiveVisitSchedule() {
  const { items } = usePropertiesList();
  const viewer = useAuthUserId();
  return useCallback(<T extends Schedule>(schedule: T): T => liveVisitSchedule(schedule, items, viewer), [items, viewer]);
}
