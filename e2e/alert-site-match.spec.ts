import { expect, test } from "@playwright/test";
import {
  customerListCard,
  expectNoListBadge,
  getAppAuth,
  insertSiteMatchPair,
  requireE2eBackendEnv,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

test("팀원 비공유 매물 — 멤버 고객에만 사이트내 뱃지", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const ownerAuth = await getAppAuth(pair.ownerPage);
  const memberAuth = await getAppAuth(pair.memberPage);
  if (!ownerAuth?.user?.id || !memberAuth?.user?.id) {
    throw new Error("auth missing");
  }

  const { customerId } = await insertSiteMatchPair({
    memberUserId: memberAuth.user.id,
    ownerUserId: ownerAuth.user.id,
    workspaceId: pair.ws.workspaceId,
  });

  await pair.memberPage.goto("/customers");
  const card = customerListCard(pair.memberPage, customerId);
  await expect(card).toBeVisible({
    timeout: 25_000,
  });
  await expect(card.getByTestId("customer-card-new")).toHaveText("새 매칭 1건", { timeout: 30_000 });

  await pair.ownerPage.goto("/properties");
  await expectNoListBadge(pair.ownerPage, "사이트내");

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
