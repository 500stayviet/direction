/**
 * 하단 고정 CTA(StickyActionBar)가 있어 AppShell이 추가 하단 여백을 줘야 하는 경로인지 판정한다.
 * 단계형 신규 등록(`/customers/new`, `/properties/new`)은 버튼이 입력 바로 아래에 있어 제외하고,
 * 복구한 한 화면 폼(useStepRegistration=false)과 실제 상세 경로는 포함한다.
 */
export function needsStickySavePadding(
  pathname: string,
  useStepRegistration: boolean
): boolean {
  const isNewRegistration =
    pathname === "/customers/new" || pathname === "/properties/new";
  if (isNewRegistration) return !useStepRegistration;
  return (
    pathname === "/signup" ||
    pathname === "/signup/input" ||
    pathname === "/schedules/new" ||
    pathname === "/customers" ||
    pathname === "/properties" ||
    pathname === "/navi" ||
    pathname === "/account/edit" ||
    /^\/customers\/[^/]+$/.test(pathname) ||
    /^\/properties\/[^/]+$/.test(pathname) ||
    /^\/schedules\/[^/]+$/.test(pathname)
  );
}
