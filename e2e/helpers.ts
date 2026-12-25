import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "crypto";

export type TestUser = {
  username: string;
  password: string;
  passwordHint: string;
  shopName: string;
  name: string;
};

/** 부트 스플래시·AuthGate invisible 대기 회피 */
export async function prepareAppPage(page: Page) {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem("realty_boot_splash_done", "1");
      const granted = String(Date.now());
      localStorage.setItem("direction.deviceConsent.microphone", granted);
      localStorage.setItem("direction.deviceConsent.photos", granted);
    } catch {
      /* ignore */
    }
  });
}

/** 마이크·사진 앱 안내 모달이 있으면 허용 */
export async function allowDeviceConsentIfShown(page: Page) {
  const heading = page.getByRole("heading", { name: /허용하시겠습니까/ });
  try {
    await heading.waitFor({ state: "visible", timeout: 4000 });
    await page.getByRole("button", { name: "허용", exact: true }).click();
    await heading.waitFor({ state: "hidden", timeout: 4000 });
  } catch {
    /* already granted this month */
  }
}

export function hasE2eBackendEnv(): boolean {
  return Boolean(
    (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() &&
      (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim() &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim()
  );
}

export function requireE2eBackendEnv(test: { skip: () => void }) {
  if (!hasE2eBackendEnv()) {
    test.skip();
  }
}

/** 실행일 기준 미래 날짜(YYYY-MM-DD) — 입주일 경과 자동 계약완료를 피한다 */
export function futureYmd(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function uniqueUser(prefix = "e2e"): TestUser {
  const suffix = randomBytes(3).toString("hex");
  return {
    username: `${prefix}${suffix}`,
    password: "testpass1",
    passwordHint: "e2e-hint",
    shopName: `이투이${suffix}`,
    name: `테스터${suffix}`,
  };
}

export async function fillSignupForm(page: Page, user: TestUser) {
  await page.getByPlaceholder("예: 천호동").fill(user.shopName);
  await page.getByPlaceholder("홍길동").fill(user.name);
  const usernameInput = page.getByPlaceholder("영문·숫자 4자 이상");
  await usernameInput.fill(user.username);
  const checkBtn = page.getByRole("button", { name: "중복확인" });
  await expect(checkBtn).toBeEnabled({ timeout: 10_000 });
  await checkBtn.click();
  await expect(page.getByText("사용 가능한 아이디")).toBeVisible();
  await page.getByPlaceholder("6자 이상").fill(user.password);
  await page.getByPlaceholder("비밀번호 다시 입력").fill(user.password);
  await page
    .getByPlaceholder("본인만 알아볼 수 있는 힌트")
    .fill(user.passwordHint);
}

/** 지정한 요소들에 React 이벤트 핸들러(props)가 연결될 때까지 대기한다(지연·재시도 없이 연결 여부만 확인) */
async function waitForReactHandlers(
  page: Page,
  checks: Array<{ selector: string; prop: string; closest?: string; text?: string }>
) {
  await page.waitForFunction((items) => {
    return items.every(({ selector, prop, closest, text }) => {
      const candidates = Array.from(document.querySelectorAll(selector)).filter(
        (el) => !text || (el.textContent ?? "").trim() === text
      );
      return candidates.length > 0 && candidates.every((el) => {
        const node = closest ? el.closest(closest) : el;
        if (!node) return false;
        const key = Object.keys(node).find((k) => k.startsWith("__reactProps"));
        if (!key) return false;
        const props = (node as unknown as Record<string, Record<string, unknown>>)[key];
        return typeof props?.[prop] === "function";
      });
    });
  }, checks);
}

/** 가입 1단계(/signup): 필수 동의 두 개를 실제로 체크하고 다음 → 입력 화면(/signup/input) 확인 */
export async function proceedSignupConsent(page: Page) {
  await expect(page.getByRole("checkbox", { name: "전체 동의" })).toBeVisible({
    timeout: 30_000,
  });
  // 체크박스 onChange 와 다음 버튼 onClick 의 React 연결을 기다린 뒤 선택한다
  await waitForReactHandlers(page, [
    { selector: 'input[type="checkbox"]', prop: "onChange" },
    { selector: "button", prop: "onClick", text: "다음" },
  ]);
  const terms = page.getByRole("checkbox", { name: /필수.*이용약관/ });
  const privacy = page.getByRole("checkbox", { name: /필수.*개인정보 수집/ });
  await terms.check();
  await privacy.check();
  // 선택이 유지됐는지 확인(값 유실 시 즉시 실패)
  await expect(terms).toBeChecked();
  await expect(privacy).toBeChecked();
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page).toHaveURL(/\/signup\/input/);
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toBeVisible({
    timeout: 30_000,
  });
}

export async function fillLoginForm(
  page: Page,
  user: Pick<TestUser, "username" | "password">
) {
  await page.getByPlaceholder("아이디를 입력하세요").fill(user.username);
  await page.getByPlaceholder("비밀번호를 입력하세요").fill(user.password);
}

export async function signupViaUi(page: Page, user: TestUser) {
  await prepareAppPage(page);
  await page.goto("/signup");
  // AuthGate booted 전환까지 대기 후 동의 단계 → 입력 단계
  await proceedSignupConsent(page);
  await fillSignupForm(page, user);
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
  await expect(page.getByText("회원가입이 완료되었습니다")).toBeVisible();
}

export async function loginViaUi(
  page: Page,
  user: Pick<TestUser, "username" | "password"> & { name?: string }
) {
  await prepareAppPage(page);
  try {
    await page.goto("/login", { waitUntil: "domcontentloaded" });
  } catch (err) {
    // hardRedirect 직후 navigation abort 가능
    if (!String(err).includes("ERR_ABORTED")) throw err;
    await page.goto("/login", { waitUntil: "domcontentloaded" });
  }
  await expect(page.getByPlaceholder("아이디를 입력하세요")).toBeVisible({
    timeout: 30_000,
  });
  // 입력 전에 두 입력의 onChange 와 폼 onSubmit 의 React 이벤트 연결을 기다린다
  await page.waitForFunction(() => {
    const hasProp = (node: Element | null, prop: string) => {
      if (!node) return false;
      const key = Object.keys(node).find((k) => k.startsWith("__reactProps"));
      if (!key) return false;
      const props = (node as unknown as Record<string, Record<string, unknown>>)[key];
      return typeof props?.[prop] === "function";
    };
    const id = document.querySelector('input[placeholder="아이디를 입력하세요"]');
    const pw = document.querySelector('input[placeholder="비밀번호를 입력하세요"]');
    const form = id?.closest("form") ?? null;
    return hasProp(id, "onChange") && hasProp(pw, "onChange") && hasProp(form, "onSubmit");
  });
  await fillLoginForm(page, user);
  // 값은 출력하지 않고 불리언으로만 확인한다
  const idInput = page.getByPlaceholder("아이디를 입력하세요");
  const pwInput = page.getByPlaceholder("비밀번호를 입력하세요");
  const valuesKept =
    (await idInput.inputValue()) === user.username &&
    (await pwInput.inputValue()) === user.password;
  expect(valuesKept, "로그인 입력값 유지 여부").toBe(true);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/(\?|$)/);
  await expect(
    page.locator("button").filter({ hasText: /^로그아웃$/ })
  ).toBeVisible({ timeout: 45_000 });
  await dismissHomeModalsIfShown(page);
}

/** 로그인 후 홈 기능 소개 모달이 있으면 닫기 */
export async function dismissFeatureIntroIfShown(
  page: Page,
  timeoutMs = 2500
) {
  const heading = page.getByRole("heading", {
    name: "이런 기능을 쓸 수 있어요",
  });
  try {
    await heading.waitFor({ state: "visible", timeout: timeoutMs });
    await page
      .locator("button")
      .filter({ hasText: /^일주일간 보지 않기$/ })
      .click({ timeout: 4000 });
    await heading.waitFor({ state: "hidden", timeout: 4000 });
  } catch {
    /* already dismissed this visit */
  }
}

/** 계약 마감이 임박한 고객이 있으면 홈에 뜨는 계약 데드라인 모달 */
export async function dismissDeadlineModalIfShown(
  page: Page,
  timeoutMs = 2500
) {
  const heading = page.getByRole("heading", { name: "마지막 계약 데드라인" });
  try {
    await heading.waitFor({ state: "visible", timeout: timeoutMs });
    await page.getByRole("button", { name: "확인", exact: true }).click();
    await heading.waitFor({ state: "hidden", timeout: 4000 });
  } catch {
    /* none this visit */
  }
}

/** 홈 위 기능소개·데드라인 모달이 로그아웃 등을 가리지 않게 닫기 */
export async function dismissHomeModalsIfShown(page: Page) {
  await dismissFeatureIntroIfShown(page, 4000);
  await dismissDeadlineModalIfShown(page, 2500);
}

export async function logoutViaHome(page: Page) {
  await prepareAppPage(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await dismissHomeModalsIfShown(page);
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByRole("link", { name: "로그인" })).toBeVisible({
    timeout: 20_000,
  });
  // hardRedirect 완료 대기
  await page.waitForLoadState("domcontentloaded");
}

export async function getAppAuth(page: Page): Promise<{
  access_token: string;
  user: { id: string; username: string; shopName?: string; name?: string };
} | null> {
  return page.evaluate(() => {
    try {
      const raw = localStorage.getItem("realty_app_auth_v1");
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  });
}

export function requireEnv(name: string): string {
  const v = (process.env[name] ?? "").trim();
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

export function serviceSupabase(): SupabaseClient {
  return createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

/** e2e 가입 계정·소유 고객/매물/일정 하드삭제 (테스트 후 DB 적재 방지) */

/** Playwright: Web Speech API mock (대화 입력 E2E) */
export async function prepareIntakeE2ePage(page: Page, cumulative = false) {
  await prepareAppPage(page);
  await page.addInitScript((cumulativeResults) => {
    type SpeechRow = { isFinal: boolean; 0: { transcript: string } };
    class MockSpeechRecognition {
      lang = "ko-KR";
      interimResults = true;
      continuous = true;
      onresult:
        | ((ev: {
            resultIndex: number;
            results: ArrayLike<SpeechRow>;
          }) => void)
        | null = null;
      onend: (() => void) | null = null;
      onerror: ((ev?: { error?: string }) => void) | null = null;
      private finalResults: SpeechRow[] = [];

      private emit(rows: SpeechRow[]) {
        const resultIndex = this.finalResults.length;
        const results = [...this.finalResults, ...rows];
        if (cumulativeResults) this.finalResults.push(...rows.filter((row) => row.isFinal));
        this.onresult?.({ resultIndex, results });
        if (!cumulativeResults) this.onend?.();
      }

      start() {
        (
          window as unknown as {
            __e2eEmitSpeech?: (text: string) => void;
            __e2eEmitSpeechResults?: (
              rows: Array<{ isFinal: boolean; transcript: string }>
            ) => void;
          }
        ).__e2eEmitSpeech = (text: string) => {
          this.emit([{ isFinal: true, 0: { transcript: text } }]);
        };
        (
          window as unknown as {
            __e2eEmitSpeechResults?: (
              rows: Array<{ isFinal: boolean; transcript: string }>
            ) => void;
          }
        ).__e2eEmitSpeechResults = (rows) => {
          const results = rows.map((row) => ({
            isFinal: row.isFinal,
            0: { transcript: row.transcript },
          }));
          this.emit(results);
        };
      }

      stop() {
        this.onend?.();
      }
    }
    (
      window as unknown as {
        webkitSpeechRecognition: new () => MockSpeechRecognition;
      }
    ).webkitSpeechRecognition = MockSpeechRecognition;
    (
      window as unknown as { SpeechRecognition: new () => MockSpeechRecognition }
    ).SpeechRecognition = MockSpeechRecognition;
  }, cumulative);
}

export async function emitTalkStep(page: Page, text: string) {
  await page.evaluate((spoken) => {
    const emit = (
      window as unknown as { __e2eEmitSpeech?: (t: string) => void }
    ).__e2eEmitSpeech;
    if (!emit) {
      throw new Error("mock speech not ready — click 대화 시작 first");
    }
    emit(spoken);
  }, text);
}

/** STT가 동만 final·전체는 interim처럼 쪼개 보낼 때 */
export async function emitTalkSttResults(
  page: Page,
  rows: Array<{ isFinal: boolean; transcript: string }>
) {
  await page.evaluate((spokenRows) => {
    const emit = (
      window as unknown as {
        __e2eEmitSpeechResults?: (
          r: Array<{ isFinal: boolean; transcript: string }>
        ) => void;
      }
    ).__e2eEmitSpeechResults;
    if (!emit) {
      throw new Error("mock speech not ready — click 대화 시작 first");
    }
    emit(spokenRows);
  }, rows);
}

export async function skipTalkSteps(page: Page, count: number) {
  for (let i = 0; i < count; i += 1) {
    await page.getByRole("button", { name: "건너뛰기" }).click();
  }
}

export async function purgeE2eUser(userId: string | null | undefined) {
  if (!userId) return;
  const admin = serviceSupabase();
  for (const table of ["schedules", "listed_properties", "customers"] as const) {
    await admin.from(table).delete().eq("user_id", userId);
  }
  // 039 영구 삭제 로그는 계정 삭제로 지워지지 않으므로 테스트 계정분을 정리
  await admin
    .from("permanent_entity_delete_logs")
    .delete()
    .eq("owner_user_id", userId);
  await admin.from("workspace_members").delete().eq("user_id", userId);
  await admin.from("promo_redemptions").delete().eq("user_id", userId);
  await admin.from("referrals").delete().eq("referred_user_id", userId);
  await admin.from("profiles").delete().eq("id", userId);
  await admin.auth.admin.deleteUser(userId);
}

export async function adminLogin(request: APIRequestContext): Promise<string> {
  const res = await request.post("/api/admin/login", {
    data: {
      username: requireEnv("ADMIN_ID"),
      password: requireEnv("ADMIN_PASSWORD"),
    },
  });
  const body = (await res.json()) as {
    ok?: boolean;
    token?: string;
    message?: string;
  };
  if (!res.ok() || !body.ok || !body.token) {
    throw new Error(body.message ?? `admin login failed: ${res.status()}`);
  }
  return body.token;
}

export async function findAccountIdByUsername(
  request: APIRequestContext,
  token: string,
  username: string
): Promise<string> {
  const res = await request.get(
    `/api/admin/accounts?q=${encodeURIComponent(username)}&limit=20`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const body = (await res.json()) as {
    ok?: boolean;
    accounts?: Array<{ id: string; username: string }>;
    message?: string;
  };
  if (!res.ok() || !body.ok) {
    throw new Error(body.message ?? "account search failed");
  }
  const hit = (body.accounts ?? []).find((a) => a.username === username);
  if (!hit) throw new Error(`account not found: ${username}`);
  return hit.id;
}

export async function adminSetSuspended(
  request: APIRequestContext,
  token: string,
  accountId: string,
  suspend: boolean,
  reason = "e2e 정지 테스트"
) {
  const res = await request.post(`/api/admin/accounts/${accountId}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: suspend
      ? { action: "suspend", reason }
      : { action: "unsuspend" },
  });
  const text = await res.text();
  let body: { ok?: boolean; message?: string } = {};
  try {
    body = text ? (JSON.parse(text) as { ok?: boolean; message?: string }) : {};
  } catch {
    throw new Error(
      `suspend action bad JSON (${res.status()}): ${text.slice(0, 200)}`
    );
  }
  if (!res.ok() || !body.ok) {
    throw new Error(body.message ?? `suspend action failed: ${res.status()}`);
  }
}

export async function fetchWorkspaceId(
  page: Page
): Promise<{ workspaceId: string; shareCode: string }> {
  const auth = await getAppAuth(page);
  if (!auth?.access_token) throw new Error("no app auth");
  const res = await page.request.get("/api/workspace/status", {
    headers: { Authorization: `Bearer ${auth.access_token}` },
  });
  const body = (await res.json()) as {
    ok?: boolean;
    workspace?: {
      workspaceId?: string;
      shareCode?: string;
    };
    message?: string;
  };
  if (!res.ok() || !body.ok || !body.workspace?.workspaceId) {
    throw new Error(body.message ?? "workspace status failed");
  }
  return {
    workspaceId: body.workspace.workspaceId,
    shareCode: String(body.workspace.shareCode ?? ""),
  };
}

export async function insertSharedProperty(opts: {
  ownerUserId: string;
  workspaceId: string | null;
  marker: string;
  shared?: boolean;
  notes?: string;
  landlordPhone?: string;
  dealType?: "매매" | "전세" | "월세";
  contractCompleted?: boolean;
}) {
  const admin = serviceSupabase();
  const id = randomUUID();
  const now = new Date().toISOString();
  const shared = opts.shared !== false;
  // 목록에 address가 보이므로 marker를 지번에 넣음 (구·동·본번 형식 유지)
  const jibun = String(Math.floor(1000 + Math.random() * 8999));
  const address = `서울 강동구 천호동 ${jibun}`;
  const payload = {
    id,
    address,
    notes: opts.notes ?? opts.marker,
    roomNo: "101",
    floorPassword: "",
    roomPassword: "",
    arriveTime: "",
    tenantPhone: "01012345678",
    landlordPhone: opts.landlordPhone ?? "",
    hasPartnerAgency: false,
    partnerAgency: { name: "", dong: "", phone: "" },
    roomType: "원룸" as const,
    dealType: opts.dealType ?? "월세",
    ...(opts.contractCompleted ? { contractCompleted: true, contractCompletedAt: now } : {}),
    deposit: 1000,
    monthlyRent: !opts.dealType || opts.dealType === "월세" ? 50 : 0,
    maintenanceFee: 0,
    maintenanceIncludes: [] as string[],
    options: [] as string[],
    petAllowed: "무" as const,
    elevator: false,
    parkingType: "무" as const,
    parkingFeeType: "별도" as const,
    loanAvailable: "무" as const,
    insuranceType: "무" as const,
    landUse: "",
    moveInFrom: futureYmd(90),
    moveInTo: futureYmd(90),
    moveInSingle: true,
    moveInDate: futureYmd(90).replace(/-/g, "."),
    partnerAgencyShared: false,
    workspaceShared: shared,
    createdAt: now,
    updatedAt: now,
    createdBy: opts.ownerUserId,
    createdByName: "e2e",
  };
  const { error } = await admin.from("listed_properties").insert({
    id,
    user_id: opts.ownerUserId,
    workspace_id: opts.workspaceId,
    created_by: opts.ownerUserId,
    created_by_name: "e2e",
    workspace_shared: shared,
    payload,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
  if (error) throw new Error(`insert property: ${error.message}`);
  return { id, address, marker: opts.marker, jibun };
}

/** 매물 리스트 카드에 보이는 주소(서울·서울시·서울특별시 제외) */
export function listCardAddress(address: string): string {
  return address
    .trim()
    .replace(/^서울특별시\s+/, "")
    .replace(/^서울시\s+/, "")
    .replace(/^서울\s+/, "")
    .trim();
}

/** 원룸 등 고객을 DB에 직접 넣고 상세 표시를 검증할 때 사용 */
export async function insertCustomer(opts: {
  ownerUserId: string;
  workspaceId?: string | null;
  name: string;
  phone?: string;
  roomType?: string;
  preferredGus?: string[];
  preferredDongs?: string[];
  landCategory?: string;
  /** 입주희망 기간(YYYY-MM-DD). 생략하면 실행일 +90일 단일 날짜(과거면 계약완료로 자동 전환됨) */
  moveInFrom?: string;
  moveInTo?: string;
  /** 팀 공유(workspace_shared) — 기본 false */
  shared?: boolean;
  /** 거래종류 — 기본 월세 */
  dealType?: "매매" | "전세" | "월세";
}) {
  const admin = serviceSupabase();
  const id = randomUUID();
  const now = new Date().toISOString();
  const roomType = opts.roomType ?? "원룸";
  const moveInFrom = opts.moveInFrom ?? futureYmd(90);
  const moveInTo = opts.moveInTo ?? moveInFrom;
  const moveInSingle = moveInFrom === moveInTo;
  const preferredGus = opts.preferredGus ?? ["강동구"];
  const preferredDongs = opts.preferredDongs ?? ["강동구|성내동"];
  const payload = {
    id,
    name: opts.name,
    phone: opts.phone ?? "010-9999-8877",
    dealType: opts.dealType ?? ("월세" as const),
    roomType,
    deposit: 1000,
    depositTo: 1000,
    depositSingle: true,
    monthlyRent: 50,
    monthlyRentTo: 50,
    monthlyRentSingle: true,
    budget: "보증금 1,000 · 월 50",
    moveInFrom,
    moveInTo,
    moveInSingle,
    moveInDate: moveInSingle
      ? moveInFrom.replace(/-/g, ".")
      : `${moveInFrom.replace(/-/g, ".")} ~ ${moveInTo.replace(/-/g, ".")}`,
    nonOccupancy: false,
    loanNeeded: "무" as const,
    loanType: "해당없음",
    insuranceNeeded: "무" as const,
    elevatorNeeded: "무" as const,
    parkingType: "무" as const,
    petAllowed: "무" as const,
    notes: "e2e preferred location",
    landCategory: opts.landCategory,
    preferredGus,
    preferredDongs,
    workspaceShared: opts.shared === true,
    createdAt: now,
    updatedAt: now,
    createdBy: opts.ownerUserId,
    createdByName: "e2e",
  };
  const { error } = await admin.from("customers").insert({
    id,
    user_id: opts.ownerUserId,
    workspace_id: opts.workspaceId ?? null,
    created_by: opts.ownerUserId,
    created_by_name: "e2e",
    workspace_shared: opts.shared === true,
    payload,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
  if (error) throw new Error(`insert customer: ${error.message}`);
  return { id, preferredGus, preferredDongs, roomType };
}

/** 네비·일정 상세 E2E — DB에 방문 일정 직접 삽입 */
export async function insertSchedule(opts: {
  ownerUserId: string;
  workspaceId?: string | null;
  customerId?: string;
  guestName?: string;
  visitDate?: string;
  visitTime?: string;
  /** 새 일정 종류 일정(scheduleKind 지정)과 일정·매물 값 덮어쓰기 — 지정하지 않으면 기존 동작과 같다 */
  scheduleKind?: "visit" | "contract" | "balance" | "moveIn" | "outing" | "other";
  payloadPatch?: Record<string, unknown>;
  propertyPatch?: Record<string, unknown>;
}) {
  const admin = serviceSupabase();
  const id = randomUUID();
  const now = new Date().toISOString();
  const jibun = String(Math.floor(1000 + Math.random() * 8999));
  const address = `서울 강동구 성내동 ${jibun}`;
  const propertyId = randomUUID();
  const property = {
    id: propertyId,
    address,
    roomNo: "",
    buildingName: "",
    floorPassword: "",
    roomPassword: "",
    arriveTime: opts.visitTime ?? "14:00",
    tenantPhone: "01012345678",
    landlordPhone: "",
    hasPartnerAgency: false,
    partnerAgency: { name: "", dong: "", phone: "" },
    roomType: "원룸" as const,
    dealType: "전세" as const,
    deposit: 1000,
    monthlyRent: undefined,
    maintenanceFee: 0,
    maintenanceIncludes: [] as string[],
    options: [] as string[],
    petAllowed: "무" as const,
    elevator: false,
    parkingType: "무" as const,
    parkingFeeType: "별도" as const,
    loanAvailable: "무" as const,
    insuranceType: "무" as const,
    landUse: "",
    moveInFrom: "",
    moveInTo: "",
    moveInSingle: false,
    moveInDate: "협의가능",
    moveInNegotiable: true,
    moveInVacant: false,
    partnerAgencyShared: false,
    workspaceShared: false,
    createdAt: now,
    updatedAt: now,
    ...opts.propertyPatch,
  };
  const payload = {
    id,
    ...(opts.scheduleKind ? { scheduleKind: opts.scheduleKind } : {}),
    customerId: opts.customerId,
    guestName: opts.guestName,
    visitDate: opts.visitDate ?? now.slice(0, 10),
    visitTime: opts.visitTime ?? "14:00",
    properties: [property],
    routeSummary: [] as Array<{
      fromIndex: number;
      toIndex: number;
      distanceKm: number;
      durationMin: number;
    }>,
    workspaceShared: false,
    createdAt: now,
    updatedAt: now,
    createdBy: opts.ownerUserId,
    createdByName: "e2e",
    ...opts.payloadPatch,
  };
  const { error } = await admin.from("schedules").insert({
    id,
    user_id: opts.ownerUserId,
    workspace_id: opts.workspaceId ?? null,
    created_by: opts.ownerUserId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
  if (error) throw new Error(`insert schedule: ${error.message}`);
  return { id, address, propertyId };
}

/** 고객 목록 전용 — 이름·전화 텍스트 대신 fixture ID로 범위를 고정 */
export function customerListCard(page: Page, customerId: string) {
  return page.locator(`#list-customer-${customerId}`);
}

/** 기존 매물·일정 리스트 알람 뱃지(팀공유·매칭 등) 대기 */
export async function expectListBadge(page: Page, label: string) {
  await expect(page.getByText(label, { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });
}

export async function expectNoListBadge(
  page: Page,
  label: string,
  timeout = 10_000
) {
  await expect(page.getByText(label, { exact: true })).toHaveCount(0, {
    timeout,
  });
}

/** 동일 계정 own 매칭 — createdAt으로 알람 쪽 결정 */
export async function insertOwnMatchingPair(opts: {
  userId: string;
  workspaceId?: string | null;
  customerCreatedAt: string;
  propertyCreatedAt: string;
}) {
  const admin = serviceSupabase();
  const customerId = randomUUID();
  const propertyId = randomUUID();
  const jibun = String(Math.floor(1000 + Math.random() * 8999));
  const address = `서울 강동구 천호동 ${jibun}`;

  const customerPayload = {
    id: customerId,
    name: "매칭고객",
    phone: "010-2222-3333",
    dealType: "월세" as const,
    roomType: "원룸" as const,
    depositFrom: 1000,
    depositTo: 1000,
    depositSingle: true,
    monthlyRentFrom: 50,
    monthlyRentTo: 50,
    monthlyRentSingle: true,
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|천호동"],
    loanNeeded: "무" as const,
    insuranceNeeded: "무" as const,
    parkingType: "무" as const,
    petAllowed: "무" as const,
    elevatorNeeded: "무" as const,
    moveInFrom: futureYmd(30),
    moveInTo: futureYmd(30),
    moveInSingle: true,
    workspaceShared: false,
    createdAt: opts.customerCreatedAt,
    updatedAt: opts.customerCreatedAt,
    createdBy: opts.userId,
    createdByName: "e2e",
  };

  const propertyPayload = {
    id: propertyId,
    address,
    roomNo: "101",
    roomType: "원룸" as const,
    dealType: "월세" as const,
    deposit: 1000,
    monthlyRent: 50,
    maintenanceFee: 0,
    petAllowed: "무" as const,
    parkingType: "무" as const,
    loanAvailable: "무" as const,
    insuranceType: "무" as const,
    elevator: false,
    moveInFrom: futureYmd(30),
    moveInTo: futureYmd(30),
    moveInSingle: true,
    workspaceShared: false,
    createdAt: opts.propertyCreatedAt,
    updatedAt: opts.propertyCreatedAt,
    createdBy: opts.userId,
    createdByName: "e2e",
  };

  const customerRow = {
    id: customerId,
    user_id: opts.userId,
    workspace_id: opts.workspaceId ?? null,
    created_by: opts.userId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload: customerPayload,
    created_at: opts.customerCreatedAt,
    updated_at: opts.customerCreatedAt,
    deleted_at: null,
  };
  const propertyRow = {
    id: propertyId,
    user_id: opts.userId,
    workspace_id: opts.workspaceId ?? null,
    created_by: opts.userId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload: propertyPayload,
    created_at: opts.propertyCreatedAt,
    updated_at: opts.propertyCreatedAt,
    deleted_at: null,
  };

  const cRes = await admin.from("customers").insert(customerRow);
  if (cRes.error) throw new Error(cRes.error.message);
  const pRes = await admin.from("listed_properties").insert(propertyRow);
  if (pRes.error) throw new Error(pRes.error.message);

  return { customerId, propertyId, address };
}

/** 멤버 고객 + 오너 비공유 매물 (사이트내 매칭) */
export async function insertSiteMatchPair(opts: {
  memberUserId: string;
  ownerUserId: string;
  workspaceId: string;
  /** 공유 매칭 개인정보 노출 검사용 */
  privacy?: {
    customerName: string;
    customerPhone: string;
    tenantPhone: string;
    landlordPhone: string;
    partnerAgency: { name: string; dong: string; phone: string };
    ownerShopName: string;
    ownerPhone: string;
    memberShopName: string;
    memberPhone: string;
    customerNotes?: string;
    propertyNotes?: string;
    doorPassword?: string;
  };
}) {
  const admin = serviceSupabase();
  const customerId = randomUUID();
  const propertyId = randomUUID();
  const now = new Date().toISOString();
  const jibun = String(Math.floor(1000 + Math.random() * 8999));
  const address = `서울 강동구 천호동 ${jibun}`;
  const pii = opts.privacy;

  const customerPayload = {
    id: customerId,
    name: pii?.customerName ?? "사이트고객",
    phone: pii?.customerPhone ?? "010-3333-4444",
    dealType: "월세" as const,
    roomType: "원룸" as const,
    deposit: 1000,
    depositTo: 1000,
    depositSingle: true,
    monthlyRent: 50,
    monthlyRentTo: 50,
    monthlyRentSingle: true,
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|천호동"],
    loanNeeded: "무" as const,
    insuranceNeeded: "무" as const,
    parkingType: "무" as const,
    petAllowed: "무" as const,
    elevatorNeeded: "무" as const,
    moveInFrom: futureYmd(30),
    moveInTo: futureYmd(30),
    moveInSingle: true,
    workspaceShared: false,
    notes: pii?.customerNotes ?? "",
    createdAt: now,
    updatedAt: now,
    createdBy: opts.memberUserId,
    createdByName: pii ? "멤버개인이름" : "e2e",
    ...(pii
      ? {
          createdByShopName: pii.memberShopName,
          createdByPhone: pii.memberPhone,
          createdByDong: "천호동",
        }
      : {}),
  };

  const propertyPayload = {
    id: propertyId,
    address,
    roomNo: "101",
    roomType: "원룸" as const,
    dealType: "월세" as const,
    deposit: 1000,
    monthlyRent: 50,
    maintenanceFee: 0,
    petAllowed: "무" as const,
    parkingType: "무" as const,
    loanAvailable: "무" as const,
    insuranceType: "무" as const,
    elevator: false,
    moveInFrom: futureYmd(30),
    moveInTo: futureYmd(30),
    moveInSingle: true,
    workspaceShared: false,
    tenantPhone: pii?.tenantPhone ?? "",
    landlordPhone: pii?.landlordPhone ?? "",
    hasPartnerAgency: Boolean(pii?.partnerAgency.name),
    partnerAgency: pii?.partnerAgency ?? { name: "", dong: "", phone: "" },
    notes: pii?.propertyNotes ?? "",
    floorPassword: pii?.doorPassword ?? "",
    createdAt: now,
    updatedAt: now,
    createdBy: opts.ownerUserId,
    createdByName: pii ? "오너개인이름" : "e2e",
    ...(pii
      ? {
          createdByShopName: pii.ownerShopName,
          createdByPhone: pii.ownerPhone,
          createdByDong: "천호동",
        }
      : {}),
  };

  const cRes = await admin.from("customers").insert({
    id: customerId,
    user_id: opts.memberUserId,
    workspace_id: opts.workspaceId,
    created_by: opts.memberUserId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload: customerPayload,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
  if (cRes.error) throw new Error(cRes.error.message);

  const pRes = await admin.from("listed_properties").insert({
    id: propertyId,
    user_id: opts.ownerUserId,
    workspace_id: opts.workspaceId,
    created_by: opts.ownerUserId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload: propertyPayload,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
  if (pRes.error) throw new Error(pRes.error.message);

  return { customerId, propertyId, address };
}

