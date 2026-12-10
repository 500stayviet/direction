// 회원가입 입력 초안은 더 이상 저장·복원하지 않는다(비밀번호 등 개인정보 보호).
// 이전 버전이 sessionStorage에 남긴 잔존 키만 삭제한다.
export const SIGNUP_DRAFT_KEY = "direction.signupDraft";

export function clearSignupDraft(): void {
  try {
    sessionStorage.removeItem(SIGNUP_DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
