import test from "node:test";
import assert from "node:assert/strict";
import { checkAlertPreview } from "./check-alert-preview.mjs";

const qa = "a".repeat(20);
const prod = "b".repeat(20);
const env = {
  VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
  VERCEL_PROJECT_ID:"prj_test1", ALERT_QA_VERCEL_PROJECT_ID:"prj_test1",
  VERCEL_GIT_COMMIT_REF:"feat/alert-test", ALERT_QA_BRANCH:"feat/alert-test",
  VERCEL_BRANCH_URL:"test-git-qa.vercel.app", ALERT_QA_PREVIEW_HOST:"test-git-qa.vercel.app",
  NEXT_PUBLIC_APP_URL:"https://test-git-qa.vercel.app",
  ALERT_QA_SUPABASE_REF:qa, ALERT_PRODUCTION_SUPABASE_REF:prod,
  NEXT_PUBLIC_SUPABASE_URL:"https://"+qa+".supabase.co",
};

test("허용한 시험 대상만 통과하고 비밀값에는 접근하지 않는다", () => {
  const guarded = new Proxy(env, {get(target,key) {
    assert.ok(Object.hasOwn(target,key));
    return target[key];
  }});
  assert.deepEqual(checkAlertPreview(guarded),[]);
  for (const k of Object.keys(env).filter(k => k !== "VERCEL_TARGET_ENV")) {
    assert.ok(checkAlertPreview({...env,[k]:undefined}).length,k);
  }
});
for (const [name,changes] of Object.entries({
  production:{VERCEL_ENV:"production"}, target:{VERCEL_TARGET_ENV:"production"},
  same:{ALERT_PRODUCTION_SUPABASE_REF:qa}, productionDb:{NEXT_PUBLIC_SUPABASE_URL:"https://"+prod+".supabase.co"},
  suffix:{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+".invalid"},
  credentials:{NEXT_PUBLIC_SUPABASE_URL:"https://"+qa+".supabase.co@other.invalid"},
  path:{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+"/rest/v1"},
  project:{VERCEL_PROJECT_ID:"prj_other"}, branch:{VERCEL_GIT_COMMIT_REF:"main"},
  bothMain:{VERCEL_GIT_COMMIT_REF:"main",ALERT_QA_BRANCH:"main"},
  host:{VERCEL_BRANCH_URL:"other.vercel.app"}, app:{NEXT_PUBLIC_APP_URL:"http://test-git-qa.vercel.app"},
})) {
  test("시험 대상 차단 / "+name,()=>assert.ok(checkAlertPreview({...env,...changes}).length));
}
