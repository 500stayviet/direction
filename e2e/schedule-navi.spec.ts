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
