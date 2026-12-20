import {test} from "node:test";
import assert from "node:assert/strict";
import {productionAlertUsers} from "./alertPreviewTarget.mjs";

const a="00000000-0000-4000-8000-000000000011";
const b="00000000-0000-4000-8000-000000000022";
const settings = {
  VERCEL:"1", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production",
  ALERT_PRODUCTION_TEST_ENABLED:"1", ALERT_PRODUCTION_TEST_USER_IDS:a,
  NEXT_PUBLIC_ALERT_PRODUCTION_TEST:"1", NEXT_PUBLIC_ALERT_HOSTED:"1",
  NEXT_PUBLIC_SUPABASE_URL:"https://database.invalid", SUPABASE_SERVICE_ROLE_KEY:"mock-only",
  NEXT_PUBLIC_APP_BUILD_ID:"trial-build", NEXT_PUBLIC_ALERT_PREVIEW_HOST:"",
};
test("운영 시험 · 빈 목록이나 잘못된 설정은 전체 비활성",()=>{
  for(const value of [undefined,""," ","*",a+",",a+",wrong",a+";"+b]){
    assert.equal(productionAlertUsers({...settings,ALERT_PRODUCTION_TEST_USER_IDS:value}),null);
  }
  for(const change of [{ALERT_PRODUCTION_TEST_ENABLED:undefined},{ALERT_PRODUCTION_TEST_ENABLED:"0"},
    {VERCEL_ENV:"preview"},{VERCEL_TARGET_ENV:"preview"}]){
    assert.equal(productionAlertUsers({...settings,...change}),null);
  }
  assert.deepEqual(productionAlertUsers({...settings,ALERT_PRODUCTION_TEST_USER_IDS:a+", "+b+","+a}),new Set([a,b]));
});

test("운영 시험 · 실제 API와 동일한 사용자 검사, 049·050에서 기존 방식 유지",async t=>{
  const previous=new Map(Object.keys(settings).map(k=>[k,process.env[k]]));
  Object.assign(process.env,settings);
  t.after(()=>{for(const [k,v] of previous){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
  let version=49;
  const calls:string[]=[];
  const unexpected:string[]=[];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL,init?:RequestInit)=>{
    const req=new Request(input,init);
    const path=new URL(req.url).pathname;
    if(path==="/auth/v1/user"){
      return Response.json({id:req.headers.get("authorization")==="Bearer A"?a:b,aud:"authenticated"});
    }
    if(path==="/rest/v1/alert_ack_cursors" && req.method==="GET"){
      calls.push("050");
      return version>=50?Response.json([]):Response.json({code:"PGRST205"},{status:404});
    }
    if(path==="/rest/v1/rpc/inquiry_notification_events"){
      calls.push("051");
      if ((await req.json()).p_thread_ids.length!==0) unexpected.push("nonempty");
      return version>=51?Response.json([]):Response.json({code:"PGRST202"},{status:404});
    }
    unexpected.push(path);
    throw Error("unexpected call");
  });
  const {alertAuth,productionRecipients}=await import("./serverAlertPreview");
  const {createAdminClient}=await import("./supabase/admin");
  const {GET}=await import("../app/api/alerts/preview/route");
  const ack=await import("../app/api/alerts/acknowledgements/route");
  const admin=createAdminClient();
  const request=(user="A")=>new Request("https://example.invalid/api/alerts/preview",{
    headers:{authorization:"Bearer "+user,"x-user-id":a,"x-alert-sync":"2"},
  });
  const checkLegacy=async(user:string)=>{
    for(const mode of ["chat","push"] as const){
      const auth=await alertAuth(request(user),mode);
      assert.ok(auth && !(auth instanceof Response));
      assert.equal(auth.sync,false);
    }
    assert.equal((await GET(request(user))).status,404);
    assert.equal((await ack.GET(request(user))).status,404);
    assert.equal((await ack.POST(request(user))).status,404);
  };
  for(const value of ["0","1"]){
    process.env.ALERT_PRODUCTION_TEST_ENABLED=value;
    process.env.ALERT_PRODUCTION_TEST_USER_IDS=value==="0"?a:"";
    await checkLegacy("A");
    assert.equal(await productionRecipients(admin,[a,b]),null);
    assert.deepEqual(calls,[]);
  }
  process.env.ALERT_PRODUCTION_TEST_USER_IDS=a;
  await checkLegacy("B");
  assert.equal(await productionRecipients(admin,[b]),null);
  assert.deepEqual(calls,[]);
  for(version of [49,50]){
    calls.length=0;
    await checkLegacy("A");
    assert.equal(await productionRecipients(admin,[a,b]),null);
    assert.deepEqual([...new Set(calls)].sort(),["050","051"]);
  }
  version=51;
  const response=await GET(request());
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{userId:a,build:"trial-build"});
  assert.deepEqual(await productionRecipients(admin,[a,b]),new Set([a]));
  const chat=await alertAuth(request(),"chat");
  assert.ok(chat && !(chat instanceof Response) && chat.sync);
  process.env.ALERT_PRODUCTION_TEST_USER_IDS=b;
  await checkLegacy("A");
  assert.equal((await GET(request("B"))).status,200);
  version=49;
  await checkLegacy("B");
  assert.deepEqual(unexpected,[]);
});
