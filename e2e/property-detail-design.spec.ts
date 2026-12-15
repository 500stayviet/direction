import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertSharedProperty,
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

for (const width of [320, 430]) {
  test(`매물 상세 ${width}px: 한 줄 헤더·버튼 색·공유 배지·조건 배지·공유/수정/삭제 흐름`, async ({ page }) => {
    const user = uniqueUser("pddesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      if (!userId) throw new Error("no user id");
      const prop = await insertSharedProperty({
        ownerUserId: userId,
        workspaceId: null,
        marker: "pddesign",
        shared: false,
      });
      const admin = serviceSupabase();
      const { data, error } = await admin.from("listed_properties").select("payload").eq("id", prop.id).single();
      if (error || !data) throw new Error("fixture read failed");
      const { error: updateError } = await admin
        .from("listed_properties")
        .update({ payload: { ...data.payload, loanAvailable: "유", options: ["에어컨"], landlordPhone: "01087654321" } })
        .eq("id", prop.id);
      if (updateError) throw new Error("fixture update failed");

      await prepareAppPage(page);
      await page.goto(`/properties/${prop.id}`);

      const back = page.getByRole("link", { name: "뒤로" });
      const title = page.getByRole("heading", { name: "매물 정보" });
      const share = page.getByRole("button", { name: "공유하기", exact: true });
      const edit = page.getByRole("button", { name: "수정", exact: true });
      const del = page.getByRole("button", { name: "삭제", exact: true });
      await expect(edit).toBeVisible({ timeout: 30_000 });
      const boxes = await Promise.all([back, title, share, edit, del].map((l) => l.boundingBox()));
      const centers = boxes.map((b) => (b ? b.y + b.height / 2 : NaN));
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(3);
      // 320px에서도 제목이 잘리지 않는다
      expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      for (const button of [share, edit]) {
        await expect(button).toHaveClass(/bg-white/);
        await expect(button).toHaveClass(/border-gray-300/);
        await expect(button).toHaveClass(/text-gray-800/);
      }
      await expect(del).toHaveClass(/bg-red-50/);
      await expect(del).toHaveClass(/text-red-600/);

      // 팀이 없으면 협업공유 배지만 독립적으로 보인다
      await expect(page.getByRole("button", { name: "협업공유", exact: true })).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByRole("button", { name: "팀공유", exact: true })).toHaveCount(0);
      await expect(page.getByText("대출 가능", { exact: true })).toHaveClass(/bg-\[#E3EEF7\]/);
      await expect(page.getByText("주차 불가", { exact: true })).toHaveClass(/bg-\[#F2F4F6\]/);
      await expect(page.getByText("에어컨", { exact: true })).toHaveClass(/bg-\[#E3EEF7\]/);
      await expect(page.getByText("에어컨", { exact: true })).toHaveClass(/text-\[#24587F\]/);

      // 압축 주소·전화: 큰 안내 제목 없이 번호마다 한 행, 44px 이상
      await expect(page.getByText("원터치 네비게이션")).toHaveCount(0);
      await expect(page.getByText("원터치 전화")).toHaveCount(0);
      const address = page.getByRole("button", { name: new RegExp(`네비.*${prop.jibun}`) });
      const tenant = page.getByRole("link", { name: /임차인/ });
      const landlord = page.getByRole("link", { name: /임대인/ });
      await expect(tenant).toHaveAttribute("href", "tel:01012345678");
      await expect(landlord).toHaveAttribute("href", "tel:01087654321");
      for (const target of [address, tenant, landlord]) {
        const box = await target.boundingBox();
        expect(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width).toBeTruthy();
      }
      await address.click();
      await expect(page.getByTestId("navi-app-picker")).toBeVisible();
      await page.getByTestId("navi-app-picker").getByRole("button", { name: "취소", exact: true }).click();
      await expect(page.getByTestId("navi-app-picker")).toBeHidden();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);

      await share.click();
      await expect(page.getByText("매물 공유 미리보기")).toBeVisible();
      await page.getByRole("button", { name: "닫기", exact: true }).last().click();
      await expect(page.getByText("매물 공유 미리보기")).toBeHidden();

      await edit.click();
      await expect(page.getByRole("heading", { name: "매물 정보 수정" })).toBeVisible();
      await page.getByRole("button", { name: "취소", exact: true }).first().click();
      await expect(title).toBeVisible();

      await del.click();
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeVisible();
      await page.getByRole("button", { name: "취소", exact: true }).click();
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeHidden();
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
