import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, createHash } from "node:crypto";
import { generateKeyPair, SignJWT, exportJWK } from "jose";

const account = "00000000-1111-4222-8333-444444444444";
const other = "00000000-1111-4222-8333-555555555555";
const host = "alert-qa-git-preview.vercel.app";
const issuer = "https://oidc.vercel.com/fixture";
const qa = "a".repeat(20);
const prod = "b".repeat(20);
const db = "https://" + qa + ".supabase.co";

function settings() {
  const vapid = createECDH("prime256v1");
  vapid.generateKeys();
  const pub = vapid.getPublicKey().toString("base64url");
  const priv = vapid.getPrivateKey().toString("base64url");
  return {
    VERCEL:"1", VERCEL_ENV:"preview", VERCEL_TARGET_ENV:"preview", VERCEL_DEPLOYMENT_ID:"dpl_preview",
    VERCEL_PROJECT_ID:"prj_fixture", ALERT_QA_VERCEL_PROJECT_ID:"prj_fixture", ALERT_QA_TEAM_SLUG:"fixture",
    VERCEL_BRANCH_URL:host, ALERT_QA_PREVIEW_HOST:host, NEXT_PUBLIC_ALERT_PREVIEW_HOST:host,
    VERCEL_GIT_COMMIT_REF:"feat/trial", ALERT_QA_BRANCH:"feat/trial", ALERT_QA_ENABLED:"1",
    NEXT_PUBLIC_APP_URL:"https://"+host, NEXT_PUBLIC_APP_BUILD_ID:"fixture-deployment",
    ALERT_QA_SUPABASE_REF:qa, ALERT_PRODUCTION_SUPABASE_REF:prod, NEXT_PUBLIC_SUPABASE_URL:db,
    NEXT_PUBLIC_SUPABASE_ANON_KEY:"test-anon", SUPABASE_SERVICE_ROLE_KEY:"test-service",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY:pub, VAPID_PRIVATE_KEY:priv, VAPID_SUBJECT:"mailto:test@example.invalid",
    ALERT_QA_KEYSET_SHA256:createHash("sha256").update([db,"test-anon","test-service",pub,priv].join("\n")).digest("hex"),
    ALERT_QA_USER_IDS:account, CRON_SECRET:"mock-cron",
  };
}

function request(token:string, who = "qa", path="/api/alerts/preview", headers:Record<string,string> = {}) {
  return new Request("https://"+host+path,{headers:{host,"x-vercel-oidc-token":token,
    authorization:"Bearer "+who,"x-alert-sync":"2",...headers}});
}

test("공개 시험 전용 알림 · 서명 및 계정 경계", async t => {
  const env = settings();
  const saved = new Map(Object.keys(env).map(k=>[k,process.env[k]]));
  Object.assign(process.env,env);
  t.after(()=>{
    for (const [k,v] of saved) {
      if (v===undefined) delete process.env[k]; else process.env[k]=v;
    }
  });
  const signer = await generateKeyPair("RS256");
  const jwk = await exportJWK(signer.publicKey);
  async function sign(changes:Record<string,string>={}, key=signer.privateKey) {
    return new SignJWT({environment:"preview",project:"trial",project_id:"prj_fixture",
      deployment_id:"dpl_preview",sub:"owner:fixture:project:trial:environment:preview",...changes})
      .setProtectedHeader({alg:"RS256",kid:"fixture"}).setIssuer(issuer).setAudience("https://vercel.com/fixture")
      .setIssuedAt().setExpirationTime("5m").sign(key);
  }
  const signed = await sign();
  let authCalls = 0;
  let checkCron = false;
  const unexpected:string[] = [];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL, init?:RequestInit)=>{
    const url = input instanceof Request ? input.url : String(input);
    if(url===issuer+"/.well-known/openid-configuration") return Response.json({issuer,jwks_uri:issuer+"/keys"});
    if(url===issuer+"/keys") return Response.json({keys:[{...jwk,kid:"fixture",alg:"RS256"}]});
    if(url===db+"/auth/v1/user"){
      authCalls++;
      const bearer = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {})).get("authorization");
      return Response.json({id:bearer==="Bearer qa"?account:other,aud:"authenticated"});
    }
    if (url.startsWith(db+"/rest/v1/alert_ack_cursors?") ||
        url === db+"/rest/v1/rpc/inquiry_notification_events") return Response.json([]);
    if(checkCron && url.startsWith(db+"/rest/v1/push_subscriptions?")) {
      return Response.json([{user_id:other}],{headers:{"content-range":"0-0/1"}});
    }
    unexpected.push(new URL(url).pathname);
    throw Error("unexpected request");
  });
  const { verifyTrial,alertScope } = await import("./serverAlertPreview");
  const preview = await import("../app/api/alerts/preview/route");
  await t.test("시험 계정은 본인의 허용 결과와 빌드만 받는다", async ()=>{
    const result = await preview.GET(request(signed));
    assert.equal(result.status,200);
    assert.deepEqual(await result.json(),{userId:account,build:env.NEXT_PUBLIC_APP_BUILD_ID});
    assert.match(result.headers.get("cache-control")!,/no-store/);
  });
  await t.test("환경값을 Preview로 모두 맞춰도 Production 서명, 다른 배포·프로젝트·서명·호스트는 거부",async ()=>{
    const before = authCalls;
    for(const token of ["", "malformed", await sign({environment:"production"}),
      await sign({sub:"owner:fixture:project:trial:environment:production"}),
      await sign({project_id:"prj_other"}),await sign({deployment_id:"dpl_other"}),
      await sign({},(await generateKeyPair("RS256")).privateKey)]) {
      assert.equal((await preview.GET(request(token))).status,404);
    }
    assert.equal(await alertScope(request(signed,"qa","/",{host:"production.invalid"})),false);
    assert.equal(await alertScope(request(signed,"qa","/",{"x-forwarded-host":"production.invalid"})),false);
    assert.equal(authCalls,before);
  });
  await t.test("시험 DB·키 혼용, 운영 환경, 미지정·잘못된 계정은 인증 전에 차단",async ()=>{
    const another = settings();
    for(const change of [
      {VERCEL_ENV:"production"},{VERCEL_TARGET_ENV:"production"},{ALERT_QA_ENABLED:"0"},{ALERT_QA_ENABLED:undefined},
      {NEXT_PUBLIC_SUPABASE_URL:"https://"+prod+".supabase.co"},{ALERT_QA_SUPABASE_REF:prod},
      {NEXT_PUBLIC_SUPABASE_ANON_KEY:"wrong"},{SUPABASE_SERVICE_ROLE_KEY:"wrong"},
      {NEXT_PUBLIC_VAPID_PUBLIC_KEY:another.NEXT_PUBLIC_VAPID_PUBLIC_KEY},{VAPID_PRIVATE_KEY:another.VAPID_PRIVATE_KEY},
      {VAPID_PRIVATE_KEY:another.VAPID_PRIVATE_KEY,NEXT_PUBLIC_VAPID_PUBLIC_KEY:another.NEXT_PUBLIC_VAPID_PUBLIC_KEY},
      {ALERT_QA_KEYSET_SHA256:undefined},{ALERT_QA_USER_IDS:""},{ALERT_QA_USER_IDS:"*"},
    ]) assert.equal(await verifyTrial(request(signed),{...env,...change},host),false);
  });
  await t.test("허용 목록 밖 토큰과 위조한 사용자 헤더로 직접 호출해도 알림 API 차단",async ()=>{
    const ack = await import("../app/api/alerts/acknowledgements/route");
    const push = await import("../app/api/push/subscribe/route");
    const dispatch = await import("../app/api/alerts/dispatch/route");
    const unread = await import("../app/api/property-inquiries/unread/route");
    for(const run of [preview.GET,ack.GET,ack.POST,push.POST,dispatch.POST,unread.GET]){
      const result = await run(request(signed,"other","/",{"x-user-id":account}));
      assert.equal(result.status,404);
    }
    const cron = await import("../app/api/cron/alerts/route");
    assert.equal((await cron.GET(request(await sign({environment:"production"}),"mock-cron"))).status,404);
    assert.deepEqual(unexpected,[]);
    checkCron = true;
    const result = await cron.GET(request(signed,"mock-cron"));
    assert.equal(result.status,200);
    assert.equal((await result.json()).users,0);
    assert.deepEqual(unexpected,[]);
    checkCron = false;
  });
  await t.test("비활성화하면 이전 사용자 요청도 차단",async ()=>{
    process.env.ALERT_QA_ENABLED = "0";
    assert.equal((await preview.GET(request(signed))).status,404);
    assert.deepEqual(unexpected,[]);
  });
});
