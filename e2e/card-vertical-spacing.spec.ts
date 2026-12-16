import { expect, test, type Page } from "@playwright/test";
import { fillAgendaDateTime } from "./formHelpers";
import {
  futureYmd,
  getAppAuth,
  insertCustomer,
  insertSharedProperty,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";
import { expectCardInfoLayout, expectExcludeButtonInside } from "./cardSpacingAsserts";

/**
 * V2 카드 세로 간격 — 기존 디자인 검사에 넣기 어려운 사례.
 * 같은 가상 데이터로 좌우 배치·버튼·글자 크기는 그대로이고 세로 공백만 줄었는지 본다.
 */
test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of [320, 360, 390, 430]) {
  test(`고객 목록 ${width}px: 입주일 버튼 옆/아래 배치·긴 지역·배지·금액 간격`, async ({ page }) => {
    const user = uniqueUser("cvspace");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 900 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      if (!userId) throw new Error("no user id");
      // 단일 입주일 + 짧은 지역(넓은 화면에서 버튼 옆에 붙는 사례)
      const short = await insertCustomer({ ownerUserId: userId, name: "짧은", roomType: "원룸",
        preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"], moveInFrom: futureYmd(40), moveInTo: futureYmd(40) });
      // 긴 기간(좁은 화면에서 버튼 아래로 내려가는 사례)
      const range = await insertCustomer({ ownerUserId: userId, name: "기간", roomType: "원룸",
        preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"], moveInFrom: futureYmd(40), moveInTo: futureYmd(75) });
      // 긴 지역 — 글 묶음이 버튼보다 길면 입주일은 그 바로 아래
      const long = await insertCustomer({ ownerUserId: userId, name: "긴지역", roomType: "원룸", preferredGus: ["강동구"],
        preferredDongs: ["강동구|성내동", "강동구|천호동", "강동구|암사동", "강동구|명일동"], moveInFrom: futureYmd(40), moveInTo: futureYmd(40) });
      await prepareAppPage(page);
      await page.goto("/customers");

      for (const { id, expectWide, expectNarrow } of [
        { id: short.id, expectWide: "beside", expectNarrow: null },
        { id: range.id, expectWide: "beside", expectNarrow: "below" },
        { id: long.id, expectWide: null, expectNarrow: "after-text" },
      ] as const) {
        const card = page.locator(`#list-customer-${id}`);
        await expect(card).toBeVisible({ timeout: 30_000 });
        await card.scrollIntoViewIfNeeded();
        const placement = await expectCardInfoLayout(card);
        expect(placement).not.toBeNull();
        if (width === 430 && expectWide) expect(placement).toBe(expectWide);
        // 긴 지역은 부가정보 행까지 있어야 글 묶음이 버튼(44px)보다 길어진다
        const hasFacts = (await card.getByTestId("customer-card-facts").count()) > 0;
        if (width === 320 && expectNarrow && (expectNarrow !== "after-text" || hasFacts)) expect(placement).toBe(expectNarrow);

        // 글자 크기·전화 버튼 기준점 불변
        const preferred = card.getByTestId("customer-card-preferred");
        const phone = card.getByRole("link", { name: /^전화 걸기/ });
        expect(await preferred.evaluate((n) => getComputedStyle(n).fontSize)).toBe("17px");
        const pBox = await preferred.boundingBox();
        const phoneBox = await phone.boundingBox();
        expect(pBox && phoneBox && Math.abs(pBox.y - phoneBox.y) <= 1 && phoneBox.width >= 44 && phoneBox.height >= 44).toBeTruthy();

        // 배지 → 금액 → 등록 정보는 붙어서 이어지고 금액은 배지와 겹치지 않는다
        const badges = card.getByTestId("list-condition-badges");
        const budget = card.getByTestId("customer-card-budget");
        const meta = card.getByTestId("customer-card-meta");
        const bBox = await badges.boundingBox();
        const amountBox = await budget.boundingBox();
        const metaBox = await meta.boundingBox();
        expect(bBox && amountBox && amountBox.y >= bBox.y + bBox.height - 0.6).toBeTruthy();
        expect(amountBox && metaBox && metaBox.y >= amountBox.y + amountBox.height - 0.6 &&
          metaBox.y - amountBox.y - amountBox.height <= 2).toBeTruthy();
        expect(await budget.evaluate((n) => getComputedStyle(n).fontSize)).toBe(width <= 340 ? "17px" : "20px");
        // 배지 크기·가로 간격은 그대로(12px, 18px 높이)
        const chipsOk = await badges.locator("span:not(.sr-only)").evaluateAll((els) =>
          els.length > 0 && els.every((el) => getComputedStyle(el).fontSize === "12px" && el.getBoundingClientRect().height === 18));
        expect(chipsOk).toBeTruthy();
        // 카드 본체 최소 높이 96px 유지
        expect((await card.locator("article").boundingBox())!.height).toBeGreaterThanOrEqual(96);
      }
      await noHorizontalOverflow(page);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

for (const width of [320, 390]) {
  test(`상세 매칭 ${width}px: 내 매물·내 고객 카드 배치와 하단 제외 버튼 터치 영역`, async ({ page }) => {
    const user = uniqueUser("cvmatch");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 900 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      if (!userId) throw new Error("no user id");
      const customer = await insertCustomer({ ownerUserId: userId, name: "매칭간격", preferredDongs: ["강동구|천호동"] });
      const own = await insertSharedProperty({ ownerUserId: userId, workspaceId: null, marker: "cvmatch", shared: false });
      await prepareAppPage(page);

      // 고객 상세 → 내 매물 (PropertyListCard 목록형 + 제외 버튼)
      await page.goto(`/customers/${customer.id}`);
      const propertyRow = page.locator(`#match-property-${own.id}`);
      await expect(propertyRow).toBeVisible({ timeout: 30_000 });
      await propertyRow.scrollIntoViewIfNeeded();
      expect(await expectCardInfoLayout(propertyRow)).not.toBeNull();
      await expectExcludeButtonInside(propertyRow);
      // 제외 버튼은 좌측, 등록 정보는 우측 — 기존 정렬 유지
      const exclude = await propertyRow.getByTestId("match-exclude-button").boundingBox();
      const article = await propertyRow.locator("article").boundingBox();
      expect(exclude && article && exclude.x < article.x + article.width / 2).toBeTruthy();

      // 매물 상세 → 내 고객 (CustomerListCard 목록형 + 제외 버튼)
      await page.goto(`/properties/${own.id}`);
      const customerRow = page.locator(`#match-customer-${customer.id}`);
      await expect(customerRow).toBeVisible({ timeout: 30_000 });
      await customerRow.scrollIntoViewIfNeeded();
      await expectCardInfoLayout(customerRow);
      await expectExcludeButtonInside(customerRow);
      await noHorizontalOverflow(page);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

test("팀 묶음 카드: 주소·등록 건수 배치 유지, 펼친 등록자 목록 선택·전화 동작", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
  const memberId = (await getAppAuth(pair.memberPage))?.user?.id;
  // 이 테스트가 만든 매물 ID만 보관해 finally 에서 해당 건만 제거한다
  const createdPropertyIds: string[] = [];
  try {
    if (!ownerId) throw new Error("owner auth missing");
    const first = await insertSharedProperty({ ownerUserId: ownerId, workspaceId: pair.ws.workspaceId, marker: "cvteam1", shared: true });
    createdPropertyIds.push(first.id);
    const second = await insertSharedProperty({ ownerUserId: ownerId, workspaceId: pair.ws.workspaceId, marker: "cvteam2", shared: true });
    createdPropertyIds.push(second.id);
    // 같은 호실로 묶이도록 두 건 모두 같은 address·unitAddress를 지정한다(가상 데이터)
    const admin = serviceSupabase();
    for (const id of [first.id, second.id]) {
      const { data, error } = await admin.from("listed_properties").select("payload").eq("id", id).single();
      if (error || !data) throw new Error(`load property: ${error?.message}`);
      const { error: updateError } = await admin.from("listed_properties").update({
        payload: {
          ...(data.payload as Record<string, unknown>),
          address: first.address,
          unitAddress: { dongMode: "single", floorKind: "above", ho: "101" },
        },
      }).eq("id", id);
      if (updateError) throw new Error(`update property: ${updateError.message}`);
    }

    const page = pair.memberPage;
    await page.setViewportSize({ width: 360, height: 900 });
    await prepareAppPage(page);
    await page.goto("/properties");
    const count = page.getByRole("button", { name: /등록 2건/ });
    await expect(count).toBeVisible({ timeout: 30_000 });
    const group = page.locator("[id^=list-property-]").filter({ has: count });
    const layout = group.getByTestId("property-card-address-layout");
    const actions = await group.getByTestId("property-card-actions").boundingBox();
    const address = await group.getByTestId("property-card-address").boundingBox();
    const countBox = await count.boundingBox();
    // 상단 동작 버튼은 우측 상단, 등록 건수 버튼 터치 영역 44px 유지, 주소·버튼과 겹치지 않음
    expect(actions && address && Math.abs(actions.y - address.y) <= 1.5).toBeTruthy();
    expect(countBox && countBox.height >= 44).toBeTruthy();
    expect(await layout.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();

    // 펼친 등록자 목록: 이름·저장일 → 거래·금액이 붙어서 이어지고 행 전체를 누를 수 있다
    await count.click();
    // Modal 은 dialog 역할이 없으므로 "등록 2건" 제목이 속한 시트 내부의 ul·li 로 한정한다
    const title = page.getByRole("heading", { name: "등록 2건", exact: true });
    await expect(title).toBeVisible();
    const sheet = title.locator("xpath=ancestor::div[contains(@class,'animate-in')][1]");
    // slide-up 전환이 끝난 뒤 측정한다
    await sheet.evaluate((el) =>
      Promise.all(el.getAnimations().filter((a) => (a as CSSAnimation).animationName?.includes("slide-up")).map((a) => a.finished))
    );
    const list = sheet.locator("ul");
    await expect(list).toHaveCount(1);
    const rows = list.locator("li");
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      await expect(row.locator('a[href="tel:01012345678"]')).toHaveCount(1);
      const open = row.locator("button").first();
      const box = await open.boundingBox();
      expect(box && box.height >= 44).toBeTruthy();
      const name = open.locator("div > span").first();
      const line = open.locator("p");
      const nameBox = await name.boundingBox();
      const lineBox = await line.boundingBox();
      expect(nameBox && lineBox && lineBox.y >= nameBox.y + nameBox.height - 0.6 && lineBox.y - nameBox.y - nameBox.height <= 4).toBeTruthy();
      const phoneBox = await row.locator('a[href="tel:01012345678"]').boundingBox();
      expect(phoneBox && phoneBox.height >= 44).toBeTruthy();
    }
    await rows.first().locator("button").first().click();
    await expect(page).toHaveURL(new RegExp(`/properties/(${first.id}|${second.id})(?:[/?#]|$)`));
  } finally {
    const cleanupErrors: string[] = [];
    try {
      await pair.ownerCtx.close();
      await pair.memberCtx.close();
    } catch (err) {
      cleanupErrors.push(`close contexts: ${String(err)}`);
    }
    const admin = serviceSupabase();
    try {
      // 1) 이 테스트가 만든 매물 2건: 워크스페이스·소유자·ID 조건으로 먼저 제거
      if (ownerId && createdPropertyIds.length > 0) {
        const { error } = await admin
          .from("listed_properties")
          .delete()
          .in("id", createdPropertyIds)
          .eq("workspace_id", pair.ws.workspaceId)
          .eq("user_id", ownerId);
        if (error) cleanupErrors.push(`delete properties: ${error.message}`);
      }
      // 2) 이 테스트가 만든 단일 워크스페이스 행만 id + created_by 조건으로 제거(created_by RESTRICT 해소)
      if (ownerId) {
        const { error } = await admin
          .from("workspaces")
          .delete()
          .eq("id", pair.ws.workspaceId)
          .eq("created_by", ownerId);
        if (error) cleanupErrors.push(`delete workspace: ${error.message}`);
      }
    } finally {
      // 3) 워크스페이스 정리 성공 여부와 무관하게 기존 두 계정 정리를 반드시 실행
      await purgeE2eUser(memberId);
      await purgeE2eUser(ownerId);
    }
    for (const [label, id] of [["member", memberId], ["owner", ownerId]] as const) {
      if (!id) continue;
      const { data, error } = await admin.auth.admin.getUserById(id);
      if (error) {
        const notFound =
          (error as { status?: number }).status === 404 ||
          (error as { code?: string }).code === "user_not_found";
        if (!notFound) cleanupErrors.push(`verify ${label} auth user: ${error.message}`);
      } else if (data?.user) {
        cleanupErrors.push(`${label} auth user still exists`);
      }
    }
    if (ownerId) {
      const { data, error } = await admin.from("workspaces").select("id").eq("id", pair.ws.workspaceId);
      if (error) cleanupErrors.push(`verify workspace: ${error.message}`);
      else if (data && data.length > 0) cleanupErrors.push("workspace still exists");
    }
    if (cleanupErrors.length > 0) throw new Error(`team cleanup failed: ${cleanupErrors.join("; ")}`);
  }
});

test("일정: 기본형 고객 카드 정보 간격과 방문 매물 결과 행 체크·해제·스크롤", async ({ page }) => {
  const user = uniqueUser("cvsched");
  let userId: string | undefined;
  try {
    await page.setViewportSize({ width: 360, height: 800 });
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const customer = await insertCustomer({ ownerUserId: userId, name: "일정간격" });
    for (let i = 0; i < 9; i += 1) {
      await insertSharedProperty({ ownerUserId: userId, workspaceId: null, marker: `cvsched${i}`, shared: false });
    }
    await prepareAppPage(page);

    // 고객에서 시작한 일정 등록 — 기본형 카드(목록형으로 바뀌지 않음)
    await page.goto(`/schedules/new?customerId=${customer.id}`);
    const header = page.getByTestId("customer-card-conditions").first();
    await expect(header).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("list-card-info")).toHaveCount(0);
    // 거래·유형 → 금액·연락처 → 선호지역: 정보 사이 4px(기존 6px), 글자 크기 그대로
    const headerGap = await header.evaluate((el) => {
      const money = el.nextElementSibling!;
      const amount = money.querySelector("p");
      return { gap: money.getBoundingClientRect().top - el.getBoundingClientRect().bottom, font: amount ? getComputedStyle(amount).fontSize : null };
    });
    expect(Math.abs(headerGap.gap - 4)).toBeLessThanOrEqual(0.6);
    if (headerGap.font) expect(headerGap.font).toBe("22px");
    const preferred = page.getByTestId("customer-card-preferred").first();
    if ((await preferred.count()) > 0) {
      const gap = await preferred.evaluate((el) => el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom);
      expect(Math.abs(gap - 4)).toBeLessThanOrEqual(0.6);
      expect(await preferred.evaluate((n) => getComputedStyle(n).fontSize)).toBe("14px");
    }

    // 방문 매물 선택 — 전체 매물 결과 행
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: /1\. 고객 방문일정/ }).click();
    await page.getByLabel("고객명", { exact: true }).fill("방문 간격");
    await fillAgendaDateTime(page, futureYmd(3), "14:00");
    await page.getByRole("button", { name: /방문 매물 스케줄 만들기/ }).click();
    const rows = page.getByTestId("visit-property-row");
    await expect(rows.first()).toBeVisible({ timeout: 30_000 });
    expect(await rows.count()).toBeGreaterThanOrEqual(9);
    for (const row of (await rows.all()).slice(0, 3)) {
      const m = await row.evaluate((el) => {
        const lines = el.querySelectorAll(":scope > span > span");
        const a = lines[0].getBoundingClientRect();
        const b = lines[1].getBoundingClientRect();
        const box = (el.querySelector("input") as HTMLInputElement).getBoundingClientRect();
        const r = el.getBoundingClientRect();
        return { gap: b.top - a.bottom, height: r.height, boxInside: box.top >= r.top && box.bottom <= r.bottom, font: getComputedStyle(el).fontSize };
      });
      // 주소 바로 아래 부가정보, 행 터치 높이 40px 이상, 체크박스 행 안
      expect(m.gap).toBeGreaterThanOrEqual(-0.6);
      expect(m.gap).toBeLessThanOrEqual(0.6);
      expect(m.height).toBeGreaterThanOrEqual(40);
      expect(m.boxInside).toBeTruthy();
      expect(m.font).toBe("13px");
    }
    // 체크 → 방문 순서 추가, 해제 → 제거
    const first = rows.first().getByRole("checkbox");
    await first.check();
    await expect(page.getByText(/방문 순서 · 1\//)).toBeVisible();
    await first.uncheck();
    await expect(page.getByText(/방문 순서 ·/)).toHaveCount(0);
    // 결과 목록은 자체 스크롤 — 마지막 행까지 내려가 선택할 수 있다
    const list = rows.first().locator("xpath=..");
    const scrollable = await list.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(scrollable).toBeTruthy();
    const last = rows.last();
    await last.scrollIntoViewIfNeeded();
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await last.getByRole("checkbox").check();
    await expect(page.getByText(/방문 순서 · 1\//)).toBeVisible();
    await noHorizontalOverflow(page);
  } finally {
    await purgeE2eUser(userId);
  }
});
