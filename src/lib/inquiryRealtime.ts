/** Realtime은 변경 힌트만. 메시지·권한의 진실 공급원은 기존 서버 API. */
export type InquirySignalKind = "message" | "read" | "metadata";
export type InquirySignal = { threadId: string | null; kind: InquirySignalKind };
export type InquirySignalBatch = { all: boolean; signals: readonly InquirySignal[] };
export const INQUIRY_SAFETY_POLL_MS = 60_000;
export const INQUIRY_SIGNAL_DELAY_MS = 120;
export const INQUIRY_SIGNAL_TABLE = "property_inquiry_signals";
export type InquirySync = "ok" | "retry" | "limited" | "failed";

/** 정상 진입·캐시 복원은 실패가 아니다. 첫 오류만 조용히 재시도한다. */
export function inquirySyncFailure(previous: InquirySync, status: number): InquirySync {
  if (previous !== "ok") return "failed";
  return status === 429 ? "limited" : "retry";
}

export function inquiryPollInterval(ready: boolean, fallbackMs: number, sync: InquirySync = "ok") {
  if (sync === "retry") return 3000;
  return ready ? INQUIRY_SAFETY_POLL_MS : fallbackMs;
}
export function parseInquirySignal(raw: unknown, userId: string): InquirySignal | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.user_id !== userId || !["message","read","metadata"].includes(String(r.kind))) return null;
  if (r.thread_id !== null && (typeof r.thread_id !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(r.thread_id))) return null;
  return { threadId: r.thread_id as string | null, kind: r.kind as InquirySignalKind };
}
export function mergeInquirySignal(batch: InquirySignalBatch, signal: InquirySignal): InquirySignalBatch {
  if (batch.all) return batch;
  if (batch.signals.length >= 100) return { all: true, signals: [] };
  if (batch.signals.some(s => s.kind === signal.kind && (s.threadId === null || s.threadId === signal.threadId))) return batch;
  return { all: false, signals: [...batch.signals.filter(s => !(signal.threadId === null && s.kind === signal.kind)), signal] };
}
export function inquirySignalForThread(batch: InquirySignalBatch, threadId: string): "full" | "message" | "read" | null {
  if (batch.all) return "full";
  const matches = batch.signals.filter(s => s.threadId === null || s.threadId === threadId);
  if (matches.some(s => s.kind === "metadata")) return "full";
  if (matches.some(s => s.kind === "message")) return "message";
  if (matches.some(s => s.kind === "read")) return "read";
  return null;
}

type Owner = { userId: string; epoch: number };
let connected: Owner | null = null;
const statusListeners = new Set<() => void>();
const signalListeners = new Set<(batch: InquirySignalBatch, owner: Owner) => void>();
export function hasInquiryRealtime(userId: string | null, epoch: number) {
  return !!userId && connected?.userId === userId && connected.epoch === epoch;
}
export function subscribeInquiryRealtimeStatus(fn: () => void) {
  statusListeners.add(fn); return () => { statusListeners.delete(fn); };
}
export function setInquiryRealtimeStatus(owner: Owner | null) {
  if (connected?.userId === owner?.userId && connected?.epoch === owner?.epoch) return;
  connected = owner; statusListeners.forEach(fn => fn());
}
export function subscribeInquirySignals(fn: (batch: InquirySignalBatch, owner: Owner) => void) {
  signalListeners.add(fn); return () => { signalListeners.delete(fn); };
}
export function publishInquirySignals(batch: InquirySignalBatch, owner: Owner) {
  signalListeners.forEach(fn => fn(batch, owner));
}
