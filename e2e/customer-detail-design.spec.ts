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
      // 같은 정보 카드에 거래 배지·고객명과 전체 폭 전화 버튼을 배치한다
      const nameBox = await page.getByTestId("customer-detail-name").boundingBox();
      expect(telBox && nameBox && telBox.y > nameBox.y + nameBox.height - 1).toBeTruthy();
      expect(telBox && telBox.width >= width - 80).toBeTruthy();
      const info = page.getByTestId("customer-detail-information");
      await expect(info.getByTestId("detail-deal-badge")).toContainText("월세 · 원룸");
      const phoneBadge = await tel.getByText("고객 전화", { exact: true }).boundingBox();
      expect(phoneBadge && telBox && Math.abs(phoneBadge.y + phoneBadge.height / 2 - telBox.y) <= 2).toBeTruthy();
      await expect(info.getByTestId("customer-brief-amount")).toBeVisible();
      await expect(info.getByTestId("customer-detail-match-count")).toHaveCount(0);
      // [고객명] 뱃지는 이름 앞에 있다(같은 줄이면 x가 이름보다 작다)
      const badge = await page.getByText("고객명", { exact: true }).first().boundingBox();
      expect(badge && nameBox && (badge.y + badge.height <= nameBox.y + 1 || badge.x + badge.width <= nameBox.x + 1)).toBeTruthy();
      // 짧은 이름은 320px에서도 뱃지와 같은 줄
      expect(badge && nameBox && Math.abs(badge.y + badge.height / 2 - (nameBox.y + nameBox.height / 2)) <= 12).toBeTruthy();
      const matching = page.getByTestId("detail-match-heading");
      await expect(matching.getByRole("heading", { name: "조건에 맞는 매물" })).toBeVisible();
      await expect(matching.getByTestId("customer-detail-match-count")).toHaveText(/^총 매칭 \d+건$/, { timeout: 30_000 });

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
      // 금액 박스 위·아래 패딩 4px, 글자 크기는 그대로(clamp), 줄 높이는 글자 크기와 같다
      const amountStyle = await amount.evaluate((el) => {
        const cs = getComputedStyle(el);
        const v = el.querySelectorAll("span")[2] as HTMLElement | undefined;
        return { pt: cs.paddingTop, pb: cs.paddingBottom, lh: v ? getComputedStyle(v).lineHeight : "", fs: v ? getComputedStyle(v).fontSize : "" };
      });
      expect(amountStyle.lh).toBe(amountStyle.fs); // 줄 높이 = 글자 크기(leading-none)
      expect(amountStyle.pt).toBe("4px");
      expect(amountStyle.pb).toBe("4px");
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

      // 선호지역·입주희망: 값은 오른쪽 정렬이고 박스 순서는 금액 → 선호지역 → 입주희망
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
      // 값은 박스 오른쪽(안쪽 패딩 12px)에 맞춘다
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

      // 입주희망 배치: 좁으면 라벨 아래 줄(오른쪽 정렬), 들어가면 라벨과 같은 줄 오른쪽
      const miLabel = await page.getByTestId("customer-brief-movein").locator("p").nth(0).boundingBox();
      const miValue = await page.getByTestId("customer-brief-movein").locator("p").nth(1).boundingBox();
      // 경계(≈380px)는 실제 글꼴 폭에 따라 달라지므로 360 이하/400 이상만 단정한다
      if (width <= 360) {
        expect(miLabel && miValue && miValue.y >= miLabel.y + miLabel.height - 1).toBeTruthy();
      } else if (width >= 400) {
        expect(miLabel && miValue && miValue.x >= miLabel.x + miLabel.width).toBeTruthy();
        // 라벨과 값이 같은 행(세로 중심 오차 6px)
        expect(miLabel && miValue && Math.abs(miLabel.y + miLabel.height / 2 - (miValue.y + miValue.height / 2)) <= 6).toBeTruthy();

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
      // 날짜 값은 항상 박스 오른쪽 끝(안쪽 패딩 12px)에 맞는다
      const miBoxAll = await page.getByTestId("customer-brief-movein").boundingBox();
      expect(
        miBoxAll && miValue && Math.abs(miBoxAll.x + miBoxAll.width - 12 - (miValue.x + miValue.width)) <= 4
      ).toBeTruthy();
      expect(await moveIn.evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/right|end/);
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

for (const width of [320, 430]) {
  test(`고객 상세 ${width}px: 뒤로가기·제목·수정·삭제가 한 줄이고 수정은 흰색·회색, 삭제만 붉은색`, async ({ page }) => {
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
      // 흰색·회색 수정, 옅은 붉은 바탕의 삭제
      await expect(edit).toHaveClass(/bg-white/);
      await expect(edit).toHaveClass(/border-gray-300/);
      await expect(edit).toHaveClass(/text-gray-800/);
      await expect(del).toHaveClass(/bg-red-50/);
      await expect(del).toHaveClass(/text-red-600/);
      await expect(del).toHaveClass(/border-red-300/);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

test("고객 상세: 방·화장실(투룸)과 지목(토지) 값은 박스 오른쪽에 맞는다", async ({ page }) => {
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
    const rb = await roomRow.boundingBox();
    const rv = await roomRow.locator("p").nth(1).boundingBox();
    expect(rb && rv && Math.abs(rb.x + rb.width - 12 - (rv.x + rv.width)) <= 4).toBeTruthy();

    await page.goto(`/customers/${land.id}`);
    const landRow = page.getByTestId("customer-brief-land-category");
    await expect(landRow).toBeVisible({ timeout: 30_000 });
    const lb = await landRow.boundingBox();
    const lv = await landRow.locator("p").nth(1).boundingBox();
    expect(lb && lv && Math.abs(lb.x + lb.width - 12 - (lv.x + lv.width)) <= 4).toBeTruthy();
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
