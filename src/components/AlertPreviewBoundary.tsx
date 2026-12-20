"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { getAccessToken, getAuthEpoch, peekCurrentUser } from "@/lib/auth";
import { ALERT_PREVIEW_HOST, setPreviewAuthorization } from "@/lib/alertPreviewClient";

// Resolve the preview policy before mounting the legacy claim or per-device controllers.
export function AlertPreviewBoundary({children}: {children: ReactNode}) {
  return ALERT_PREVIEW_HOST ? <Trial>{children}</Trial> : children;
}

function Trial({children}: {children: ReactNode}) {
  const uid = useAuthUserId();
  const epoch = getAuthEpoch();
  const [decision, setDecision] = useState<{uid:string;epoch:number;allowed:boolean} | null>(null);
  useEffect(() => {
    if (!uid) return;
    let stopped = false;
    let revision = 0;
    const current = () => !stopped && getAuthEpoch() === epoch && peekCurrentUser()?.id === uid;
    const refresh = async () => {
      const seq = ++revision;
      let allowed = false;
      try {
        if (location.origin !== "https://" + ALERT_PREVIEW_HOST) return;
        const token = await getAccessToken();
        if (!token || !current()) return;
        const res = await fetch("/api/alerts/preview", { cache:"no-store", redirect:"error",
          headers:{ Authorization:"Bearer " + token }, signal:AbortSignal.timeout(10000) });
        const policy = res.ok ? await res.json() : null;
        allowed = policy?.userId === uid && !!policy.build && policy.build === process.env.NEXT_PUBLIC_APP_BUILD_ID;
      } catch { /* Fail closed if authorization is unavailable. */ }
      finally {
        if (current() && revision === seq) {
          setPreviewAuthorization(allowed ? current : undefined);
          setDecision({uid,epoch,allowed});
        }
      }
    };
    const resume = () => { if (!document.hidden) void refresh(); };
    void refresh();
    const interval = window.setInterval(resume, 60000);
    window.addEventListener("online",resume);
    document.addEventListener("visibilitychange",resume);
    return () => {
      stopped = true;
      setPreviewAuthorization();
      clearInterval(interval);
      window.removeEventListener("online",resume);
      document.removeEventListener("visibilitychange",resume);
    };
  },[uid,epoch]);
  if (uid && (decision?.uid !== uid || decision.epoch !== epoch)) return null;
  return <Session key={uid && decision?.allowed ? "trial" : "regular"}>{children}</Session>;
}

function Session({children}: {children:ReactNode}) { return children; }
