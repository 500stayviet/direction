"use client";

import { useRef, type ReactNode } from "react";
import { AgendaReturnContext, type AgendaPosition } from "@/hooks/useAgendaReturn";
import { useScheduleKeyboard } from "@/hooks/useScheduleKeyboard";

// 목록 → 상세/작성 → 목록 동안만 보관한다. 다른 메뉴나 새 탭에는 전달하지 않는다.
export default function ScheduleLayout({children}:{children:ReactNode}) {
  const position = useRef<AgendaPosition | null>(null);
  useScheduleKeyboard();
  return <AgendaReturnContext.Provider value={position}>{children}</AgendaReturnContext.Provider>;
}
