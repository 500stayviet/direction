import { randomUUID } from "crypto";
import { build } from "esbuild";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  futureYmd,
  getAppAuth,
  hasE2eBackendEnv,
  loginViaUi,
  purgeE2eUser,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
  type TestUser,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";
import { isAlertD1BuildEnabled } from "../src/lib/alertAcknowledgements";

/**
 * 2-D1 내부 매칭(match / newMatch) 기기 간 확인 — 실제 앱 UI·서버 API·로컬 격리 DB.
 * - 독립 브라우저 컨텍스트 A·B(별도 저장소 = 별도 기기)와 A 의 추가 탭(같은 프로필 = 같은 기기)으로 검증한다.
 * - 별도 spec: D1 활성 빌드(NEXT_PUBLIC_ALERT_D1_TEST_ENABLED=1 + 로컬 Supabase)로 만든 서버에서만 실행하고, 아니면 건너뛴다.
 * - 데이터는 실행일 기준 미래 날짜로 새로 만든다(입주일 경과 자동 계약완료 방지). 실발송·외부 서비스 없음.
 * - 마지막 테스트의 기기 이력 교차 종류 실험만 실제 모듈(deviceBannerHistory·matchBannerHistory)을 esbuild 로 번들해
 *   브라우저 IndexedDB 에 주입한다(앱 UI 가 아닌 모의 구분).
 */

const GATE_OPEN =
  hasE2eBackendEnv() &&
  isAlertD1BuildEnabled({
    NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });

test.beforeEach(() => {
  test.skip(!GATE_OPEN, "D1 활성 빌드(NEXT_PUBLIC_ALERT_D1_TEST_ENABLED=1 + 로컬 Supabase)에서만 실행");
});

const DISPLAY_KEY = "e2e-d1-displays";

/* ───────── 계측·헬퍼 ───────── */

/** 실제 DOM 입장 기록(탭별 sessionStorage) — 새로고침 뒤에도 누적된다 */
async function instrument(page: Page) {
  await page.addInitScript((key) => {
    const seen = JSON.parse(sessionStorage.getItem(key) ?? "[]") as Array<{ id: string; kind: string }>;
    const mounted = new WeakSet<HTMLElement>();
    const record = () => {
      let changed = false;
      document.querySelectorAll<HTMLElement>("[data-alert-id]").forEach((el) => {
        const id = el.dataset.alertId;
        if (!id || mounted.has(el)) return;
        mounted.add(el);
        seen.push({ id, kind: el.dataset.alertKind ?? "" });
        changed = true;
      });
      if (changed) sessionStorage.setItem(key, JSON.stringify(seen));
    };
    new MutationObserver(record).observe(document, { childList: true, subtree: true });
  }, DISPLAY_KEY);
}

/** 이 탭이 실제로 입장시킨 카드 중 해당 매물이 들어간(그 쌍의) 건수 */
async function displaysOf(page: Page, needle: string, kind?: string): Promise<number> {
  return page.evaluate(
    ([key, n, k]) => {
      const seen = JSON.parse(sessionStorage.getItem(key as string) ?? "[]") as Array<{ id: string; kind: string }>;
      return seen.filter((s) => s.id.includes(n as string) && (!k || s.kind === k)).length;
    },
    [DISPLAY_KEY, needle, kind ?? ""] as const
  );
}

async function userIdOf(page: Page): Promise<string> {
  const id = (await getAppAuth(page))?.user?.id;
  if (!id) throw new Error("auth missing");
  return id;
}

/** 첫 기준선(matchSeeded)과 확인 동기화가 자리 잡을 때까지 기다린다 — 그 전에 만든 데이터는 "새 사건"이 아니다 */
async function waitSeeded(page: Page, uid: string) {
  await page.waitForFunction(
    (u) => {
      try {
        const s = JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${u}`) ?? "{}");
        return s.matchSeeded === true;
      } catch {
        return false;
      }
    },
    uid,
    { timeout: 40_000 }
  );
  await page.waitForTimeout(2_500);
}

function card(page: Page, needle: string) {
  return page.locator(`[data-alert-stack] [data-alert-id*="${needle}"]`);
}

async function ackRows(userId: string): Promise<Array<{ kind: string; event_key: string }>> {
  const { data, error } = await serviceSupabase()
    .from("alert_acknowledgements")
    .select("kind, event_key")
    .eq("user_id", userId);
  if (error) throw new Error(`ack rows: ${error.message}`);
  return (data ?? []) as Array<{ kind: string; event_key: string }>;
}

/** 동적 미래 날짜의 개인 고객 1명 + 매물 N개(입주·조건이 서로 맞는 매칭). 생성 시각으로 알림 쪽(고객/매물)이 정해진다. */
async function insertOwnCustomerWithProperties(opts: {
  userId: string;
  customerAt: string;
  propertyAts: string[];
}) {
  const admin = serviceSupabase();
  const customerId = randomUUID();
  const moveIn = futureYmd(30);
  const jibun = String(Math.floor(1000 + Math.random() * 8999));
  const customerPayload = {
    id: customerId,
    name: "동기화고객",
    phone: "010-2222-3333",
    dealType: "월세" as const,
    roomType: "원룸" as const,
    // 앱 Customer 타입의 실제 필드(deposit/depositTo, monthlyRent/monthlyRentTo) — depositFrom/monthlyRentFrom 은 앱이 읽지 않는다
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
    moveInFrom: moveIn,
    moveInTo: moveIn,
    moveInSingle: true,
    workspaceShared: false,
    createdAt: opts.customerAt,
    updatedAt: opts.customerAt,
    createdBy: opts.userId,
    createdByName: "e2e",
  };
  const propertyIds: string[] = [];
  const propertyRows = opts.propertyAts.map((at, i) => {
    const id = randomUUID();
    propertyIds.push(id);
    return {
      id,
      user_id: opts.userId,
      workspace_id: null,
      created_by: opts.userId,
      created_by_name: "e2e",
      workspace_shared: false,
      payload: {
        id,
        address: `서울 강동구 천호동 ${jibun}${i}`,
        roomNo: `10${i + 1}`,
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
        moveInFrom: moveIn,
        moveInTo: moveIn,
        moveInSingle: true,
        workspaceShared: false,
        createdAt: at,
        updatedAt: at,
        createdBy: opts.userId,
        createdByName: "e2e",
      },
      created_at: at,
      updated_at: at,
      deleted_at: null,
    };
  });
  const c = await admin.from("customers").insert({
    id: customerId,
    user_id: opts.userId,
    workspace_id: null,
    created_by: opts.userId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload: customerPayload,
    created_at: opts.customerAt,
    updated_at: opts.customerAt,
    deleted_at: null,
  });
  if (c.error) throw new Error(c.error.message);
  const p = await admin.from("listed_properties").insert(propertyRows);
  if (p.error) throw new Error(p.error.message);
  return { customerId, propertyIds, moveIn };
}

type Devices = { ctxA: BrowserContext; ctxB: BrowserContext; a: Page; a2: Page; b: Page; uid: string };

/** 같은 계정을 독립 컨텍스트 A·B 에 로그인하고 A 에 같은 프로필 탭(a2)을 더한다. 세 화면 모두 목록 화면에서 대기한다. */
async function openDevices(browser: Browser, user: TestUser): Promise<Devices> {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await signupViaUi(a, user);
  await loginViaUi(a, user);
  await loginViaUi(b, user);
  const uid = await userIdOf(a);
  const a2 = await ctxA.newPage();
  for (const p of [a, a2, b]) {
    await p.setViewportSize({ width: 390, height: 820 });
    await instrument(p);
  }
  await Promise.all([a.goto("/customers"), a2.goto("/customers"), b.goto("/customers")]);
  await Promise.all([waitSeeded(a, uid), waitSeeded(b, uid)]);
  return { ctxA, ctxB, a, a2, b, uid };
}

async function purge(...ids: Array<string | null | undefined>) {
  for (const id of ids) await purgeE2eUser(id).catch(() => undefined);
}

/** 이미 있는 개인 고객(같은 입주일)에 매물 하나를 더한다 — 새 사건(쌍)을 나중에 만들 때 사용 */
async function insertExtraProperty(opts: { userId: string; at: string; moveIn: string; jibun?: string }) {
  const id = randomUUID();
  const jibun = opts.jibun ?? String(Math.floor(1000 + Math.random() * 8999));
  const payload = {
    id,
    address: `서울 강동구 천호동 ${jibun}9`,
    roomNo: "109",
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
    moveInFrom: opts.moveIn,
    moveInTo: opts.moveIn,
    moveInSingle: true,
    workspaceShared: false,
    createdAt: opts.at,
    updatedAt: opts.at,
    createdBy: opts.userId,
    createdByName: "e2e",
  };
  const res = await serviceSupabase().from("listed_properties").insert({
    id,
    user_id: opts.userId,
    workspace_id: null,
    created_by: opts.userId,
    created_by_name: "e2e",
    workspace_shared: false,
    payload,
    created_at: opts.at,
    updated_at: opts.at,
    deleted_at: null,
  });
  if (res.error) throw new Error(res.error.message);
  return id;
}

/**
 * 팀원 공유 자료와의 매칭 데이터 — 소유자의 매물은 팀 공유(workspace_shared + payload.workspaceShared=true),
 * 멤버의 고객은 비공유. 입주일은 실행일 기준 미래(과거면 자동 계약완료로 매칭이 사라진다). 공용 helper 는 변경하지 않는다.
 * 멤버 입장에서 공유 매물은 matchPools 의 ownPool 에 들어가므로 이 쌍은 match(own) 이다.
 * 고객이 더 늦게 생성되어 알림 쪽은 고객이다.
 */
async function insertTeamSharedPairFuture(opts: { memberUserId: string; ownerUserId: string; workspaceId: string }) {
  const admin = serviceSupabase();
  const customerId = randomUUID();
  const propertyId = randomUUID();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const propertyAt = new Date(nowMs - 86_400_000).toISOString();
  const moveIn = futureYmd(30);
  const jibun = String(Math.floor(1000 + Math.random() * 8999));
  const customerPayload = {
    id: customerId,
    name: "사이트고객",
    phone: "010-3333-4444",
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
    moveInFrom: moveIn,
    moveInTo: moveIn,
    moveInSingle: true,
    workspaceShared: false,
    notes: "",
    createdAt: now,
    updatedAt: now,
    createdBy: opts.memberUserId,
    createdByName: "e2e",
  };
  const propertyPayload = {
    id: propertyId,
    address: `서울 강동구 천호동 ${jibun}`,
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
    moveInFrom: moveIn,
    moveInTo: moveIn,
    moveInSingle: true,
    workspaceShared: true,
    tenantPhone: "",
    landlordPhone: "",
    hasPartnerAgency: false,
    partnerAgency: { name: "", dong: "", phone: "" },
    notes: "",
    floorPassword: "",
    createdAt: propertyAt,
    updatedAt: propertyAt,
    createdBy: opts.ownerUserId,
    createdByName: "e2e",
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
    workspace_shared: true,
    payload: propertyPayload,
    created_at: propertyAt,
    updated_at: propertyAt,
    deleted_at: null,
  });
  if (pRes.error) throw new Error(pRes.error.message);
  return { customerId, propertyId };
}

/** 이 기기 localStorage 의 내부 매칭 미읽음 쌍 키 전체(match/newMatch, 고객·매물 방향 합) */
async function unseenOf(page: Page, uid: string): Promise<string[]> {
  return page.evaluate((u) => {
    try {
      const s = JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${u}`) ?? "{}") as Record<string, unknown>;
      const out: string[] = [];
      for (const f of ["unseenMatchCustomer", "unseenMatchProperty", "unseenNewMatchCustomer", "unseenNewMatchProperty"]) {
        const v = s[f];
        if (Array.isArray(v)) for (const k of v) out.push(String(k));
      }
      return out;
    } catch {
      return [];
    }
  }, uid);
}

async function hasUnseen(page: Page, uid: string, needle: string): Promise<boolean> {
  return (await unseenOf(page, uid)).some((k) => k.includes(needle));
}

/**
 * 후보 페이지 중 해당 카드(닫는 중이 아닌 것)를 가진 페이지에서 한 번의 동기 evaluate 로 바로 누른다.
 * 위치 확인과 클릭 사이에 5초 자동 종료가 끼어들 틈이 없고, 이미 사라진 카드는 늦게 누르지 않고 즉시 실패한다.
 */
async function pressCard(pages: Page[], needle: string, part: "close" | "link"): Promise<Page> {
  for (const p of pages) {
    const hit = await p.evaluate(
      ([n, which]) => {
        const el = Array.from(document.querySelectorAll<HTMLElement>("[data-alert-stack] [data-alert-id]")).find(
          (e) => (e.dataset.alertId ?? "").includes(n) && e.closest(".alert-stack-row")?.getAttribute("data-exiting") !== "true"
        );
        if (!el) return false;
        const target = which === "close" ? el.querySelector<HTMLElement>('button[aria-label="알림 닫기"]') : el.querySelector<HTMLElement>("a");
        if (!target) return false;
        target.click();
        return true;
      },
      [needle, part] as const
    );
    if (hit) return p;
  }
  throw new Error(`카드(${needle})가 이미 사라졌거나 닫는 중이라 누르지 못함 — 자동 종료 이전에 눌러야 한다`);
}

/** 모든 탭 합계 표시 횟수 */
async function displaysSum(pages: Page[], needle: string, kind?: string): Promise<number> {
  let n = 0;
  for (const p of pages) n += await displaysOf(p, needle, kind);
  return n;
}

/* ───────── 시나리오 ───────── */

test("고객 출발 match: A·B 각 1회, A 두 탭 합계 1회 — A 의 X 가 B 의 같은 쌍만 정리하고 같은 고객의 다른 쌍·다른 계정은 유지", async ({ browser }) => {
  test.setTimeout(240_000);
  const user = uniqueUser("d1a");
  const other = uniqueUser("d1o");
  let d: Devices | null = null;
  let ctxO: BrowserContext | null = null;
  let otherId: string | undefined;
  try {
    d = await openDevices(browser, user);
    ctxO = await browser.newContext();
    const o = await ctxO.newPage();
    await signupViaUi(o, other);
    await loginViaUi(o, other);
    otherId = await userIdOf(o);
    await instrument(o);
    await o.goto("/customers");
    await waitSeeded(o, otherId);

    // 고객이 가장 늦게 생성 → 알림 쪽은 고객. 같은 고객에 매물 2개 = 쌍 2개
    const now = Date.now();
    const { customerId, propertyIds } = await insertOwnCustomerWithProperties({
      userId: d.uid,
      customerAt: new Date(now).toISOString(),
      propertyAts: [new Date(now - 2 * 86_400_000).toISOString(), new Date(now - 3 * 86_400_000).toISOString()],
    });
    const [p1, p2] = propertyIds;

    // 두 쌍 모두 두 기기 각각 1회(합계: A 두 탭 = 1, B = 1)
    const aTabs = [d.a, d.a2];
    for (const p of [p1, p2]) {
      await expect.poll(async () => displaysSum(aTabs, p), { timeout: 40_000, message: `A 두 탭 합계 ${p}` }).toBe(1);
      await expect.poll(async () => displaysOf(d!.b, p), { timeout: 40_000, message: `B ${p}` }).toBe(1);
    }
    expect(await displaysOf(o, p1), "다른 계정에는 표시 0").toBe(0);
    expect(await displaysOf(o, p2), "다른 계정에는 표시 0").toBe(0);
    // 확인 전: 두 기기 모두 두 쌍이 미읽음(실제 localStorage)이고 목록 배지는 2건
    for (const pg of [d.a, d.b]) {
      await expect.poll(async () => (await hasUnseen(pg, d!.uid, p1)) && (await hasUnseen(pg, d!.uid, p2))).toBe(true);
    }
    await expect(d.b.locator(`#list-customer-${customerId}`).getByTestId("customer-card-new")).toHaveText("새 매칭 2건", { timeout: 30_000 });

    // A 의 카드를 가진 탭에서 X — 자동 종료 전에 같은 evaluate 안에서 바로 누른다
    await pressCard(aTabs, p1, "close");

    // 서버 확인 1건(종류 match, 쌍 키) — 같은 고객의 다른 쌍은 확인되지 않는다
    await expect.poll(async () => (await ackRows(d!.uid)).map((r) => `${r.kind}|${r.event_key}`), { timeout: 20_000 }).toEqual([
      `match|pair:${customerId}::${p1}`,
    ]);
    expect(await ackRows(otherId), "다른 계정 확인 0").toEqual([]);

    // 확인 동기화(5초 자동 종료가 아니라 미읽음 데이터로 확인): 두 기기 모두 p1 만 정리되고 p2 는 유지
    for (const pg of [d.a, d.b]) {
      await expect.poll(async () => hasUnseen(pg, d!.uid, p1), { timeout: 30_000, message: "p1 미읽음 정리" }).toBe(false);
      expect(await hasUnseen(pg, d.uid, p2), "다른 쌍 p2 미읽음 유지").toBe(true);
    }
    // B: 화면 배지도 2건 → 1건(다른 쌍만 남음), 같은 쌍 카드 재등장 0
    const listCard = d.b.locator(`#list-customer-${customerId}`);
    await expect(listCard.getByTestId("customer-card-new")).toHaveText("새 매칭 1건", { timeout: 30_000 });
    await expect(card(d.b, p1)).toHaveCount(0);
    // A 의 다른 탭도 같은 쌍을 다시 표시하지 않는다(새로고침 포함)
    await d.a2.reload();
    await d.a2.waitForTimeout(3_000);
    await expect(card(d.a2, p1)).toHaveCount(0);
    expect(await displaysSum(aTabs, p1)).toBe(1);
    expect(await displaysSum(aTabs, p2)).toBe(1);
    expect(await displaysOf(d.b, p1)).toBe(1);
    expect(await displaysOf(d.b, p2)).toBe(1);
    expect(await displaysOf(o, p2), "다른 계정 카드 0").toBe(0);
    await ctxO.close();
  } finally {
    await d?.ctxA.close().catch(() => undefined);
    await d?.ctxB.close().catch(() => undefined);
    await purge(d?.uid, otherId);
  }
});

test("매물 출발 match: 맨 위 5초 자동 종료는 확인이 아니다 — 서버 확인 0·양쪽 미읽음 유지·재접속 재등장 0", async ({ browser }) => {
  test.setTimeout(240_000);
  const user = uniqueUser("d1p");
  let d: Devices | null = null;
  try {
    d = await openDevices(browser, user);
    const now = Date.now();
    // 매물이 가장 늦게 생성 → 알림 쪽은 매물
    const { customerId, propertyIds } = await insertOwnCustomerWithProperties({
      userId: d.uid,
      customerAt: new Date(now - 2 * 86_400_000).toISOString(),
      propertyAts: [new Date(now).toISOString()],
    });
    const [p1] = propertyIds;
    await expect.poll(async () => displaysSum([d!.a, d!.a2], p1), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => displaysOf(d!.b, p1), { timeout: 40_000 }).toBe(1);

    // 자동 종료(5초) — 확인 요청 없음. 세 화면 모두 카드가 사라질 때까지 기다린 뒤 서버를 본다
    for (const pg of [d.a, d.a2, d.b]) await expect(card(pg, p1)).toHaveCount(0, { timeout: 15_000 });
    await d.a.waitForTimeout(1_500);
    expect(await ackRows(d.uid), "timeout 은 확인이 아니다").toEqual([]);
    for (const pg of [d.a, d.b]) {
      expect(await hasUnseen(pg, d.uid, p1), "자동 종료 뒤에도 양쪽 미읽음 유지").toBe(true);
    }

    // 재접속·새로고침·복귀에서 재등장 0
    await d.b.reload();
    await d.a.reload();
    await d.b.waitForTimeout(4_000);
    await expect(card(d.b, p1)).toHaveCount(0);
    expect(await displaysOf(d.b, p1)).toBe(1);
    expect(await displaysSum([d.a, d.a2], p1)).toBe(1);
    expect(await ackRows(d.uid), "재접속 뒤에도 확인 0").toEqual([]);

    // 미읽음은 양쪽 유지(목록 배지) — 시간 경과만으로는 지우지 않는다
    await d.b.goto("/properties");
    await expect(d.b.locator(`#list-property-${propertyIds[0]}`)).toBeVisible({ timeout: 30_000 });
    await expect(d.b.getByText("새 매칭", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
    await d.a.goto("/properties");
    await expect(d.a.getByText("새 매칭", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
    void customerId;
  } finally {
    await d?.ctxA.close().catch(() => undefined);
    await d?.ctxB.close().catch(() => undefined);
    await purge(d?.uid);
  }
});

test("고객 출발 match: 카드 탭은 링크 이동과 함께 확인 — B 의 카드가 정리되고 서버 확인 1건", async ({ browser }) => {
  test.setTimeout(240_000);
  const user = uniqueUser("d1t");
  let d: Devices | null = null;
  try {
    d = await openDevices(browser, user);
    const now = Date.now();
    const { customerId, propertyIds } = await insertOwnCustomerWithProperties({
      userId: d.uid,
      customerAt: new Date(now).toISOString(),
      propertyAts: [new Date(now - 86_400_000).toISOString()],
    });
    const [p1] = propertyIds;
    await expect.poll(async () => displaysSum([d!.a, d!.a2], p1), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => displaysOf(d!.b, p1), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => hasUnseen(d!.b, d!.uid, p1), { timeout: 30_000 }).toBe(true);
    // 자동 종료 전에 같은 evaluate 안에서 링크를 누른다(탭 = 이동 + 확인)
    await pressCard([d.a, d.a2], p1, "link");
    await expect.poll(async () => (await ackRows(d!.uid)).length, { timeout: 20_000 }).toBe(1);
    expect((await ackRows(d.uid))[0]).toEqual({ kind: "match", event_key: `pair:${customerId}::${p1}` });
    // B 는 자동 종료가 아니라 확인 동기화로 미읽음이 정리되어야 한다
    await expect.poll(async () => hasUnseen(d!.b, d!.uid, p1), { timeout: 30_000, message: "B 미읽음 정리" }).toBe(false);
    await expect(card(d.b, p1)).toHaveCount(0);
    // B 에서 해당 고객의 미읽음 배지도 정리
    await d.b.goto("/customers");
    await expect(d.b.locator(`#list-customer-${customerId}`)).toBeVisible({ timeout: 30_000 });
    await expect(d.b.locator(`#list-customer-${customerId}`).getByTestId("customer-card-new")).toHaveCount(0, { timeout: 30_000 });
  } finally {
    await d?.ctxA.close().catch(() => undefined);
    await d?.ctxB.close().catch(() => undefined);
    await purge(d?.uid);
  }
});

test("오프라인: B 가 끊긴 동안 A 가 확인 → 복귀 후 B 정리·재등장 0 / B 가 끊긴 채 확인 → 복귀 후 전송되어 A 정리", async ({ browser }) => {
  test.setTimeout(300_000);
  const user = uniqueUser("d1f");
  let d: Devices | null = null;
  try {
    d = await openDevices(browser, user);
    const now = Date.now();
    const aTabs = [d.a, d.a2];
    const { propertyIds, customerId, moveIn } = await insertOwnCustomerWithProperties({
      userId: d.uid,
      customerAt: new Date(now).toISOString(),
      propertyAts: [new Date(now - 86_400_000).toISOString()],
    });
    const [p1] = propertyIds;
    await expect.poll(async () => displaysSum(aTabs, p1), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => displaysOf(d!.b, p1), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => hasUnseen(d!.b, d!.uid, p1), { timeout: 30_000 }).toBe(true);

    // ① B 오프라인 중 A 가 p1 확인 — 자동 종료 전에 바로 누른다
    await d.ctxB.setOffline(true);
    await pressCard(aTabs, p1, "close");
    await expect.poll(async () => (await ackRows(d!.uid)).map((r) => r.event_key), { timeout: 20_000 }).toEqual([`pair:${customerId}::${p1}`]);
    await d.a.waitForTimeout(2_000);
    expect(await hasUnseen(d.b, d.uid, p1), "오프라인 B 는 아직 확인을 받지 못했다(카드 자동 종료와 무관하게 미읽음 유지)").toBe(true);
    await d.ctxB.setOffline(false);
    await d.b.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(async () => hasUnseen(d!.b, d!.uid, p1), { timeout: 40_000, message: "복귀 뒤 B 미읽음 정리" }).toBe(false);
    await expect(card(d.b, p1)).toHaveCount(0);
    expect(await displaysOf(d.b, p1), "복귀 뒤 재표시 0").toBe(1);

    // ② 새 사건 p2(이전 카드가 이미 사라졌을 수 있으므로 새로 만든다) — B 가 오프라인에서 직접 닫기 → 복귀 시 재전송되어 서버·A 에 반영
    const p2 = await insertExtraProperty({ userId: d.uid, at: new Date().toISOString(), moveIn });
    await expect.poll(async () => displaysSum(aTabs, p2), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => displaysOf(d!.b, p2), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => hasUnseen(d!.a, d!.uid, p2), { timeout: 30_000 }).toBe(true);
    await d.ctxB.setOffline(true);
    await pressCard([d.b], p2, "close");
    expect((await ackRows(d.uid)).length, "오프라인 중에는 서버에 아직 없다").toBe(1);
    expect(await hasUnseen(d.b, d.uid, p2), "B 는 자기 기기부터 정리").toBe(false);
    await d.ctxB.setOffline(false);
    await d.b.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(async () => (await ackRows(d!.uid)).length, { timeout: 40_000 }).toBe(2);
    await expect.poll(async () => hasUnseen(d!.a, d!.uid, p2), { timeout: 40_000, message: "A 미읽음 정리" }).toBe(false);
    expect(await displaysSum(aTabs, p2), "A 재표시 0").toBe(1);
  } finally {
    await d?.ctxA.close().catch(() => undefined);
    await d?.ctxB.close().catch(() => undefined);
    await purge(d?.uid);
  }
});

/**
 * 실제 데이터로는 newMatch 를 만들 수 없다 — matchPools.splitCustomersForMatching / splitPropertiesForMatching 의 sitePool 은
 * 현재 항상 빈 배열이다. 타인의 비공유 매물은 접근 자체가 안 되고, 팀 공유가 켜진 매물과 내 고객의 쌍은 match(own) 이다.
 * 그래서 이 시나리오는 "소유자 공유 매물 × 멤버 비공유 고객 = match" 로 검증하고, 같은 쌍을 newMatch 로 확인 요청하면
 * 서버가 rejected 로 거절하고 050 에 행이 생기지 않음을 실제 인증 API 로 확인한다(모의 교차 종류는 아래 별도 테스트).
 */
test("팀원 공유 매물 × 멤버 고객 match: 멤버 기기 A·B 각 1회, A 의 X 가 B 의 같은 쌍을 정리 — 같은 쌍 newMatch 확인은 rejected·050 0건, 소유자 영향 0", async ({ browser }) => {
  test.setTimeout(300_000);
  const pair = await createTeamPair(browser);
  let ctxB: BrowserContext | null = null;
  let ownerId: string | undefined, memberId: string | undefined;
  try {
    ownerId = await userIdOf(pair.ownerPage);
    memberId = await userIdOf(pair.memberPage);
    ctxB = await browser.newContext();
    const b = await ctxB.newPage();
    await loginViaUi(b, pair.member);
    const a = pair.memberPage;
    const a2 = await pair.memberCtx.newPage();
    for (const p of [a, a2, b, pair.ownerPage]) await p.setViewportSize({ width: 390, height: 820 });
    for (const p of [a2, b, pair.ownerPage]) await instrument(p);
    await instrument(a);
    await Promise.all([a.goto("/customers"), a2.goto("/customers"), b.goto("/customers"), pair.ownerPage.goto("/properties")]);
    await Promise.all([waitSeeded(a, memberId), waitSeeded(b, memberId)]);

    const { customerId, propertyId } = await insertTeamSharedPairFuture({
      memberUserId: memberId,
      ownerUserId: ownerId,
      workspaceId: pair.ws.workspaceId,
    });
    // 공유 배너(매물 기준)와 섞이지 않도록 고객 ID + kind=match 로만 센다
    await expect.poll(async () => displaysSum([a, a2], customerId, "match"), { timeout: 40_000 }).toBe(1);
    await expect.poll(async () => displaysOf(b, customerId, "match"), { timeout: 40_000 }).toBe(1);
    expect(await displaysSum([a, a2, b], customerId, "newMatch"), "실제 데이터로 newMatch 는 만들어지지 않는다").toBe(0);
    await expect.poll(async () => hasUnseen(b, memberId!, customerId), { timeout: 30_000 }).toBe(true);

    // 자동 종료 전에 같은 evaluate 안에서 바로 누른다
    await pressCard([a, a2], customerId, "close");
    await expect.poll(async () => (await ackRows(memberId!)).map((r) => `${r.kind}|${r.event_key}`), { timeout: 20_000 }).toEqual([
      `match|pair:${customerId}::${propertyId}`,
    ]);
    // B 는 자동 종료가 아니라 확인 동기화로 미읽음이 정리된다
    await expect.poll(async () => hasUnseen(b, memberId!, customerId), { timeout: 30_000, message: "B 미읽음 정리" }).toBe(false);
    await expect(card(b, customerId)).toHaveCount(0);

    // 확인·정리가 끝난 뒤(카드 입장·자동 종료와 겹치지 않는 시점)에 같은 쌍을 newMatch 로 확인 요청 — 실제 현재 풀에 newMatch 가 없으므로 거절
    const auth = await getAppAuth(a);
    if (!auth?.access_token) throw new Error("no app auth");
    const res = await a.request.post("/api/alerts/acknowledgements", {
      headers: { Authorization: `Bearer ${auth.access_token}` },
      data: { acks: [{ kind: "newMatch", customerId, propertyId }] },
    });
    expect(res.status()).toBe(200);
    const json = (await res.json()) as { ok?: boolean; results?: Array<{ key: string; result: string; seq: number | null }> };
    expect(json.ok).toBe(true);
    expect(json.results?.map((r) => r.result), "같은 쌍 newMatch 확인은 거절").toEqual(["rejected"]);
    expect(json.results?.[0].seq).toBeNull();
    expect(
      (await ackRows(memberId)).map((r) => `${r.kind}|${r.event_key}`),
      "050 에는 match 1건만, newMatch 0건"
    ).toEqual([`match|pair:${customerId}::${propertyId}`]);

    // 소유자는 멤버의 비공유 고객을 볼 수 없고 알림·확인 모두 0
    expect(await ackRows(ownerId), "소유자 계정 확인 0").toEqual([]);
    expect(await displaysOf(pair.ownerPage, customerId), "소유자에게 멤버 고객 표시 0").toBe(0);
    expect(await hasUnseen(pair.ownerPage, ownerId, customerId), "소유자 미읽음 0").toBe(false);
  } finally {
    await ctxB?.close().catch(() => undefined);
    await pair.ownerCtx.close().catch(() => undefined);
    await pair.memberCtx.close().catch(() => undefined);
    await purge(ownerId, memberId);
  }
});

/* ───────── 종류 교차 기기 이력(모의 구분: 실제 모듈을 IndexedDB 에 주입) ───────── */

const HISTORY_HARNESS = `
import { createDeviceBannerHistory } from "./src/lib/deviceBannerHistory";
import { internalDeviceEventKey } from "./src/lib/matchBannerHistory";
window.__hist = { history: createDeviceBannerHistory(), key: internalDeviceEventKey };
`;

let historyBundle = "";
async function buildHistoryHarness(): Promise<string> {
  if (historyBundle) return historyBundle;
  const out = await build({
    stdin: { contents: HISTORY_HARNESS, resolveDir: process.cwd(), sourcefile: "d1-history-harness.js", loader: "js" },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2020",
    tsconfig: "tsconfig.json",
    define: { "process.env.NODE_ENV": '"test"' },
    logLevel: "silent",
  });
  historyBundle = out.outputFiles[0].text;
  return historyBundle;
}

test("[모의] 같은 프로필 두 탭이 match / newMatch 로 같은 쌍을 받아도 기기 이력은 1건, 다른 기기는 별도 1건", async ({ browser }) => {
  test.setTimeout(120_000);
  const uid = randomUUID();
  const pairKey = `pair:${randomUUID()}::${randomUUID()}`;
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  try {
    const script = await buildHistoryHarness();
    const mk = async (ctx: BrowserContext) => {
      const p = await ctx.newPage();
      await p.goto("/login"); // 같은 출처의 IndexedDB 를 쓰는 아무 페이지
      await p.addScriptTag({ content: script });
      return p;
    };
    const t1 = await mk(ctxA);
    const t2 = await mk(ctxA);
    const b = await mk(ctxB);
    const run = (p: Page, op: "reserve" | "confirm") =>
      p.evaluate(
        async ([o, u, k]) => {
          const h = (window as unknown as { __hist: { history: Record<string, (u: string, k: string) => Promise<string>>; key: (k: string) => string | null } }).__hist;
          const key = h.key(k);
          if (!key) return "nokey";
          return h.history[o as string](u as string, key);
        },
        [op, uid, pairKey] as const
      );

    // 탭1 은 match, 탭2 는 newMatch 사건 — 키가 같아 동시에 예약해도 한쪽만 reserved
    const [r1, r2] = await Promise.all([run(t1, "reserve"), run(t2, "reserve")]);
    expect([r1, r2].filter((r) => r === "reserved")).toHaveLength(1);
    expect([r1, r2].filter((r) => r === "busy" || r === "shown")).toHaveLength(1);
    const winner = r1 === "reserved" ? t1 : t2;
    const loser = winner === t1 ? t2 : t1;
    expect(await run(winner, "confirm")).toBe("confirmed");
    expect(await run(loser, "reserve"), "확정 뒤에는 어떤 종류든 이 기기에서 표시 완료").toBe("shown");
    expect(await run(loser, "confirm")).not.toBe("confirmed");
    const shown = await winner.evaluate(
      async (u) => (window as unknown as { __hist: { history: { listShown(u: string): Promise<string[]> } } }).__hist.history.listShown(u),
      uid
    );
    expect(shown, "기기 이력 한 건").toEqual([pairKey]);

    // 다른 기기(독립 저장소)는 별도 1건
    expect(await run(b, "reserve")).toBe("reserved");
    expect(await run(b, "confirm")).toBe("confirmed");
  } finally {
    await ctxA.close().catch(() => undefined);
    await ctxB.close().catch(() => undefined);
  }
});
