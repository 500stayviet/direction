import { expect, test } from "@playwright/test";
import {
  customerListCard,
  getAppAuth,
  insertSiteMatchPair,
  requireE2eBackendEnv,
  serviceSupabase,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

// 팀원이 공유하지 않은 건도 요약으로 매칭한다. 정확한 주소·번호·채팅은 나오지 않는다(publicNetworkMatch)
test("팀원 매물 — 비공유여도 가린 채 매칭하고 팀 공유하면 팀 매칭으로 바뀐다", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const ownerAuth = await getAppAuth(pair.ownerPage);
  const memberAuth = await getAppAuth(pair.memberPage);
  if (!ownerAuth?.user?.id || !memberAuth?.user?.id) {
    throw new Error("auth missing");
  }

  const { customerId, propertyId } = await insertSiteMatchPair({
    memberUserId: memberAuth.user.id,
    ownerUserId: ownerAuth.user.id,
    workspaceId: pair.ws.workspaceId,
  });

  await pair.memberPage.goto("/customers");
  const card = customerListCard(pair.memberPage, customerId);
  await expect(card).toBeVisible({ timeout: 25_000 });
  await expect(card.getByTestId("customer-card-new")).toHaveText("새 매칭 1건", { timeout: 30_000 });
  await pair.memberPage.goto(`/customers/${customerId}`);
  await expect(pair.memberPage.getByTestId("network-section-customer").getByText("팀원 비공유")).toBeVisible({ timeout: 30_000 });

  // 매물 목록에는 여전히 나오지 않는다
  await pair.memberPage.goto("/properties");
  await expect(pair.memberPage.locator(`#list-property-${propertyId}`)).toHaveCount(0);

  // 같은 매물을 팀에 공유하면 팀 매칭으로만 나오고 두 번 세지 않는다
  const admin = serviceSupabase();
  const row = await admin.from("listed_properties").select("payload").eq("id", propertyId).single();
  if (row.error) throw new Error(row.error.message);
  const shared = await admin
    .from("listed_properties")
    .update({
      workspace_shared: true,
      payload: { ...(row.data.payload as object), workspaceShared: true },
    })
    .eq("id", propertyId);
  if (shared.error) throw new Error(shared.error.message);
  await pair.memberPage.goto("/customers");
  await expect(card.getByTestId("customer-card-new")).toHaveText("새 매칭 1건", { timeout: 30_000 });
  await pair.memberPage.goto(`/customers/${customerId}`);
  await expect(pair.memberPage.getByText("팀원 매물", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await expect(pair.memberPage.getByText("팀원 비공유")).toHaveCount(0);

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
