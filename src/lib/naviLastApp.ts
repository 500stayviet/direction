import { isSelectableNaviApp } from "./navi";
import type { NaviApp } from "./types";

type StorageLike = Pick<Storage, "getItem" | "setItem">;
const DEFAULT_APP: NaviApp = "tmap";

/** 기존 계정 전환/로그아웃의 realty_u_ 키 정리 규칙을 따른다. */
export function lastNaviAppKey(userId: string): string {
  return `realty_u_${userId}_navi_last_app_v1`;
}

function browserStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 자동 실행이 아니라 선택창의 초기 선택값만 돌려준다. */
export function readLastNaviApp(userId: string | null, storage = browserStorage()): NaviApp {
  if (!userId || !storage) return DEFAULT_APP;
  try {
    const raw = storage.getItem(lastNaviAppKey(userId));
    return isSelectableNaviApp(raw) ? raw : DEFAULT_APP;
  } catch {
    return DEFAULT_APP;
  }
}

/** 저장이 불가능해도 네비 실행을 방해하지 않는다. */
export function rememberLastNaviApp(userId: string | null, app: unknown, storage = browserStorage()): void {
  if (!userId || !storage || !isSelectableNaviApp(app)) return;
  try {
    storage.setItem(lastNaviAppKey(userId), app);
  } catch {
    // 프라이빗 탭/용량 오류 등에서도 실행 자체는 계속한다.
  }
}
