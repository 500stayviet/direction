import {expect,test,type Page,type Locator,type TestInfo} from "@playwright/test";
import {fillAgendaDateTime} from "./formHelpers";
import {getAppAuth,loginViaUi,prepareAppPage,purgeE2eUser,requireE2eBackendEnv,signupViaUi,uniqueUser,futureYmd,insertSchedule,insertCustomer,insertSharedProperty,serviceSupabase} from "./helpers";

async function capture(page:Page,info:TestInfo,tag:string,target:Locator){
 await expect(target).toBeVisible();
 for(const width of [320,360,390,430]){
  await page.setViewportSize({width,height:820});
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await target.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:info.outputPath(tag+"-"+width+".png"),animations:"disabled"});
 }
}

test.use({isMobile:true,hasTouch:true,viewport:{width:360,height:720}});
test("방문 매물 연락처와 모바일 배치",async({page},testInfo)=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("ksheet");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await page.goto("/schedules/new");
  await button("직접 입력").click();
  await page.getByRole("button",{name:/1\. 고객 방문일정/}).click();
  await page.getByLabel("고객 연락처 (선택)").fill("01012345678");
  await fillAgendaDateTime(page,futureYmd(4),"14:00");
  await button("＋ 직접 입력").click();
  const details=page.getByRole("button",{name:/상세 정보/});
  await button("신규매물").click();
  await button("월세").last().click();
  await button("원룸").click();
  await expect(details).toHaveAttribute("aria-expanded","false");
  await capture(page,testInfo,"A-input",button("자동 배정"));
  await page.getByLabel("보증금 (만원)").fill("1000");
  await page.getByLabel("월세 (만원)").fill("80");
  await page.getByLabel("매물 주소 (필수)").fill("천호동 45-12");
  await page.getByLabel("건물명").fill("그린하우스");
  await page.getByLabel("호실").fill("201호");
  await page.getByLabel("임차인 연락처").fill("010-2222-3333");
  await page.getByLabel("임대인 연락처").fill("010-5555-6666");
  await capture(page,testInfo,"A-own",details);
  await button("방문 매물 추가").click();
  await button("＋ 직접 입력").click();
  await button("월세").last().click();
  await page.getByRole("button",{name:/그 외/}).click();
  await button("상가").click();
  await page.getByLabel("보증금 (만원)").fill("3000");
  await page.getByLabel("월세 (만원)").fill("200");
  await page.getByLabel("매물 주소 (필수)").fill("성내동 301-7");
  await page.getByLabel("건물명").fill("검수빌");
  await page.getByLabel("호실").fill("301호");
  await page.getByLabel("부동산 상호 (선택)").fill("한결부동산");
  await page.getByLabel("연락처 (선택)",{exact:true}).fill("02-123-4567");
  await expect(page.getByLabel("임차인 연락처")).toHaveCount(0);
  await capture(page,testInfo,"A-joint",details);
  await button("방문 매물 추가").click();
  const first=button("1번 방문 매물 수정");
  await expect(first).toContainText("임차인 010-2222-3333 · 임대인 010-5555-6666");
  // 직접 입력한 일반 매물에는 원본 연결이 없다.
  await expect(first.locator("[data-loaded-badge]")).toHaveText("미등록");
  await expect(button("2번 방문 매물 수정").locator("[data-loaded-badge]")).toHaveText(["미등록"]);
  await capture(page,testInfo,"A-cards",first);
  await button("일정 저장").click();
  await expect(page).toHaveURL(/\/schedules$/);
  await page.locator("[id^=list-navi-]").filter({hasText:"010-1234-5678"}).click();
  const cards=page.locator("[data-visit-property]");
  await expect(cards).toHaveCount(2);
  await expect(cards.locator("h3")).toHaveText(["1번 매물","2번 매물"]);
  await expect(page.getByRole("link",{name:"현장 네비 시작"})).toHaveCount(0);
  await expect(cards.first().locator("[data-loaded-badge]")).toHaveText("미등록");
  await expect(cards.last().locator("[data-loaded-badge]")).toHaveText(["미등록"]);
  await expect(cards.first()).not.toContainText("010");
  await expect(cards.last()).toContainText("301호");
  await page.setViewportSize({width:320,height:720});
  const badges=cards.last().locator("[data-loaded-badge]");
  const [one]=await badges.evaluateAll(items=>items.map(el=>{
   const {right}=el.getBoundingClientRect();
   return {right,overflow:el.scrollWidth-el.clientWidth};
  }));
  await expect(badges).toHaveCount(1);
  expect(one.overflow).toBe(0);
  expect(one.right).toBeLessThanOrEqual(320);
  await capture(page,testInfo,"B-detail",cards.first());
  for(const i of [1,2]){
   const call=button(i+"번째 매물 전화");
   expect((await call.boundingBox())?.width).toBe(44);
   await call.click();
   const modal=page.locator("[data-visit-contacts]");
   await expect(modal.locator("a")).toHaveCount(i===1?2:1);
   await expect(modal.locator("a").first()).toHaveAttribute("href",i===1?"tel:01022223333":"tel:021234567");
   await capture(page,testInfo,"C-modal"+i,modal);
   await modal.getByRole("button",{name:"닫기"}).click();
  }
 }finally{await purgeE2eUser(userId);}
});

test("구버전 단일 연락처가 임차인으로 유지되고 임대인 추가 후 재저장된다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("kold");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  const {id}=await insertSchedule({ownerUserId:userId!,guestName:"이전 고객",scheduleKind:"visit",visitDate:futureYmd(5),
   propertyPatch:{visitScheduleOnly:true,visitContactPhone:"01077776666",hasPartnerAgency:false}});
  await prepareAppPage(page);await page.goto("/schedules/"+id);
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await button("1번째 매물 전화").click();
  const modal=page.locator("[data-visit-contacts]");
  await expect(modal).toContainText("임차인");
  await expect(modal).toContainText("010-7777-6666");
  await modal.getByRole("button",{name:"닫기"}).click();
  await button("수정").click();
  await button("1번 방문 매물 수정").click();
  await expect(page.getByLabel("임차인 연락처")).toHaveValue("01077776666");
  await page.getByLabel("임대인 연락처").fill("010-5555-6666");
  await button("변경 완료").click();
  await button("수정 완료").click();
  await expect(button("수정")).toBeVisible();
  const row=await serviceSupabase().from("schedules").select("payload").eq("id",id).single();
  expect(row.data?.payload.properties[0]).toMatchObject({visitContactPhone:"01077776666",visitLandlordPhone:"010-5555-6666"});
  await page.reload();
  await button("1번째 매물 전화").click();
  await expect(modal.locator("a")).toHaveCount(2);
  await expect(modal).toContainText("010-7777-6666");
  await expect(modal).toContainText("010-5555-6666");
 }finally{await purgeE2eUser(userId);}
});

test("입주·임장 일정의 날짜, 내매물 연결, 금액을 상세와 수정에서 동일하게 표시한다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("schlink");
 let userId:string|undefined;
 try{
  await prepareAppPage(page);
  await signupViaUi(page,user);
  await loginViaUi(page,user);
  const ownerUserId=(await getAppAuth(page))!.user.id;
  userId=ownerUserId;
  const source=await insertSharedProperty({ownerUserId,workspaceId:null,shared:false,marker:"원본"});
  const day=futureYmd(12);
  for(const [i,kind] of (["moveIn","outing","moveIn"] as const).entries()){
   const linked=i!==2;
   const {id}=await insertSchedule({
    ownerUserId,visitDate:day,visitTime:"09:00",scheduleKind:kind,guestName:kind==="moveIn"?"정나루":undefined,
    propertyPatch:{listedFromId:linked?source.id:"removed-listing",dealType:"월세",deposit:4000,monthlyRent:180,roomNo:"201호"},
    payloadPatch:{notes:"현관에서 만나기"},
   });
   await page.goto("/schedules/"+id);
   const header=page.locator("[data-schedule-summary]");
   await expect(header.locator("time")).toContainText("오전 9:00");
   await expect(header).toContainText(kind==="moveIn"?"입주일정":"임장일정");
   const card=page.locator("[data-agenda-property-summary]");
   for(const view of ["상세","수정"]){
    if(view==="수정")await page.getByRole("button",{name:"수정",exact:true}).click();
    await expect(card).toContainText("201호");
    if(kind==="moveIn"&&view==="상세")await expect(page.locator("[data-agenda-amount]")).toHaveText("보증금 4,000만 / 월세 180만");
    else if(view==="수정"){
     await expect(card.locator("[data-agenda-facts]")).toHaveText("원룸");
     if(kind==="outing")await expect(page.locator("[data-agenda-amount]")).toHaveText("보증금 4,000만 / 월세 180만");
    }else await expect(card.locator("[data-agenda-facts] > span")).toHaveText(["월세 · 원룸","보증금 4,000만 / 월세 180만"]);
    await expect(card.locator("[data-loaded-badge]")).toHaveText([linked?"내 매물":"저장 사본"]);
   }
  }
 }finally{await purgeE2eUser(userId)}
});

test("계약서·잔금의 공동중개 자동 입력 및 고객 카드 예외",async({page},testInfo)=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("kcard");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  const db=serviceSupabase();
  const update=async(table:string,id:string,patch:Record<string,unknown>)=>{
   const row=await db.from(table).select("payload").eq("id",id).single();
   expect(row.error).toBeNull();
   const result=await db.from(table).update({payload:{...row.data!.payload,...patch}}).eq("id",id);
   expect(result.error).toBeNull();
  };
  const property=await insertSharedProperty({ownerUserId:userId!,workspaceId:null,marker:"k2",shared:false});
  await update("listed_properties",property.id,{hasPartnerAgency:true,partnerAgency:{name:"한결부동산",phone:"02-123-4567",dong:""}});
  const fixtures=[
   ["D-customer","김민수","010-1234-5678","아파트","월세 · 아파트 · 방 3 · 화장실 2"],
   ["E-empty","조건없음","010-1111-3333","",""],
   ["E-no-phone","번호없음","","원룸","월세 · 원룸"],
   ["E-commercial","상가고객","010-2222-8888","상가","월세 · 상가"],
   ["E-long","긴조건","010-3333-9999","오피스텔","월세 · 오피스텔 · 방 2 · 화장실 1"],
   ["F-number","","010-2345-9999","원룸","월세 · 원룸"],
   ["F-none","","","원룸","월세 · 원룸"],
  ];
  for(const [tag,name,phone,roomType] of fixtures){
   const {id}=await insertCustomer({ownerUserId:userId!,name,phone,roomType});
   await update("customers",id,roomType?{
    roomCount:roomType==="아파트"?3:roomType==="오피스텔"?2:1,bathroomCount:roomType==="아파트"?2:1,
    deposit:tag==="E-long"?10000:tag==="D-customer"?5000:1000,monthlyRent:tag==="E-long"?150:tag==="D-customer"?100:80,
   }:{dealType:"",budget:"",deposit:null,depositTo:null,monthlyRent:null,monthlyRentTo:null});
  }
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const card=page.locator("[data-agenda-customer-card]");
  await prepareAppPage(page);
  for(const kind of ["2. 계약서 작성","3. 잔금일정"]){
   await page.goto("/schedules/new");
   await button("직접 입력").click();
   await button(kind).click();
   await button("매물 불러오기").click();
   await page.getByRole("tab",{name:/내 매물/}).click();
   const choice=page.getByRole("radio",{name:new RegExp(property.jibun)});
   await expect(choice.locator("[data-loaded-badge]")).toHaveText(["내 매물"]);
   await choice.click();
   await button("이 매물로 선택").click();
   await expect(page.getByLabel("공동중개 (선택)")).toBeChecked();
   await expect(page.getByLabel("부동산 상호 (선택)")).toHaveValue("한결부동산");
   await expect(page.getByLabel("공동중개 연락처 (선택)")).toHaveValue("02-123-4567");
   await expect(page.locator("[data-agenda-property-card] [data-loaded-badge]")).toHaveText(["내 매물"]);
   if(kind.startsWith("2"))await capture(page,testInfo,"B-contract",page.locator("[data-agenda-property-card]"));
   await page.getByLabel("공동중개 연락처 (선택)").fill("02-333-5555");
   await expect(page.getByLabel("공동중개 연락처 (선택)")).toHaveValue("02-333-5555");
  }
  await page.goto("/schedules/new");
  await button("직접 입력").click();
  await button("2. 계약서 작성").click();
  for(const [tag,name,phone,,wish] of fixtures){
   await button(tag==="D-customer"?"고객 불러오기":"고객 변경").click();
   await page.getByRole("tab",{name:/내 고객/}).click();
   const title=name||phone||"이름 없음";
   await page.getByRole("radio",{name:new RegExp(title)}).click();
   await button("이 고객으로 선택").click();
   await expect(card).toContainText(title);
   await expect(card.getByRole("button",{name:"고객 전화",exact:true})).toHaveCount(phone?1:0);
   await expect(card.locator('a[href^="tel:"]')).toHaveCount(0);
   if(wish)await expect(card.locator("[data-agenda-facts]")).toHaveText(wish.replace(/^월세 · /,""));
   else await expect(card).not.toContainText("희망");
   if(tag==="D-customer")await expect(card).toContainText("보증금 5,000만 / 월세 100만");
   await capture(page,testInfo,tag,card);
  }
 }finally{await purgeE2eUser(userId);}
});
