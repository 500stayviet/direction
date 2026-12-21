import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { pickPropertyAddress } from "./formHelpers";
import {
  getAppAuth, loginViaUi, prepareAppPage, purgeE2eUser,
  requireE2eBackendEnv, serviceSupabase, signupViaUi, uniqueUser,
} from "./helpers";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const unit = (page: Page) => page.locator("[data-registration-unit-address]");
const none = (page: Page) => unit(page).getByRole("checkbox",{name:"없음",exact:true});
const building = (page: Page) => unit(page).getByLabel("건물명", {exact:true});

async function fillProperty(page: Page, main: string, name = "") {
  const click = (text: string) => button(page,text).click();
  await page.goto("/properties/new");
  await click("직접 입력");
  await click("전세");
  await click("원룸");
  await click("1개");
  await page.getByLabel("평형 평",{exact:true}).fill("8");
  await click("다음");
  await page.getByPlaceholder(/1억/).fill("23000");
  await page.getByPlaceholder("예) 10",{exact:true}).fill("8");
  await click("다음");
  await pickPropertyAddress(page,{main});
  await expect(none(page)).toBeChecked();
  await expect(building(page)).toHaveCount(0);
  if (name) {
    await none(page).uncheck();
    await building(page).fill(name);
  }
  await unit(page).getByText("동 없음",{exact:true}).click();
  await click("다음");
  await page.getByText("협의가능",{exact:true}).click();
  for (const choice of ["불가","불가","불가","무","없음"]) await button(page,choice).last().click();
  await click("임차인");
  await page.getByPlaceholder("예) 010-1234-5678").first().fill("01000009876");
  await click("다음");
  await click("다음");
  await click("입력 내용 확인");
  await click("매물등록하기");
  await expect(page.getByRole("heading",{name:"공유 범위 선택"})).toBeVisible();
  await expect(page.getByRole("switch",{name:"협업업체에 공유"})).toHaveAttribute("aria-checked","false");
}

async function register(page: Page) {
  await button(page,"등록하기").click();
  await expect(page.getByText("등록이 완료되었습니다")).toBeVisible();
  await expect(page).toHaveURL(/\/properties(?:\?.*)?$/);
}

test("매물등록: 팀 없으면 팀 선택 없이 저장, 수정으로 건물명 추가·삭제 후 재열기", async ({page})=>{
  requireE2eBackendEnv(test);
  const user=uniqueUser("prop"), db=serviceSupabase();
  let uid:string|undefined;
  try {
    await signupViaUi(page,user);
    await loginViaUi(page,user);
    uid=(await getAppAuth(page))!.user.id;
    await prepareAppPage(page);
    await fillProperty(page,"7802");
    await expect(page.getByRole("switch",{name:"팀에 공유"})).toHaveCount(0);
    await register(page);
    const read=async()=>{
      const {data,error}=await db.from("listed_properties").select("id,payload").eq("user_id",uid!).single();
      expect(error).toBeNull();
      return data!;
    };
    const {id}=await read();
    for(const [index,name] of ["","봄빛빌",""].entries()){
      await expect.poll(async()=>(await read()).payload).toMatchObject({
        buildingName:name,unitAddress:{buildingNameNone:!name,buildingName:name,dongMode:"single"},
      });
      await page.goto("/properties/"+id);
      await button(page,"수정").click();
      await expect(none(page)).toBeChecked({checked:!name});
      if(name) {
        await expect(building(page)).toHaveValue(name);
        await none(page).check();
        await expect(building(page)).toHaveCount(0);
      } else {
        await expect(building(page)).toHaveCount(0);
        if (index===2) break;
        await none(page).uncheck();
        await expect(building(page)).toHaveValue("");
        await building(page).fill("봄빛빌");
      }
      await button(page,"변경사항 저장").click();
      await expect(button(page,"수정")).toBeVisible();
    }
  } finally { await purgeE2eUser(uid); }
});

test("매물등록: 팀이 있으면 공유 거절·동의 각각 저장, 건물명 유지", async ({page})=>{
  requireE2eBackendEnv(test);
  const user=uniqueUser("pteam"), db=serviceSupabase(), ws=randomUUID();
  let uid:string|undefined, peer:string|undefined;
  try {
    await signupViaUi(page,user);
    await loginViaUi(page,user);
    uid=(await getAppAuth(page))!.user.id;
    const created=await db.auth.admin.createUser({email:"peer"+randomUUID()+"@example.com",email_confirm:true,password:randomUUID()});
    peer=created.data.user!.id;
    expect((await db.from("workspaces").insert({id:ws,name:"두 사람",share_code:ws.slice(0,6).toUpperCase(),created_by:uid})).error).toBeNull();
    expect((await db.from("workspace_members").insert([
      {workspace_id:ws,user_id:uid,role:"owner"},{workspace_id:ws,user_id:peer,role:"member"},
    ])).error).toBeNull();
    await prepareAppPage(page);
    for(const shared of [false,true]){
      const main=shared?"7813":"7812";
      await fillProperty(page,main,"은빛빌");
      const team=page.getByRole("switch",{name:"팀에 공유"});
      await expect(team).toHaveAttribute("aria-checked","false");
      if(shared) await team.click();
      await register(page);
      const rows=await db.from("listed_properties").select("payload,workspace_shared").eq("user_id",uid!);
      expect(rows.data?.find(r=>r.payload.address.includes(main))).toMatchObject({
        workspace_shared:shared, payload:{unitAddress:{buildingNameNone:false,buildingName:"은빛빌"}},
      });
    }
  } finally {
    await db.from("workspaces").delete().eq("id",ws);
    await purgeE2eUser(uid);
    await purgeE2eUser(peer);
  }
});
