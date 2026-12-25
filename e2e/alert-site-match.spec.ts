import { expect, test } from "@playwright/test";
import {
  customerListCard,
  expectNoListBadge,
  getAppAuth,
  insertSiteMatchPair,
  requireE2eBackendEnv,
  serviceSupabase,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

// 매칭 풀은 본인 건과 팀 공유 건만 쓴다. 팀원이 공유하지 않은 매물은 후보에서 뺀다(/api/match-pool)
test("팀원 매물 — 비공유면 매칭하지 않고 팀 공유하면 새 매칭으로 표시", async ({ browser }) => {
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
  await expect(card).toBeVisible({
    timeout: 25_000,
  });
  await expect(card.getByTestId("customer-card-match-count")).toHaveText("매칭 0", { timeout: 30_000 });
  await expect(card.getByTestId("customer-card-new")).toHaveCount(0);

  await pair.ownerPage.goto("/properties");
  await expectNoListBadge(pair.ownerPage, "사이트내");

  // 같은 매물을 팀에 공유하면 매칭된다 — 위의 0건이 조건 불일치 때문이 아님을 함께 확인한다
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

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
