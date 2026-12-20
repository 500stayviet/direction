import { createHash, createECDH } from "node:crypto";

// Compare an independently prepared fingerprint. Never derive the expected value from deployment variables.
export function matchesTrialKeys(env) {
  const keys = [env.NEXT_PUBLIC_SUPABASE_ANON_KEY, env.SUPABASE_SERVICE_ROLE_KEY,
    env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY];
  if (keys.some(k => !k || k.trim() !== k) || !env.VAPID_SUBJECT?.trim()) return false;
  const hash = createHash("sha256").update([env.NEXT_PUBLIC_SUPABASE_URL, ...keys].join("\n")).digest("hex");
  if (hash !== env.ALERT_QA_KEYSET_SHA256) return false;
  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(env.VAPID_PRIVATE_KEY, "base64url"));
    return pair.getPublicKey().toString("base64url") === env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  } catch { return false; }
}
