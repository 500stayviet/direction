"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getAccessToken, getAuthEpoch, subscribeAuthChange } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  hasInquiryRealtime, subscribeInquiryRealtimeStatus, setInquiryRealtimeStatus,
  subscribeInquirySignals, publishInquirySignals, mergeInquirySignal, parseInquirySignal,
  type InquirySignalBatch, INQUIRY_SIGNAL_TABLE, INQUIRY_SIGNAL_DELAY_MS,
} from "@/lib/inquiryRealtime";

const empty = (): InquirySignalBatch => ({ all:false, signals:[] });
/** 앱 전역 단일 채널. 채팅 방마다 소켓을 열지 않는다. */
export function useInquiryRealtimeConnection(userId: string | null) {
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  useEffect(() => {
    if (!userId) { setInquiryRealtimeStatus(null); return; }
    const owner = { userId, epoch };
    let generation = 0, disposed = false, pending = false, channel: RealtimeChannel | null = null;
    let client: ReturnType<typeof createClient> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null, timer: ReturnType<typeof setTimeout> | null = null;
    let batch = empty();
    const visible = () => document.visibilityState === "visible";
    const owns = (gen: number) => !disposed && gen === generation && epoch === getAuthEpoch() && visible();
    const flush = () => {
      timer = null;
      if (!owns(generation)) { batch = empty(); return; }
      const next = batch; batch = empty();
      publishInquirySignals(next, owner);
    };
    const enqueue = (next: InquirySignalBatch) => {
      batch = next;
      if (timer === null) timer = setTimeout(flush, INQUIRY_SIGNAL_DELAY_MS);
    };
    const stop = () => {
      generation++; pending = false; setInquiryRealtimeStatus(null);
      if (timer !== null) clearTimeout(timer);
      if (retry !== null) clearTimeout(retry);
      timer = retry = null; batch = empty();
      const prev = channel; channel = null;
      if (prev && client) void client.removeChannel(prev).catch(() => undefined);
    };
    const scheduleRetry = () => {
      if (retry === null && visible() && !disposed) retry = setTimeout(() => { retry = null; void start(); }, 60_000);
    };
    const start = async () => {
      if (!visible() || disposed || channel || pending || epoch !== getAuthEpoch()) return;
      const gen = ++generation; pending = true;
      try {
        const token = await getAccessToken();
        if (!owns(gen)) return;
        if (!token) { scheduleRetry(); return; }
        client = createClient();
        // 같은 앱 인증 토큰으로 기존 shared WebSocket을 사용한다.
        await client.realtime.setAuth(token);
        if (!owns(gen)) return;
        // 041 미적용/권한 실패는 정상 연결로 간주하지 않는다.
        const probe = await client.from(INQUIRY_SIGNAL_TABLE).select("revision").eq("user_id", userId).maybeSingle();
        if (!owns(gen)) return;
        if (probe.error) { scheduleRetry(); return; }
        let revision = Number(probe.data?.revision ?? 0);
        const c = client.channel(`inquiry-signal:${userId}:${epoch}`);
        channel = c;
        c.on("postgres_changes", { event:"*", schema:"public", table:INQUIRY_SIGNAL_TABLE, filter:`user_id=eq.${userId}` }, payload => {
          if (!owns(gen) || payload.eventType === "DELETE") return;
          const signal = parseInquirySignal(payload.new, userId);
          if (signal) {
            const next = Number((payload.new as Record<string, unknown>).revision);
            if (!Number.isSafeInteger(next) || next < 1) { enqueue({ all:true, signals:[] }); return; }
            if (next <= revision) return;
            const gap = next !== revision + 1;
            revision = next;
            enqueue(gap ? { all:true, signals:[] } : mergeInquirySignal(batch, signal));
          }
        });
        c.on("system", {}, payload => {
          if (!owns(gen)) return;
          const p = payload as { status?: string; extension?: string };
          if (p.extension === "postgres_changes" && p.status === "error") {
            stop(); scheduleRetry();
          }
        });
        c.subscribe(status => {
          if (!owns(gen)) return;
          if (status === "SUBSCRIBED") {
            setInquiryRealtimeStatus(owner);
            // 첫 구독/재구독 사이에 놓친 이벤트를 서버에서 복구한다.
            enqueue({ all:true, signals:[] });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setInquiryRealtimeStatus(null);
            enqueue({ all:true, signals:[] });
            // CLOSED는 자동 재구독되지 않을 수 있다. 그 외 SDK가 재시도한다.
            if (status === "CLOSED") { stop(); scheduleRetry(); }
          }
        });
      } catch {
        if (owns(gen)) { stop(); scheduleRetry(); }
      } finally {
        if (gen === generation) pending = false;
      }
    };
    const resume = () => {
      if (!visible()) { stop(); return; }
      void start();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("online", resume);
    void start();
    return () => {
      disposed = true; stop();
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("pageshow",resume);
      window.removeEventListener("online",resume);
    };
  }, [userId, epoch]);
}
export function useInquiryRealtimeReady(userId: string | null) {
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  return useSyncExternalStore(subscribeInquiryRealtimeStatus, () => hasInquiryRealtime(userId, epoch), () => false);
}
/** 구독의 발신 계정·인증 세대를 다시 확인하고 현재 화면만 갱신한다. */
export function useInquirySignals(userId: string | null, onSignal: (batch: InquirySignalBatch) => void) {
  const ref = useRef(onSignal); ref.current = onSignal;
  useEffect(() => subscribeInquirySignals((batch, owner) => {
    if (owner.userId === userId && owner.epoch === getAuthEpoch() && document.visibilityState === "visible") ref.current(batch);
  }), [userId]);
}
