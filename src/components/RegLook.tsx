"use client";

import type { ReactNode } from "react";
import { RegLookContext } from "@/lib/regLookContext";
import "./reg-look.css";

/** 등록·수정 화면의 바탕. 제목줄이 화면 위 끝까지 닿도록 AppShell 의 여백을 상쇄한다. */
export const REG_PAGE_CLASS =
  "-mx-4 -mt-[max(0.5rem,env(safe-area-inset-top))] min-h-screen bg-[#F1F5FA] px-3 pb-2 shadow-[0_200px_0_#F1F5FA]";

/** 고객·매물 등록·수정의 남색 디자인 영역. `page`는 화면 본문, 없으면 모달만 감싼다. */
export function RegLook({
  children,
  page = false,
  hidden,
}: {
  children: ReactNode;
  page?: boolean;
  hidden?: boolean;
}) {
  return (
    <RegLookContext.Provider value={true}>
      <div className={`reg-navy ${page ? REG_PAGE_CLASS : ""}`} hidden={hidden}>
        {children}
      </div>
    </RegLookContext.Provider>
  );
}
