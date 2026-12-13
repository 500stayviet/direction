import {expect,test} from "@playwright/test";
import {getAppAuth,loginViaUi,prepareAppPage,purgeE2eUser,requireE2eBackendEnv,signupViaUi,uniqueUser,futureYmd} from "./helpers";

test("일정 직접입력 및 중복 합치기, 다음 주 일정",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agenda");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  await page.goto("/navi");
  await expect(page.locator("[data-agenda-date]")).toHaveCount(7);
  await expect(page.getByText("일정 없음",{exact:true})).toHaveCount(7);
  await expect(page.getByText("저장된 일정이 없습니다.",{exact:true})).toHaveCount(0);
  const date=futureYmd(10);
  for(const [i,title] of ["사무실 회의","은행 방문"].entries()){
   await page.goto("/schedules/new");
   await page.getByRole("button",{name:"직접 입력"}).click();
   await page.getByRole("button",{name:"6. 기타일정"}).click();
   await page.getByLabel("일정명").fill(title);
   await page.getByLabel("날짜",{exact:true}).fill(date);
   await page.getByLabel("시작시간").fill("14:00");
   await page.getByRole("button",{name:"일정 저장"}).click();
   if(i===1){
    await expect(page.getByText("중복 일정이 있습니다.")).toBeVisible();
    await expect(page.getByText(/사무실 회의/)).toBeVisible();
    await page.getByRole("button",{name:"합치기",exact:true}).click();
   }
   await expect(page).toHaveURL(/\/navi$/);
  }
  await expect(page.getByRole("heading",{name:"일정리스트"})).toBeVisible();
  const a=page.locator("[id^=list-navi-]").filter({hasText:"사무실 회의"});
  const b=page.locator("[id^=list-navi-]").filter({hasText:"은행 방문"});
  await expect(a).toBeVisible();await expect(b).toBeVisible();
  expect(await a.evaluate((el)=>el.parentElement?.innerText)).toContain("은행 방문");
  await expect(page.locator(`[data-agenda-date="${date}"]`)).toBeVisible();
  await expect(page.getByRole("heading",{name:"이후 일정"})).toHaveCount(0);
 }finally{await purgeE2eUser(userId);}
});

test("대화형 일정은 확인 전에 저장하지 않고 직접 입력으로도 전환",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agchat");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  await page.getByRole("button",{name:"대화로 입력"}).click();
  await page.getByRole("button",{name:"음성 끄기"}).click();
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  const input=page.getByPlaceholder("메시지 입력");
  await input.fill("팀 회의");await input.press("Enter");
  await input.fill(futureYmd(10)+" 14:00");await input.press("Enter");
  await expect(page.getByRole("button",{name:"저장",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"직접 입력으로 변경"}).click();
  await expect(page.getByLabel("일정명")).toHaveValue("팀 회의");
  await expect(page.getByLabel("시작시간")).toHaveValue("14:00");
  await page.getByRole("button",{name:"일정 저장"}).click();
  await expect(page).toHaveURL(/\/navi$/);
  await expect(page.getByText("팀 회의")).toBeVisible();
 }finally{await purgeE2eUser(userId);}
});
