import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSharedProperty,
  listCardAddress,
  purgeE2eUser,
  serviceSupabase,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test("내가 숨긴 팀 공유 매물은 내 고객의 매칭 총수·상세에서 빠지고, 재공유하면 돌아온다", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const ownerAuth = await getAppAuth(pair.ownerPage);
  const memberAuth = await getAppAuth(pair.memberPage);
  if (!ownerAuth?.user?.id || !memberAuth?.user?.id) throw new Error("auth missing");
  try {
    const marker = `숨김매칭-${Date.now()}`;
    // 팀원(소유자)이 공유한 매물 — 월세 원룸 강동구 천호동
    const prop = await insertSharedProperty({
      ownerUserId: ownerAuth.user.id,
      workspaceId: pair.ws.workspaceId,
      marker,
      shared: true,
      notes: marker,
    });
    // 내(멤버) 고객 — 같은 조건
    const { id: customerId } = await insertCustomer({
      ownerUserId: memberAuth.user.id,
      workspaceId: pair.ws.workspaceId,
      name: `매칭고객${Date.now()}`,
      roomType: "원룸",
      preferredGus: ["강동구"],
      preferredDongs: ["강동구|천호동"],
    });

    // 숨기기 전: 고객 카드에 매칭 1
    await pair.memberPage.goto("/customers");
    const card = pair.memberPage.locator(`#list-customer-${customerId}`);
    await expect(card).toBeVisible({ timeout: 30_000 });
    // 새 매칭과 총수가 함께 표시되면 첫 번째 표시를 확인한다
    await expect(
      card.getByTestId("customer-card-match-count").or(card.getByTestId("customer-card-new")).first()
    ).toBeVisible({ timeout: 40_000 });

    // 멤버가 그 매물을 내 목록에서 숨긴다(상세의 숨기기)
    await pair.memberPage.goto(`/properties/${prop.id}`);
    pair.memberPage.on("dialog", (d) => void d.accept());
    await pair.memberPage.getByRole("button", { name: "내 목록에서 숨기기" }).click();
    await expect(pair.memberPage).toHaveURL(/\/properties\/?$/, { timeout: 20_000 });
    await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toHaveCount(0);

    // 숨긴 뒤: 고객 카드 총수는 0, 상세의 매칭 목록에도 그 매물이 없다
    await pair.memberPage.goto("/customers");
    const afterCard = pair.memberPage.locator(`#list-customer-${customerId}`);
    await expect(afterCard.getByTestId("customer-card-match-count")).toHaveText("매칭 0", {
      timeout: 40_000,
    });
    await expect(afterCard.getByTestId("customer-card-new")).toHaveCount(0);
    await pair.memberPage.goto(`/customers/${customerId}`);
    await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toHaveCount(0, {
      timeout: 30_000,
    });

    // 소유자 화면은 영향이 없다
    await pair.ownerPage.goto("/properties");
    await expect(pair.ownerPage.getByText(listCardAddress(prop.address))).toBeVisible({
      timeout: 20_000,
    });

    // 소유자가 공유를 껐다 다시 켜면(세대 증가) 멤버의 후보로 돌아온다
    const admin = serviceSupabase();
    await admin.from("listed_properties").update({ workspace_shared: false }).eq("id", prop.id);
    await admin.from("listed_properties").update({ workspace_shared: true }).eq("id", prop.id);
    await pair.memberPage.goto("/customers");
    const backCard = pair.memberPage.locator(`#list-customer-${customerId}`);
    await expect(
      backCard.getByTestId("customer-card-match-count").or(backCard.getByTestId("customer-card-new")).first()
    ).toContainText(/매칭 [1-9]|새 매칭/, { timeout: 60_000 });
  } finally {
    await pair.ownerCtx.close();
    await pair.memberCtx.close();
    await purgeE2eUser(ownerAuth.user.id);
    await purgeE2eUser(memberAuth.user.id);
  }
});
