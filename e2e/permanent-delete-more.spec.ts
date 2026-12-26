import { expect, test, type Page } from "@playwright/test";
import {
  adminLogin,
  getAppAuth,
  insertCustomer,
  insertSchedule,
  futureYmd,
  insertSharedProperty,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

async function exists(table: string, userId: string, id: string) {
  const { data, error } = await serviceSupabase()
    .from(table)
    .select("id")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`조회 실패: ${error.message}`);
  return Boolean(data);
}

async function logsFor(userId: string) {
  const { data, error } = await serviceSupabase()
    .from("permanent_entity_delete_logs")
    .select("entity_table, entity_id")
    .eq("owner_user_id", userId);
  if (error) throw new Error(`로그 조회 실패: ${error.message}`);
  return data ?? [];
}

async function signupLogin(page: Page, prefix: string) {
  const user = uniqueUser(prefix);
  await signupViaUi(page, user);
  await loginViaUi(page, user);
  const auth = await getAppAuth(page);
  if (!auth?.user?.id) throw new Error("no user id");
  return { user, userId: auth.user.id };
}

/** 카드 중앙에서 오른쪽으로 끌어 오른쪽 액션(좌→우)을 실행 */
async function swipeRight(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`card not found: ${selector}`);
  const y = box.y + Math.min(box.height / 2, 40);
  const x = box.x + 40;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 4 });
  await page.mouse.move(x + 110, y, { steps: 6 });
  await page.mouse.up();
}

test("매물 상세 영구 삭제: 경고 → 취소 유지 → 확인 삭제 + 로그", async ({ page }) => {
  let userId: string | undefined;
  try {
    const s = await signupLogin(page, "pdelp");
    userId = s.userId;
    const prop = await insertSharedProperty({
      ownerUserId: userId,
      workspaceId: null,
      marker: "pdel-prop",
      shared: false,
    });
    await prepareAppPage(page);
    await page.goto(`/properties/${prop.id}`);
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeVisible();
    await page.getByRole("button", { name: "취소" }).click();
    expect(await exists("listed_properties", userId, prop.id)).toBe(true);

    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await page.getByRole("button", { name: "영구 삭제" }).click();
    await expect(page).toHaveURL(/\/properties$/, { timeout: 30_000 });
    expect(await exists("listed_properties", userId, prop.id)).toBe(false);
    expect(await logsFor(userId)).toEqual([
      { entity_table: "listed_properties", entity_id: prop.id },
    ]);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("일정 상세: 비공유는 영구 삭제, 공유 중은 차단", async ({ page }) => {
  let userId: string | undefined;
  try {
    const s = await signupLogin(page, "pdels2");
    userId = s.userId;
    // 가까운 날짜면 `다가오는 일정` 알림창이 상세의 버튼을 가린다
    const own = await insertSchedule({ ownerUserId: userId, guestName: "삭제대상", visitDate: futureYmd(10) });
    const shared = await insertSchedule({ ownerUserId: userId, guestName: "공유대상", visitDate: futureYmd(11) });
    await serviceSupabase()
      .from("schedules")
      .update({ workspace_shared: true })
      .eq("user_id", userId)
      .eq("id", shared.id);

    await prepareAppPage(page);
    // 공유 중 일정: 모달 없이 안내 후 유지
    await page.goto(`/schedules/${shared.id}`);
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeHidden();
    expect(await exists("schedules", userId, shared.id)).toBe(true);

    await page.goto(`/schedules/${own.id}`);
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeVisible();
    await page.getByRole("button", { name: "영구 삭제" }).click();
    await expect.poll(() => exists("schedules", userId!, own.id), { timeout: 30_000 }).toBe(false);
    expect(await exists("schedules", userId, shared.id)).toBe(true);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("고객 목록 스와이프 삭제 + 다른 기기 목록 즉시 반영(Realtime)", async ({ browser }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  let userId: string | undefined;
  try {
    const s = await signupLogin(a, "pdelsw");
    userId = s.userId;
    await loginViaUi(b, s.user);
    const keep = await insertCustomer({ ownerUserId: userId, name: `유지${s.user.username}` });
    const gone = await insertCustomer({ ownerUserId: userId, name: `삭제${s.user.username}` });

    for (const p of [a, b]) {
      await prepareAppPage(p);
      await p.goto("/customers");
      await expect(p.locator(`#list-customer-${gone.id}`)).toBeVisible({ timeout: 30_000 });
    }

    // 스와이프 → 경고 → 취소: 그대로
    await swipeRight(a, `#list-customer-${gone.id}`);
    await expect(a.getByText("삭제하면 복구할 수 없습니다.")).toBeVisible();
    await a.getByRole("button", { name: "취소" }).click();
    expect(await exists("customers", userId, gone.id)).toBe(true);

    // 스와이프 → 확인
    await swipeRight(a, `#list-customer-${gone.id}`);
    await a.getByRole("button", { name: "영구 삭제" }).click();
    await expect(a.locator(`#list-customer-${gone.id}`)).toHaveCount(0, { timeout: 30_000 });
    expect(await exists("customers", userId, gone.id)).toBe(false);
    expect(await exists("customers", userId, keep.id)).toBe(true);

    // 다른 기기(B): 새로고침 없이 사라져야 한다 — 실패하면 Realtime DELETE 미반영
    await expect(b.locator(`#list-customer-${gone.id}`)).toHaveCount(0, { timeout: 20_000 });
    await expect(b.locator(`#list-customer-${keep.id}`)).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
    await ctxA.close();
    await ctxB.close();
  }
});

test("관리자: 영구삭제 로그는 최소 메타만 보이고 복원 불가", async ({ page, request }) => {
  let userId: string | undefined;
  try {
    const s = await signupLogin(page, "pdeladm");
    userId = s.userId;
    const c = await insertCustomer({
      ownerUserId: userId,
      name: `관리자확인${s.user.username}`,
      phone: "01055556666",
    });
    await prepareAppPage(page);
    await page.goto(`/customers/${c.id}`);
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await page.getByRole("button", { name: "영구 삭제" }).click();
    await expect(page).toHaveURL(/\/customers$/, { timeout: 30_000 });

    const token = await adminLogin(request);
    const headers = { Authorization: `Bearer ${token}` };
    const res = await request.get(
      `/api/admin/deleted?type=customers&userId=${userId}`,
      { headers }
    );
    const body = (await res.json()) as {
      ok: boolean;
      rows: Array<Record<string, unknown>>;
    };
    expect(body.ok).toBe(true);
    const row = body.rows.find((r) => r.id === c.id);
    expect(row?.kind).toBe("permanent");
    expect(row?.restorable).toBe(false);
    const text = JSON.stringify(row);
    expect(text).not.toContain("01055556666");
    expect(text).not.toContain("관리자확인");
    expect(row?.payload).toBeUndefined();

    // 복원 시도는 모두 거부된다
    const r1 = await request.post("/api/admin/deleted", {
      headers,
      data: { type: "customers", id: c.id, fromUserId: userId, kind: "permanent" },
    });
    expect(r1.status()).toBe(400);
    const r2 = await request.post("/api/admin/deleted", {
      headers,
      data: { type: "customers", id: c.id, fromUserId: userId },
    });
    expect([404, 403]).toContain(r2.status());
    expect(await exists("customers", userId, c.id)).toBe(false);
  } finally {
    await purgeE2eUser(userId);
  }
});

for (const width of [320, 430]) {
  test(`경고 모달 ${width}px: 기본 초점=취소, ESC=취소, 화면 안에 표시`, async ({ page }) => {
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 720 });
      const s = await signupLogin(page, `pdela${width}`);
      userId = s.userId;
      const c = await insertCustomer({ ownerUserId: userId, name: `접근성${s.user.username}` });
      await prepareAppPage(page);
      await page.goto(`/customers/${c.id}`);
      await page.getByRole("button", { name: "삭제", exact: true }).click();

      const cancel = page.getByRole("button", { name: "취소" });
      const confirm = page.getByRole("button", { name: "영구 삭제" });
      await expect(cancel).toBeFocused();
      for (const btn of [cancel, confirm]) {
        const box = await btn.boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= width).toBeTruthy();
        expect(box && box.height >= 36).toBeTruthy();
      }

      // 키보드로 취소(Enter) — 삭제되지 않는다
      await page.keyboard.press("Enter");
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeHidden();
      expect(await exists("customers", userId, c.id)).toBe(true);

      // ESC 도 취소
      await page.getByRole("button", { name: "삭제", exact: true }).click();
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeHidden();
      expect(await exists("customers", userId, c.id)).toBe(true);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
