import { expect, test } from "@playwright/test";
import { fillAgendaDateTime } from "./formHelpers";
import {
  futureYmd,
  getAppAuth,
  insertCustomer,
  insertSchedule,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test("방문 일정 상세: 네비게이션 시작 안내 모달", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("nav");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;
    if (!userId) throw new Error("missing user id");

    const schedule = await insertSchedule({
      ownerUserId: userId,
      guestName: "E2E네비게스트",
    });

    await prepareAppPage(page);
    await page.goto(`/schedules/${schedule.id}`);
    await expect(
      page.getByRole("button", { name: "네비게이션 시작" })
    ).toBeVisible({ timeout: 30_000 });

    await expect(page.locator("[data-loaded-badge]")).toHaveText(["저장 사본"]);
    await page.getByRole("button", { name: "네비게이션 시작" }).click();
    await expect(page.getByText("1번 매물입니다.")).toBeVisible();
    await expect(page.getByText("원터치 네비게이션으로 이동하세요")).toBeVisible();
    await page.getByText("닫기", { exact: true }).click();
    await expect(page.getByText("1번 매물입니다.")).toBeHidden();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("방문 매물 직접 입력: 주소만으로도 네비 버튼이 켜지고 호실은 주소 칸과 분리 저장된다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("navaddr");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: /1\. 고객 방문일정/ }).click();
    await page.getByLabel("고객명", { exact: true }).fill("주소만 고객");
    await fillAgendaDateTime(page, futureYmd(9), "10:00");
    await page.getByRole("button", { name: "＋ 직접 입력" }).click();
    await page.getByLabel("매물 주소 (필수)").fill("서울 강동구 천호동 45-12");
    await page.getByLabel("건물명").fill("그린하우스");
    await page.getByLabel("호실").fill("201호");
    await page.getByRole("button", { name: "방문 매물 추가" }).click();
    await page.getByRole("button", { name: "일정 저장" }).click();
    await expect(page).toHaveURL(/\/schedules$/);
    await page.locator("[id^=list-navi-]").filter({ hasText: "주소만 고객" }).click();
    const navi = page.getByRole("button", { name: /^네비/ }).first();
    await expect(navi).toBeEnabled();
    // 네비 대상 이름에는 주소·건물·호실이 따로 이어 붙고, 저장된 주소 자체에는 호실이 섞이지 않는다.
    await expect(navi).toContainText("서울 강동구 천호동 45-12 그린하우스 201호");
    await page.getByRole("button", { name: "수정", exact: true }).click();
    await page.getByRole("button", { name: "1번 방문 매물 수정" }).click();
    await expect(page.getByLabel("매물 주소 (필수)")).toHaveValue("서울 강동구 천호동 45-12");
    await expect(page.getByLabel("호실")).toHaveValue("201호");
  } finally {
    await purgeE2eUser(userId);
  }
});

const customerCard = (page: import("@playwright/test").Page) =>
  page.getByText("현장 고객").locator("xpath=../..");

test("현장 고객 전화: 직접 입력 번호와 연결 고객 번호 변경이 tel에 그대로 반영된다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("navtel");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("missing user id");

    const direct = await insertSchedule({
      ownerUserId: userId,
      visitDate: futureYmd(8),
      payloadPatch: { guestName: "아주긴이름을가진현장직접고객님", contactPhone: "010-1234-7666" },
    });
    const phoneOnly = await insertSchedule({
      ownerUserId: userId,
      visitDate: futureYmd(8),
      payloadPatch: { contactPhone: "010-5555-7666" },
    });
    const nameOnly = await insertSchedule({
      ownerUserId: userId,
      visitDate: futureYmd(8),
      payloadPatch: { guestName: "이름만고객" },
    });
    const customer = await insertCustomer({ ownerUserId: userId, name: "연결고객", phone: "010-1111-7111" });
    const linked = await insertSchedule({ ownerUserId: userId, visitDate: futureYmd(8), customerId: customer.id });

    await prepareAppPage(page);
    await page.goto(`/navi/${direct.id}`);
    await expect(page.getByText("현장 고객")).toBeVisible({ timeout: 30_000 });
    await expect(customerCard(page).locator('a[href="tel:01012347666"], a[href="tel:010-1234-7666"]')).toHaveCount(1);
    await expect(page.locator("main").getByText("고객없음")).toHaveCount(0);

    await page.goto(`/navi/${phoneOnly.id}`);
    await expect(page.getByText("현장 고객")).toBeVisible({ timeout: 30_000 });
    await expect(customerCard(page).locator('a[href^="tel:"]')).toHaveCount(1);

    await page.goto(`/navi/${nameOnly.id}`);
    await expect(page.getByText("현장 고객")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("main").getByText("전화번호 미입력")).toBeVisible();

    await page.goto(`/navi/${linked.id}`);
    await expect(customerCard(page).locator('a[href*="7111"]')).toHaveCount(1, { timeout: 30_000 });
    // 고객 전화를 바꾸면 일정에 복사하지 않고 재진입 시 새 번호가 보인다.
    const admin = serviceSupabase();
    const { data } = await admin.from("customers").select("payload").eq("id", customer.id).single();
    const { error } = await admin
      .from("customers")
      .update({ payload: { ...(data?.payload as object), phone: "010-1111-7333" } })
      .eq("id", customer.id);
    if (error) throw new Error(error.message);
    await page.reload();
    await expect(customerCard(page).locator('a[href*="7333"]')).toHaveCount(1, { timeout: 30_000 });
    await expect(customerCard(page).locator('a[href*="7111"]')).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("현장 네비: 지도 요청 q에 지번은 남고 건물명·동·호는 없다(외부 전송 없음)", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("navq");
  let userId: string | undefined;
  const queries: string[] = [];
  const externalAllowed: string[] = [];

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("missing user id");

    const schedule = await insertSchedule({
      ownerUserId: userId,
      visitDate: futureYmd(8),
      guestName: "지도인자고객",
      propertyPatch: {
        visitScheduleOnly: true,
        address: "서울 강동구 천호동 301-7 검수빌 지하 301호",
        buildingName: "검수빌",
        roomNo: "지하 301호",
      },
    });

    await prepareAppPage(page);
    // 폴백 window.open은 열지 않고, 로컬 외 http(s) 요청은 모두 중단한다.
    await page.addInitScript(() => {
      window.open = () => null;
    });
    await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
    page.on("requestfinished", (req) => {
      if (/^https?:\/\/(?!localhost|127\.0\.0\.1)/.test(req.url())) externalAllowed.push(req.url());
    });
    // 지오코딩 요청은 가로채서 응답하고 외부로 보내지 않는다.
    await page.route("**/api/geocode**", async (route) => {
      queries.push(new URL(route.request().url()).searchParams.get("q") ?? "");
      await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    });
    await page.goto(`/navi/${schedule.id}`);
    // 방문 전용 현장 main의 주소 p 한 줄만 정확한 전체 문자열로 검사한다.
    await expect(
      page.locator("main p.font-semibold").filter({ hasText: /^\s*서울\s+강동구\s+천호동\s+301-7\s+검수빌\s+지하\s+301호\s*$/ }),
    ).toHaveCount(1, { timeout: 30_000 });
    await page.getByRole("button", { name: /현재 매물 네비 열기/ }).click();
    // 네이버 지도를 먼저 골라야 '연결하기'가 활성화된다.
    await page.getByRole("button", { name: "네이버 지도" }).click();
    await page.getByRole("button", { name: "연결하기" }).click();
    await expect.poll(() => queries.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(queries[0]).toContain("301-7");
    expect(queries[0]).not.toMatch(/검수빌|지하|301호/);
    // geocode 실패 폴백이 외부 지도 URL을 열려 해도 아래 차단으로 실제 전송되지 않는다.
    // 외부로 나간 요청이 하나도 허용되지 않았음을 확인한다.
    expect(externalAllowed).toEqual([]);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("방문 매물 직접 입력: 거래+호실 저장 후 재열기에 그대로 복원된다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("navdeal");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: /1\. 고객 방문일정/ }).click();
    await page.getByLabel("고객명", { exact: true }).fill("거래호실고객");
    await fillAgendaDateTime(page, futureYmd(9), "10:00");
    await page.getByRole("button", { name: "＋ 직접 입력" }).click();
    await page.getByLabel("매물 주소 (필수)").fill("서울 강동구 천호동 301-7");
    await page.getByLabel("건물명").fill("검수빌");
    await page.getByLabel("호실").fill("검수빌 301호");
    await page.getByRole("group", { name: "거래 종류" }).last().getByRole("button", { name: "전세" }).click();
    await page.getByLabel("보증금 (만원)").fill("18300");
    await page.getByRole("button", { name: "방문 매물 추가" }).click();
    await page.getByRole("button", { name: "일정 저장" }).click();
    await expect(page).toHaveURL(/\/schedules$/);
    await page.locator("[id^=list-navi-]").filter({ hasText: "거래호실고객" }).click();
    await expect(page.getByText("검수빌 검수빌")).toHaveCount(0);
    await page.getByRole("button", { name: "수정", exact: true }).click();
    await page.getByRole("button", { name: "1번 방문 매물 수정" }).click();
    await expect(page.getByRole("group", { name: "거래 종류" }).last().getByRole("button", { name: "전세" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("보증금 (만원)")).toHaveValue("18300");
    await expect(page.getByLabel("호실")).toHaveValue(/301/);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("현장 리드: 고객 전화번호 없으면 전화번호 미입력", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("navp");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;
    if (!userId) throw new Error("missing user id");

    const customer = await insertCustomer({
      ownerUserId: userId,
      name: "전화없는고객",
      phone: "",
    });
    const schedule = await insertSchedule({
      ownerUserId: userId,
      customerId: customer.id,
    });

    await prepareAppPage(page);
    await page.goto(`/navi/${schedule.id}`);
    await expect(page.getByText("현장 고객")).toBeVisible({ timeout: 30_000 });
    const main = page.locator("main");
    await expect(main.getByText("전화없는고객", { exact: true })).toBeVisible();
    await expect(main.getByText("전화번호 미입력")).toBeVisible();
    await expect(main.getByText("고객", { exact: true })).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
  }
});
