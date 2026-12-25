import {expect,test} from "@playwright/test";
import {fillAgendaDateTime} from "./formHelpers";
import {getAppAuth,insertCustomer,loginViaUi,prepareAppPage,purgeE2eUser,requireE2eBackendEnv,signupViaUi,uniqueUser,futureYmd,insertSchedule} from "./helpers";

test("일정 직접입력 및 같은 시간 별도 일정 추가, 다음 주 일정",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agenda");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  // 옛 /navi 목록 링크는 쿼리를 보존한 채 새 목록으로 이동한다.
  await page.goto("/navi?scrollShare=s1");
  await expect(page).toHaveURL(/\/schedules\?scrollShare=s1$/);
  await page.goto("/schedules");
  await expect(page.locator("[data-agenda-date]")).toHaveCount(7);
  // 빈 날은 '일정 없음' 대신 전폭 일정 추가 버튼을 보여 준다.
  await expect(page.locator("[data-agenda-add]")).toHaveCount(7);
  await expect(page.getByText("일정 없음",{exact:true})).toHaveCount(0);
  await expect(page.getByText("저장된 일정이 없습니다.",{exact:true})).toHaveCount(0);
  const date=futureYmd(10);
  for(const [i,title] of ["사무실 회의","은행 방문"].entries()){
   await page.goto("/schedules/new");
   await page.getByRole("button",{name:"직접 입력"}).click();
   await page.getByRole("button",{name:"6. 기타일정"}).click();
   await page.getByLabel("일정명").fill(title);
   await fillAgendaDateTime(page,date,"14:00");
   await page.getByRole("button",{name:"일정 저장"}).click();
   if(i===1){
    await expect(page.getByText("중복 일정이 있습니다.")).toBeVisible();
    await expect(page.getByText(/사무실 회의/)).toBeVisible();
    await page.getByRole("button",{name:"추가하기",exact:true}).click();
   }
   await expect(page).toHaveURL(/\/schedules$/);
  }
  await expect(page.getByRole("heading",{name:"일정",exact:true})).toBeVisible();
  const a=page.locator("[id^=list-navi-]").filter({hasText:"사무실 회의"});
  const b=page.locator("[id^=list-navi-]").filter({hasText:"은행 방문"});
  await expect(a).toBeVisible();await expect(b).toBeVisible();
  expect(await a.evaluate((el)=>el.parentElement?.innerText)).toContain("은행 방문");
  await expect(page.locator(`[data-agenda-date="${date}"]`)).toBeVisible();
  await expect(page.getByRole("heading",{name:"이후 일정"})).toHaveCount(0);
 }finally{await purgeE2eUser(userId);}
});

test("날짜별 일정 추가는 시간 선택 전까지 후속 입력을 막고 달력에서 날짜를 다시 고를 수 있다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agday");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  await page.goto("/schedules");
  const date=await page.locator("[data-agenda-add]").nth(2).getAttribute("data-agenda-add");
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const other=(await page.locator("[data-agenda-add]").nth(4).getAttribute("data-agenda-add"))??"";
  expect(other).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await page.locator(`[data-agenda-add="${date}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/schedules/new\\?date=${date}`));
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  await expect(page.getByText("시간을 먼저 선택해 주세요.")).toBeVisible();
  await expect(page.getByLabel("일정명")).toBeDisabled();
  await expect(page.getByRole("button",{name:"일정 저장"})).toBeDisabled();
  // 시간 휠이 먼저 열리고 ‹ 로 달력에 돌아가 다른 날짜를 고를 수 있다. 취소하면 원래 날짜·빈 시간이 유지된다.
  await page.getByRole("button",{name:"일시 선택",exact:true}).click();
  await expect(page.getByRole("heading",{name:"날짜 선택",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"날짜 다시 선택"}).click();
  await expect(page.getByRole("heading",{name:"날짜 선택",exact:true})).toBeVisible();
  const pickOther=async()=>{
   const target=page.getByRole("button",{name:other,exact:true});
   for(let i=0;i<25&&!(await target.count());i++)await page.getByRole("button",{name:"다음 달",exact:true}).click();
   await target.click();
  };
  await pickOther();
  await expect(page.getByRole("button",{name:"날짜 다시 선택"})).toBeVisible();
  await page.getByRole("button",{name:"취소",exact:true}).click();
  await expect(page.getByLabel("일정명")).toBeDisabled();
  await expect(page.getByText("시간을 먼저 선택해 주세요.")).toBeVisible();
  await page.getByRole("button",{name:"일시 선택",exact:true}).click();
  await expect(page.getByRole("heading",{name:"날짜 선택",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"날짜 다시 선택"}).click();
  await pickOther();
  await page.getByRole("group",{name:"오전·오후"}).getByRole("button",{name:"오후",exact:true}).click();
  await page.getByRole("group",{name:"시",exact:true}).getByRole("button",{name:"2",exact:true}).click();
  await page.getByRole("button",{name:"선택하기",exact:true}).click();
  await expect(page.getByLabel("일정명")).toBeEnabled();
  // 확정 후 다시 열면 바뀐 날짜가 유지되고 재확정할 수 있다.
  await page.getByRole("button",{name:"일시 선택",exact:true}).click();
  await page.getByRole("button",{name:"날짜 다시 선택"}).click();
  const reopened=page.getByRole("button",{name:other,exact:true});
  for(let i=0;i<25&&!(await reopened.count());i++)await page.getByRole("button",{name:"다음 달",exact:true}).click();
  await expect(reopened).toHaveAttribute("aria-pressed","true");
  await reopened.click();
  await page.getByRole("button",{name:"선택하기",exact:true}).click();
  await expect(page.getByLabel("일정명")).toBeEnabled();
  await page.getByLabel("일정명").fill("날짜별 추가 확인");
  await page.getByRole("button",{name:"일정 저장"}).click();
  await expect(page).toHaveURL(/\/schedules$/);
  // 변경한 날짜로 저장되고 원래 날짜에는 생기지 않는다.
  await expect(page.locator(`[data-agenda-date="${date}"]`).getByText("날짜별 추가 확인")).toHaveCount(0);
  await expect(page.locator(`[data-agenda-date="${other}"]`).getByText("날짜별 추가 확인")).toBeVisible();
  // 잘못된 날짜 또는 지난 날짜는 일반 등록으로 처리한다.
  await page.goto("/schedules/new?date=2000-01-01");
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  await expect(page.getByText("시간을 먼저 선택해 주세요.")).toHaveCount(0);
 }finally{await purgeE2eUser(userId);}
});

test("대화형 일정은 확인 전에 저장하지 않고 직접 입력으로도 전환",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agchat");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  let aiCalls=0;await page.route("**/api/schedule-ai",async route=>{aiCalls++;await route.fulfill({json:{ok:true,patch:{}}});});
  await page.getByRole("button",{name:"대화로 입력"}).click();
  const textSwitch=page.getByRole("button",{name:"직접입력",exact:true});
  if(await textSwitch.isVisible())await textSwitch.click();
  await expect(page.getByPlaceholder("메시지 입력")).toBeVisible();
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  const input=page.getByPlaceholder("메시지 입력");
  await input.fill("팀 회의");await input.press("Enter");
  await input.fill(futureYmd(10)+" 14:00");await input.press("Enter");
  await input.fill("건너뛰어");await input.press("Enter");
  await expect(page.getByRole("button",{name:"저장",exact:true})).toBeVisible();expect(aiCalls).toBe(0);
  await expect(page.getByText(/사용자님께서 입력한 기타일정입니다/)).toBeVisible();
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page).toHaveURL(/\/schedules$/);
  await expect(page.getByText("팀 회의")).toBeVisible();
 }finally{await purgeE2eUser(userId);}
});

test("일반 신규 방문 일정은 시간 선택 전 매물 스케줄 만들기를 막는다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agvisit");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"1. 고객 방문일정"}).click();
  await page.getByRole("button",{name:"＋ 직접 입력"}).click();
  await expect(page.getByText("시간을 먼저 선택해 주세요.")).toBeVisible();
  await expect(page.getByRole("heading",{name:"방문 매물 직접 입력"})).toHaveCount(0);
  await page.getByRole("button",{name:"방문 매물 불러오기"}).click();
  await expect(page.getByRole("heading",{name:"방문 매물 불러오기"})).toHaveCount(0);
  await page.getByLabel("고객명",{exact:true}).fill("순서 고객");
  await expect(page.getByText("종료시간")).toHaveCount(0);
  await page.getByRole("button",{name:"일정 메모 추가",exact:true}).click();
  await expect(page.getByLabel("일정 메모")).toBeVisible();
  await expect(page.getByText("종료시간")).toHaveCount(0);
 }finally{await purgeE2eUser(userId);}
});

test("직접입력 유형 분기와 선택 공동중개, 일정 내용 유지",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agrefine");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  await expect(page.getByRole("button",{name:"직접 입력"})).toBeVisible();
  await expect(page.getByRole("button",{name:/계약서 작성/})).toHaveCount(0);
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"2. 계약서 작성"}).click();
  await fillAgendaDateTime(page,futureYmd(12),"14:00");
  const trigger=page.getByRole("button",{name:"일시 선택",exact:true});
  const previous=await trigger.innerText();
  await trigger.click();
  await page.getByRole("button",{name:futureYmd(12),exact:true}).click();
  await page.getByRole("button",{name:"날짜 다시 선택"}).click();
  await expect(page.getByRole("heading",{name:"날짜 선택"})).toBeVisible();
  await page.getByRole("button",{name:futureYmd(12),exact:true}).click();
  await page.getByRole("group",{name:"시",exact:true}).getByRole("button",{name:"3",exact:true}).click();
  await page.getByRole("button",{name:"취소",exact:true}).click();
  await expect(trigger).toHaveText(previous,{useInnerText:true});
  await page.getByLabel("고객명",{exact:true}).fill("확인 고객");
  await page.getByLabel("매물 주소",{exact:true}).fill("천호동 현대아파트");
  await expect(page.getByLabel("부동산 상호 (선택)")).toHaveCount(0);
  await page.getByLabel("공동중개 (선택)").check();
  await page.getByLabel("부동산 상호 (선택)").fill("천호공인중개사");
  await page.getByLabel("공동중개 (선택)").uncheck();
  await expect(page.getByLabel("부동산 상호 (선택)")).toHaveCount(0);
  await page.getByLabel("공동중개 (선택)").check();
  await expect(page.getByLabel("부동산 상호 (선택)")).toHaveValue("");
  await page.getByLabel("부동산 상호 (선택)").fill("천호공인중개사");
  await page.getByRole("button",{name:"일정 저장"}).click();
  await expect(page).toHaveURL(/\/schedules$/);
  const card=page.locator("[id^=list-navi-]").filter({hasText:"확인 고객"});
  await expect(card).toContainText("공동중개 · 천호공인중개사");await expect(card).toContainText("천호동 현대아파트");
  await expect(card.getByText("계약",{exact:true})).toBeVisible();
  await card.getByText("확인 고객",{exact:true}).click();
  await expect(page.getByText("공동중개 · 천호공인중개사",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"수정"}).click();
  await expect(page.getByLabel("공동중개 (선택)")).toBeChecked();
  await expect(page.getByLabel("부동산 상호 (선택)")).toHaveValue("천호공인중개사");
  await expect(page.getByLabel("매물 주소",{exact:true})).toHaveValue("천호동 현대아파트");
 }finally{await purgeE2eUser(userId);}
});

test("대화 일시정지·재생·완료와 마이크 자동 전송은 같은 채팅창에서 진행",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agvoice");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  await page.addInitScript(()=>{
   let active:SpeechSynthesisUtterance|null=null;
   let answer:((text:string)=>void)|null=null;
   const spoken:string[]=[];
   const fake={paused:false,speak(u:SpeechSynthesisUtterance){active=u;spoken.push(u.text);u.onstart?.({} as SpeechSynthesisEvent);},pause(){this.paused=true;},resume(){this.paused=false;},cancel(){active=null;}};
   Object.defineProperty(window,"speechSynthesis",{configurable:true,value:fake});
   const w=window as unknown as {finishAgendaSpeech:()=>void;agendaSpoken:string[];agendaVoiceAnswer:(text:string)=>void;SpeechRecognition:unknown};
   w.agendaSpoken=spoken;
   w.finishAgendaSpeech=()=>{const u=active;active=null;u?.onend?.({} as SpeechSynthesisEvent);};
   w.agendaVoiceAnswer=text=>answer?.(text);
   class MockRecognition{
    onresult:((e:unknown)=>void)|null=null;onend:(()=>void)|null=null;onstart:(()=>void)|null=null;
    deliver=(text:string)=>this.onresult?.({results:[[{transcript:text}]]});
    start(){answer=this.deliver;this.onstart?.();}
    abort(){if(answer===this.deliver)answer=null;}
   }
   w.SpeechRecognition=MockRecognition;
  });
  await page.goto("/schedules/new");
  await page.getByRole("button",{name:"대화로 입력"}).click();
  const allow=page.getByRole("button",{name:"허용",exact:true});
  if(await allow.isVisible())await allow.click();
  const stop=page.getByRole("button",{name:"일시정지",exact:true});
  const play=page.getByRole("button",{name:"재생",exact:true});
  await expect(stop).toBeVisible();
  await expect(page.getByText(/^듣고 있어요/)).toHaveCount(0);
  await expect(page.locator(".agenda-speaker")).toHaveCount(0);
  for(const width of [320,390,430]){
   await page.setViewportSize({width,height:780});
   const controls=page.locator("[data-agenda-controls]");
   await expect(controls).toBeVisible();
   const panel=await controls.boundingBox(),tab=await page.locator("[data-bottom-tab-bar]").boundingBox();
   expect(panel&&tab&&panel.y+panel.height<=tab.y+2).toBeTruthy();
   expect(panel&&panel.x>=0&&panel.x+panel.width<=width+1).toBeTruthy();
  }
  const beforePause=await page.evaluate(()=> (window as unknown as {agendaSpoken:string[]}).agendaSpoken.length);
  await stop.click();await expect(play).toBeVisible();
  await expect(play).toHaveCSS("background-color","rgb(21, 128, 61)");
  await play.click();await expect(stop).toBeVisible();
  await expect(stop).toHaveCSS("background-color","rgb(220, 38, 38)");
  expect(await page.evaluate(()=> (window as unknown as {agendaSpoken:string[]}).agendaSpoken.length)).toBe(beforePause+1);
  await expect(page.locator("[data-agenda-mic-meter]")).toBeVisible();
  // 첫 안내를 마치면 첫 번째 보기를 읽고 있는 상태. 앱 낭독 문장과 연결된 보기는 선택하지 않는다.
  await page.evaluate(()=>{const w=window as unknown as {finishAgendaSpeech:()=>void};w.finishAgendaSpeech();w.finishAgendaSpeech();});
  const first=await page.evaluate(()=> (window as unknown as {agendaSpoken:string[]}).agendaSpoken.at(-1));
  expect(first).toContain("첫 번째는 고객 방문일정");
  await page.evaluate(()=>{const w=window as unknown as {agendaVoiceAnswer:(text:string)=>void};w.agendaVoiceAnswer("첫 번째는 고객 방문일정입니다.");w.agendaVoiceAnswer("고객 방문일정 계약서 작성");});
  await expect(page.getByRole("button",{name:"3. 잔금일정"})).toBeVisible();
  // 번호는 아직 낭독 중이어도 즉시 인식.
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("3번 선택");});
  await expect(page.getByText("3번 선택",{exact:true})).toBeVisible();
  await expect(page.getByText("날짜와 시간을 말씀해 주세요.",{exact:true})).toBeVisible();
  await expect(stop).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("내일 오후 2시");});
  await expect(page.getByText("내일 오후 2시",{exact:true})).toBeVisible();
  await expect(page.getByText("고객명 또는 매물 주소를 말씀해 주세요.",{exact:true})).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("뒤로");});
  await expect(page.getByText("내일 오후 2시",{exact:true})).toHaveCount(0);
  await expect(page.getByText("날짜와 시간을 말씀해 주세요.",{exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button",{name:"대화로 입력"})).toBeVisible();
  await page.getByRole("button",{name:"대화로 입력"}).click();
  await expect(page.getByRole("button",{name:"6. 기타일정"})).toBeVisible();
  await expect(page.getByText("3번 선택",{exact:true})).toHaveCount(0);
  // 이름+내용은 같은 발화의 일시까지 다음 단계로 넘기고, '처음부터'로 보기를 다시 읽는다.
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("잔금일정 내일 오후 2시");});
  await expect(page.getByText("고객명 또는 매물 주소를 말씀해 주세요.",{exact:true})).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("처음부터");});
  await expect(page.getByRole("button",{name:"6. 기타일정"})).toBeVisible();
  await page.evaluate(()=>{const w=window as unknown as {finishAgendaSpeech:()=>void};for(let i=0;i<10;i++)w.finishAgendaSpeech();});
  const menu=await page.evaluate(()=> (window as unknown as {agendaSpoken:string[]}).agendaSpoken.join(" "));
  expect(menu).toContain("여섯 번째는 기타일정");
  await expect(stop).toBeVisible();await expect(play).toHaveCount(0);
  await page.getByRole("button",{name:"직접입력",exact:true}).click();
  await expect(page.getByRole("button",{name:"마이크 입력",exact:true})).toBeVisible();
  await expect(page.getByPlaceholder("메시지 입력")).toBeEnabled();
  await page.getByRole("button",{name:"마이크 입력",exact:true}).click();
  await expect(stop).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("3번 선택");});
  await expect(page.getByText("날짜와 시간을 말씀해 주세요.",{exact:true})).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("취소");});
  await expect(page.getByText("작성 중인 일정을 취소할까요?",{exact:true})).toBeVisible();
  await expect(page).toHaveURL(/\/schedules\/new$/);
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("아니오");});
  await expect(page.getByText("날짜와 시간을 말씀해 주세요.",{exact:true})).toBeVisible();
  await expect(page.getByText("3번 선택",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:/^작업취소/}).click();
  await expect(page.getByText("작성 중인 일정을 취소할까요?",{exact:true})).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("네 취소해 주세요");});
  await expect(page).toHaveURL(/\/schedules$/);
  await expect(page.locator("[id^=list-navi-]")).toHaveCount(0);
  await page.getByRole("link",{name:"+ 일정 만들기"}).click();
  await page.getByRole("button",{name:"대화로 입력"}).click();
  await expect(page.getByRole("button",{name:"6. 기타일정"})).toBeVisible();
  await expect(page.getByText("3번 선택",{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  await expect(page.getByText(/한 번에 말씀하시거나 순서대로/)).toBeVisible();
  await stop.click();await play.click();
  await page.evaluate(()=>{(window as unknown as {agendaVoiceAnswer:(text:string)=>void}).agendaVoiceAnswer("어떤 일정 업무명");});
  await expect(page.getByText("어떤 일정 업무명",{exact:true})).toHaveCount(0);
  await expect(page.getByText("업무내용을 말씀해 주세요. 없으면 건너뛰어도 됩니다.",{exact:true})).toHaveCount(0);
  await expect(stop).toBeVisible();

 }finally{await purgeE2eUser(userId);}
});

test("일정 단계별 뒤로가기와 선택창 드래그, 7일 화면 채우기",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agback");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  await page.setViewportSize({width:390,height:820});
  await page.goto("/schedules");
  const week=page.locator("[data-agenda-date]");
  await expect(week).toHaveCount(7);
  await expect.poll(async()=>week.first().evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(56);
  await expect.poll(()=>page.evaluate(()=>{
   const cards=[...document.querySelectorAll("[data-agenda-date]")];
   const nav=document.querySelector("[data-bottom-tab-bar]");
   if(!cards.length||!nav)return 999;
   return nav.getBoundingClientRect().top-cards.at(-1)!.getBoundingClientRect().bottom;
  })).toBeLessThan(32);
  await page.getByRole("link",{name:"+ 일정 만들기"}).click();
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"2. 계약서 작성"}).click();
  await page.getByLabel("고객명",{exact:true}).fill("유지 고객");
  await page.getByRole("button",{name:"고객 불러오기",exact:true}).click();
  await expect(page.getByRole("heading",{name:"고객 불러오기"})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading",{name:"고객 불러오기"})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"계약서 작성"})).toBeVisible();
  await expect(page.getByLabel("고객명",{exact:true})).toHaveValue("유지 고객");
  await page.getByRole("button",{name:"매물 불러오기",exact:true}).click();
  const handle=page.locator("[data-sheet-drag-handle]");
  const rect=await handle.boundingBox();
  expect(rect).not.toBeNull();
  const x=rect!.x+rect!.width/2,y=rect!.y+rect!.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+100,{steps:8});await page.mouse.up();
  await expect(page.getByRole("heading",{name:"매물 불러오기"})).toHaveCount(0);
  await expect(page.getByLabel("고객명",{exact:true})).toHaveValue("유지 고객");
  await page.getByRole("button",{name:"일시 선택"}).click();
  await expect(page.getByRole("heading",{name:"날짜 선택"})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading",{name:"날짜 선택"})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"계약서 작성"})).toBeVisible();
  await page.getByRole("button",{name:"뒤로"}).click();
  await expect(page.getByRole("button",{name:"2. 계약서 작성"})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button",{name:"직접 입력"})).toBeVisible();
  await expect(page).toHaveURL(/\/schedules\/new$/);
  await page.getByRole("button",{name:"대화로 입력"}).click();
  await expect(page.getByRole("button",{name:"6. 기타일정"})).toBeVisible();
  await expect(page.getByText("어떤 일정을 등록할까요? 번호를 선택해 주세요.")).toBeVisible();
  const textSwitch=page.getByRole("button",{name:"직접입력",exact:true});
  if(await textSwitch.isVisible())await textSwitch.click();
  await expect(page.getByPlaceholder("메시지 입력")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button",{name:"대화로 입력"})).toBeVisible();
 }finally{await purgeE2eUser(userId);}
});

test("신규 방문 매물은 일정에만 추가되고 취소 시 변경하지 않는다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("visitdraft");
 let userId:string|undefined;
 try {
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:/1\. 고객 방문일정/}).click();
  await page.getByLabel("고객명",{exact:true}).fill("방문 고객");
  await fillAgendaDateTime(page,futureYmd(4),"14:00");
  await page.getByRole("button",{name:"＋ 직접 입력"}).click();
  await expect(page.getByRole("heading",{name:"방문 매물 직접 입력"})).toBeVisible();
  await page.getByLabel("매물 주소 (필수)").fill("삭제할 주소");
  await page.getByRole("button",{name:"닫기",exact:true}).last().click();
  await expect(page.getByRole("heading",{name:"방문 매물 직접 입력"})).toHaveCount(0);
  await page.getByRole("button",{name:"＋ 직접 입력"}).click();
  await expect(page.getByLabel("매물 주소 (필수)")).toHaveValue("");
  await page.getByLabel("매물 주소 (필수)").fill("서울 강동구 성내동 123-4");
  await expect(page.getByRole("button",{name:"공동중개",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByLabel("부동산 상호 (선택)")).toBeVisible();
  await page.getByRole("button",{name:"신규매물",exact:true}).click();
  await expect(page.getByLabel("부동산 상호 (선택)")).toHaveCount(0);
  await page.getByRole("button",{name:"공동중개",exact:true}).click();
  await page.getByLabel("부동산 상호 (선택)").fill("협력부동산");
  await page.getByRole("button",{name:"방문 매물 추가"}).click();
  await expect(page.getByRole("heading",{name:"방문 매물 직접 입력"})).toHaveCount(0);
  await expect(page.getByText(/성내동 123-4/)).toBeVisible();
  await page.getByRole("button",{name:"일정 저장"}).click();
  await expect(page).toHaveURL(/\/schedules$/);
  await page.locator("[id^=list-navi-]").filter({hasText:"방문 고객"}).click();
  await expect(page).toHaveURL(/\/schedules\/[^/?]+\?from=schedules/);
  await expect(page.locator("[data-visit-property] p").filter({hasText:/성내동 123-4/})).toBeVisible();
  await page.goto("/properties");
  await expect(page.getByText(/성내동 123-4/)).toHaveCount(0);
 } finally {await purgeE2eUser(userId);}
});
test("방문 직접 입력: 월세에서 매매로 바꾸면 금액이 비고 저장·재열기에도 남지 않으며 호실이 한 번만 보인다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("visitdeal");
 let userId:string|undefined;
 try {
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:/1\. 고객 방문일정/}).click();
  await page.getByLabel("고객명",{exact:true}).fill("거래전환 고객");
  await fillAgendaDateTime(page,futureYmd(6),"11:00");
  await page.getByRole("button",{name:"＋ 직접 입력"}).click();
  await page.getByLabel("매물 주소 (필수)").fill("서울 강동구 천호동 301-7");
  await page.getByLabel("건물명").fill("검수빌");
  await page.getByLabel("호실").fill("검수빌 301호");
  const deal=page.getByRole("group",{name:"거래 종류"}).last();
  await deal.getByRole("button",{name:"월세"}).click();
  await page.getByLabel("보증금 (만원)").fill("2700");
  await page.getByLabel("월세 (만원)").fill("83");
  await deal.getByRole("button",{name:"매매"}).click();
  await expect(page.getByLabel("매매가 (만원)")).toHaveValue("");
  await page.getByRole("button",{name:"방문 매물 추가"}).click();
  await page.getByRole("button",{name:"일정 저장"}).click();
  await expect(page).toHaveURL(/\/schedules$/);
  await page.locator("[id^=list-navi-]").filter({hasText:"거래전환 고객"}).click();
  await expect(page.getByText("검수빌 검수빌")).toHaveCount(0);
  await expect(page.getByText(/2,?700/)).toHaveCount(0);
  await page.getByRole("button",{name:"수정",exact:true}).click();
  await page.getByRole("button",{name:"1번 방문 매물 수정"}).click();
  await expect(page.getByRole("group",{name:"거래 종류"}).last().getByRole("button",{name:"매매"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByLabel("매매가 (만원)")).toHaveValue("");
 } finally {await purgeE2eUser(userId);}
});

test("직접입력 고객 불러오기는 선택한 고객을 화면에 반영한다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agload");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  expect(userId).toBeTruthy();
  await insertCustomer({ownerUserId:userId!,name:"불러올 고객",phone:"010-1234-5678",roomType:"원룸"});
  await prepareAppPage(page);await page.goto("/schedules/new");
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"2. 계약서 작성"}).click();
  await page.getByRole("button",{name:"고객 불러오기",exact:true}).click();
  await expect(page.getByRole("heading",{name:"고객 불러오기"})).toBeVisible();
  const confirm=page.getByRole("button",{name:"이 고객으로 선택"});
  await expect(confirm).toBeDisabled();
  await page.getByRole("radio",{name:/불러올 고객/}).click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByRole("heading",{name:"고객 불러오기"})).toHaveCount(0);
  // 불러온 고객은 카드로 표시한다(이름·전화·전화 버튼). 전화번호는 일정에 복사하지 않고 고객 레코드에서 표시만 한다.
  const customerCard=page.locator("[data-agenda-customer-card]");
  await expect(customerCard).toContainText("불러올 고객");
  await expect(customerCard).not.toContainText("010-1234-5678");
  await customerCard.getByRole("button",{name:"고객 전화",exact:true}).click();
  await expect(page.locator("[data-customer-contact]")).toContainText("010-1234-5678");
  await expect(page.locator("[data-customer-contact] a[href^='tel:']")).toHaveCount(1);
  await page.locator("[data-customer-contact]").getByRole("button",{name:"닫기"}).click();
  await expect(page.getByLabel("고객명",{exact:true})).toHaveCount(0);
 }finally{await purgeE2eUser(userId);}
});

test("저장 후 목록·상세: 계약은 거래 종류 아래 주소와 그 아래 금액, 공동중개·고객 카드, 전화·네비 44px, 비밀번호·숨길 연락처 미노출",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agdet");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  expect(userId).toBeTruthy();
  const date=futureYmd(4),longName="아주아주긴이름을가진고객님과동행하는계약상세확인",longAddress="서울특별시 강동구 성내동 123-4 매우긴건물명해피빌리지아파트";
  const {id}=await insertSchedule({ownerUserId:userId!,guestName:longName,visitDate:date,visitTime:"14:00",scheduleKind:"contract",
   payloadPatch:{contactPhone:"01011112222",jointBrokerage:true,jointBrokerageName:"한빛부동산",jointBrokeragePhone:"021234567",location:longAddress},
   propertyPatch:{address:longAddress,buildingName:"",roomNo:"302호",tenantPhone:"",floorPassword:"9753",roomPassword:"8642",visitContactPhone:"01033334444"}});
  await prepareAppPage(page);
  await page.goto("/schedules");
  const card=page.locator(`#list-navi-${id}`);
  await expect(card.locator("[data-agenda-amount]")).toContainText("전세");
  await expect(card.locator("[data-agenda-amount]")).toContainText(/1,?000만/);
  const order=await card.locator("[data-agenda-address],[data-agenda-amount]").evaluateAll(els=>els.map(e=>e.hasAttribute("data-agenda-address")?"address":"amount"));
  expect(order).toEqual(["address","amount"]);
  await expect(card.locator("[data-agenda-address]")).toContainText("성내동 123-4");
  await expect(card).not.toContainText("01011112222");
  await page.setViewportSize({width:320,height:700});
  await page.goto(`/schedules/${id}`);
  const summary=page.locator("[data-schedule-summary]");
  await expect(summary).toContainText(longName);
  await expect(page.getByText("장소:")).toHaveCount(0);
  await expect(page.getByText("한빛부동산",{exact:true})).toBeVisible();
  for(const link of await page.locator('a[href^="tel:"]').all()){
   const box=await link.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(43.5);expect(box!.height).toBeGreaterThanOrEqual(43.5);
  }
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(1);
  const customerCall=page.getByRole("button",{name:"고객 전화",exact:true});
  const customerBox=await customerCall.boundingBox();expect(customerBox!.width).toBeGreaterThanOrEqual(43.5);expect(customerBox!.height).toBeGreaterThanOrEqual(43.5);
  await expect(page.locator("[data-agenda-customer-card]")).not.toContainText("010-1111-2222");
  await customerCall.click();
  await expect(page.locator("[data-customer-contact]")).toContainText("010-1111-2222");
  await expect(page.locator('a[href^="tel:"][href*="01011112222"]')).toHaveCount(1);
  await page.locator("[data-customer-contact]").getByRole("button",{name:"닫기"}).click();
  await expect(page.locator('a[href^="tel:"][href*="021234567"]')).toHaveCount(1);
  await expect(page.locator('a[href*="01033334444"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("01033334444");
  await expect(page.locator("body")).not.toContainText("010-3333-4444");
  const navi=page.getByRole("button",{name:/^네비/});
  const naviBox=await navi.boundingBox();expect(naviBox!.height).toBeGreaterThanOrEqual(43.5);expect(naviBox!.width).toBeGreaterThanOrEqual(43.5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  for(const hidden of ["9753","8642"])await expect(page.locator("body")).not.toContainText(hidden);
 }finally{await purgeE2eUser(userId);}
});

test("방문 상세: 매물 정보·고객 조건은 접힌 상태로 시작하고 펼치면 관리비·입주·조건·옵션·메모만 보인다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agvis");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  expect(userId).toBeTruthy();
  const customer=await insertCustomer({ownerUserId:userId!,name:"방문고객",phone:"010-5555-1212",roomType:"원룸"});
  const date=futureYmd(4);
  const {id,address}=await insertSchedule({ownerUserId:userId!,customerId:customer.id,visitDate:date,visitTime:"11:00",scheduleKind:"visit",
   propertyPatch:{roomNo:"302호",buildingName:"해피빌",maintenanceFee:7,maintenanceIncludes:["수도"],options:["에어컨"],notes:"남향 도배 새로 함",floorPassword:"9753",roomPassword:"8642",landlordPhone:"01099998888",tenantPhone:"",visitContactPhone:"01077776666"}});
  await prepareAppPage(page);
  await page.goto(`/schedules/${id}`);
  await expect(page.getByText("방문고객").first()).toBeVisible();
  const infoToggle=page.getByRole("button",{name:"매물 정보"});
  await expect(infoToggle).toHaveAttribute("aria-expanded","false");
  await expect(page.getByText("남향 도배 새로 함")).toHaveCount(0);
  await expect(page.getByText(address,{exact:false}).first()).toBeVisible();
  await infoToggle.click();
  await expect(infoToggle).toHaveAttribute("aria-expanded","true");
  const detail=page.locator("[data-visit-property] dl");
  await expect(detail).toContainText("관리비");await expect(detail).toContainText("7만");
  await expect(detail).toContainText("에어컨");await expect(detail).toContainText("남향 도배 새로 함");
  await expect(detail).not.toContainText(address);
  for(const hidden of ["9753","8642","01099998888","0107777"])await expect(detail).not.toContainText(hidden);
  await expect(page.locator('[data-visit-property] a[href^="tel:"]')).toHaveCount(0);
  await page.getByRole("button",{name:"1번째 매물 전화"}).click();
  await expect(page.locator('[data-visit-contacts] a[href="tel:01077776666"]')).toHaveCount(1);
  await page.locator("[data-visit-contacts]").getByRole("button",{name:"닫기",exact:true}).click();
  // 다시 들어오면 펼침 상태를 기억하지 않는다.
  await page.reload();
  await expect(page.getByRole("button",{name:"매물 정보"})).toHaveAttribute("aria-expanded","false");
 }finally{await purgeE2eUser(userId);}
});

test("기타 일정만 마지막에 1회 AI 호출, 한도 초과 시 원문 저장",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agbatch");let userId:string|undefined;
 let calls=0;let payload:Record<string,unknown>={};
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);await page.goto("/schedules/new");
  await page.route("**/api/schedule-ai",async route=>{calls++;payload=route.request().postDataJSON();await route.fulfill({status:429,json:{ok:false}});});
  await page.getByRole("button",{name:"대화로 입력"}).click();
  const sw=page.getByRole("button",{name:"직접입력",exact:true});if(await sw.isVisible())await sw.click();
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  const input=page.getByPlaceholder("메시지 입력");
  await expect(page.getByText(/한 번에 말씀하시거나 순서대로/)).toBeVisible();
  await input.fill("은행 업무, 서류 준비, 다음주 화요일 오후 두 시");await input.press("Enter");
  await expect(page.getByRole("button",{name:"저장",exact:true})).toBeVisible();
  expect(calls).toBe(1);expect(payload.kind).toBe("other");
  await expect(page.getByText(/AI 정리 없이 원문/)).toBeVisible();
  await expect(page.getByText(/메모: 서류 준비/)).toBeVisible();
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page).toHaveURL(/\/schedules$/);
 }finally{await purgeE2eUser(userId);}
});

test("기타일정: 제목·일정 내용·주소 순서로 입력하고 목록은 한 줄로 줄이며 상세에 순서대로 보인다",async({page})=>{
 requireE2eBackendEnv(test);
 const user=uniqueUser("agother");
 let userId:string|undefined;
 try{
  await signupViaUi(page,user);await loginViaUi(page,user);userId=(await getAppAuth(page))?.user?.id;
  await prepareAppPage(page);
  const title="입주민과 관리사무소가 함께하는 겨울철 장기 수선 계획 및 공용시설 점검 일정 협의";
  await page.goto("/schedules/new");
  await page.getByRole("button",{name:"직접 입력"}).click();
  await page.getByRole("button",{name:"6. 기타일정"}).click();
  const order=await page.locator("section").evaluateAll(els=>els.map(e=>e.textContent??"").filter(t=>/^(제목|일정 내용|주소|연락처)/.test(t)).map(t=>t.slice(0,4)));
  expect(order.map(t=>t.trim().slice(0,2))).toEqual(["제목","일정","주소","연락"]);
  await page.getByLabel("일정명").fill(title);
  await page.getByLabel("일정 내용",{exact:true}).fill("공용 배관 점검 예정일과 세대별 방문 시간을 함께 정리");
  await page.getByLabel("주소",{exact:false}).first().fill("서울 강동구 성내동 901-18");
  await fillAgendaDateTime(page,futureYmd(11),"16:00");
  await page.getByRole("button",{name:"일정 저장"}).click();
  await expect(page).toHaveURL(/\/schedules$/);
  const card=page.locator("[id^=list-navi-]").filter({hasText:"서울 강동구 성내동 901-18"});
  await expect(card).toBeVisible();
  const clipped=await card.getByText(title).evaluate(el=>el.scrollWidth>el.clientWidth);
  expect(clipped).toBe(true);
  await card.click();
  await expect(page.getByText("일정 상세")).toBeVisible();
  const labels=await page.locator("main span, main p").evaluateAll(els=>els.map(e=>e.textContent?.trim()??"").filter(t=>["제목","일정 내용","주소"].includes(t)));
  expect(labels).toEqual(["제목","일정 내용","주소"]);
 }finally{await purgeE2eUser(userId);}
});
