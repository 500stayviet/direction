import {test,expect,type Page,type Locator} from "@playwright/test";
import {fillAgendaDateTime} from "./formHelpers";
import {getAppAuth,loginViaUi,prepareAppPage,purgeE2eUser,requireE2eBackendEnv,signupViaUi,uniqueUser,futureYmd,insertSchedule} from "./helpers";
import {writeFileSync,mkdirSync} from "node:fs";

const dir=process.env.SCHEDULE_EVIDENCE;
if(dir)mkdirSync(dir,{recursive:true});
const widths=[320,360,390,412,430];
const btn=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
async function capture(page:Page,label:string){
 if(dir)await page.screenshot({path:dir+"/"+label+".png",animations:"disabled"});
}
async function withUser(page:Page,run:(id:string)=>Promise<void>){
 requireE2eBackendEnv(test);
 const user=uniqueUser("e2e");
 await signupViaUi(page,user);
 await loginViaUi(page,user);
 const id=(await getAppAuth(page))?.user?.id;
 if(!id)throw Error("로그인 실패");
 try{await prepareAppPage(page);await run(id);}finally{await purgeE2eUser(id);}
}
async function form(page:Page){
 await page.goto("/schedules/new");
 await btn(page,"직접 입력").click();
 await btn(page,"1. 고객 방문일정").click();
 await fillAgendaDateTime(page,futureYmd(15),"14:00");
 await btn(page,"방문 장소 · 메모 추가").click();
}
const frames=(page:Page)=>page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));

// 입력 전에만 화면 중앙으로 가져와 사용자가 누를 수 있게 한다. 높이를 줄인 뒤에는 앱만 스크롤한다.
async function checkFields(page:Page,area:Locator,save:string,label:string,minCount:number){
 const controls=area.locator("input:visible:not([type=checkbox],[type=radio],[type=button],[readonly],[disabled]), textarea:visible:not([readonly],[disabled])");
 const count=await controls.count();
 expect(count).toBeGreaterThanOrEqual(minCount);
 const results=[];
 for(const width of widths){
   for(let i=0;i<count;i++){
     const field=controls.nth(i);
     await page.setViewportSize({width,height:820});
     await frames(page);
     await field.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
     await field.click();
     const height=820-(i%2?280:340);
     await page.setViewportSize({width,height});
     await frames(page);
     const button=btn(page,save);
     const geometry=async()=>{
       const box=await button.boundingBox();
       if(!box)throw Error("저장 버튼 없음");
       return field.evaluate((el,bar)=>{
         const rect=el.getBoundingClientRect();
         const sheet=el.closest(".app-scroll")?.getBoundingClientRect();
         const x=rect.left+rect.width/2;
         const clear=[rect.top+2,rect.bottom-2].every(y=>document.elementFromPoint(x,y)===el);
         const top=sheet?.top??0;
         const bottom=Math.min(innerHeight,bar.y,sheet?.bottom??innerHeight);
         return {name:el.getAttribute("aria-label")||el.getAttribute("placeholder")||el.tagName,
           fieldTop:rect.top,fieldBottom:rect.bottom,top,bottom,
           ok:document.activeElement===el&&clear&&rect.top>=top-0.5&&rect.bottom<=bottom+0.5&&bar.y+bar.height<=innerHeight};
       },box);
     };
     await expect.poll(geometry,{message:label+" "+width+" #"+i}).toMatchObject({ok:true});
     results.push({width,height,i,...await geometry()});
     if(await field.evaluate(el=>el.tagName==="TEXTAREA")){
       await page.keyboard.type("QA");
       expect((await geometry()).ok).toBe(true);
       await capture(page,label+"-"+width);
     }
     await field.blur();
   }
 }
 await page.setViewportSize({width:390,height:820});
 if(dir)writeFileSync(dir+"/"+label+".json",JSON.stringify(results,null,2));
}

test("키보드가 열린 방문 등록·수정 / 고객·메모·직접 입력 시트",async({page})=>{
 test.setTimeout(240000);
 await page.setViewportSize({width:390,height:820});
 await withUser(page,async uid=>{
   const {id}=await insertSchedule({ownerUserId:uid,visitDate:futureYmd(21),guestName:"수정 고객",scheduleKind:"visit",payloadPatch:{notes:"수정 메모"}});
   const main=page.locator("main form").first();
   await page.goto("/schedules/"+id);
   await btn(page,"수정").click();
   await expect(page.getByLabel("방문 장소 · 메모")).toBeVisible();
   await checkFields(page,main,"수정 완료","edit",3);
   await form(page);
   await checkFields(page,main,"일정 저장","memo",3);
   await btn(page,"＋ 직접 입력").click();
   await btn(page,"월세").click();
   await btn(page,"원룸").click();
   await btn(page,"내매물").click();
   await page.getByRole("button",{name:/상세 정보/}).click();
   const sheet=page.locator("div:has(> [data-sheet-drag-handle]) > .app-scroll").last();
   await checkFields(page,sheet,"방문 매물 추가","sheet",10);
   await btn(page,"공동중개").click();
   await checkFields(page,sheet,"방문 매물 추가","joint",10);
 });
});

test("날짜와 목록 위치 복귀 / 상단 뒤로·브라우저·수정·완료·삭제·등록",async({page})=>{
 await page.setViewportSize({width:390,height:820});
 await withUser(page,async uid=>{
   const date=futureYmd(25);
   const title="선택한 날짜";
   for(const n of [10,14,17,20,25,29,30,31,32,33,34,35,36,37,38,39]){
     await insertSchedule({ownerUserId:uid,visitDate:futureYmd(n),guestName:n===25?title:"기준 "+n,scheduleKind:"visit",payloadPatch:{notes:"방문 메모"}});
   }
   await page.goto("/schedules");
   const view=page.locator("[data-agenda-scroll]");
   const day=(d:string)=>page.locator('[data-agenda-date="'+d+'"]');
   const row=(d:string)=>day(d).locator("[data-agenda-row]").first();
   const offset=(d:string)=>day(d).evaluate(e=>e.getBoundingClientRect().top-e.closest("[data-agenda-scroll]")!.getBoundingClientRect().top);
   const arrow=page.getByRole("link",{name:"뒤로",exact:true});
   await expect(row(date)).toBeVisible();
   await page.evaluate(()=>document.fonts.ready);
   await frames(page);
   await row(date).evaluate(e=>e.scrollIntoView({block:"center"}));
   await frames(page);
   const top=await offset(date);
   const scroll=await view.evaluate(e=>e.scrollTop);
   expect(scroll).toBeGreaterThan(100);
   await capture(page,"date-selected");
   const positions=[];
   for(const action of ["back","browser","edit","complete","delete"]){
     const d=action==="delete"?futureYmd(29):date;
     const before=await offset(d);
     await row(d).click();
     await expect(btn(page,"수정")).toBeVisible();
     if(action==="edit"){
       await btn(page,"수정").click();
       await page.getByLabel("방문 장소 · 메모").fill("수정 메모");
       await btn(page,"수정 완료").click();
       await expect(btn(page,"수정")).toBeVisible();
     }
     if(action==="complete"){
       await btn(page,"일정 완료").click();
       await expect(btn(page,"복구/수정")).toBeVisible();
     }
     if(action==="delete"){
       await btn(page,"삭제").click();
       await btn(page,"영구 삭제").click();
     }else if(action==="browser")await page.goBack();
     else await arrow.click();
     await expect(page).toHaveURL(/\/schedules$/);
     await expect(day(d)).toBeVisible();
     await expect.poll(async()=>Math.abs(await offset(d)-before)).toBeLessThanOrEqual(1);
     await frames(page);
     const after=await offset(d);
     expect(Math.abs(after-before)).toBeLessThanOrEqual(1);
     if(action==="complete"||action==="delete")await expect(row(d)).toHaveCount(0);
     else expect(await view.evaluate(e=>e.scrollTop)).toBe(scroll);
     positions.push({action,d,before,after,scroll:await view.evaluate(e=>e.scrollTop)});
     await capture(page,"date-"+action);
   }
   expect(top).toBeGreaterThan(0);
   await form(page);
   await page.getByLabel("고객명",{exact:true}).fill("새 날짜 선택");
   await btn(page,"일정 저장").click();
   await expect(page).toHaveURL(/\/schedules$/);
   const target=futureYmd(15);
   await expect(row(target)).toContainText("새 날짜 선택");
   await expect.poll(async()=>Math.abs(await offset(target))).toBeLessThanOrEqual(1);
   await capture(page,"date-created");
   if(dir)writeFileSync(dir+"/dates.json",JSON.stringify(positions,null,2));
 });
});

test("화면 높이가 그대로인 모바일 브라우저의 키보드 모사",async({page})=>{
 await page.setViewportSize({width:390,height:820});
 await withUser(page,async()=>{
   await form(page);
   async function resize(height:number){
     await page.evaluate(h=>{
       const vp=window.visualViewport!;
       Object.defineProperty(vp,"height",{configurable:true,value:h});
       vp.dispatchEvent(new Event("resize"));
     },height);
     await frames(page);
   }
   const memo=page.getByLabel("방문 장소 · 메모");
   await memo.click();
   await resize(490);
   async function above(field:Locator,name:string){
     await expect.poll(async()=>{
       const f=await field.boundingBox(),bar=await btn(page,name).boundingBox();
       return !!(bar&&f&&bar.y+bar.height<=490&&f.y>=0&&f.y+f.height<bar.y);
     }).toBe(true);
   }
   await above(memo,"일정 저장");
   await capture(page,"viewport-memo");
   await resize(820);
   await btn(page,"＋ 직접 입력").click();
   await btn(page,"월세").click();
   await btn(page,"원룸").click();
   await btn(page,"내매물").click();
   await page.getByRole("button",{name:/상세 정보/}).click();
   const detail=page.getByLabel("메모 (선택)",{exact:true});
   await detail.click();
   await resize(490);
   await above(detail,"방문 매물 추가");
   await capture(page,"viewport-sheet");
 });
});

test("지난 일정 펼침과 검색 결과의 날짜도 복원",async({page})=>{
 await page.setViewportSize({width:390,height:700});
 await withUser(page,async uid=>{
   for(let n=1;n<=12;n++){
     await insertSchedule({ownerUserId:uid,visitDate:futureYmd(-n),guestName:"과거 방문 "+n,scheduleKind:"visit"});
   }
   await page.goto("/schedules");
   const toggle=page.locator("[data-agenda-history-toggle]");
   const search=page.getByLabel("일정 검색");
   const arrow=page.getByRole("link",{name:"뒤로",exact:true});
   await toggle.click();
   for(const n of [2,4]){
     if(n===4)await search.fill("과거 방문");
     const day=page.locator('[data-agenda-record-date="'+futureYmd(-n)+'"]');
     if(n===4)await expect(page.locator("[data-agenda-record-date]")).toHaveCount(12);
     await expect(day).toBeVisible();
     await day.evaluate(el=>el.scrollIntoView({block:"center"}));
     await frames(page);
     const offset=()=>day.evaluate(el=>el.getBoundingClientRect().top);
     const top=await offset();
     await day.locator("[data-agenda-row]").click();
     await arrow.click();
     await expect(toggle).toHaveAttribute("aria-expanded","true");
     if(n===4){
       await expect(search).toHaveValue("과거 방문");
       await expect(page.locator("[data-agenda-record-date]")).toHaveCount(12);
     }
     await expect.poll(async()=>Math.abs(await offset()-top)).toBeLessThanOrEqual(1);
   }
 });
});
