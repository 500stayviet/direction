"use client";

import { createContext, useContext } from "react";

/**
 * 고객·매물의 등록과 정보 수정에서 남색 디자인을 켠 영역인지 알린다.
 * 일정과 매물 대화로 입력은 같은 입력 부품을 쓰지만 기본값(false)이라 기존 모양을 유지한다.
 */
export const RegLookContext = createContext(false);

export function useRegLook(): boolean {
  return useContext(RegLookContext);
}
