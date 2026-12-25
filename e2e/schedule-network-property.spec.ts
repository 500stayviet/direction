import { test, expect } from "@playwright/test";
import { fillAgendaDateTime } from "./formHelpers";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "../src/lib/scheduleNetworkGate";
import {
  futureYmd, serviceSupabase, getAppAuth, insertCustomer, loginViaUi, prepareAppPage, purgeE2eUser,
  requireE2eBackendEnv, signupViaUi, uniqueUser,
} from "./helpers";

// 실제 스위치 값을 따라 기대 화면을 고른다(꺼져 있으면 협업매물이 보이지 않아야 한다).
const enabled = SCHEDULE_NETWORK_PICKER_ENABLED;
const example = { publicId:"nm_p_a", region:"서울 강동구 성내동", roomType:"원룸",
  dealType:"전세", deposit:10000, monthlyRent:null, agency:{name:"한결부동산",phone:null} };

test("계약서·잔금은 본인 등록 고객만 조회하고 최신 공개 매물 한 건만 선택한다", async ({page,baseURL},info) => {
  test.skip(!baseURL || !["127.0.0.1","localhost"].includes(new URL(baseURL).hostname));
  requireE2eBackendEnv(test);
  test.setTimeout(110000);
  const user = uniqueUser("lookup");
  let userId: string | undefined;
  try {
    await signupViaUi(page,user);
    await loginViaUi(page,user);
    userId = (await getAppAuth(page))!.user.id;
    const { id } = await insertCustomer({ownerUserId:userId,name:"조회고객"});
    const button = (name:string) => page.getByRole("button",{name,exact:true});
    const card = page.locator("[data-agenda-property-card]");
    const row = page.getByRole("radio",{name:/한결부동산/});
    const confirm = button("이 매물로 선택");
    const requests: string[] = [];
    let mode: "ready"|"error"|"gone"|"empty"|"slow" = "ready";
    let release: (() => void) | undefined;
    await page.route("**/api/schedules/network-properties?*",async route => {
      const params = new URL(route.request().url()).searchParams;
      const pick = params.get("publicId");
      requests.push([params.get("scheduleKind"),params.get("customerId"),pick].join("/"));
      if (mode === "error" || (pick && mode === "gone"))
        return route.fulfill({status:mode === "error" ? 500 : 404,json:{ok:false}});
      if (pick && mode === "slow") await new Promise<void>(done => { release = done; });
      const matches = pick ? [{...example,deposit:9900}] : mode === "empty" ? [] :
        [example,{...example,publicId:"nm_p_b",agency:{name:"두번째중개",phone:null}}];
      await route.fulfill({json:{ok:true,matches}});
    });
    await prepareAppPage(page);
    const open = async (label:string, registered=true) => {
      await page.goto("/schedules/new");
      await button("직접 입력").click();
      await button(label).click();
      if (registered) {
        await button("고객 불러오기").click();
        await page.getByRole("tab",{name:/내 고객/}).click();
        await page.getByRole("radio",{name:/조회고객/}).click();
        await button("이 고객으로 선택").click();
      }
      await button("매물 불러오기").click();
      await expect(confirm).toBeVisible();
    };
    const shots = async (state:string) => {
      for (const width of [320,360,390,430,1440]) {
        await page.setViewportSize({width,height:width===1440?900:800});
        await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.screenshot({path:info.outputPath(state+"-"+width+".png"),animations:"disabled"});
      }
    };
    await open("2. 계약서 작성",false);
    await expect(page.getByText(/협업매물/)).toHaveCount(0);
    expect(requests).toEqual([]);
    for (const [kind,label] of [["contract","2. 계약서 작성"],["balance","3. 잔금일정"]]) {
      requests.length = 0;
      await open(label);
      await expect(page.getByRole("tab",{name:/매칭/})).toHaveAttribute("aria-selected","true");
      if (!enabled) {
        await shots(kind+"-off");
        await expect(page.getByText(/협업매물/)).toHaveCount(0);
        expect(requests).toEqual([]);
        continue;
      }
      await expect(row).toBeVisible();
      await expect(page.getByRole("tab",{name:/매칭 2/})).toBeVisible();
      await expect(confirm).toBeDisabled();
      await page.getByRole("radio",{name:/두번째중개/}).click();
      await row.click();
      await expect(page.getByRole("radio",{checked:true})).toHaveCount(1);
      await shots(kind+"-list");
      await confirm.click();
      await expect(card).toContainText("성내동");
      await expect(card).toContainText("원룸");
      await expect(card).toContainText("보증금 9,900만");
      await expect(card).toContainText("공동매물");
      await expect(button("일정 저장")).toBeEnabled();
      await expect(page.getByLabel("정확한 주소 (선택)")).toHaveValue("");
      await expect(page.getByLabel("부동산 상호 (선택)")).toHaveValue("한결부동산");
      expect(requests).toEqual([kind+"/"+id+"/",kind+"/"+id+"/nm_p_a"]);
      await shots(kind+"-selected");
      await button("매물 직접 입력으로 바꾸기").click();
      await expect(page.locator("#agenda-location")).toHaveValue("");
      await expect(page.getByLabel("공동중개 (선택)")).not.toBeChecked();
      await expect(button("일정 저장")).toBeEnabled();
    }
    if (!enabled) return;
    mode = "empty";
    await open("2. 계약서 작성");
    await expect(page.getByText("조건에 맞는 협업매물이 없습니다.")).toBeVisible();
    mode = "error";
    await open("2. 계약서 작성");
    await expect(page.getByText(/협업매물을 확인할 수 없습니다/)).toBeVisible();
    mode = "gone";
    await button("다시 시도").click();
    await row.click();
    await confirm.click();
    await expect(page.getByText(/공개 상태가 바뀌었어요/)).toBeVisible();
    await expect(card).toHaveCount(0);
    mode = "slow";
    await button("다시 시도").click();
    await row.click();
    requests.length=0;
    await confirm.dblclick();
    await expect.poll(()=>Boolean(release)).toBe(true);
    await expect(confirm).toBeDisabled();
    await button("닫기").last().click();
    release?.();
    await expect(confirm).toHaveCount(0);
    expect(requests).toEqual(["contract/"+id+"/nm_p_a"]);
    await expect(card).toHaveCount(0);

    // 실제 닫기 버튼으로만 모달을 닫는다. 오전 9시 전이나 이미 닫은 날에는 뜨지 않는다.
    await page.addLocatorHandler(page.locator("[data-upcoming-agenda]"), async () => {
      await button("닫기").filter({hasText:"×"}).click();
    });
    mode = "ready";
    await open("2. 계약서 작성");
    await row.click();
    await confirm.click();
    await fillAgendaDateTime(page,futureYmd(1),"14:00");
    await button("일정 저장").click();
    await expect(page).toHaveURL(/\/schedules$/);
    const db = serviceSupabase();
    const read = async () => {
      const {data,error} = await db.from("schedules").select("id,workspace_shared,payload")
        .eq("user_id",userId!).eq("payload->>customerId",id).single();
      expect(error).toBeNull();
      return data!;
    };
    const saved = await read();
    expect(saved.workspace_shared).toBe(false);
    expect(saved.payload.properties[0]).toMatchObject({visitExternalId:example.publicId,address:"",deposit:9900});
    mode = "gone";
    requests.length = 0;
    // 같은 탭의 일정 캐시보다 서버의 변경 사항이 우선하고, 편집에도 그대로 이어져야 한다.
    const notes = "다른 기기에서 변경한 메모";
    const updatedAt = new Date().toISOString();
    const changed = await db.from("schedules")
      .update({payload:{...saved.payload,notes,updatedAt},updated_at:updatedAt})
      .eq("user_id",userId!).eq("id",saved.id);
    expect(changed.error).toBeNull();
    await page.goto("/schedules/"+saved.id);
    await expect(page.getByText(notes,{exact:true})).toBeVisible();
    const navi = page.getByRole("button",{name:/^네비/});
    // 정확한 주소가 없으면 네비 버튼 대신 안내 문구만 보인다
    await expect(navi).toHaveCount(0);
    await expect(page.getByText("정확한 주소 입력 필요")).toBeVisible();
    await expect(page.getByText("보증금 9,900만")).toBeVisible();
    await expect(button("팀 공유하기")).toHaveCount(0);
    await button("수정").click();
    await expect(page.getByLabel("부동산 상호 (선택)")).toHaveValue("한결부동산");
    const exact = "서울 강동구 성내동 701-2";
    await page.getByLabel("정확한 주소 (선택)").fill(exact);
    await button("수정 완료").click();
    await expect(navi).toBeEnabled();
    await page.reload();
    await expect(navi).toBeEnabled();
    const edited = await read();
    expect(edited.workspace_shared).toBe(false);
    expect(edited.payload.notes).toBe(notes);
    expect(edited.payload.properties).toEqual([{...saved.payload.properties[0],address:exact}]);
    expect(requests).toEqual([]);
  } finally {
    if (userId) await purgeE2eUser(userId);
  }
});
