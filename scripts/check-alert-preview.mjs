// Offline, pre-build check. Read only public routing identifiers, never keys.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function checkAlertPreview(env) {
  const failures = [];
  const requireMatch = (valid, field) => {
    if (!valid) failures.push(field);
  };
  const project = env.ALERT_QA_SUPABASE_REF;
  const prod = env.ALERT_PRODUCTION_SUPABASE_REF;
  const branch = env.ALERT_QA_BRANCH;
  const host = env.ALERT_QA_PREVIEW_HOST;
  const vercel = env.ALERT_QA_VERCEL_PROJECT_ID;
  const validRef = value => typeof value === "string" && /^[a-z0-9]{20}$/.test(value);

  requireMatch(env.VERCEL_ENV === "preview" &&
    (env.VERCEL_TARGET_ENV === undefined || env.VERCEL_TARGET_ENV === "preview"), "VERCEL_ENV / VERCEL_TARGET_ENV");
  requireMatch(typeof vercel === "string" && /^prj_[a-zA-Z0-9]+$/.test(vercel) &&
    vercel === env.VERCEL_PROJECT_ID, "ALERT_QA_VERCEL_PROJECT_ID / VERCEL_PROJECT_ID");
  requireMatch(typeof branch === "string" && /^feat\/[\w.-]+$/.test(branch) &&
    branch === env.VERCEL_GIT_COMMIT_REF, "ALERT_QA_BRANCH / VERCEL_GIT_COMMIT_REF");
  requireMatch(typeof host === "string" && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(host) &&
    host === env.VERCEL_BRANCH_URL && env.NEXT_PUBLIC_APP_URL === "https://" + host,
    "ALERT_QA_PREVIEW_HOST / VERCEL_BRANCH_URL / NEXT_PUBLIC_APP_URL");
  requireMatch(validRef(project) && validRef(prod) && project !== prod,
    "ALERT_QA_SUPABASE_REF / ALERT_PRODUCTION_SUPABASE_REF");
  requireMatch(validRef(project) && env.NEXT_PUBLIC_SUPABASE_URL === "https://" + project + ".supabase.co",
    "NEXT_PUBLIC_SUPABASE_URL");
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const failures = checkAlertPreview(process.env);
  if (failures.length) {
    console.error("시험 대상 불일치. 빌드 중단", failures.join(", "));
    process.exitCode = 1;
  } else {
    console.log("시험용 공개 주소와 프로젝트 일치. 키·실제 연결·알림 활성 여부는 별도 확인 필요.");
  }
}
