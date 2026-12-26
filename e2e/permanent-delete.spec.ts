import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSchedule,
  futureYmd,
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

async function rowExists(table: string, userId: string, id: string) {
  const { data, error } = await serviceSupabase()
    .from(table)
    .select("id")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`조회 실패: ${error.message}`);
  return Boolean(data);
}

test("고객 상세 영구 삭제: 경고 → 취소는 유지, 확인은 원본 삭제 + 최소 로그", async ({
  page,
}) => {
  const user = uniqueUser("pdel");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;

    const { id } = await insertCustomer({
      ownerUserId: userId,
      name: `삭제${user.username}`,
    });
    // 가까운 날짜면 `다가오는 일정` 알림창이 상세의 버튼을 가린다
    const sch = await insertSchedule({ ownerUserId: userId, customerId: id, visitDate: futureYmd(10) });

    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);
    await page.getByRole("button", { name: "삭제", exact: true }).click();

    const dialog = page.getByText("삭제하면 복구할 수 없습니다.");
    await expect(dialog).toBeVisible();
    await expect(page.getByText(/연결된 방문 일정 1건도 함께 영구 삭제/)).toBeVisible();

    // 취소: 아무것도 삭제되지 않는다
    await page.getByRole("button", { name: "취소" }).click();
    await expect(dialog).toBeHidden();
    expect(await rowExists("customers", userId, id)).toBe(true);

    // 확인: 원본·연결 일정이 물리 삭제된다
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await page.getByRole("button", { name: "영구 삭제" }).click();
    await expect(page).toHaveURL(/\/customers$/, { timeout: 30_000 });
    expect(await rowExists("customers", userId, id)).toBe(false);
    expect(await rowExists("schedules", userId, sch.id)).toBe(false);

    // 최소 메타 로그만 남는다(고객 + 연결 일정)
    const { data: logs } = await serviceSupabase()
      .from("permanent_entity_delete_logs")
      .select("*")
      .eq("owner_user_id", userId);
    expect(logs?.length).toBe(2);
    for (const l of logs ?? []) {
      expect(Object.keys(l).sort()).toEqual(
        [
          "cascade_from_customer_id",
          "deleted_at",
          "deleted_by",
          "entity_id",
          "entity_table",
          "id",
          "owner_user_id",
        ].sort()
      );
    }
  } finally {
    await purgeE2eUser(userId);
  }
});

test("공유 중인 고객은 삭제가 차단된다", async ({ page }) => {
  const user = uniqueUser("pdels");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;
    const { id } = await insertCustomer({
      ownerUserId: userId,
      name: `공유${user.username}`,
      shared: true,
    });
    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeHidden();
    expect(await rowExists("customers", userId, id)).toBe(true);
  } finally {
    await purgeE2eUser(userId);
  }
});
