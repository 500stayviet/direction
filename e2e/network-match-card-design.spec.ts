import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSharedProperty,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";
import { expectCardInfoLayout, expectExcludeButtonInside } from "./cardSpacingAsserts";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

// 외부 매칭 응답은 모의한다(타 업체 데이터를 만들지 않음)
const MATCH = {
  publicId: "nm_e2e_design",
  roomType: "원룸",
  buildingKind: null,
  dealType: "월세",
  deposit: 1000,
  monthlyRent: 50,
  maintenanceFee: null,
  areaBand: null,
  roomCount: null,
  bathroomCount: null,
  moveInLabel: "공실",
  region: "서울 강동구 천호동",
  options: [],
  maintenanceIncludes: [],
  parking: null,
  elevator: null,
  petAllowed: null,
  agency: { name: "모의부동산", phone: null },
  registeredDate: null,
};

test("협업 매칭 변경 확인: 변경 없음은 카드를 유지하고 버전이 바뀌면 반영한다", async ({ page }) => {
  const user = uniqueUser("nmversion");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const { id } = await insertCustomer({ ownerUserId: userId, name: "김민수" });

    const server = { version: "v1", matches: [MATCH] as (typeof MATCH)[] };
    const seen: (string | null)[] = [];
    await page.route("**/api/network-matches?**", async (route) => {
      const known = new URL(route.request().url()).searchParams.get("version");
      seen.push(known);
      await route.fulfill({
        json: known === server.version
          ? { ok: true, unchanged: true, version: server.version }
          : { ok: true, matches: server.matches, version: server.version },
      });
    });
    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);

    const card = page.locator(`#ext-match-${MATCH.publicId}`).getByTestId("network-compact-card");
    await expect(card).toBeVisible({ timeout: 30_000 });

    // 연결 복구 신호는 주기를 기다리지 않고 한 번 확인한다
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => seen.includes("v1")).toBe(true);
    await expect(card).toBeVisible();

    server.version = "v2";
    server.matches = [];
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(card).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

// 협업 카드·상세: 양방향 모두 등록 업체 → 업체 전화·채팅 한 행, 매물 위치는 협업 매물의 금액 아래 정보 박스에만. 길안내·비공개 정보 없음
const CUSTOMER_MATCH = {
  publicId: "nm_e2e_detail_customer",
  roomType: "원룸",
  buildingKind: null,
  dealType: "월세",
  deposit: { from: 500, to: 1000 },
  monthlyRent: { from: 40, to: 60 },
  areaBand: null,
  roomCount: null,
  bathroomCount: null,
  moveInLabel: null,
  preferredRegions: ["서울 강동구 성내동"],
  wantsParking: null,
  wantsElevator: null,
  agency: { name: "모의부동산", phone: null as string | null },
  registeredDate: null,
};

for (const kind of ["customer", "property"] as const) {
  for (const phone of ["0212345678", null]) {
    test(`협업 상세 ${kind} 기준 · 공개 번호 ${phone ? "있음" : "없음"}`, async ({ page }) => {
      const user = uniqueUser("nmdetail");
      let userId: string | undefined;
      try {
        await signupViaUi(page, user);
        await loginViaUi(page, user);
        userId = (await getAppAuth(page))?.user?.id;
        if (!userId) throw new Error("no user id");
        const { id } = kind === "customer"
          ? await insertCustomer({ ownerUserId: userId, name: "김민수" })
          : await insertSharedProperty({ ownerUserId: userId, workspaceId: null, marker: "nmdetail", shared: false });
        const base = kind === "customer" ? MATCH : CUSTOMER_MATCH;
        const match = { ...base, agency: { ...base.agency, phone } };

        await page.route("**/api/network-matches?**", (route) =>
          route.fulfill({ json: { ok: true, matches: [match] } })
        );
        await prepareAppPage(page);
        await page.goto(kind === "customer" ? `/customers/${id}` : `/properties/${id}`);

        const card = page.locator(`#ext-match-${match.publicId}`).getByTestId("network-compact-card");
        await expect(card).toBeVisible({ timeout: 30_000 });

        // 전화·채팅 아이콘은 번호 유무와 관계없이 늘 있다
        await expect(card.getByTestId("network-card-chat")).toBeVisible();
        const dialog = page.getByTestId("network-phone-dialog");
        const noPhoneTitle = page.getByRole("heading", { name: "공개된 업체 전화번호가 없어요" });
        if (phone) {
          await expect(card.getByRole("link", { name: "협업업체 전화" })).toHaveAttribute("href", `tel:${phone}`);
        } else {
          await card.getByRole("button", { name: "협업업체 전화 확인" }).click();
          await expect(noPhoneTitle).toBeVisible();
          await expect(page.getByText("채팅으로 문의해 주세요.")).toBeVisible();
          await expect(dialog.getByRole("button", { name: "채팅 문의" })).toBeVisible();
          await expect(page.getByTestId("network-match-detail")).toHaveCount(0);
          await page.keyboard.press("Escape");
          await expect(dialog).toHaveCount(0);
        }

        await card.getByText("모의부동산").click();

        const detail = page.getByTestId("network-match-detail");
        await expect(detail).toBeVisible({ timeout: 15_000 });
        const agency = detail.getByTestId("network-detail-agency");
        const contact = detail.getByTestId("network-detail-contact");
        const location = detail.getByTestId("network-detail-location");
        await expect(agency).toContainText("모의부동산");
        // 모달 slide-up 전환이 끝난 뒤에만 위치를 읽는다
        await detail.evaluate((el) =>
          Promise.all(
            (el.closest(".animate-in")?.getAnimations() ?? [])
              .filter((a) => (a as CSSAnimation).animationName?.includes("slide-up"))
              .map((a) => a.finished)
          )
        );
        const agencyBox = await agency.boundingBox();
        const contactBox = await contact.boundingBox();
        expect(agencyBox && contactBox && contactBox.y >= agencyBox.y + agencyBox.height).toBeTruthy();

        // 전화 걸기와 채팅 문의는 번호 유무와 관계없이 같은 행에 있다
        const chat = contact.getByRole("button", { name: /채팅 문의/ });
        await expect(chat).toBeEnabled();
        const call = phone ? contact.getByRole("link") : contact.getByRole("button", { name: /전화 걸기/ });
        await expect(call).toContainText("전화 걸기");
        // 전환 종료 후 두 버튼을 같은 프레임에 측정한다
        const [callBox, chatBox] = await page.evaluate(
          ([a, b]) => [a, b].map((el) => { const r = (el as Element).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }),
          [await call.elementHandle(), await chat.elementHandle()] as const
        );
        expect(callBox && chatBox && Math.abs(callBox.y - chatBox.y) <= 1 && chatBox.x >= callBox.x + callBox.width).toBeTruthy();
        if (phone) {
          await expect(call).toHaveAttribute("href", `tel:${phone}`);
        } else {
          await expect(detail.locator('a[href^="tel:"]')).toHaveCount(0);
          // Escape 한 번은 안내만 닫고 상세로 돌아온다
          await call.click();
          await expect(noPhoneTitle).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(dialog).toHaveCount(0);
          await expect(detail).toBeVisible();
          await call.click();
          await dialog.getByRole("button", { name: "닫기" }).click();
          await expect(detail).toBeVisible();
        }

        if (kind === "customer") {
          await expect(location).toContainText("천호동");
          const contactBoxNow = await contact.boundingBox();
          const locationBox = await location.boundingBox();
          const amountBox = await detail.getByTestId("network-detail-amount").boundingBox();
          expect(contactBoxNow && amountBox && locationBox && amountBox.y >= contactBoxNow.y + contactBoxNow.height &&
            locationBox.y >= amountBox.y + amountBox.height && Math.abs(locationBox.x - amountBox.x) <= 1).toBeTruthy();
          const locationLabel = await location.locator("p").nth(0).boundingBox();
          const locationValue = await location.locator("p").nth(1).boundingBox();
          expect(locationLabel && locationValue && locationValue.y >= locationLabel.y + locationLabel.height &&
            Math.abs(locationValue.x - locationLabel.x) <= 1).toBeTruthy();
          await expect(location.locator("a, button")).toHaveCount(0);
        } else {
          await expect(location).toHaveCount(0);
          await expect(detail).toContainText("성내동");
        }

        // 길안내·개인 정보 행은 없다
        await expect(detail.getByRole("button", { name: /주소|네비|길안내/ })).toHaveCount(0);
        await expect(page.getByTestId("navi-app-picker")).toHaveCount(0);
        for (const label of ["고객명", "고객 전화", "임차인", "임대인", "추가내용"]) {
          await expect(detail.getByText(label, { exact: true })).toHaveCount(0);
        }

        // 안내의 채팅 문의는 열린 대상의 기존 문의 경로로 이어진다
        if (!phone) {
          await page.route("**/api/property-inquiries/prepare", (route) =>
            route.fulfill({ status: 409, json: { ok: false, message: "모의 응답" } })
          );
          await call.click();
          const prepared = page.waitForRequest("**/api/property-inquiries/prepare");
          await dialog.getByRole("button", { name: "채팅 문의" }).click();
          expect((await prepared).postData()).toContain(match.publicId);
        }
      } finally {
        await purgeE2eUser(userId);
      }
    });
  }
}

test("방금 본 매물과 연락 확인은 분리하고 연결 가능한 전화만 새 매칭을 해제한다", async ({ page }) => {
  const user = uniqueUser("nmlast");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const { id } = await insertCustomer({ ownerUserId: userId, name: "김민수", preferredDongs: ["강동구|천호동"] });
    const own = await insertSharedProperty({ ownerUserId: userId, workspaceId: null, marker: "nmlast", shared: false });

    const other = { ...MATCH, publicId: "nm_e2e_design_new", agency: { ...MATCH.agency, phone: "0212345678" } };
    const server: { matches: (typeof MATCH | typeof other)[] } = { matches: [MATCH] };
    await page.route("**/api/network-matches?**", (route) =>
      route.fulfill({ json: { ok: true, matches: server.matches } })
    );
    await page.route("**/api/property-inquiries/prepare", (route) =>
      route.fulfill({ status: 409, json: { ok: false, message: "모의 응답" } })
    );
    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);

    const ownRow = page.locator(`#match-property-${own.id}`);
    const firstRow = page.locator(`#ext-match-${MATCH.publicId}`);
    const otherRow = page.locator(`#ext-match-${other.publicId}`);
    const lastViewed = page.getByTestId("match-last-viewed");
    await expect(ownRow).toBeVisible({ timeout: 30_000 });
    await expect(firstRow).toBeVisible({ timeout: 30_000 });

    // 처음 결과 뒤에 들어온 협업 매물은 새 매칭으로 강조한다
    server.matches = [MATCH, other];
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(otherRow.getByText("새 매칭", { exact: true })).toBeVisible();

    // 전화 확인·채팅 문의는 선택으로 기록하지 않는다
    await firstRow.getByRole("button", { name: "협업업체 전화 확인" }).click();
    await page.getByTestId("network-phone-dialog").getByRole("button", { name: "닫기" }).click();
    await firstRow.getByTestId("network-card-chat").click();
    await expect(page.getByText("목록을 새로 확인해요.", { exact: false })).toBeVisible();
    await expect(lastViewed).toHaveCount(0);

    // 내 매물을 열고 닫아도 표시가 남는다
    await ownRow.getByTestId("property-card-facts").click();
    await expect(page.getByRole("heading", { name: "조건 매칭 · 매물" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ownRow.getByTestId("match-last-viewed")).toBeVisible();
    await expect(lastViewed).toHaveCount(1);

    // 협업 매물을 열면 마지막 한 장이 옮겨간다
    await firstRow.getByText("모의부동산").click();
    await expect(page.getByTestId("network-match-detail")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(firstRow.getByTestId("match-last-viewed")).toBeVisible();
    await expect(lastViewed).toHaveCount(1);

    // 다른 새 매칭 카드의 강조는 유지하고, 동작 줄이기에서는 움직임만 끈다
    const otherCard = otherRow.getByTestId("network-compact-card");
    const glow = () =>
      otherCard.evaluate((el) => {
        const style = getComputedStyle(el, "::after");
        return { shadow: style.boxShadow, animation: style.animationName, pointer: style.pointerEvents };
      });
    await expect(otherRow.getByText("새 매칭", { exact: true })).toBeVisible();
    expect(await glow()).toMatchObject({ pointer: "none" });
    expect((await glow()).animation).not.toBe("none");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await glow()).animation).toBe("none");
    expect((await glow()).shadow).toContain("inset");

    await page.evaluate(() => {
      document.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest('a[href^="tel:"]')) event.preventDefault();
      }, { capture: true, once: true });
    });
    await otherRow.getByRole("link", { name: "협업업체 전화" }).click();
    await expect(otherRow.getByText("새 매칭", { exact: true })).toHaveCount(0);
    await expect(firstRow.getByTestId("match-last-viewed")).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
  }
});

for (const width of [320, 430]) {
  test(`협업 매칭 카드 ${width}px: 제외 배경은 가로로 밀 때만 카드 본문 높이 안에서 보인다`, async ({ page }) => {
    const user = uniqueUser("nmdesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      if (!userId) throw new Error("no user id");
      const { id } = await insertCustomer({ ownerUserId: userId, name: "김민수" });

      const refresh = { gate: undefined as Promise<void> | undefined };
      await page.route("**/api/network-matches?**", async (route) => {
        const gate = refresh.gate;
        if (gate) await gate;
        await route.fulfill({ json: { ok: true, matches: gate ? [] : [MATCH] } });
      });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);

      const row = page.locator(`#ext-match-${MATCH.publicId}`);
      const card = row.getByTestId("network-compact-card");
      const left = row.getByTestId("swipe-action-left");
      const right = row.getByTestId("swipe-action-right");
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
      // V2: 짧은 지역·공실 입주는 채팅·전화 버튼 왼쪽에 붙고, 하단 제외 버튼 터치 영역은 잘리지 않는다
      expect(await expectCardInfoLayout(card)).toBe("beside");
      await expectExcludeButtonInside(card);
      const amount = await card.getByTestId("network-card-amount").boundingBox();
      const callArea = await card.getByTestId("list-card-actions").boundingBox();
      expect(amount && callArea && amount.y >= callArea.y + callArea.height - 0.6).toBeTruthy();
      expect(await card.getByTestId("network-card-amount").evaluate((n) => getComputedStyle(n).fontSize)).toBe(width <= 340 ? "17px" : "20px");
      await expect(left).toBeHidden();
      await expect(right).toBeHidden();

      const start = await card.getByText("공실").boundingBox();
      if (!start) throw new Error("no drag start");
      const x = start.x + start.width / 2;
      const y = start.y + start.height / 2;

      // 세로 끌기 중에는 배경이 드러나지 않는다
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - 60, { steps: 6 });
      await expect(left).toBeHidden();
      await expect(right).toBeHidden();
      await page.mouse.up();

      for (const [dx, shown, hidden] of [
        [-80, left, right],
        [80, right, left],
      ] as const) {
        await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const from = await card.getByText("공실").boundingBox();
        if (!from) throw new Error("no drag start");
        const fx = from.x + from.width / 2;
        const fy = from.y + from.height / 2;
        await page.mouse.move(fx, fy);
        await page.mouse.down();
        await page.mouse.move(fx + dx, fy, { steps: 8 });
        await expect(shown).toBeVisible();
        await expect(hidden).toBeHidden();
        const bg = await shown.boundingBox();
        const body = await card.boundingBox();
        expect(bg && body && Math.abs(bg.y - body.y) <= 1 && Math.abs(bg.height - body.height) <= 1).toBeTruthy();
        await page.mouse.up();

        await expect(page.getByText("이 매칭을 제외할까요?")).toBeVisible();
        await page.getByRole("button", { name: "취소", exact: true }).click();
        await expect(page.getByText("이 매칭을 제외할까요?")).toBeHidden();
        await expect(shown).toBeHidden();
        await expect(card).toBeVisible();
      }

      const gate = Promise.withResolvers<void>();
      refresh.gate = gate.promise;
      const refreshRequest = page.waitForRequest((request) => request.url().includes("/api/network-matches?"));
      try {
        await page.reload({ waitUntil: "domcontentloaded" });
        await refreshRequest;
        await expect(card).toBeVisible();
      } finally {
        gate.resolve();
      }
      await expect(card).toHaveCount(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
