import { chromium, expect, test, type Page } from "@playwright/test";
import { mock } from "node:test";
import webpush from "web-push";
import { createTeamPair } from "./teamHelpers";
import { getAppAuth, loginViaUi, insertCustomer, insertSharedProperty, insertSchedule, futureYmd, serviceSupabase } from "./helpers";
import { ALERT_D1_BUILD_ENABLED, isLoopbackHostname } from "../src/lib/alertAcknowledgements";
import { dispatchAllAlertsForUser, dispatchShareAlertForEntity } from "../src/lib/serverAlertDispatch";
import { ackShareItems } from "../src/lib/serverShareAck";
import { browserIdentity } from "../src/lib/pushEventIdentity";
import { RESHARE_PUSH_ENABLED, shareScope } from "../src/lib/resharePush";
import { pushAccountKey } from "../src/lib/webPushSend";

test.beforeEach(({baseURL}) => {
  test.skip(!ALERT_D1_BUILD_ENABLED || !baseURL || !isLoopbackHostname(new URL(baseURL).hostname), "로컬 050·051 전용");
});

test("D5 • 실제 격리 DB, 구독 사이 확인·기존 키 보존·세 종류 TTL", async ({browser}) => {
  test.skip(RESHARE_PUSH_ENABLED, "기존 발송 기록 키 검증 — 재공유 발송을 끈 조합 전용");
  const pair = await createTeamPair(browser);
  const ownerId = (await getAppAuth(pair.ownerPage))!.user!.id;
  const uid = (await getAppAuth(pair.memberPage))!.user!.id;
  const workspaceId = pair.ws.workspaceId;
  const opts = {ownerUserId:ownerId,workspaceId};
  const db = serviceSupabase();
  await pair.memberCtx.close();
  await pair.ownerCtx.close();
  const alerts = {shareSeeded:{customers:true,properties:true,navi:true}};
  expect((await db.from("profiles").update({ui_prefs:{alerts}}).eq("id",uid)).error).toBeNull();
  const subs = [1,2].map(i=>({user_id:uid,endpoint:"http://127.0.0.1:1/"+i,p256dh:"test",auth:"test"}));
  expect((await db.from("push_subscriptions").insert(subs)).error).toBeNull();
  const prop = await insertSharedProperty({...opts,marker:"d5"});
  const customer = await insertCustomer({...opts,name:"D5",shared:true});
  const schedule = await insertSchedule({...opts,visitDate:futureYmd(3)});
  expect((await db.from("schedules").update({workspace_shared:true}).eq("user_id",ownerId).eq("id",schedule.id)).error).toBeNull();
  await insertCustomer({ownerUserId:uid,workspaceId,name:"D5",preferredDongs:["강동구|천호동"]});
  const keys = webpush.generateVAPIDKeys();
  const names = ["NEXT_PUBLIC_VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY","VAPID_SUBJECT"];
  const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  process.env.VAPID_SUBJECT = "mailto:qa@example.org";
  const received: {kind:string;ttl:number;url:string}[] = [];
  const acknowledge = async (tab:string,id:string) => {
    const key = `share:${tab}:${ownerId}:g1:${id}`;
    const result = await ackShareItems(db,uid,[{kind:"share",key}]);
    return result.ok && result.results[0].result === "acked";
  };
  let between = false;
  let simulateErrors = false;
  const stub = mock.method(webpush,"sendNotification",async (_sub:{endpoint:string},payload:string,options:{TTL:number})=>{
    if (simulateErrors) throw Object.assign(new Error("mock"),{statusCode:_sub.endpoint.endsWith("/1") ? 410 : 503});
    const {kind,url} = JSON.parse(payload);
    received.push({kind,ttl:options.TTL,url});
    if (received.length === 1) between = await acknowledge("properties",prop.id);
  });
  try {
    const input = {tab:"properties" as const,entityId:prop.id,label:"",ownerId,generation:1};
    await dispatchShareAlertForEntity(db,uid,input,"http://localhost",true);
    expect(between).toBe(true);
    expect(received).toHaveLength(1);
    expect(await acknowledge("customers",customer.id)).toBe(true);
    await dispatchAllAlertsForUser(db,uid,"http://localhost",{sync:true});
    expect(received.filter(r=>r.url.includes("scrollShare="+customer.id))).toHaveLength(0);
    expect(received.filter(r=>r.kind==="match" && r.ttl<=3600 && r.ttl>3580)).toHaveLength(2);
    expect(received.filter(r=>r.url.includes("scrollShare="+schedule.id) && r.ttl<=1800 && r.ttl>1780)).toHaveLength(2);
    expect(received[0].ttl).toBeGreaterThan(14380);
    expect(received[0].ttl).toBeLessThanOrEqual(14400);
    const logs = await db.from("alert_push_log").select("pair_key").eq("user_id",uid);
    expect(logs.data?.map(r=>r.pair_key)).toContain("share:properties:"+prop.id);
    expect(logs.data?.map(r=>r.pair_key)).not.toContain("share:customers:"+customer.id);
    expect((await db.from("push_subscriptions").select("endpoint").eq("user_id",uid)).data).toHaveLength(2);
    simulateErrors = true;
    const failing = await insertSharedProperty({...opts,marker:"d5-errors"});
    await dispatchShareAlertForEntity(db,uid,{...input,entityId:failing.id},"http://localhost",true);
    expect((await db.from("push_subscriptions").select("endpoint").eq("user_id",uid)).data)
      .toEqual([{endpoint:subs[1].endpoint}]);
    expect((await db.from("alert_push_log").select("kind").eq("user_id",uid)
      .eq("pair_key","share:properties:"+failing.id)).data).toHaveLength(0);
  } finally {
    stub.mock.restore();
    for (const k of names) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k]=saved[k];
    }
    await db.from("push_subscriptions").delete().eq("user_id",uid);
  }
});

async function tags(page:Page) {
  return page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n=>n.tag).sort());
}

test("D5 • 독립 Chromium A·B, 실제 SW 등록 범위의 일치 건만 복귀 후 정리",async ({browser,baseURL})=>{
  const pair = await createTeamPair(browser);
  const ownerId = (await getAppAuth(pair.ownerPage))!.user!.id;
  const uid = (await getAppAuth(pair.memberPage))!.user!.id;
  // headless-shell은 Windows에서 알림 권한이 denied로 고정된다.
  const second = await chromium.launch({channel:"chromium",args:[
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"
  ]});
  const b = await second.newContext({baseURL});
  await b.grantPermissions(["notifications"], {origin:baseURL!});
  try {
    const page = await b.newPage();
    // Record the actual SW delivery separately from notification-center visibility.
    await page.addInitScript(() => {
      navigator.serviceWorker.addEventListener("message", e => {
        if (e.data?.type === "PUSH_SHOWN") {
          document.documentElement.dataset.lastPush = e.data.identity?.tag;
        }
      });
    });
    await loginViaUi(page,pair.member);
    for (const p of [pair.memberPage,page]) {
      await p.goto("/properties");
      await p.waitForFunction(id=>!!localStorage.getItem("realty_share_baseline_v1:"+id),uid);
    }
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    const {id} = await insertSharedProperty({ownerUserId:ownerId,workspaceId:pair.ws.workspaceId,marker:"D5"});
    const key = `share:properties:${ownerId}:g1:${id}`;
    const identity = (u:string,k:string)=>browserIdentity(u,pushAccountKey(u),"share",k);
    const first = await identity(uid,key);
    const other = await identity(ownerId,key);
    const next = await identity(uid,key.replace(":g1:",":g2:"));
    const show = async () => page.evaluate(async items=>{
      const reg = await navigator.serviceWorker.ready;
      for (const d of items) await reg.showNotification("D5",{tag:d.tag,data:d});
      await reg.showNotification("D5 legacy",{tag:"legacy"});
    },[first,other,next]);
    await show();
    await expect.poll(()=>tags(page)).toHaveLength(4);
    await b.setOffline(true);
    const auth = await getAppAuth(pair.memberPage);
    for (const version of [undefined, "1", "2"]) {
      const unread = await pair.memberPage.request.get("/api/property-inquiries/unread", {
        headers:{ Authorization:"Bearer "+auth!.access_token, ...(version ? {"x-alert-sync":version} : {}) }
      });
      expect(unread.ok()).toBe(true);
      expect((await unread.json()).exact).toBe(version === "2" ? true : undefined);
    }
    const response = await pair.memberPage.request.post("/api/alerts/acknowledgements",{
      headers:{Authorization:"Bearer "+auth!.access_token},data:{acks:[{kind:"share",key}]}
    });
    expect(response.ok()).toBe(true);
    expect(await tags(page)).toContain(first.tag);
    await b.setOffline(false);
    await page.evaluate(()=>window.dispatchEvent(new Event("online")));
    const kept = ["legacy",other.tag,next.tag].sort();
    await expect.poll(()=>tags(page),{timeout:30000}).toEqual(kept);
    // 외부 발송 없이 실제 등록된 SW의 push 핸들러에 합성 이벤트를 전달한다.
    const worker = b.serviceWorkers()[0];
    const simulate = async (data:typeof first, url:string) => worker.evaluate(async ({data,url}) => {
      const event = new Event("push");
      let completed = Promise.resolve();
      Object.assign(event,{data:{json:()=>({...data,title:"D5",body:"test",url})},
        waitUntil:(promise:Promise<void>)=>{completed=promise;}});
      self.dispatchEvent(event);
      await completed;
    },{data,url});
    await simulate(first,"/properties?scrollShare="+id);
    // 이미 확인한 지연 도착 건은 표시 완료 신호를 받은 뒤 복귀 없이 사라져야 한다.
    await page.waitForFunction(tag => document.documentElement.dataset.lastPush === tag,first.tag);
    await expect.poll(()=>tags(page)).toEqual(kept);
    await page.reload();
    await expect.poll(()=>tags(page),{timeout:30000}).toEqual(kept);
    const later = await insertSharedProperty({ownerUserId:ownerId,workspaceId:pair.ws.workspaceId,marker:"D5 click"});
    const laterKey = `share:properties:${ownerId}:g1:${later.id}`;
    const clicked = await identity(uid,laterKey);
    try {
      await simulate(clicked, "/properties?scrollShare="+later.id);
      await expect.poll(()=>tags(page)).toContain(clicked.tag);
    } catch (error) {
      // No raw tags, IDs, subscription data or message contents in the diagnostic.
      const state = await page.evaluate(async tag => {
        const reg = await navigator.serviceWorker.ready;
        const list = await reg.getNotifications();
        return {
          shown: document.documentElement.dataset.lastPush === tag,
          active: reg.active?.state, controlled: !!navigator.serviceWorker.controller,
          online: navigator.onLine, permission: Notification.permission,
          count: list.length, present: list.some(n => n.tag === tag),
        };
      },clicked.tag).catch(()=>null);
      const inWorker = await worker.evaluate(async tag => {
        const scope = self as unknown as {registration:ServiceWorkerRegistration};
        return (await scope.registration.getNotifications({tag})).length;
      },clicked.tag).catch(()=>null);
      const ack = await serviceSupabase().from("alert_acknowledgements").select("seq")
        .eq("user_id",uid).eq("kind","share").eq("event_key",laterKey);
      console.error("OS diagnostic",JSON.stringify({state,inWorker,ackCount:ack.data?.length,workers:b.serviceWorkers().length}));
      throw error;
    }
    await worker.evaluate(async tag => {
      const scope = self as unknown as {registration:ServiceWorkerRegistration};
      const [notification] = await scope.registration.getNotifications({tag});
      const event = new Event("notificationclick");
      let done = Promise.resolve();
      Object.assign(event,{notification,waitUntil:(p:Promise<void>)=>{done=p;}});
      self.dispatchEvent(event);
      await done;
    }, clicked.tag);
    await expect(page).toHaveURL(new RegExp("scrollShare="+later.id));
    await expect.poll(async () => {
      const {data} = await serviceSupabase().from("alert_acknowledgements").select("seq")
        .eq("user_id",uid).eq("kind","share").eq("event_key",laterKey);
      return data?.length;
    },{timeout:25000}).toBe(1);
    expect(await tags(page)).toEqual(kept);
    // 같은 태그를 쓰는 재공유도 실제 세대와 계정이 맞을 때만 정리한다.
    const scope = pushAccountKey(shareScope({tab:"properties",ownerId,id}));
    const tag = "rs2:"+first.account+":"+scope+":1000";
    const url = "/properties?scrollShare="+id;
    const old = {...first,tag,shareGeneration:1};
    await simulate(old,url);
    await simulate({...next,tag,shareGeneration:2},url);
    await simulate(old,url);
    await page.reload();
    const read = () => page.evaluate(async t => {
      const reg = await navigator.serviceWorker.ready;
      return (await reg.getNotifications({tag:t})).map(n=>[n.data.shareGeneration,n.data.eventId]);
    },tag);
    await expect.poll(read).toEqual([[2,next.eventId]]);
    await expect.poll(()=>tags(page)).toEqual([...kept,tag].sort());
    const db = serviceSupabase();
    for (const workspace_shared of [false,true]) {
      await db.from("listed_properties").update({workspace_shared}).eq("user_id",ownerId).eq("id",id).throwOnError();
    }
    const ack = await ackShareItems(db,uid,[{kind:"share",key:key.replace(":g1:",":g2:")}]);
    expect(ack.ok).toBe(true);
    await page.evaluate(()=>window.dispatchEvent(new Event("online")));
    await expect.poll(()=>tags(page),{timeout:30000}).toEqual(["legacy",other.tag].sort());
  } finally {
    await second.close();
    await pair.memberCtx.close();
    await pair.ownerCtx.close();
  }
});
