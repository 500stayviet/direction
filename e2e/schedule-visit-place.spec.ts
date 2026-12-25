import {test,expect,type Page} from "@playwright/test";
import {fillAgendaDateTime} from "./formHelpers";
import {getAppAuth,loginViaUi,prepareAppPage,purgeE2eUser,requireE2eBackendEnv,signupViaUi,uniqueUser,futureYmd,insertSchedule,insertCustomer,serviceSupabase} from "./helpers";
import {writeFileSync,mkdirSync} from "node:fs";
import {randomUUID} from "node:crypto";
import type {Schedule} from "../src/lib/types";

test.use({launchOptions:{ignoreDefaultArgs:["--hide-scrollbars"],args:["--disable-features=OverlayScrollbar","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"]}});
const widths=[320,360,390,412,430,1280];
const dir=process.env.SCHEDULE_EVIDENCE;
if(dir)mkdirSync(dir,{recursive:true});
const btn=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
async function capture(p:Page,label:string){
 if(dir) await p.screenshot({path:dir+"/"+label+".png",animations:"disabled"});
}
async function newForm(p:Page,other=false){
 await p.goto("/schedules/new");
 await btn(p,"직접 입력").click();
 await btn(p,other?"6. 기타일정":"1. 고객 방문일정").click();
 await fillAgendaDateTime(p,futureYmd(other?13:12),"14:00");
}
test("방문 시트의 실제 스크롤 폭과 모든 요소의 좌우 경계",async({browser,baseURL})=>{
 test.setTimeout(240000);
 requireE2eBackendEnv(test);
 const context=await browser.newContext({baseURL,viewport:{width:412,height:820}});
 const page=await context.newPage();
 if(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.NEXT_PUBLIC_SUPABASE_URL??""))throw Error("격리 DB 전용");
 const user=uniqueUser("e2e");
 let uid:string|undefined;
 const results:{name:string;width:number;mode:string;bar:number;content:number;scroll:number;gap:number;bad:unknown[];count:number}[]=[];
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);uid=(await getAppAuth(page))?.user?.id;
  if(!uid) throw Error("no user");
  await insertCustomer({ownerUserId:uid,name:"시트 검증"});
  await prepareAppPage(page);
  const measure=async(name:string,title:string)=>{
   const heading=page.getByRole("heading",{name:title,exact:true});
   await expect(heading).toBeVisible();
   const body=page.locator("div:has(> [data-sheet-drag-handle]) > .app-scroll").last();
   await expect(body).toBeVisible();
   await page.evaluate(()=>document.fonts.ready);
   for(const width of widths)for(const mode of ["hidden","visible"]){
    await page.setViewportSize({width,height:width===1280?920:820});
    const result=await body.evaluate(async(el,mode)=>{
     if(!(el instanceof HTMLElement))throw Error("시트 본문이 없습니다");
     el.style.overflowY="scroll";
     el.style.setProperty("scrollbar-width",mode==="visible"?"thin":"none","important");
     el.scrollTop=0;
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
     const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
     const edge=rect.left+el.clientWidth-parseFloat(style.paddingRight);
     const nodes=Array.from(el.querySelectorAll<HTMLElement>("*")).filter(e=>e.getClientRects().length&&e.getBoundingClientRect().width>0);
     const right=Math.max(...nodes.map(e=>e.getBoundingClientRect().right));
     const bad=nodes.filter(e=>{const b=e.getBoundingClientRect();return b.right>edge+0.5||b.left<rect.left-0.5}).map(e=>[e.tagName,e.getAttribute("aria-label"),e.className.toString().slice(0,35),e.getBoundingClientRect().right-edge]);
     return {bodyWidth:rect.width,bar:el.offsetWidth-el.clientWidth,content:el.clientWidth,scroll:el.scrollWidth,right,edge,gap:rect.right-right,count:nodes.length,bad};
    },mode);
    results.push({name,width,mode,...result});
    await capture(page,name+"-"+mode+"-"+width);
   }
  };
  await newForm(page);await btn(page,"＋ 직접 입력").click();
  await measure("direct","방문 매물 직접 입력");
  await btn(page,"월세").last().click();await btn(page,"원룸").click();await btn(page,"신규매물").click();
  await page.getByRole("button",{name:/상세 정보/}).click();
  await measure("expanded","방문 매물 직접 입력");
  await newForm(page);await btn(page,"고객 불러오기").click();await measure("customer","고객 불러오기");
  await newForm(page);await btn(page,"방문 매물 불러오기").click();await measure("picker","방문 매물 불러오기");
  expect(results).toHaveLength(widths.length*2*4);
  for(const m of results){
   const label=[m.name,m.width,m.mode].join(" ");
   expect(m.count,label).toBeGreaterThan(0);
   expect(m.bad,label).toEqual([]);
   expect(m.scroll,label).toBeLessThanOrEqual(m.content);
   // 모바일 겹침형 막대는 clientWidth를 줄이지 않는다. 5px 트랙을 침범하지 않아야 한다.
   expect(m.gap-m.bar,label).toBeGreaterThanOrEqual(5);
   if(m.mode==="hidden")expect(m.bar,label).toBe(0);
   else expect(m.bar,label).toBeGreaterThan(0);
  }
 }finally{
  if(dir)writeFileSync(dir+"/measure.json",JSON.stringify(results,null,2));
  await context.close();await purgeE2eUser(uid);
 }
});
async function formViews(page:Page,tag:string,field:ReturnType<Page["locator"]>){
 await expect(field).toBeVisible();
 if(!dir)return;
 for(const width of widths){
  await page.setViewportSize({width,height:width===1280?920:820});
  await field.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  await capture(page,tag+"-"+width);
 }
}
test("방문 장소, 기존 자료 보존, 매물 없는 상담과 기타 장소",async({page})=>{
 requireE2eBackendEnv(test);
 if(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.NEXT_PUBLIC_SUPABASE_URL??""))throw Error("격리 DB 전용");
 const user=uniqueUser("e2e");
 let uid:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);uid=(await getAppAuth(page))?.user?.id;
  if(!uid)throw Error("no user");
  const db=serviceSupabase();
  const {id:customerId}=await insertCustomer({ownerUserId:uid,name:"일정 검증"});
  const {id}=await insertSchedule({ownerUserId:uid,scheduleKind:"visit",visitDate:futureYmd(15),customerId,payloadPatch:{location:"중개사무소 상담실",notes:"계약 조건 문의"}});
  const read=async()=>{
   const {error,data}=await db.from("schedules").select("payload").eq("id",id).eq("user_id",uid!).single();
   if(error)throw error;
   return data.payload;
  };
  const before=await read();
  await prepareAppPage(page);await page.goto("/schedules/"+id);
  const memo=page.locator("textarea").last();
  const summary=page.getByRole("region",{name:"일정 메모",exact:true});
  const fold=summary.getByRole("button",{name:"펼치기",exact:true});
  await expect(fold).toHaveAttribute("aria-expanded","false");
  await formViews(page,"old-detail",summary);
  await fold.click();
  const closeMemo=summary.getByRole("button",{name:"접기",exact:true});
  await expect(closeMemo).toHaveAttribute("aria-expanded","true");
  await expect(summary.locator("p").last()).toHaveCSS("white-space","pre-wrap");
  await closeMemo.click();
  await expect(fold).toHaveAttribute("aria-expanded","false");
  await expect(summary.locator("p").last()).toHaveJSProperty("textContent","중개사무소 상담실\n계약 조건 문의");
  await expect(page.getByText("장소",{exact:true})).toHaveCount(0);
  await expect(page.getByText("계약 조건 문의",{exact:true})).toHaveCount(0);
  expect(await read()).toEqual(before);
  await btn(page,"수정").click();
  await formViews(page,"old-edit",memo);
  expect(await read()).toEqual(before);
  await expect(memo).toHaveValue("중개사무소 상담실\n계약 조건 문의");
  await expect(page.getByText("장소 (선택)",{exact:true})).toHaveCount(0);
  await memo.fill("장소: 중개사무소 상담실\n계약 조건 변경");
  await btn(page,"수정 완료").click();
  await expect(btn(page,"수정")).toBeVisible();
  const saved=await read();
  expect(saved.location).toBeFalsy();
  expect(saved.visitPlaceInNotes).toBe(true);
  expect(saved.notes).toBe("중개사무소 상담실\n계약 조건 변경");
  const stable=(row:Record<string,unknown>)=>Object.fromEntries(Object.entries(row).filter(([k])=>!["location","notes","visitPlaceInNotes","updatedAt"].includes(k)));
  expect(stable(saved)).toEqual(stable(before));
  await page.goto("/schedules/"+id);
  await btn(page,"수정").click();
  await expect(memo).toHaveValue(saved.notes);
  await newForm(page);
  const addMemo=btn(page,"일정 메모 추가");
  await formViews(page,"new",addMemo);
  const sizes=[];
  for(const width of widths){
   await page.setViewportSize({width,height:820});
   await page.evaluate(()=>document.fonts.ready);
   const size=await addMemo.evaluate(button=>{
    const text=button.lastChild!;
    const range=document.createRange();
    range.selectNodeContents(text);
    const bounds=button.getBoundingClientRect();
    const label=range.getBoundingClientRect();
    return {lines:range.getClientRects().length,height:bounds.height,left:bounds.left,right:bounds.right,
     labelRight:label.right,overflow:button.scrollWidth-button.clientWidth};
   });
   expect(size.lines).toBe(1);
   expect(size.height).toBe(44);
   expect(size.labelRight).toBeLessThanOrEqual(size.right);
   expect(size.left).toBeGreaterThanOrEqual(0);
   expect(size.right).toBeLessThanOrEqual(width);
   expect(size.overflow).toBeLessThanOrEqual(0);
   sizes.push({width,...size});
  }
  if(dir)writeFileSync(dir+"/memo-widths.json",JSON.stringify(sizes,null,2));
  await page.getByLabel("고객명",{exact:true}).fill("상담 고객");
  await addMemo.click();
  await expect(page.getByLabel("일정 메모")).toHaveAttribute("placeholder","방문 장소나 메모를 입력하세요");
  await expect(page.getByText("장소 (선택)",{exact:true})).toHaveCount(0);
  await memo.fill("중개사무소 상담실");
  await formViews(page,"consult",memo);
  await btn(page,"일정 저장").click();
  await expect(page).toHaveURL(/\/schedules$/);
  const byKind=async(kind:string)=>{
   const {error,data}=await db.from("schedules").select("payload").eq("user_id",uid!).neq("id",id);
   if(error)throw error;
   return data.find(s=>s.payload.scheduleKind===kind)?.payload;
  };
  expect(await byKind("visit")).toMatchObject({properties:[],guestName:"상담 고객",notes:"중개사무소 상담실"});
  expect((await byKind("visit")).location).toBeFalsy();
  await newForm(page,true);
  await expect(page.getByText("장소 (선택)",{exact:true})).toHaveCount(0);
  await page.getByLabel("일정 내용",{exact:true}).fill("회의실에서 서류 전달");
  await formViews(page,"other",page.getByLabel("일정 내용",{exact:true}));
  await page.getByLabel("일정명",{exact:true}).fill("회의");
  await btn(page,"일정 저장").click();
  await expect(page).toHaveURL(/\/schedules$/);
  expect((await byKind("other")).notes).toBe("회의실에서 서류 전달");
 }finally{await purgeE2eUser(uid)}
});


test("접두어가 저장된 방문과 종류 없는 옛 방문은 한 영역에서만 표시하고 열람 시 쓰지 않는다",async({page})=>{
 requireE2eBackendEnv(test);
 if(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.NEXT_PUBLIC_SUPABASE_URL??""))throw Error("격리 DB 전용");
 const user=uniqueUser("e2e");
 let uid:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);uid=(await getAppAuth(page))?.user?.id;
  if(!uid)throw Error("no user");
  await prepareAppPage(page);
  const db=serviceSupabase();
  for(const kind of ["visit",undefined] as const){
   const original="장소: 상담실 입구\n회의 장소: 사무실\n장소: 다음 방문";
   const text="상담실 입구\n회의 장소: 사무실\n장소: 다음 방문";
   const {id}=await insertSchedule({ownerUserId:uid,scheduleKind:kind,visitDate:futureYmd(kind?17:18),
    guestName:"방문 확인",payloadPatch:{notes:original,...(kind?{properties:[]}:{location:"상담실 입구"})}});
   const read=async()=>{
    const {data,error}=await db.from("schedules").select("payload").eq("user_id",uid!).eq("id",id).single();
    if(error)throw error;
    return data.payload;
   };
   const before=await read();
   await page.goto("/schedules/"+id);
   const region=page.getByRole("region",{name:"일정 메모",exact:true});
   await expect(region).toHaveCount(1);
   await expect(region.locator("p").last()).toHaveJSProperty("textContent",text);
   await expect(page.getByText("장소",{exact:true})).toHaveCount(0);
   await btn(page,"수정").click();
   const editor=page.getByRole("textbox",{name:"일정 메모",exact:true});
   await expect(editor).toHaveValue(text);
   expect(await read()).toEqual(before);
   if(!kind)continue;
   await btn(page,"수정 완료").click();
   await expect(region.locator("p").last()).toHaveJSProperty("textContent",text);
   const saved=await read();
   expect(saved.notes).toBe(text);
   expect(saved.location).toBeFalsy();
   await page.goto("/schedules");
   const row=page.locator('[data-agenda-row="'+id+'"]');
   await expect(row).toContainText("상담실 입구");
   await expect(row).not.toContainText("다음 방문");
   await page.getByLabel("일정 검색").fill("상담실 입구");
   await expect(row).toBeVisible();
   await row.click();
   await expect(region.locator("p").last()).toHaveJSProperty("textContent",text);
  }
 }finally{await purgeE2eUser(uid);}
});

test("완료 방문의 일반 수정은 완료와 경로를 유지하고 명시적인 복원만 완료를 푼다",async({page})=>{
 requireE2eBackendEnv(test);
 if(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.NEXT_PUBLIC_SUPABASE_URL??""))throw Error("격리 DB 전용");
 const user=uniqueUser("e2e");
 let uid:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);uid=(await getAppAuth(page))?.user?.id;
  if(!uid)throw Error("no user");
  const db=serviceSupabase();
  const read=async(id:string)=>{
   const {data,error}=await db.from("schedules").select("payload").eq("id",id).eq("user_id",uid!).single();
   if(error)throw error;
   return data.payload as Schedule;
  };
  const one=await insertSchedule({ownerUserId:uid,scheduleKind:"visit",visitDate:futureYmd(16),
   guestName:"검증 고객",payloadPatch:{visitCompleted:true,notes:"원래 메모"}});
  const base=(await read(one.id)).properties[0];
  const properties=[base,{...base,id:randomUUID(),address:base.address+"-2",arriveTime:"14:45",visitManualTime:true},
   {...base,id:randomUUID(),address:base.address+"-3",arriveTime:"15:15"}];
  // 다시 계산한 추정값과 같아질 수 없는 저장 경로로 회귀를 확인한다.
  const routeSummary=[{fromIndex:0,toIndex:1,distanceKm:12.3,durationMin:37},
   {fromIndex:1,toIndex:2,distanceKm:8.7,durationMin:29}];
  const many=await insertSchedule({ownerUserId:uid,scheduleKind:"visit",visitDate:futureYmd(17),
   guestName:"검증 고객",payloadPatch:{visitCompleted:true,notes:"원래 메모",properties,routeSummary}});
  await prepareAppPage(page);
  const memo=page.getByRole("textbox",{name:"일정 메모",exact:true});
  const snapshots=[];
  for(const {id} of [one,many]){
   const path="/schedules/"+id;
   const before=await read(id);
   await page.goto(path);
   await expect(page.getByText(/완료된 일정/)).toBeVisible();
   await btn(page,"수정").click();
   await expect(memo).toHaveValue("원래 메모");
   await memo.fill("수정 메모");
   await btn(page,"수정 완료").click();
   await expect(btn(page,"수정")).toBeVisible();
   await page.goto(path);
   await expect(page.getByText(/완료된 일정/)).toBeVisible();
   await expect(page.getByText("수정 메모",{exact:true})).toBeVisible();
   await expect(page.getByRole("region",{name:"일정 메모",exact:true}).getByRole("button")).toHaveCount(0);
   const edited=await read(id);
   const expected={properties:before.properties,routeSummary:before.routeSummary,guestName:before.guestName,
    visitDate:before.visitDate,visitTime:before.visitTime,notes:"수정 메모"};
   expect(edited).toMatchObject({...expected,visitCompleted:true});
   expect(edited.properties).toEqual(before.properties);
   if(id===one.id)await btn(page,"복구/수정").click();
   else await page.goto(path+"?from=schedules&restore=1");
   await expect(memo).toHaveValue("수정 메모");
   await btn(page,"일정 저장").click();
   await expect(btn(page,"일정 완료")).toBeVisible();
   await page.goto(path);
   await expect(btn(page,"일정 완료")).toBeVisible();
   await expect(page.getByText(/완료된 일정/)).toHaveCount(0);
   const restored=await read(id);
   expect(restored).toMatchObject({...expected,visitCompleted:false});
   expect(restored.properties).toEqual(before.properties);
   snapshots.push([before,edited,restored].map(s=>({completed:s.visitCompleted,stops:s.properties.length,
    times:s.properties.map(p=>p.arriveTime),route:s.routeSummary})));
  }
  if(dir)writeFileSync(dir+"/completed.json",JSON.stringify(snapshots,null,2));
 }finally{await purgeE2eUser(uid)}
});
