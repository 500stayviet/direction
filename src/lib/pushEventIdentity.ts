export type PushKind = "match" | "newMatch" | "share";
export type PushIdentity = { v: 2; account: string; kind: PushKind; eventId: string; shareGeneration?: number; tag: string };

export function pushEventInput(uid: string, kind: PushKind, key: string) {
  return JSON.stringify([2, uid, kind, key]);
}

export function pushIdentity(account: string, kind: PushKind, eventId: string): PushIdentity {
  return { v: 2, account, kind, eventId, tag: `dir:v2:${account}:${eventId}` };
}

export function validIdentity(data: Partial<PushIdentity> | null, tag: unknown): data is PushIdentity {
  return data?.v === 2 && (data.kind === "match" || data.kind === "newMatch" || data.kind === "share") &&
    typeof data.account === "string" && /^[0-9a-f]{16}$/.test(data.account) &&
    typeof data.eventId === "string" && /^[0-9a-f]{64}$/.test(data.eventId) &&
    data.tag === tag && (tag === pushIdentity(data.account, data.kind, data.eventId).tag ||
      (data.kind === "share" && Number.isSafeInteger(data.shareGeneration) && data.shareGeneration! >= 0 &&
        typeof tag === "string" && /^rs2:[a-f0-9]{16}:[a-f0-9]{16}:\d+$/.test(tag) &&
        tag.split(":")[1] === data.account));
}

export async function browserIdentity(uid: string, account: string, kind: PushKind, key: string) {
  const bytes = new TextEncoder().encode(pushEventInput(uid, kind, key));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return pushIdentity(account, kind, Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join(""));
}
