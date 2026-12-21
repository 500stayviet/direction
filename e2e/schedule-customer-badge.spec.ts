import { expect, test } from "@playwright/test";
import {
  futureYmd, getAppAuth, insertCustomer, insertSchedule, loginViaUi, prepareAppPage,
  purgeE2eUser, requireE2eBackendEnv, signupViaUi, uniqueUser,
} from "./helpers";

test("일정 상세와 수정에서 연결 고객만 내 고객으로 표시하고 긴 이름과 전화 버튼이 겹치지 않는다", async ({ page }) => {
  requireE2eBackendEnv(test);
  test.setTimeout(120000);
  const user = uniqueUser("agbadge");
  let owner: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const ownerUserId = (await getAppAuth(page))!.user.id;
    owner = ownerUserId;
    const name = "윤봄여울 가족과 함께 방문하는 푸른들아침이슬마을이사상담고객";
    const customer = await insertCustomer({ ownerUserId, name, phone: "010-0000-7001" });
    const badge = page.getByText("내 고객", { exact: true });
    const edit = page.getByRole("button", { name: "수정", exact: true });
    const cases = ["visit", "contract", "balance", "moveIn", "guest", "missing"] as const;
    for (const [index, mode] of cases.entries()) {
      const linked = mode !== "guest" && mode !== "missing";
      const { id } = await insertSchedule({
        ownerUserId, visitDate: futureYmd(index + 8),
        scheduleKind: linked ? mode : "visit",
        guestName: linked ? undefined : "저장한 이름",
        customerId: linked ? customer.id : mode === "missing" ? "missing-customer" : undefined,
        payloadPatch: linked ? {} : { contactPhone: "010-0000-7002" },
        propertyPatch: { address: "서울 강동구 성내동 101-3", tenantPhone: "010-0000-7003" },
      });
      await page.goto("/schedules/" + id);
      await edit.waitFor();
      for (const view of ["detail", "edit"]) {
        if (view === "edit") {
          await edit.click();
          await page.getByRole("button", { name: "수정 완료" }).waitFor();
        }
        if (!linked) {
          if (view === "detail") await expect(page.getByRole("heading", { name: "저장한 이름" })).toBeVisible();
          else await expect(page.getByLabel("고객명", { exact: true })).toHaveValue("저장한 이름");
          await expect(badge).toHaveCount(0);
          continue;
        }
        await expect(badge).toHaveCount(1);
        await expect(badge).toBeVisible();
        await expect(badge.locator("..")).toContainText(name);
        for (const width of [320, 360, 390, 412, 430]) {
          await page.setViewportSize({ width, height: 820 });
          const layout = await badge.evaluate((el, detailView) => {
            const row = el.parentElement!;
            const phone = document.querySelector(detailView ? 'button[aria-label="고객 전화"]' : 'a[href^="tel:"]')!.getBoundingClientRect();
            const rect = row.getBoundingClientRect();
            const chip = el.getBoundingClientRect();
            return {
              overflow: row.scrollWidth - row.clientWidth,
              gap: detailView ? 0 : phone.top - rect.bottom,
              sameLine: detailView ? Math.abs(rect.top + rect.height / 2 - phone.top - phone.height / 2) <= phone.height / 2 : (() => {
                const value = document.querySelector("[data-agenda-linked-phone]")!.getBoundingClientRect();
                return Math.abs(value.top + value.height / 2 - phone.top - phone.height / 2) <= 1 && value.right <= phone.left;
              })(),
              inside: rect.left >= 0 && chip.right <= rect.right + 1 && phone.right <= innerWidth,
              lines: el.getClientRects().length,
            };
          }, view === "detail");
          expect(layout.overflow).toBeLessThanOrEqual(1);
          expect(layout.gap).toBeGreaterThanOrEqual(0);
          expect(layout.sameLine).toBe(true);
          expect(layout.inside).toBe(true);
          expect(layout.lines).toBe(1);
        }
        if (view === "detail") {
          await page.getByRole("button", { name: "고객 전화", exact: true }).click();
          await expect(page.locator("[data-customer-contact]")).toContainText(/010-\d{3,4}-\d{4}/);
          await expect(page.locator("[data-customer-contact] a[href^='tel:']")).toHaveCount(1);
          await page.locator("[data-customer-contact]").getByRole("button", { name: "닫기" }).click();
        }
      }
    }
  } finally {
    await purgeE2eUser(owner);
  }
});
