// The host is fixed at build time. Only the server can authorize the signed-in user.
function configuredHost() {
  try { return process.env.NEXT_PUBLIC_ALERT_PREVIEW_HOST || ""; }
  catch { return ""; }
}
export const ALERT_PREVIEW_HOST = configuredHost();
export const PRODUCTION_ALERT_TRIAL = (() => {
  try { return process.env.NEXT_PUBLIC_ALERT_PRODUCTION_TEST === "1"; }
  catch { return false; }
})();
export const ALERT_TRIAL_BUILD = PRODUCTION_ALERT_TRIAL || !!ALERT_PREVIEW_HOST;
export function trialOrigin() {
  return typeof window !== "undefined" && (PRODUCTION_ALERT_TRIAL
    ? window.location.protocol === "https:"
    : !!ALERT_PREVIEW_HOST && window.location.origin === "https://" + ALERT_PREVIEW_HOST);
}
let grant: { current: () => boolean; until: number } | undefined;

export function previewAuthorized() {
  return trialOrigin() &&
    !!grant && grant.until > Date.now() && grant.current();
}

export function setPreviewAuthorization(current?: () => boolean) {
  grant = current ? { current, until: Date.now() + 90_000 } : undefined;
}
