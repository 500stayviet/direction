/**
 * 회원가입 동의 단계(`/signup`) → 입력 단계(`/signup/input`) 인계 상태.
 *
 * - 브라우저 현재 문서의 메모리에만 존재한다(URL·history 상태·브라우저 저장소·쿠키·서버 저장 없음).
 *   새로고침·새 탭·직접 URL 진입에서는 자연스럽게 사라진다.
 * - 동의 boolean과 흐름 단계만 보관한다. 입력 문자열·비밀번호·중복확인은 보관하지 않는다.
 * - 약관 보기 왕복(`/signup` → `/terms` → `/signup`)에서만 동의 체크를 복원한다.
 * - 서버 인증/법적 서명 증빙이 아닌 UI 흐름 전달용이다(서버는 기존처럼 가입 요청에서 검증).
 */
export type SignupConsent = {
  terms: boolean;
  privacy: boolean;
  /** 선택: 전화번호 공개 명시적 동의(1단계에서 한 번만 받음). 입력 단계에서는 다시 묻지 않고, 최종 번호가 유효할 때만 가입 요청에 true 로 반영한다 */
  contactIntent: boolean;
};

export const EMPTY_SIGNUP_CONSENT: SignupConsent = Object.freeze({
  terms: false,
  privacy: false,
  contactIntent: false,
});

const SIGNUP_PATH = "/signup";
const SIGNUP_INPUT_PATH = "/signup/input";
const TERMS_PATH = "/terms";

let roundTrip: SignupConsent | null = null;
let handoff: SignupConsent | null = null;
/** 입력 단계가 인계를 소비한 뒤의 활성 동의 — 소비한 마운트(owner)만 다시 읽을 수 있다 */
let active: { owner: string; consent: SignupConsent } | null = null;
let lastPath: string | null = null;

export function canProceedSignupConsent(c: SignupConsent): boolean {
  return c.terms && c.privacy;
}

export function allSignupConsent(c: SignupConsent): boolean {
  return c.terms && c.privacy && c.contactIntent;
}

/** 약관 '보기'를 실제로 누를 때만 현재 체크 상태를 임시 보관한다 */
export function stashSignupConsentForTerms(c: SignupConsent): void {
  roundTrip = { ...c };
}

/** 약관에서 돌아온 `/signup` 마운트에서 1회 복원하고 소비한다 */
export function takeSignupConsentRoundTrip(): SignupConsent | null {
  const v = roundTrip;
  roundTrip = null;
  return v ? { ...v } : null;
}

/** 필수 동의가 확인된 경우에만 입력 단계로의 인계를 발급한다 */
export function issueSignupHandoff(c: SignupConsent): boolean {
  if (!canProceedSignupConsent(c)) return false;
  handoff = { ...c };
  roundTrip = null;
  return true;
}

/**
 * 입력 단계 마운트가 인계를 1회 소비한다. 같은 마운트(owner)의 반복 호출(Strict Mode effect 재실행)은
 * 같은 값을 돌려주고, 다른 마운트의 호출이나 이미 소비된 인계는 null이다.
 */
export function consumeSignupHandoff(owner: string): SignupConsent | null {
  if (active) return active.owner === owner ? { ...active.consent } : null;
  if (!handoff) return null;
  active = { owner, consent: handoff };
  handoff = null;
  return { ...active.consent };
}

/** 소비 전 인계가 남아 있는지(테스트·진단용) */
export function hasPendingSignupHandoff(): boolean {
  return handoff !== null;
}

export function resetSignupConsentFlow(): void {
  roundTrip = null;
  handoff = null;
  active = null;
}

/** 약관 하단의 '회원가입' 등 새 시작 링크 */
export function discardSignupConsentFlow(): void {
  resetSignupConsentFlow();
}

/**
 * 실제 경로 변경을 관찰해 허용된 이동 이외에는 상태를 폐기한다.
 * 동일 경로 effect 재실행은 전환으로 취급하지 않는다.
 */
export function trackSignupFlowPath(pathname: string): void {
  const prev = lastPath;
  lastPath = pathname;
  if (prev === pathname) return;
  if (pathname === SIGNUP_INPUT_PATH) {
    roundTrip = null;
    return;
  }
  if (pathname === SIGNUP_PATH) {
    // 입력 단계에서 돌아온 경우 인계 폐기, 약관 왕복이 아니면 임시 보관 폐기
    handoff = null;
    active = null;
    if (prev !== TERMS_PATH) roundTrip = null;
    return;
  }
  if (pathname === TERMS_PATH) {
    handoff = null;
    active = null;
    if (prev !== SIGNUP_PATH) roundTrip = null;
    return;
  }
  resetSignupConsentFlow();
}

/** 테스트용 */
export function __resetSignupConsentFlowForTest(): void {
  resetSignupConsentFlow();
  lastPath = null;
}
