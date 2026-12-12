import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSharedProperty,
  listCardAddress,
  serviceSupabase,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test("2자가 공유 매물 수정·목록 숨김", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const auth = await getAppAuth(pair.ownerPage);
  if (!auth?.user?.id) throw new Error("owner auth missing");

  const marker = `E2E2자-${Date.now()}`;
  const prop = await insertSharedProperty({
    ownerUserId: auth.user.id,
    workspaceId: pair.ws.workspaceId,
    marker,
    shared: true,
    notes: marker,
  });

  await pair.memberPage.goto("/properties");
  await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toBeVisible({
    timeout: 25_000,
  });

  await pair.memberPage.getByText(listCardAddress(prop.address)).click();
  await expect(pair.memberPage.getByText("매물 정보")).toBeVisible({
    timeout: 15_000,
  });
  pair.memberPage.once("dialog", (d) => d.accept());
  await pair.memberPage.getByRole("button", { name: "수정" }).click();
  await expect(pair.memberPage.getByText("매물 정보 수정")).toBeVisible();
  const note = `2자수정-${Date.now()}`;
  await pair.memberPage.getByLabel("추가내용").fill(note);
  await pair.memberPage.getByRole("button", { name: "변경사항 저장" }).click();
  await expect(
    pair.memberPage.getByText("변경사항이 저장되었습니다")
  ).toBeVisible({ timeout: 20_000 });
  await expect(pair.memberPage.getByText(note)).toBeVisible({
    timeout: 20_000,
  });

  await pair.ownerPage.goto(`/properties/${prop.id}`);
  await pair.ownerPage.reload();
  await expect(pair.ownerPage.getByText(note)).toBeVisible({
    timeout: 25_000,
  });

  await pair.memberPage.goto(`/properties/${prop.id}`);
  pair.memberPage.on("dialog", (d) => void d.accept());
  await pair.memberPage.getByRole("button", { name: "삭제" }).click();
  await expect(pair.memberPage).toHaveURL(/\/properties\/?$/, {
    timeout: 20_000,
  });
  await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toHaveCount(0);

  await pair.ownerPage.goto("/properties");
  await expect(pair.ownerPage.getByText(listCardAddress(prop.address))).toBeVisible({
    timeout: 20_000,
  });

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});

test("2자 공유 고객: 수정 불가·삭제는 내 목록만·재공유 시 다시 표시", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const auth = await getAppAuth(pair.ownerPage);
  if (!auth?.user?.id) throw new Error("owner auth missing");

  const name = `E2E공유고객-${Date.now()}`;
  const cust = await insertCustomer({
    ownerUserId: auth.user.id,
    workspaceId: pair.ws.workspaceId,
    name,
    shared: true,
  });

  // 수신자: 목록에 보이고 상세에 수정 버튼이 없다
  await pair.memberPage.goto(`/customers/${cust.id}`);
  await expect(pair.memberPage.getByTestId("customer-detail-name")).toBeVisible({
    timeout: 25_000,
  });
  await expect(pair.memberPage.getByRole("button", { name: "수정" })).toHaveCount(0);
  await expect(pair.memberPage.getByRole("button", { name: "삭제" })).toBeVisible();

  // 복구 경로로도 편집에 들어갈 수 없다
  await pair.memberPage.goto(`/customers/${cust.id}?restore=1`);
  await expect(pair.memberPage.getByTestId("customer-detail-name")).toBeVisible({
    timeout: 25_000,
  });
  await expect(pair.memberPage.getByText("고객 정보 수정")).toHaveCount(0);

  // 삭제 = 내 목록에서만 숨김
  pair.memberPage.on("dialog", (d) => void d.accept());
  await pair.memberPage.getByRole("button", { name: "삭제" }).click();
  await expect(pair.memberPage).toHaveURL(/\/customers\/?$/, { timeout: 20_000 });
  await expect(pair.memberPage.locator(`#list-customer-${cust.id}`)).toHaveCount(0);

  await pair.ownerPage.goto("/customers");
  await expect(pair.ownerPage.locator(`#list-customer-${cust.id}`)).toBeVisible({ timeout: 20_000 });

  // 소유자가 공유 OFF → ON (서버가 세대를 올린다)
  const admin = serviceSupabase();
  for (const next of [false, true]) {
    const { error } = await admin
      .from("customers")
      .update({ workspace_shared: next })
      .eq("id", cust.id);
    if (error) throw new Error(`toggle share: ${error.message}`);
  }

  await pair.memberPage.goto("/customers");
  await expect(pair.memberPage.locator(`#list-customer-${cust.id}`)).toBeVisible({ timeout: 25_000 });

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
