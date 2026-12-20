import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { fillAgendaDateTime } from "./formHelpers";
import { futureYmd, getAppAuth, loginViaUi, prepareAppPage, purgeE2eUser,
  requireE2eBackendEnv, serviceSupabase, signupViaUi, uniqueUser } from "./helpers";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function capture(page: Page, info: TestInfo, tag: string) {
  for (const width of [320, 360, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(tag + "-" + width + ".png"), animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 820 });
}

test("일정 저장 이후에만 비공개로 추가하고 부분 실패·응답 유실·재접속에 원본을 보존한다", async ({page}, info) => {
  requireE2eBackendEnv(test);
  test.setTimeout(90000);
  const user = uniqueUser("ksave");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("테스트 계정 확인 실패");
    await prepareAppPage(page);
    const db = serviceSupabase();
    const read = async (table: string) => {
      const { data, error } = await db.from(table).select("*").eq("user_id", userId!);
      if (error) throw error;
      return data!;
    };
    const listings = () => read("listed_properties");
    const schedules = () => read("schedules");
    const customers = await read("customers");
    const before = await listings();
    const beforeSchedules = await schedules();
    const click = (name: string) => button(page,name).click();
    await page.setViewportSize({width:390,height:820});
    await page.goto("/schedules/new");
    await click("직접 입력");
    await page.getByRole("button", {name:/1\. 고객 방문일정/}).click();
    await page.getByLabel("고객 연락처 (선택)").fill("01012345678");
    await fillAgendaDateTime(page, futureYmd(6), "14:00");
    const addresses = ["서울 강동구 천호동 301-7", "서울 강동구 성내동 312-8"];
    for (const address of addresses) {
      await click("＋ 직접 입력");
      await click("내매물");
      await click("매매");
      await page.getByRole("button",{name:/그 외/}).click();
      await click("토지");
      await page.getByLabel("매매가 (만원)").fill("40000");
      await page.getByLabel("매물 주소 (필수)").fill(address);
      await page.getByLabel("임차인 연락처").fill("010-2222-3333");
      await page.getByLabel("임대인 연락처").fill("010-5555-6666");
      const toggle = page.getByRole("switch",{name:"내 매물 목록에도 저장"});
      await expect(toggle).not.toBeChecked();
      await toggle.check();
      await expect(page.getByRole("region",{name:"내 매물 등록 전 확인"})).toContainText("일치하는 매물 후보가 없어요");
      await click("방문 매물 추가");
    }
    const scheduleUrl = "**/rest/v1/schedules*";
    const listingUrl = "**/rest/v1/listed_properties*";
    let rejectSchedule = true;
    await page.route(scheduleUrl, route => {
      if (route.request().method() !== "POST" || !rejectSchedule) return route.fallback();
      rejectSchedule = false;
      return route.fulfill({status:400,json:{message:"일정 실패 검증"}});
    });
    await click("일정 저장");
    await expect(page.getByText(/일정 실패 검증/).first()).toBeVisible();
    expect(await listings()).toEqual(before);
    expect(await schedules()).toEqual(beforeSchedules);
    await click("일정 저장");
    await expect(button(page,"정보 확인")).toHaveCount(2);
    const schedule = (await schedules()).find(r => !beforeSchedules.some(b => b.id === r.id))!;
    expect(schedule.payload.properties).toHaveLength(2);
    expect(await listings()).toEqual(before);
    await capture(page,info,"batch");
    await button(page,"정보 확인").first().click();
    await expect(button(page,"비공개로 등록")).toBeVisible();
    await capture(page,info,"review");
    await click("나중에 하기");
    expect(await listings()).toEqual(before);
    await button(page,"정보 확인").first().click();
    let posts = 0;
    await page.route(listingUrl, async route => {
      if (route.request().method() !== "POST") return route.fallback();
      posts++;
      if (posts === 1) {
        const response = await route.fetch();
        expect(response.ok()).toBeTruthy();
        return route.abort("connectionclosed");
      }
      if (posts === 2) return route.abort("internetdisconnected");
      return route.fallback();
    });
    await button(page,"비공개로 등록").evaluate(el => {
      if (el instanceof HTMLButtonElement) { el.click(); el.click(); }
    });
    const saved = page.getByRole("link",{name:/등록 완료/});
    await expect(saved).toHaveCount(1);
    expect(posts).toBe(1);
    const first = (await listings()).find(r => !before.some(b => b.id === r.id))!;
    expect(first).toMatchObject({workspace_shared:false, network_shared:false, payload:{
      address:addresses[0], tenantPhone:"010-2222-3333", landlordPhone:"010-5555-6666",
      deposit:40000, workspaceShared:false, partnerAgencyShared:false,
    }});
    expect(first.payload.visitContactPhone).toBeUndefined();
    expect(first.payload.arriveTime).toBeFalsy();
    await click("정보 확인");
    await click("비공개로 등록");
    await expect(page.getByText(/등록을 확인하지 못했어요/)).toBeVisible();
    expect(await listings()).toHaveLength(before.length+1);
    const detail = "/schedules/"+schedule.id;
    await page.goto(detail);
    await page.reload();
    await click("내 매물 등록 확인");
    await expect(saved).toHaveCount(1);
    await click("정보 확인");
    await click("비공개로 등록");
    await expect(saved).toHaveCount(2);
    expect(posts).toBe(3);
    const after = await listings();
    expect(after).toHaveLength(before.length+2);
    expect(after).toContainEqual(first);
    expect((await schedules()).find(r=>r.id===schedule.id)).toEqual(schedule);
    expect(await read("customers")).toEqual(customers);
  } finally {
    await purgeE2eUser(userId);
  }
});
