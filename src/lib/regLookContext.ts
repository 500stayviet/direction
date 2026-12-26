"use client";

import { createContext, useContext } from "react";

/**
 * 고객 등록·고객 정보 수정의 남색 디자인을 켠 영역인지 알린다.
 * 매물 등록·일정·대화로 입력은 같은 입력 부품을 쓰지만 기본값(false)이라 기존 모양을 유지한다.
 */
export const RegLookContext = createContext(false);

export function useRegLook(): boolean {
  return useContext(RegLookContext);
}
