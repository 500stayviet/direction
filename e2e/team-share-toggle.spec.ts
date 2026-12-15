import { expect, test } from "@playwright/test";
import { getAppAuth, insertSharedProperty, listCardAddress } from "./helpers";
import { createTeamPair } from "./teamHelpers";

test("팀공유 토글 ON 후 멤버에게 보임", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const auth = await getAppAuth(pair.ownerPage);
  if (!auth?.user?.id) throw new Error("owner auth missing");

  const marker = `E2E토글-${Date.now()}`;
  const prop = await insertSharedProperty({
    ownerUserId: auth.user.id,
    workspaceId: pair.ws.workspaceId,
    marker,
    shared: false,
    notes: marker,
  });

  await pair.ownerPage.goto(`/properties/${prop.id}`);
  await expect(pair.ownerPage.getByText("매물 정보")).toBeVisible({
    timeout: 20_000,
  });
  const teamShare = pair.ownerPage.getByRole("button", { name: "팀공유", exact: true });
  await expect(teamShare).toHaveAttribute("aria-pressed", "false");
  await teamShare.click();
  // 저장 중에는 버튼이 잠긴다 — 다시 활성화된 뒤의 값이 저장 결과다(실패하면 false로 복구)
  await expect(teamShare).toBeEnabled({ timeout: 15_000 });
  await expect(teamShare).toHaveAttribute("aria-pressed", "true");

  await pair.memberPage.goto("/properties");
  await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toBeVisible({
    timeout: 25_000,
  });

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
