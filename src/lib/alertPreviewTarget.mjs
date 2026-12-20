// Shared by the offline CLI and server. No credentials needed.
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

// Server and build configuration only. Never publish the user list.
export function productionAlertUsers(env) {
  if (env.VERCEL_ENV !== "production" ||
      (env.VERCEL_TARGET_ENV !== undefined && env.VERCEL_TARGET_ENV !== "production") ||
      env.ALERT_PRODUCTION_TEST_ENABLED !== "1") return null;
  const ids = (env.ALERT_PRODUCTION_TEST_USER_IDS ?? "").split(",").map(id => id.trim());
  if (!ids.every(id => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))) return null;
  return new Set(ids);
}
