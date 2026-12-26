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
  test(`고객 상세 ${width}px: 전화 버튼과 금액·선호지역·입주희망 세로 정렬`, async ({ page }) => {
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
      // 같은 정보 카드에 거래 배지·고객명과 전체 폭 전화 버튼을 배치한다
      const nameBox = await page.getByTestId("customer-detail-name").boundingBox();
      expect(telBox && nameBox && telBox.y > nameBox.y + nameBox.height - 1).toBeTruthy();
      expect(telBox && telBox.width >= width - 40).toBeTruthy();
      const info = page.getByTestId("customer-detail-information");
      await expect(info.getByTestId("detail-deal-badge")).toContainText("월세 · 원룸");
      const phoneBadge = await tel.getByText("고객 전화", { exact: true }).boundingBox();
      expect(phoneBadge && telBox && phoneBadge.y >= telBox.y && phoneBadge.x >= telBox.x).toBeTruthy();
      await expect(info.getByTestId("customer-brief-amount")).toBeVisible();
      await expect(info.getByTestId("customer-detail-match-count")).toHaveCount(0);
      // [고객명] 뱃지는 이름 앞에 있다(같은 줄이면 x가 이름보다 작다)
      const badge = await page.getByText("고객명", { exact: true }).first().boundingBox();
      expect(badge && nameBox && (badge.y + badge.height <= nameBox.y + 1 || badge.x + badge.width <= nameBox.x + 1)).toBeTruthy();
      const matching = page.getByTestId("detail-match-heading");
      await expect(matching.getByRole("heading", { name: "조건에 맞는 매물" })).toBeVisible();
      await expect(matching.getByTestId("customer-detail-match-count")).toHaveText(/^총 매칭 \d+건$/, { timeout: 30_000 });

      // 금액은 매물 상세와 같은 박스: 왼쪽 라벨과 오른쪽 정렬된 큰 값, 보증금·월세를 한 값으로 표시
      const amount = page.getByTestId("customer-brief-amount");
      await expect(amount).toBeVisible();
      const amountValue = amount.getByTestId("customer-brief-amount-value");
      await expect(amountValue).toContainText("보증금");
      await expect(amountValue).toContainText(" · 월 ");
      const sizes = await amount.evaluate((el) => ({
        label: getComputedStyle(el.querySelector("p:not([data-testid])")!).fontSize,
        value: getComputedStyle(el.querySelector("[data-testid='customer-brief-amount-value']")!).fontSize,
      }));
      expect(sizes.label).toBe("13px");
      expect(sizes.value).toBe(width <= 345 ? "19px" : "21px");
      const labelBox = await amount.locator("p").nth(0).boundingBox();
      const valueBox = await amountValue.boundingBox();
      expect(labelBox && valueBox && valueBox.x >= labelBox.x + labelBox.width).toBeTruthy();

      // 금액 → 선호지역 → 입주희망 순서를 유지하며 라벨 아래에 값을 표시한다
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
      expect(prefValues.every((v) => v.textAlign === "left" || v.textAlign === "start")).toBeTruthy();
      const prefLabel = await preferred.locator("p").first().boundingBox();
      expect(preferredBox && prefLabel && Math.abs(prefLabel.x - preferredBox.x) <= 1).toBeTruthy();
      const prefRects = await preferred.locator("div p").evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        })
      );
      // 라벨과 값, 값 행끼리 겹치지 않는다
      expect(prefLabel && prefRects.every((r) => r.y >= prefLabel.y + prefLabel.height && Math.abs(r.x - prefLabel.x) <= 1)).toBeTruthy();
      expect(prefRects[1].y >= prefRects[0].y + prefRects[0].h - 1).toBeTruthy();
      const amountY = (await amount.boundingBox())?.y ?? 0;
      const moveInBoxY = (await page.getByTestId("customer-brief-movein").boundingBox())?.y ?? 0;
      expect(preferredBox && preferredBox.y > amountY && moveInBoxY > preferredBox.y).toBeTruthy();

      // 입주희망은 화면 너비와 관계없이 라벨 아래에 왼쪽 정렬한다
      const miLabel = await page.getByTestId("customer-brief-movein").locator("p").nth(0).boundingBox();
      const miValue = await page.getByTestId("customer-brief-movein").locator("div").boundingBox();
      expect(miLabel && miValue && miValue.y >= miLabel.y + miLabel.height && Math.abs(miValue.x - miLabel.x) <= 1).toBeTruthy();

      // 입주희망 날짜는 한 줄로 전체 표시된다
      const moveIn = page.getByTestId("customer-brief-movein").locator("div");
      await expect(moveIn).toHaveText("2026년 12월 29일 ~ 2026년 12월 31일");
      const lines = await moveIn.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      });
      expect(lines).toBe(1);
      expect(await moveIn.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      expect(await moveIn.evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/left|start/);
      // 날짜 텍스트의 모든 rect가 입주희망 박스 안쪽에 있다
      const inside = await page.getByTestId("customer-brief-movein").evaluate((box) => {
        const b = box.getBoundingClientRect();
        const p = box.querySelector("div")!;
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
  test(`고객 상세 ${width}px: 단일 날짜는 입주희망 라벨 아래에 있다`, async ({ page }) => {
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
      const value = await box.locator("div").boundingBox();
      expect(label && value && value.y >= label.y + label.height).toBeTruthy();
      expect(b && value && Math.abs(value.x - b.x) <= 1).toBeTruthy();
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

for (const width of [320, 430]) {
  test(`고객 상세 ${width}px: 뒤로가기·제목·수정·삭제가 한 줄이고 수정은 파란색, 삭제는 붉은색`, async ({ page }) => {
    const user = uniqueUser("cdhead");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const { id } = await insertCustomer({ ownerUserId: auth.user.id, name: "김민수", roomType: "원룸" });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);
      const back = page.getByRole("link", { name: "뒤로" });
      const title = page.getByRole("heading", { name: "고객 정보" });
      const edit = page.getByRole("button", { name: "수정" });
      const del = page.getByRole("button", { name: "삭제" });
      await expect(title).toBeVisible({ timeout: 30_000 });
      // 내 고객은 소유자 확인 후 수정 버튼이 보인다 (남의 공유 건은 숨김 — team-member-edit-hide.spec)
      await expect(edit).toBeVisible({ timeout: 15_000 });
      const boxes = await Promise.all([back, title, edit, del].map((l) => l.boundingBox()));
      const [bb, tb, eb, db] = boxes;
      const cy = (b: { y: number; height: number } | null) => (b ? b.y + b.height / 2 : NaN);
      expect(Math.max(cy(bb), cy(tb), cy(eb), cy(db)) - Math.min(cy(bb), cy(tb), cy(eb), cy(db))).toBeLessThanOrEqual(3);
      expect(bb && bb.width >= 44 && bb.height >= 44).toBeTruthy();
      expect(bb && tb && eb && db && bb.x + bb.width <= tb.x + 1 && tb.x + tb.width <= eb.x + 1 && eb.x + eb.width <= db.x + 1).toBeTruthy();
      await expect(edit.locator("span")).toHaveCSS("color", "rgb(25, 84, 189)");
      await expect(del.locator("span")).toHaveCSS("color", "rgb(183, 46, 68)");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

test("고객 상세: 방·화장실과 지목 값은 라벨 아래에 있다", async ({ page }) => {
  const user = uniqueUser("cdrows");
  let userId: string | undefined;
  try {
    await page.setViewportSize({ width: 390, height: 800 });
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;
    const two = await insertCustomer({ ownerUserId: auth.user.id, name: "투룸고객", roomType: "투룸" });
    const land = await insertCustomer({ ownerUserId: auth.user.id, name: "토지고객", roomType: "토지", landCategory: "대" });
    await prepareAppPage(page);

    await page.goto(`/customers/${two.id}`);
    const roomRow = page.getByText("방 · 화장실", { exact: true }).locator("xpath=..");
    await expect(roomRow).toBeVisible({ timeout: 30_000 });
    const rl = await roomRow.locator("p").first().boundingBox();
    const rv = await roomRow.locator("div").first().boundingBox();
    expect(rl && rv && rv.y >= rl.y + rl.height && Math.abs(rv.x - rl.x) <= 1).toBeTruthy();

    await page.goto(`/customers/${land.id}`);
    const landRow = page.getByTestId("customer-brief-land-category");
    await expect(landRow).toBeVisible({ timeout: 30_000 });
    const lb = await landRow.locator("p").boundingBox();
    const lv = await landRow.locator("div").boundingBox();
    expect(lb && lv && lv.y >= lb.y + lb.height && Math.abs(lv.x - lb.x) <= 1).toBeTruthy();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("고객 상세 본문은 팀 상태 응답을 기다리지 않는다", async ({page}) => {
  const user = uniqueUser("detailfast");
  let userId: string | undefined;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  try {
    await signupViaUi(page,user);
    await loginViaUi(page,user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const {id} = await insertCustomer({ownerUserId:userId,name:"빠른 상세",roomType:"원룸"});
    await prepareAppPage(page);
    await page.route("**/api/workspace/status", async route => {
      await gate;
      await route.continue().catch(() => undefined);
    });
    await page.goto("/customers/" + id,{waitUntil:"domcontentloaded"});
    await expect(page.getByRole("button",{name:"수정",exact:true})).toBeVisible({timeout:10_000});
    await expect(page.getByTestId("customer-detail-name")).toContainText("빠른 상세");
  } finally {
    release();
    await purgeE2eUser(userId);
  }
});

test("고객 상세: 방문 일정 버튼은 움직이는 동안 접히고 멈추면 돌아오며 AI 비서는 그 위에 있다", async ({ page }) => {
  const user = uniqueUser("cdfold");
  let userId: string | undefined;
  try {
    await page.setViewportSize({ width: 390, height: 600 });
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const { id } = await insertCustomer({ ownerUserId: userId, name: "접힘고객", roomType: "투룸" });
    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);
    const bar = page.locator("[data-ai-floor]");
    await expect(bar).toBeVisible({ timeout: 30_000 });
    const ai = page.getByRole("button", { name: /AI 비서/ }).first();
    if (await ai.isVisible()) {
      await expect.poll(async () => {
        const [a, b] = [await ai.boundingBox(), await bar.boundingBox()];
        return Boolean(a && b && a.y + a.height <= b.y);
      }).toBeTruthy();
    }
    await page.mouse.move(200, 300);
    await page.mouse.wheel(0, 200);
    await expect(bar).toHaveAttribute("data-folded", "true");
    await expect(bar).not.toHaveAttribute("data-folded", "true");
    await page.getByRole("link", { name: "이 고객으로 방문 일정 만들기" }).click();
    await expect(page).toHaveURL(new RegExp(`/schedules/new\\?customerId=${id}`));
  } finally {
    await purgeE2eUser(userId);
  }
});
