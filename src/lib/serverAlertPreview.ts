import { matchesTrialKeys } from "./alertPreviewKeys.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { checkAlertPreview, productionAlertUsers } from "./alertPreviewTarget.mjs";
import { ALERT_PREVIEW_HOST, PRODUCTION_ALERT_TRIAL } from "./alertPreviewClient";
import { isAlertD1ServerRequestAllowed } from "./alertAcknowledgements";
import { getAuthUserFromToken, getBearerToken } from "./serverAuth";

type Env = Record<string, string | undefined>;
type Verifier = Parameters<typeof jwtVerify>[1];
export type AlertScope = false | null | ReadonlySet<string>; // denied, ordinary, test users

export function trialProject(env: Env) {
  return env.VERCEL_ENV === "preview" && !!(env.ALERT_QA_VERCEL_PROJECT_ID || env.ALERT_QA_ENABLED);
}

// A refused trial must not cause an error-log write to an unverified database.
export const trialLogOptions = PRODUCTION_ALERT_TRIAL || ALERT_PREVIEW_HOST || trialProject(process.env)
  ? { expectedStatuses: [404] } : undefined;

// Only Vercel's team-specific issuer is trusted. Do not follow URLs from the token.
let remote: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;
async function issuerKeys(issuer: string) {
  if (remote?.issuer === issuer) return remote.keys;
  const res = await fetch(issuer + "/.well-known/openid-configuration", {
    redirect: "error", signal: AbortSignal.timeout(4000), cache:"no-store",
  });
  if (!res.ok) throw Error("OIDC unavailable");
  const info = await res.json();
  const url = new URL(info.jwks_uri);
  if (info.issuer !== issuer || url.origin !== "https://oidc.vercel.com") throw Error("unexpected issuer");
  remote = { issuer, keys:createRemoteJWKSet(url, { timeoutDuration:4000 }) };
  return remote.keys;
}

export async function verifyTrial(request: Request, env: Env, buildHost: string,
  keys: (issuer: string) => Promise<Verifier> = issuerKeys): Promise<false | ReadonlySet<string>> {
  try {
    if (env.ALERT_QA_ENABLED !== "1" || env.VERCEL !== "1" || checkAlertPreview(env).length ||
        !buildHost || env.ALERT_QA_PREVIEW_HOST !== buildHost ||
        new URL(request.url).origin !== "https://" + buildHost || request.headers.get("host") !== buildHost ||
        (request.headers.has("x-forwarded-host") && request.headers.get("x-forwarded-host") !== buildHost) ||
        !matchesTrialKeys(env)) return false;
    const users = (env.ALERT_QA_USER_IDS ?? "").split(",").map(v=>v.trim());
    if (!users.every(id=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))) return false;
    const team = env.ALERT_QA_TEAM_SLUG;
    const token = request.headers.get("x-vercel-oidc-token");
    if (!team || !/^[a-z0-9-]+$/.test(team) || !token || !env.VERCEL_DEPLOYMENT_ID) return false;
    const issuer = "https://oidc.vercel.com/" + team;
    const {payload} = await jwtVerify(token, await keys(issuer), {
      algorithms:["RS256"], issuer, audience:"https://vercel.com/" + team,
      requiredClaims:["exp","iat","sub","project","project_id","deployment_id","environment"],
    });
    if (payload.environment !== "preview" || payload.project_id !== env.VERCEL_PROJECT_ID ||
        payload.deployment_id !== env.VERCEL_DEPLOYMENT_ID ||
        payload.sub !== "owner:" + team + ":project:" + payload.project + ":environment:preview") return false;
    return new Set(users);
  } catch { return false; }
}

export function alertScope(request: Request): Promise<AlertScope> | AlertScope {
  if (!ALERT_PREVIEW_HOST && !trialProject(process.env)) return null;
  // Public keys and URLs must match what this build actually passed to the browser.
  return verifyTrial(request, {
    VERCEL:process.env.VERCEL,
    VERCEL_ENV:process.env.VERCEL_ENV,
    VERCEL_TARGET_ENV:process.env.VERCEL_TARGET_ENV,
    VERCEL_BRANCH_URL:process.env.VERCEL_BRANCH_URL,
    VERCEL_GIT_COMMIT_REF:process.env.VERCEL_GIT_COMMIT_REF,
    VERCEL_PROJECT_ID:process.env.VERCEL_PROJECT_ID,
    VERCEL_DEPLOYMENT_ID:process.env.VERCEL_DEPLOYMENT_ID,
    ALERT_QA_TEAM_SLUG:process.env.ALERT_QA_TEAM_SLUG,
    ALERT_QA_BRANCH:process.env.ALERT_QA_BRANCH,
    ALERT_QA_VERCEL_PROJECT_ID:process.env.ALERT_QA_VERCEL_PROJECT_ID,
    ALERT_QA_PREVIEW_HOST:process.env.ALERT_QA_PREVIEW_HOST,
    ALERT_QA_SUPABASE_REF:process.env.ALERT_QA_SUPABASE_REF,
    ALERT_PRODUCTION_SUPABASE_REF:process.env.ALERT_PRODUCTION_SUPABASE_REF,
    ALERT_QA_ENABLED:process.env.ALERT_QA_ENABLED,
    ALERT_QA_USER_IDS:process.env.ALERT_QA_USER_IDS,
    ALERT_QA_KEYSET_SHA256:process.env.ALERT_QA_KEYSET_SHA256,
    SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_SERVICE_ROLE_KEY,
    VAPID_PRIVATE_KEY:process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT:process.env.VAPID_SUBJECT,
    NEXT_PUBLIC_SUPABASE_URL:process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_APP_URL:process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY:process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  }, ALERT_PREVIEW_HOST);
}

export function alertDenied() {
  return Response.json({ok:false}, {status:404,headers:{"Cache-Control":"no-store"}});
}

type Admin = NonNullable<Awaited<ReturnType<typeof getAuthUserFromToken>>>["admin"];

// An empty thread list checks 051 and its dependency on 050 without reading messages.
// No cache across deployments or rollbacks. A failed probe never authorizes sync.
export async function alertSchemaReady(admin: Admin, userId: string) {
  try {
    const signal = AbortSignal.timeout(3000);
    const [cursor, events] = await Promise.all([
      admin.from("alert_ack_cursors").select("last_seq").limit(0).abortSignal(signal),
      admin.rpc("inquiry_notification_events",{p_user:userId,p_thread_ids:[]}).abortSignal(signal),
    ]);
    return !cursor.error && !events.error && Array.isArray(cursor.data) && cursor.data.length === 0 &&
      Array.isArray(events.data) && events.data.length === 0;
  } catch { return false; }
}

function productionUsers(): ReadonlySet<string> | null {
  return PRODUCTION_ALERT_TRIAL ? productionAlertUsers(process.env) : null;
}

export async function productionRecipients(admin: Admin, recipients: string[]) {
  const users = productionUsers();
  const first = users && recipients.find(id => users.has(id));
  return first && await alertSchemaReady(admin,first) ? users : null;
}

// Authorize before touching the DB whenever a trial-only request is made.
export async function alertAuth(request: Request, mode: "ack" | "push" | "dispatch" | "chat" | "preview", synthetic = false) {
  const versioned = request.headers.get("x-alert-sync") === "2";
  const scope = mode === "chat" && !versioned ? null : await alertScope(request);
  const local = isAlertD1ServerRequestAllowed(request);
  const users = mode === "chat" && !versioned ? null : productionUsers();
  const exclusive = mode === "preview" || (mode === "ack" && !local && !synthetic);
  if (scope === false || (exclusive && !scope && !users)) return alertDenied();
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return scope || (exclusive && users) ? alertDenied() : null;
  if (scope && !scope.has(auth.user.id)) return alertDenied();
  const participant = mode !== "dispatch" && users?.has(auth.user.id);
  const ready = (scope || participant) && await alertSchemaReady(auth.admin, auth.user.id);
  if ((scope || exclusive) && !ready && !local && !synthetic) return alertDenied();
  return { ...auth, scope, sync: (mode !== "chat" || versioned) && (ready || local) };
}
