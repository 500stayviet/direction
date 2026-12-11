import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

for (const width of [320, 340, 379, 380, 413, 414, 430]) {
  test(`고객 상세 ${width}px: 시안1 [고객명] 뱃지·전체폭 번호 버튼·금액 좌측 정렬·선호지역/입주희망 우측 값·가로 overflow 없음`, async ({ page }) => {
    const user = uniqueUser("cddesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const { id } = await insertCustomer({
        ownerUserId: auth.user.id,
        name: "김민수",
        roomType: "원룸",
        preferredGus: ["강동구", "송파구"],
        preferredDongs: ["강동구|성내동", "강동구|천호동", "송파구|잠실동", "송파구|방이동", "송파구|가락동"],
        moveInFrom: "2026-12-29",
        moveInTo: "2026-12-31",
      });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);

      await expect(page.getByTestId("customer-detail-name")).toBeVisible({ timeout: 30_000 });
      const tel = page.getByRole("link", { name: /010/ }).first();
      await expect(tel).toHaveAttribute("href", /^tel:\d+$/);
      const telBox = await tel.boundingBox();
      expect(telBox && telBox.height >= 44).toBeTruthy();
      // 시안 1: 번호는 전체 폭 버튼이고 이름 앞 [고객명] 뱃지·바로 전화 안내가 있다
      const nameBox = await page.getByTestId("customer-detail-name").boundingBox();
      expect(telBox && nameBox && telBox.y > nameBox.y + nameBox.height - 1).toBeTruthy();
      expect(telBox && telBox.width >= width - 80).toBeTruthy();
      await expect(page.getByText("번호를 누르면 바로 전화")).toBeVisible();
      // [고객명] 뱃지는 이름 앞에 있다(같은 줄이면 x가 이름보다 작다)
      const badge = await page.getByText("고객명", { exact: true }).first().boundingBox();
      expect(badge && nameBox && (badge.y + badge.height <= nameBox.y + 1 || badge.x + badge.width <= nameBox.x + 1)).toBeTruthy();
      // 짧은 이름은 320px에서도 뱃지와 같은 줄
      expect(badge && nameBox && Math.abs(badge.y + badge.height / 2 - (nameBox.y + nameBox.height / 2)) <= 12).toBeTruthy();
      await expect(page.getByTestId("customer-detail-match-count")).toContainText("매칭", { timeout: 30_000 });

      // 금액은 칩 아래 별도 박스: 보증금·월세 그룹은 박스 왼쪽 정렬, 각 그룹 라벨/값 하단 정렬
      const amount = page.getByTestId("customer-brief-amount");
      await expect(amount).toBeVisible();
      const groups = amount.getByTestId("customer-brief-amount-group");
      await expect(groups).toHaveCount(2);
      await expect(groups.nth(0)).toContainText("보증금");
      await expect(groups.nth(1)).toContainText("월세");
      const box = await amount.boundingBox();
      const g0 = await groups.nth(0).boundingBox();
      const g1 = await groups.nth(1).boundingBox();
      // 보증금 그룹은 박스 왼쪽 끝에 붙고, 같은 줄이면 월세 그룹이 그 오른쪽에 온다
      expect(box && g0 && Math.abs(g0.x - box.x - 12) <= 3).toBeTruthy();
      if (g0 && g1 && g0.y === g1.y) expect(g1.x >= g0.x + g0.width).toBeTruthy();
      // 줄바꿈되면 월세 그룹도 박스 왼쪽 끝에서 시작한다
      if (box && g0 && g1 && g1.y > g0.y + 1) expect(Math.abs(g1.x - box.x - 12) <= 3).toBeTruthy();
      for (const g of [groups.nth(0), groups.nth(1)]) {
        const label = await g.locator("span").nth(0).boundingBox();
        const value = await g.locator("span").nth(1).boundingBox();
        expect(label && value && Math.abs(label.y + label.height - (value.y + value.height)) <= 8).toBeTruthy();
      }

      // 선호지역·입주희망: 라벨은 왼쪽, 값은 오른쪽 정렬이고 박스 순서는 금액 → 선호지역 → 입주희망
      const preferred = page.getByTestId("customer-brief-preferred");
      const preferredBox = await preferred.boundingBox();
      const prefValues = await preferred.locator("div p").evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { right: r.right, textAlign: getComputedStyle(e).textAlign };
        })
      );
      expect(prefValues.length).toBe(2); // 구별 행(강동구·송파구)
      for (const t of ["강동구", "성내동", "천호동", "송파구", "잠실동", "방이동", "가락동"]) {
        await expect(preferred).toContainText(t); // 긴 동 목록도 전부 노출
      }
      expect(await preferred.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      expect(prefValues.every((v) => v.textAlign === "right" || v.textAlign === "end")).toBeTruthy();
      expect(
        preferredBox && prefValues.every((v) => Math.abs(v.right - (preferredBox.x + preferredBox.width - 12)) <= 4)
      ).toBeTruthy();
      const prefLabel = await preferred.locator("p").first().boundingBox();
      expect(preferredBox && prefLabel && Math.abs(prefLabel.x - preferredBox.x - 12) <= 4).toBeTruthy();
      const prefRects = await preferred.locator("div p").evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        })
      );
      // 라벨과 값, 값 행끼리 겹치지 않는다
      expect(prefLabel && prefRects.every((r) => r.x >= prefLabel.x + prefLabel.width - 1)).toBeTruthy();
      expect(prefRects[1].y >= prefRects[0].y + prefRects[0].h - 1).toBeTruthy();
      const amountY = (await amount.boundingBox())?.y ?? 0;
      const moveInBoxY = (await page.getByTestId("customer-brief-movein").boundingBox())?.y ?? 0;
      expect(preferredBox && preferredBox.y > amountY && moveInBoxY > preferredBox.y).toBeTruthy();

      // 입주희망 배치: 380px 미만은 라벨 위·값 아래, 이상은 좌우 배치(값 오른쪽 정렬)
      const miBox = await page.getByTestId("customer-brief-movein").boundingBox();
      const miLabel = await page.getByTestId("customer-brief-movein").locator("p").nth(0).boundingBox();
      const miValue = await page.getByTestId("customer-brief-movein").locator("p").nth(1).boundingBox();
      // 경계(≈380px)는 실제 글꼴 폭에 따라 달라지므로 360 이하/400 이상만 단정한다
      if (width <= 360) {
        expect(miLabel && miValue && miValue.y >= miLabel.y + miLabel.height - 1).toBeTruthy();
      } else if (width >= 400) {
        expect(miLabel && miValue && miValue.x >= miLabel.x + miLabel.width).toBeTruthy();
        // 라벨과 값이 같은 행(세로 중심 오차 6px)
        expect(miLabel && miValue && Math.abs(miLabel.y + miLabel.height / 2 - (miValue.y + miValue.height / 2)) <= 6).toBeTruthy();
        expect(miBox && miValue && Math.abs(miBox.x + miBox.width - 12 - (miValue.x + miValue.width)) <= 4).toBeTruthy();
      }

      // 입주희망 날짜는 한 줄로 전체 표시된다
      const moveIn = page.getByTestId("customer-brief-movein").locator("p").nth(1);
      await expect(moveIn).toHaveText("2026년 12월 29일 ~ 2026년 12월 31일");
      const lines = await moveIn.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      });
      expect(lines).toBe(1);
      // 날짜 글자 크기: 340 미만 13 / 340~379 14(라벨 위) / 380~413 13(좌우) / 414 이상 14 (최대 날짜 길이 기준 계산)
      const fontSize = await moveIn.evaluate((el) => getComputedStyle(el).fontSize);
      expect(fontSize).toBe(width < 340 ? "13px" : width < 380 ? "14px" : width < 414 ? "13px" : "14px");
      expect(await moveIn.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      // 날짜 텍스트의 모든 rect가 입주희망 박스 안쪽에 있다
      const inside = await page.getByTestId("customer-brief-movein").evaluate((box) => {
        const b = box.getBoundingClientRect();
        const p = box.querySelectorAll("p")[1];
        const r = document.createRange();
        r.selectNodeContents(p);
        return [...r.getClientRects()].every(
          (x) => x.left >= b.left - 0.5 && x.right <= b.right + 0.5 && x.top >= b.top - 0.5 && x.bottom <= b.bottom + 0.5
        );
      });
      expect(inside).toBeTruthy();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

for (const width of [320, 430]) {
  test(`고객 상세 ${width}px: 긴 고객명은 [고객명] 뱃지와 겹치지 않고 줄바꿈된다`, async ({ page }) => {
    const user = uniqueUser("cdname");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const long = `아주아주긴고객이름테스트${user.username}`;
      const { id } = await insertCustomer({ ownerUserId: auth.user.id, name: long, roomType: "원룸" });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);
      const name = page.getByTestId("customer-detail-name");
      await expect(name).toHaveText(long, { timeout: 30_000 });
      const nameBox = await name.boundingBox();
      const badge = await page.getByText("고객명", { exact: true }).first().boundingBox();
      expect(
        badge && nameBox && (badge.x + badge.width <= nameBox.x + 1 || badge.y + badge.height <= nameBox.y + 1)
      ).toBeTruthy();
      // 긴 이름은 줄바꿈되어도 잘리지 않는다(320px에서는 한 줄 높이를 넘는다)
      if (width === 320) expect(nameBox && nameBox.height > 30).toBeTruthy();
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

for (const width of [320, 390, 430]) {
  test(`고객 상세 ${width}px: 단일 날짜는 입주희망 라벨과 같은 줄 오른쪽에 있다`, async ({ page }) => {
    const user = uniqueUser("cdsingle");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const { id } = await insertCustomer({
        ownerUserId: auth.user.id,
        name: "김민수",
        roomType: "원룸",
        moveInFrom: "2026-12-29",
      });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);
      const box = page.getByTestId("customer-brief-movein");
      await expect(box).toBeVisible({ timeout: 30_000 });
      const b = await box.boundingBox();
      const label = await box.locator("p").nth(0).boundingBox();
      const value = await box.locator("p").nth(1).boundingBox();
      // 날짜가 들어갈 자리가 있으므로 라벨과 같은 줄(세로 중심 6px 이내), 값은 오른쪽 끝
      expect(label && value && Math.abs(label.y + label.height / 2 - (value.y + value.height / 2)) <= 6).toBeTruthy();
      expect(b && value && Math.abs(b.x + b.width - 12 - (value.x + value.width)) <= 4).toBeTruthy();
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
