import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertSharedProperty,
  listCardAddress,
  loginViaUi,
  requireE2eBackendEnv,
  serviceSupabase,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";
import { isAlertD1BuildEnabled, isLoopbackHostname } from "../src/lib/alertAcknowledgements";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

test("같은 계정 다른 탭 — 팀공유 확인이 실시간 반영", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const ownerAuth = await getAppAuth(pair.ownerPage);
  if (!ownerAuth?.user?.id) throw new Error("owner auth missing");

  const secondCtx = await browser.newContext();
  const secondPage = await secondCtx.newPage();
  await loginViaUi(secondPage, pair.member);

  await pair.memberPage.goto("/properties");
  await secondPage.goto("/properties");
  await expect(pair.memberPage.getByText(/총 \d+건/)).toBeVisible({
    timeout: 25_000,
  });
  await expect(secondPage.getByText(/총 \d+건/)).toBeVisible({
    timeout: 25_000,
  });

  const member = (await getAppAuth(secondPage))?.user?.id;
  if (!member) throw new Error("member auth missing");
  const d3 = isLoopbackHostname(new URL(pair.memberPage.url()).hostname) && isAlertD1BuildEnabled({
    NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  if (d3) {
    for (const p of [pair.memberPage, secondPage]) {
      await p.waitForFunction((id) => localStorage.getItem(`realty_share_baseline_v1:${id}`) !== null, member);
    }
  }
  const prop = await insertSharedProperty({
    ownerUserId: ownerAuth.user.id,
    workspaceId: pair.ws.workspaceId,
    marker: `E2E동기화-${Date.now()}`,
    shared: true,
  });
  const cardAddr = listCardAddress(prop.address);

  await pair.memberPage.reload();
  await secondPage.reload();
  await expect(pair.memberPage.getByText(cardAddr)).toBeVisible({
    timeout: 25_000,
  });
  await expect(secondPage.getByText(cardAddr)).toBeVisible({
    timeout: 25_000,
  });
  const firstCard = pair.memberPage.locator(`#list-property-${prop.id}`);
  const secondCard = secondPage.locator(`#list-property-${prop.id}`);
  await expect(firstCard.getByText("신규 팀공유", {exact:true})).toBeVisible({timeout:30_000});
  await expect(secondCard.getByText("신규 팀공유", {exact:true})).toBeVisible({timeout:30_000});

  await firstCard.getByTestId("property-card-budget").click();
  await expect(pair.memberPage).toHaveURL(
    new RegExp(`/properties/${prop.id}`),
    { timeout: 15_000 }
  );

  await expect(secondCard.getByText("신규 팀공유", {exact:true})).toHaveCount(0,{timeout:12_000});
  await expect(secondCard.getByText("팀원공유",{exact:true})).toBeVisible();

  if (d3) {
    const key = `share:properties:${ownerAuth.user.id}:g1:${prop.id}`;
    await expect.poll(async () => {
      const { data, error } = await serviceSupabase().from("alert_acknowledgements").select("seq")
        .eq("user_id", member).eq("kind", "share").eq("event_key", key);
      if (error) throw error;
      return data.length;
    }).toBe(1);
    await expect(secondPage.locator('[data-alert-kind="share"]')).toHaveCount(0);
  }
  await secondCtx.close();
  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
