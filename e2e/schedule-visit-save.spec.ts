import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { fillAgendaDateTime } from "./formHelpers";
import { futureYmd, getAppAuth, insertSchedule, loginViaUi, prepareAppPage, purgeE2eUser,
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
      await click("신규매물");
      await button(page,"매매").last().click();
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
    const badges=page.locator("[data-visit-property] [data-loaded-badge]");
    await expect(badges).toHaveText(["내 매물","미등록"]);
    // 첫 매물은 이미 연결돼서 남은 직접 입력 한 건만 나온다
    await click("내 매물로 등록하기");
    await click("정보 확인");
    await click("비공개로 등록");
    await expect(saved).toHaveCount(1);
    expect(posts).toBe(3);
    await click("일정으로 돌아가기");
    await expect(badges).toHaveText(["내 매물","내 매물"]);
    await click("수정");
    await expect(page.locator("[data-visit-slot] [data-loaded-badge]")).toHaveText(["내 매물","내 매물"]);
    const after = await listings();
    expect(after).toHaveLength(before.length+2);
    expect(after).toContainEqual(first);
    // 등록한 두 칸은 원본과 연결되고 칸 ID·순서는 그대로다
    const linked=(await schedules()).find(r=>r.id===schedule.id)!.payload.properties;
    expect(linked.map((p:{id:string})=>p.id)).toEqual(schedule.payload.properties.map((p:{id:string})=>p.id));
    expect(linked.map((p:{listedFromId?:string})=>p.listedFromId).sort()).toEqual(
      after.filter(r=>!before.some(b=>b.id===r.id)).map(r=>r.id).sort());
    expect(await read("customers")).toEqual(customers);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("직접 입력한 공동중개 매물을 등록하면 출처가 상세·수정·불러오기에 반영된다",async({page})=>{
  requireE2eBackendEnv(test);
  const user=uniqueUser("schjoint");
  let owner:string|undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page,user);
    await loginViaUi(page,user);
    owner=(await getAppAuth(page))!.user.id;
    const {id}=await insertSchedule({
      ownerUserId:owner!,visitDate:futureYmd(7),scheduleKind:"visit",guestName:"방문 고객",
      propertyPatch:{visitScheduleOnly:true,visitPriceKnown:true,address:"서울 강동구 천호동 301-7",roomType:"토지",
        dealType:"매매",deposit:40000,hasPartnerAgency:true,partnerAgency:{name:"솔빛부동산",phone:"01000000001",dong:"천호동"}},
    });
    await page.setViewportSize({width:320,height:740});
    await page.goto("/schedules/"+id);
    const badges=page.locator("[data-visit-property] [data-loaded-badge]");
    await expect(badges).toHaveText(["미등록"]);
    await button(page,"내 매물로 등록하기").click();
    await button(page,"정보 확인").click();
    await button(page,"비공개로 등록").click();
    await expect(page.getByRole("link",{name:/등록 완료/})).toBeVisible();
    await button(page,"일정으로 돌아가기").click();
    await expect(badges).toHaveText(["내 매물"]);
    await button(page,"수정").click();
    await expect(page.locator("[data-visit-slot] [data-loaded-badge]")).toHaveText(["내 매물"]);
    await button(page,"방문 매물 불러오기").click();
    await page.getByRole("tab",{name:/내 매물/}).click();
    const row=page.getByRole("group",{name:/카드/}).filter({hasText:"301-7"});
    // 불러오기 목록은 원본 매물 카드를 쓴다 — 배지 대신 `내 매물` 탭과 등록자 `나`로 구분한다.
    await expect(row).toContainText(/·\s*나/);
  }finally{await purgeE2eUser(owner)}
});

test("두 탭이 동시에 등록해도 한 건만 남고 영구 삭제 후 같은 방문 건을 되살리지 않는다", async ({ page }) => {
  requireE2eBackendEnv(test);
  test.setTimeout(90000);
  const user = uniqueUser("kdouble");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("테스트 계정 확인 실패");
    const db = serviceSupabase();
    const address = "서울 강동구 천호동 301-7";
    const { id } = await insertSchedule({
      ownerUserId:userId, visitDate:futureYmd(7), scheduleKind:"visit", guestName:"검증",
      propertyPatch:{ visitScheduleOnly:true, visitPriceKnown:true, address, roomType:"토지",
        dealType:"매매", deposit:40000, tenantPhone:"", visitContactPhone:"01022223333" },
    });
    const read = async (table: string) => {
      const {data,error} = await db.from(table).select("*").eq("user_id", userId!);
      if (error) throw error;
      return data!;
    };
    const original = (await read("schedules")).find(row => row.id === id);
    const initial = await read("listed_properties");
    const other = await page.context().newPage();
    const tabs = [page, other];
    const review = async (tab: Page) => {
      await tab.goto("/schedules/" + id);
      await button(tab, "내 매물로 등록하기").click();
      await button(tab, "정보 확인").click();
      await expect(button(tab, "비공개로 등록")).toBeVisible();
    };
    const requests: string[] = [];
    const gate = Promise.withResolvers<void>();
    await Promise.all(tabs.map(async tab => {
      await prepareAppPage(tab);
      await tab.route("**/rest/v1/listed_properties*", async route => {
        if (route.request().method() === "POST") {
          requests.push(route.request().postDataJSON().id);
          if (requests.length === 2) gate.resolve();
          await gate.promise;
        }
        return route.fallback();
      });
      await review(tab);
    }));
    await Promise.all(tabs.map(tab => button(tab,"비공개로 등록").click()));
    await Promise.all(tabs.map(tab => expect(tab.getByRole("link",{name:/등록 완료/})).toHaveCount(1)));
    const after = await read("listed_properties");
    expect(after).toHaveLength(initial.length+1);
    const saved = after.find(row => !initial.some(old => old.id === row.id))!;
    expect(requests).toEqual([saved.id, saved.id]);
    expect(saved.payload).toMatchObject({address, tenantPhone:"01022223333"});
    const slotOf = async () => (await read("schedules")).find(row => row.id === id)!.payload.properties[0];
    await expect.poll(async () => (await slotOf()).listedFromId).toBe(saved.id);
    expect((await slotOf()).id).toBe(original!.payload.properties[0].id);
    await other.close();
    await page.goto("/properties/" + saved.id);
    await button(page,"삭제").click();
    await button(page,"영구 삭제").click();
    await expect(page).toHaveURL(/\/properties$/);
    expect(await read("listed_properties")).toEqual(initial);
    // 연결된 칸은 다시 등록할 수 없고, 삭제한 매물로 안내한다
    await page.goto("/schedules/" + id);
    await expect(page.locator("[data-visit-gone]")).toHaveCount(1);
    await expect(button(page,"내 매물로 등록하기")).toHaveCount(0);
    expect(requests).toEqual([saved.id,saved.id]);
    expect(await read("listed_properties")).toEqual(initial);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 화면에서 따로 등록한 같은 주소 매물은 물어보고 연결한다", async ({ page }, info) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("klink");
  let userId: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))!.user.id;
    const db = serviceSupabase();
    const address = "서울 강동구 천호동 301-7";
    const now = new Date().toISOString();
    const listedId = "prop_link_" + Date.now();
    const { error } = await db.from("listed_properties").insert({ id: listedId, user_id: userId, created_at: now, updated_at: now,
      payload: { id: listedId, createdAt: now, updatedAt: now, address, roomNo: "", roomType: "토지", dealType: "매매", deposit: 55000 } });
    if (error) throw error;
    const { id } = await insertSchedule({ ownerUserId: userId, visitDate: futureYmd(7), scheduleKind: "visit", guestName: "방문 고객",
      propertyPatch: { visitScheduleOnly: true, visitPriceKnown: true, address, roomNo: "", roomType: "토지", dealType: "매매", deposit: 40000 } });
    const slot = async () => (await db.from("schedules").select("payload").eq("user_id", userId!).eq("id", id).single()).data!.payload.properties[0];

    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/schedules/" + id);
    await button(page, "같은 주소의 내 매물이 있어요 · 연결하기").click();
    await page.screenshot({ path: info.outputPath("link-ask-320.png"), animations: "disabled" });
    await button(page, "그대로 두기").click();
    expect((await slot()).listedFromId).toBeUndefined();
    await button(page, "같은 주소의 내 매물이 있어요 · 연결하기").click();
    await button(page, "연결하기").click();
    await expect.poll(async () => (await slot()).listedFromId).toBe(listedId);
    expect((await slot()).deposit).toBe(55000);
    await expect(page.locator("[data-visit-property] [data-loaded-badge]")).toHaveText(["내 매물"]);
    await expect(button(page, "내 매물로 등록하기")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("link-done-320.png"), animations: "disabled" });
  } finally {
    await purgeE2eUser(userId);
  }
});
