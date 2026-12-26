import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertSharedProperty,
  insertCustomer,
  listCardAddress,
  requireE2eBackendEnv,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";
import { isAlertD1BuildEnabled, isLoopbackHostname } from "../src/lib/alertAcknowledgements";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

test("팀공유 뱃지는 scrollShare만으로는 안 꺼지고 카드 탭 시 꺼짐", async ({
  browser,
}) => {
  const pair = await createTeamPair(browser);
  const auth = await getAppAuth(pair.ownerPage);
  if (!auth?.user?.id) throw new Error("owner auth missing");

  await pair.memberPage.goto("/properties");
  await expect(pair.memberPage.getByText(/총 \d+건/)).toBeVisible({
    timeout: 25_000,
  });

  const d3 = isLoopbackHostname(new URL(pair.memberPage.url()).hostname) && isAlertD1BuildEnabled({
    NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  const sent: string[] = [];
  if (d3) {
    const uid = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!uid) throw Error("member auth missing");
    await pair.memberPage.waitForFunction((id) => localStorage.getItem(`realty_share_baseline_v1:${id}`) !== null, uid);
    pair.memberPage.on("request", (request) => {
      if (request.method() !== "POST" || !request.url().endsWith("/api/alerts/acknowledgements")) return;
      for (const ack of request.postDataJSON().acks) if (ack.kind === "share") sent.push(ack.key);
    });
  }
  const prop = await insertSharedProperty({
    ownerUserId: auth.user.id,
    workspaceId: pair.ws.workspaceId,
    marker: `E2E해제-${Date.now()}`,
    shared: true,
  });
  const cardAddr = listCardAddress(prop.address);

  await pair.memberPage.goto(`/properties?scrollShare=${prop.id}`);
  await expect(pair.memberPage.getByText(cardAddr)).toBeVisible({
    timeout: 25_000,
  });
  const card = pair.memberPage.locator(`#list-property-${prop.id}`);
  await expect(card.getByText("신규 팀공유", { exact:true })).toBeVisible({ timeout:30_000 });

  if (d3) {
    await expect(pair.memberPage.locator('[data-alert-kind="share"]')).toHaveCount(0, { timeout: 12_000 });
    expect(sent).toEqual([]);
    await expect(card.getByText("신규 팀공유", { exact: true })).toBeVisible();
  }
  await card.getByTestId("property-card-budget").click();
  if (d3) await expect.poll(() => sent).toContain(`share:properties:${auth.user.id}:g1:${prop.id}`);
  await expect(pair.memberPage).toHaveURL(new RegExp(`/properties/${prop.id}`), {
    timeout: 15_000,
  });

  await expect(pair.memberPage.getByText("조건에 맞는 고객")).toBeVisible();
  await pair.memberPage.goto("/properties");
  await expect(pair.memberPage.getByText(cardAddr)).toBeVisible({
    timeout: 25_000,
  });
  await expect(card.getByText("신규 팀공유", {exact:true})).toHaveCount(0);
  const confirmed = card.getByRole("button", {name:"팀원공유",exact:true});
  await expect(confirmed).toBeVisible();
  await expect(confirmed).toHaveAttribute("aria-pressed", "true");
  await expect(confirmed).toHaveCSS("background-color", "rgb(238, 245, 255)");
  await confirmed.click();
  await expect(pair.memberPage.getByRole("heading", {name:"공유 중단"})).toBeVisible();
  await pair.memberPage.getByRole("button",{name:"확인",exact:true}).click();
  await expect(confirmed).toHaveAttribute("aria-pressed","true");
  // 소유자 카드와 수신 카드의 이름 및 색 구분
  await pair.ownerPage.goto("/properties");
  const ownerCard = pair.ownerPage.locator(`#list-property-${prop.id}`);
  const ownerShare = ownerCard.getByRole("button", {name:"팀공유",exact:true});
  await expect(ownerShare).toHaveAttribute("aria-pressed","true");
  await expect(ownerShare.locator("span")).toHaveCSS("background-color","rgb(7, 130, 153)");
  await expect(ownerCard.getByText("팀원공유",{exact:true})).toHaveCount(0);
  await pair.memberPage.reload();
  await expect(card.getByText("팀원공유", {exact:true})).toBeVisible();

  // 고객 상세 URL 직접 진입도 실제 정보가 열리면 확인 처리.
  await pair.memberPage.goto("/customers");
  const c = await insertCustomer({ownerUserId:auth.user.id,workspaceId:pair.ws.workspaceId,name:"공유 확인 고객",shared:true});
  await pair.memberPage.reload();
  const customerCard = pair.memberPage.locator(`#list-customer-${c.id}`);
  await expect(customerCard.getByText("신규 팀공유", {exact:true})).toBeVisible({timeout:30_000});
  await pair.memberPage.goto(`/customers/${c.id}`);
  await expect(pair.memberPage.getByText("공유 확인 고객").first()).toBeVisible();
  if (d3) await expect.poll(() => sent).toContain(`share:customers:${auth.user.id}:g1:${c.id}`);
  await pair.memberPage.goto("/customers");
  await expect(customerCard.getByText("팀원공유", {exact:true})).toBeVisible();
  await expect(customerCard.getByText("신규 팀공유", {exact:true})).toHaveCount(0);

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
