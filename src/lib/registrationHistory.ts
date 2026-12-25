/**
 * 신규 등록 스테퍼가 쌓아 둔 브라우저 기록 한 칸(`regStepper`)을 정리하고 화면을 떠난다.
 * 정리하지 않고 replace 하면 저장·취소 뒤 목록에서 뒤로가기를 눌렀을 때 등록 화면으로 되돌아온다.
 */
export const regNav = { leaving: false };

type RegistrationHistory = Pick<History, "state" | "pushState" | "replaceState">;

/** Next App Router의 기록 메타데이터를 유지한 채 모달 기록을 추가한다. */
export function pushIntakeModalHistory(history: RegistrationHistory): void {
  history.pushState({ ...history.state, __modalBack: true }, "");
}

/** 반영 성공은 뒤로가기 없이 현재 모달 기록의 소유권을 확인 화면으로 넘긴다. */
export function promoteIntakeModalHistory(history: RegistrationHistory): boolean {
  if (!history.state?.__modalBack) return false;
  const state = { ...history.state, regStepper: true };
  delete state.__modalBack;
  history.replaceState(state, "");
  return true;
}

/** 인계받은 기록이 있으면 다시 push하지 않는다. 사진·직접 입력은 한 칸 추가한다. */
export function ensureRegistrationStepHistory(history: RegistrationHistory): void {
  if (!history.state?.regStepper) {
    history.pushState({ ...history.state, regStepper: true }, "");
  }
}

/** 열려 있는 모달 수(ui/Modal 이 등록한다). 뒤로가기를 모달 닫기로 쓰기 위해 센다. */
export const openModals = { count: 0 };

export function isAnyModalOpen(): boolean {
  if (openModals.count > 0) return true;
  // 닫힌 채 화면에 남아 있는 대화창(AI 비서 등)은 inert 라서 열린 팝업으로 세지 않는다.
  return typeof document !== "undefined" && Boolean(document.querySelector('[role="dialog"]:not([inert])'));
}

export function leaveRegistration(
  router: { replace: (href: string) => void },
  href: string
): void {
  if (typeof window === "undefined" || !window.history.state?.regStepper) {
    router.replace(href);
    return;
  }
  regNav.leaving = true;
  const done = () => {
    window.removeEventListener("popstate", done);
    regNav.leaving = false;
    router.replace(href);
  };
  window.addEventListener("popstate", done);
  window.history.back();
}

/** 일정 등록용 모달만 참여한다. 기존 고객/매물 등록의 history 처리와 분리. */
const scheduleBackDismissals: (()=>void)[]=[];
export function registerScheduleBackDismiss(close:()=>void):()=>void {
 scheduleBackDismissals.push(close);
 return()=>{const index=scheduleBackDismissals.indexOf(close);if(index>=0)scheduleBackDismissals.splice(index,1);};
}
export function dismissScheduleModalForBack():boolean {
 const close=scheduleBackDismissals.at(-1);
 if(!close)return false;
 close();
 return true;
}
