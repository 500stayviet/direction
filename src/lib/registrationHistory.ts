/**
 * 신규 등록 스테퍼가 쌓아 둔 브라우저 기록 한 칸(`regStepper`)을 정리하고 화면을 떠난다.
 * 정리하지 않고 replace 하면 저장·취소 뒤 목록에서 뒤로가기를 눌렀을 때 등록 화면으로 되돌아온다.
 */
export const regNav = { leaving: false };

/** 열려 있는 모달 수(ui/Modal 이 등록한다). 뒤로가기를 모달 닫기로 쓰기 위해 센다. */
export const openModals = { count: 0 };

export function isAnyModalOpen(): boolean {
  if (openModals.count > 0) return true;
  return typeof document !== "undefined" && Boolean(document.querySelector('[role="dialog"]'));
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
