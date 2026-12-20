// The host is fixed at build time. Only the server can authorize the signed-in user.
function configuredHost() {
  try { return process.env.NEXT_PUBLIC_ALERT_PREVIEW_HOST || ""; }
  catch { return ""; }
}
export const ALERT_PREVIEW_HOST = configuredHost();
let grant: { current: () => boolean; until: number } | undefined;

export function previewAuthorized() {
  return !!ALERT_PREVIEW_HOST && typeof window !== "undefined" &&
    window.location.origin === "https://" + ALERT_PREVIEW_HOST &&
    !!grant && grant.until > Date.now() && grant.current();
}

export function setPreviewAuthorization(current?: () => boolean) {
  grant = current ? { current, until: Date.now() + 90_000 } : undefined;
}
