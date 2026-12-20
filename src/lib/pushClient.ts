"use client";

import { isAlertD1ActiveInBrowser } from "@/lib/alertAcknowledgements";
import { getAccessToken } from "@/lib/auth";
import { pushEnvReady } from "@/lib/pwaDetect";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Safe = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64Safe);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

let registered: { uid: string; endpoint: string } | null = null;

export async function hasRegisteredPush(uid: string) {
  if (!registered || uid !== registered.uid) return false;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
    return registered?.uid === uid && !!sub && sub.endpoint === registered.endpoint;
  } catch { return false; }
}

export async function subscribeWebPush(userId: string): Promise<boolean> {
  if (!pushEnvReady() || !userId) return false;
  const reg = await registerAppServiceWorker();
  if (!reg) return false;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim();
  let sub: PushSubscription | null;
  try {
    sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }
  } catch {
    return false;
  }

  const token = await getAccessToken();
  if (!token) return false;

  const version = !isAlertD1ActiveInBrowser() ? 1 : await new Promise<number>((resolve) => {
    const sw = navigator.serviceWorker.controller;
    if (!sw) return resolve(1);
    const channel = new MessageChannel();
    const finish = (v: number) => { channel.port1.close(); resolve(v); };
    const timeout = setTimeout(() => finish(1), 500);
    channel.port1.onmessage = (e) => {
      clearTimeout(timeout);
      finish(e.data?.v === 2 ? 2 : 1);
    };
    try { sw.postMessage({ type: "PUSH_VERSION" }, [channel.port2]); }
    catch { clearTimeout(timeout); finish(1); }
  });
  const json = sub.toJSON();
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: json.keys,
      userAgent: navigator.userAgent,
      ...(version === 2 ? { pushVersion: 2 } : {}),
    }),
  });
  if (res.ok && version === 2) {
    const result = await res.json().catch(() => null);
    registered = result?.pushVersion === 2 ? { uid: userId, endpoint: sub.endpoint } : null;
  }
  return res.ok;
}

export async function unsubscribeWebPush(): Promise<void> {
  registered = null;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;

  const token = await getAccessToken();
  if (token) {
    await fetch("/api/push/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => undefined);
  }
  await sub.unsubscribe().catch(() => undefined);
}

export async function syncWebPushSubscription(userId: string | null): Promise<void> {
  if (!userId || !pushEnvReady()) return;
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  await subscribeWebPush(userId).catch(() => false);
}
