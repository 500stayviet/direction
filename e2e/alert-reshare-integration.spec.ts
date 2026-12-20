import { expect, test } from "@playwright/test";
import { mock } from "node:test";
import webpush from "web-push";
import { createTeamPair } from "./teamHelpers";
import { getAppAuth, insertSharedProperty, insertCustomer, serviceSupabase, loginViaUi, signupViaUi, uniqueUser } from "./helpers";
import { isLoopbackHostname } from "../src/lib/alertAcknowledgements";
import { dispatchAllAlertsForUser, dispatchShareAlertForEntity, dispatchImmediateEntityAlerts } from "../src/lib/serverAlertDispatch";
import { prepareReshareCutover } from "../src/lib/serverResharePush";
import { RESHARE_PUSH_ENABLED, shareScope } from "../src/lib/resharePush";
import { ackShareItems } from "../src/lib/serverShareAck";
import { browserIdentity, validIdentity, type PushIdentity } from "../src/lib/pushEventIdentity";
import { pushAccountKey } from "../src/lib/webPushSend";

test("D5 + 23·24 • 기준 세대, 59초 교체·60초 새 알림, 구독별 확인 재검사", async ({browser,baseURL}) => {
  test.skip(!RESHARE_PUSH_ENABLED || !baseURL || !isLoopbackHostname(new URL(baseURL).hostname), "격리 DB 전용");
  const team = await createTeamPair(browser);
  const ownerId = (await getAppAuth(team.ownerPage))!.user!.id;
  const uid = (await getAppAuth(team.memberPage))!.user!.id;
  const opts = {ownerUserId:ownerId,workspaceId:team.ws.workspaceId};
  await team.memberCtx.close();
  await team.ownerCtx.close();
  const third = await browser.newPage();
  const member = uniqueUser("mem");
  await signupViaUi(third, member);
  await loginViaUi(third, member);
  await third.goto("/account");
  await third.getByPlaceholder("동료에게 받은 코드").fill(team.ws.shareCode);
  await third.getByRole("button", { name:"참여" }).click();
  await expect(third.getByText(/팀 공유에 참여했습니다/)).toBeVisible();
  const secondUid = (await getAppAuth(third))!.user!.id;
  await third.close();
  const db = serviceSupabase();
  const prop = await insertSharedProperty({...opts,marker:"integration"});
  const legacy = "share:properties:" + prop.id;
  // 첫 계정은 구 발송 기록만, 대조 계정은 알고 있는 매물만 있다.
  const alerts = {shareSeeded:{properties:true,customers:true,navi:true}};
  await db.from("profiles").update({ui_prefs:{alerts}}).eq("id",uid).throwOnError();
  await db.from("profiles").update({ui_prefs:{alerts:{...alerts,knownShare:{properties:[prop.id]}}}})
    .eq("id",secondUid).throwOnError();
  await db.from("alert_push_log").insert({user_id:uid,kind:"share",pair_key:legacy}).throwOnError();
  const scope = pushAccountKey(shareScope({tab:"properties",id:prop.id,ownerId}));
  const snapshot = async (user:string) => (await db.from("alert_push_log")
    .select("id,pair_key,sent_at").eq("user_id",user).eq("kind","share").order("pair_key").throwOnError()).data;
  const original = await snapshot(uid);
  expect(original.map(row=>row.pair_key)).toEqual([legacy]);
  await prepareReshareCutover(db,uid);
  const frozen = await snapshot(uid);
  const baseline = ["rs2:ready","rs2:"+scope+":1"];
  expect(frozen.map(row=>row.pair_key).sort()).toEqual([...baseline,legacy].sort());
  expect(frozen).toContainEqual(original[0]);
  await prepareReshareCutover(db,uid);
  expect(await snapshot(uid)).toEqual(frozen);
  await prepareReshareCutover(db,secondUid);
  expect((await snapshot(secondUid)).map(row=>row.pair_key).sort()).toEqual(baseline.sort());
  const input = {tab:"properties" as const,entityId:prop.id,label:"",ownerId};
  const key = (g:number) => `share:properties:${ownerId}:g${g}:${prop.id}`;
  const reshare = async (g:number) => {
    for (const workspace_shared of [false,true]) {
      const {data} = await db.from("listed_properties").update({workspace_shared})
        .eq("user_id",ownerId).eq("id",prop.id).select("workspace_share_generation").single().throwOnError();
      if (workspace_shared) expect(Number(data.workspace_share_generation)).toBe(g);
    }
  };
  const immediate = () => dispatchShareAlertForEntity(db,uid,input,"http://localhost",true);
  const periodic = () => dispatchAllAlertsForUser(db,uid,"http://localhost",{sync:true});
  const seen = async (g:number) => {
    const result = await ackShareItems(db,uid,[{kind:"share",key:key(g)}]);
    return result.ok && result.results[0].result === "acked";
  };
  const keys = webpush.generateVAPIDKeys();
  const vars = {NEXT_PUBLIC_VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:"mailto:test@example.invalid"};
  const previous = Object.keys(vars).map(k => [k,process.env[k]] as const);
  const subs = [1,2].map(i=>({user_id:uid,endpoint:"http://127.0.0.1:1/integration/"+i,p256dh:"test",auth:"test"}));
  const received: (PushIdentity & {ttl:number;replace:boolean;url:string})[] = [];
  let confirmedBetween = false;
  const stub = mock.method(webpush,"sendNotification",async (_sub:unknown,payload:string,options:{TTL:number})=>{
    const message = JSON.parse(payload);
    received.push({...message,ttl:options.TTL});
    if (message.account === pushAccountKey(uid) && message.shareGeneration === 6) confirmedBetween = await seen(6);
  });
  const start = Date.now();
  let now = start;
  const clock = mock.method(Date,"now",()=>now);
  try {
    Object.assign(process.env,vars);
    await db.from("push_subscriptions").insert(subs).throwOnError();
    await periodic();
    await immediate();
    expect(received).toHaveLength(0);
    await reshare(2);
    // 전환 작업을 뒤늦게 재실행해도 첫 재공유가 기준에 흡수되면 안 된다.
    await prepareReshareCutover(db,uid);
    expect(await snapshot(uid)).toEqual(frozen);
    await Promise.all([immediate(),periodic()]);
    await periodic();
    expect(received).toHaveLength(2);
    const delivered = await snapshot(uid);
    expect(delivered.map(row=>row.pair_key).sort()).toEqual([
      legacy,...baseline,"rs2:"+scope+":window","rs2:"+scope+":2",
      ...subs.map(sub=>"rs2:"+scope+":2:"+pushAccountKey(sub.endpoint)),
    ].sort());
    await prepareReshareCutover(db,uid);
    expect(await snapshot(uid)).toEqual(delivered);
    expect(await seen(2)).toBe(true);
    now = start + 59_000;
    await reshare(3);
    await periodic();
    await immediate();
    expect(received).toHaveLength(4);
    now = start + 60_000;
    await reshare(4);
    await immediate();
    expect(received).toHaveLength(6);
    const account = pushAccountKey(uid);
    for (const [i,n] of received.entries()) {
      const g = 2 + Math.floor(i/2);
      expect(validIdentity(n,n.tag)).toBe(true);
      expect(n.eventId).toBe((await browserIdentity(uid,account,"share",key(g))).eventId);
      expect(n.shareGeneration).toBe(g);
      expect(n.tag).toBe("rs2:"+account+":"+scope+":"+(g === 4 ? now : start));
      expect(n.replace).toBe(g === 3);
      expect(n.ttl).toBe(14400);
    }
    await reshare(5);
    expect(await seen(5)).toBe(true);
    await immediate();
    expect(received).toHaveLength(6);
    await reshare(6);
    await immediate();
    await periodic();
    expect(confirmedBetween).toBe(true);
    expect(received).toHaveLength(7);
    const other = await insertCustomer({...opts,name:"QA",shared:true});
    await periodic();
    expect(received).toHaveLength(9);
    expect(received.slice(7).every(n=>n.url.includes(other.id) && n.tag !== received[6].tag &&
      !n.replace && n.ttl === 14400)).toBe(true);
    expect((await db.from("push_subscriptions").select("endpoint").eq("user_id",uid)).data).toHaveLength(2);
    await db.from("push_subscriptions").insert({...subs[0],user_id:secondUid,endpoint:"http://127.0.0.1:1/integration/3"}).throwOnError();
    // 같은 팀에 유효한 구독이 있어도 허용 목록에서 빠진 수신자에게는 발송하지 않는다.
    const sendAsOwner = (allowedRecipients: Set<string>) => dispatchImmediateEntityAlerts(db,{
      allowedRecipients, actorUserId:ownerId, ownerId, ownerUserIds:[ownerId], workspaceId:opts.workspaceId,
      entityKind:"property",entityId:prop.id,workspaceShared:true,generation:6,label:"",sync:true,origin:"http://localhost",
    });
    await sendAsOwner(new Set([uid,ownerId]));
    expect(received).toHaveLength(9);
    await sendAsOwner(new Set([secondUid,ownerId]));
    expect(received).toHaveLength(10);
    expect(received[9].tag).toBe("rs2:"+pushAccountKey(secondUid)+":"+scope+":"+now);
    expect(received[9].eventId).not.toBe(received[6].eventId);
    expect(received[9].replace).toBe(false);
    const logs = await db.from("alert_push_log").select("pair_key").eq("user_id",uid).throwOnError();
    expect(logs.data.map(x=>x.pair_key)).toEqual(expect.arrayContaining([legacy,"rs2:ready","rs2:"+scope+":1","rs2:"+scope+":4"]));
  } finally {
    clock.mock.restore();
    stub.mock.restore();
    for (const [k,v] of previous) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    await db.from("push_subscriptions").delete().in("user_id",[uid,secondUid]).throwOnError();
  }
});
