import assert from "node:assert/strict";
import { test } from "node:test";
import webpush from "web-push";
import { browserIdentity } from "./pushEventIdentity";
import { PUSH_TTL_SECONDS, pushAccountKey, sendMatchWebPush, sendShareWebPush, SubscriptionExpired } from "./webPushSend";
import { visitExpiryMs } from "./date";

test("D5 • 발송 서비스 대신 모의 수신기로 TTL, 만료, 기존 형식과 새 식별자를 대조한다", async t => {
  const keys = webpush.generateVAPIDKeys();
  const names = ["NEXT_PUBLIC_VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY","VAPID_SUBJECT"];
  const saved = names.map(k => process.env[k]);
  t.after(() => names.forEach((k,i) => { if (saved[i]) process.env[k]=saved[i]; else delete process.env[k]; }));
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  process.env.VAPID_SUBJECT = "mailto:test@example.org";
  const subscription = {endpoint:"http://127.0.0.1:1/d5",p256dh:"k",auth:"a"};
  const input = {subscription,userId:"uid",entityId:"id",label:"private"};
  const received: {tag:string; ttl:number; eventId?:string}[] = [];
  let status = 0;
  t.mock.method(webpush,"sendNotification",async (_sub:unknown,payload:string,options?:{TTL:number}) => {
    if (status) throw Object.assign(new Error("test"),{statusCode:status});
    assert.ok(!payload.includes("private"));
    received.push({...JSON.parse(payload),ttl:options?.TTL});
  });
  const now = 1800000000000;
  t.mock.method(Date,"now",()=>now);
  for (const tab of ["customers","properties","navi"] as const) {
    const eventKey = "share:"+tab+":owner:g1:id";
    await sendShareWebPush({...input,tab,checked:{eventKey,expiresAt:now+1000*PUSH_TTL_SECONDS[tab]}});
    assert.equal(received.at(-1)?.tag,(await browserIdentity("uid",pushAccountKey("uid"),"share",eventKey)).tag);
  }
  for (const kind of ["match","newMatch"] as const) {
    await sendMatchWebPush({...input,kind,customer:{} as never,property:{} as never,customerId:"c",propertyId:"p",
      checked:{eventKey:"pair:c::p",expiresAt:now+1000*PUSH_TTL_SECONDS[kind]}});
  }
  const tab = "navi";
  await sendShareWebPush({...input,tab,checked:{eventKey:"x",expiresAt:now+58000}});
  assert.equal(await sendShareWebPush({...input,tab,checked:{eventKey:"x",expiresAt:now}}),false);
  assert.deepEqual(received.map(r => r.ttl),[14400,14400,1800,3600,3600,58]);
  assert.equal(visitExpiryMs("2030-01-01","09:00"),Date.parse("2030-01-01T12:00:00Z"));
  assert.equal(PUSH_TTL_SECONDS.chat,300);
  assert.equal(PUSH_TTL_SECONDS.external,3600);
  await sendShareWebPush({...input,tab});
  assert.equal(received.at(-1)?.tag,"share:navi:id");
  assert.equal(received.at(-1)?.eventId,undefined);
  for (status of [404,410,429,500]) {
    await assert.rejects(sendShareWebPush({...input,tab}),e => (e instanceof SubscriptionExpired) === (status===404 || status===410));
  }
});
