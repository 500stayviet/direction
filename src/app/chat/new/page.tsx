"use client";
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useInquirySignals } from "@/hooks/useInquiryRealtime";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { getAuthEpoch, subscribeAuthChange } from "@/lib/auth";
import { PageHeader } from "@/components/ui/PageHeader";
import { InquiryHeaderActions, InquiryOwnMiniCard } from "@/components/InquiryOwnMiniCard";
import { createInquiry, prepareInquiry, buildDraftInquiryPath, newRequestId, validateDraft, isChatSendEnter, cooldownSeconds, INQUIRY_MESSAGE_MAX, INQUIRY_PLACEHOLDER, type InquiryPairInput, type PreparedInquiry, takePreparedInquiry } from "@/lib/inquiryClient";
import { ownInquiryDetailHref, rememberChatReturn, takeChatReturn, safeChatReturn } from "@/lib/inquiryOwnCard";
import { setThreadCache } from "@/lib/inquiryThreadCache";
import { requestUnreadRefresh } from "@/lib/inquiryUnread";

function DraftRoute() {
  const params = useSearchParams();
  const userId = useAuthUserId();
  const query = params.toString();
  const input = useMemo<InquiryPairInput | null>(() => {
    if (!safeChatReturn(`/chat/new?${query}`)) return null;
    const q = new URLSearchParams(query);
    const read = (key: string) => { const v = q.get(key); return v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined; };
    return { baseKind: q.get("kind") as "customer" | "property", baseId: q.get("base")!, targetPublicId: q.get("target")!,
      filter: { deposit: { min: read("depositMin"), max: read("depositMax") }, monthlyRent: { min: read("rentMin"), max: read("rentMax") } } };
  }, [query]);
  return input && userId ? <DraftChat key={`${userId}:${query}`} input={input} userId={userId} /> :
    <><PageHeader title="문의" backHref="/chat"/><p className="py-6 text-center text-sm text-gray-500">{input ? "로그인이 필요합니다." : "문의 대상이 올바르지 않습니다."}</p></>;
}
export default function NewChatPage() { return <Suspense fallback={<p className="py-6 text-center text-sm text-gray-500">불러오는 중...</p>}><DraftRoute/></Suspense>; }

function DraftChat({ input, userId }: { input: InquiryPairInput; userId: string }) {
  const router = useRouter();
  const path = buildDraftInquiryPath(input);
  const [prepared, setPrepared] = useState<PreparedInquiry | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const [preparedEpoch, setPreparedEpoch] = useState<number | null>(null);
  const latest = preparedEpoch === epoch;
  const [cooldown, setCooldown] = useState(0);
  const alive = useRef(false), busy = useRef(false), preparing = useRef(false), composing = useRef(false);
  const attempted = useRef<{ body: string; id: string } | null>(null);
  const draftRef = useRef("");
  draftRef.current = draft;
  const refresh = async () => {
    if (busy.current || preparing.current || !alive.current) return;
    const epoch = getAuthEpoch();
    preparing.current = true;
    const res = await prepareInquiry(input);
    preparing.current = false;
    if (!alive.current || busy.current || epoch !== getAuthEpoch()) return;
    if (!res.ok) { setPreparedEpoch(null); setError(res.message); return; }
    if (res.threadId && !attempted.current) {
      // Existing room, including a simultaneous incoming first message. Do not send automatically.
      const next = `/chat/${res.threadId}`;
      if (draftRef.current) rememberChatReturn(userId, epoch, next, draftRef.current, 0);
      router.replace(next); return;
    }
    setPrepared(res); setPreparedEpoch(epoch);
  };
  useEffect(() => {
    alive.current = true;
    const saved = takeChatReturn(userId, getAuthEpoch(), path);
    if (saved) setDraft(saved.draft);
    const prepared = takePreparedInquiry(userId, getAuthEpoch(), path);
    if (prepared) { setPrepared(prepared); setPreparedEpoch(getAuthEpoch()); }
    else void refresh();
    return () => { alive.current = false; };
    // input/user/path are keyed by the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 준비 상태에도 같은 계정의 메시지/메타 변경을 반영한다(상대가 먼저 보냈을 때 기존 방으로 이동).
  useInquirySignals(userId, batch => { if (batch.all || batch.signals.some(s => s.kind !== "read")) void refresh(); });
  // 최초 문의 전에는 상대의 연결 방이 없어 메타데이터 신호를 보낼 수 없다. 기존 확인 주기 유지.
  useVisiblePolling(refresh, 5000, true);
  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const valid = validateDraft(draft);
  const send = async () => {
    if (!valid.ok || !latest || busy.current || cooldown) return;
    const body = valid.body, epoch = getAuthEpoch();
    if (!attempted.current || attempted.current.body !== body) attempted.current = { body, id: newRequestId() };
    const req = attempted.current;
    busy.current = true; setSending(true); setError("");
    const res = await createInquiry({ ...input, message: body, clientRequestId: req.id });
    busy.current = false;
    if (!alive.current) return;
    setSending(false);
    if (epoch !== getAuthEpoch()) { setPreparedEpoch(null); void refresh(); return; }
    if (!res.ok) {
      setError(res.message);
      if (res.status === 429) setCooldown(cooldownSeconds(res.retryAfterSeconds));
      if (res.status === 401 || res.status === 404 || res.status === 409) { setPreparedEpoch(null); void refresh(); }
      return;
    }
    // 서버 확정 메시지만 기존 RAM 캐시로 인계. 이전 페이지 유무는 본방 최신 조회로 확정한다.
    setThreadCache({ userId, epoch, threadId: res.thread.threadId, thread: res.thread, messages:[res.message],
      olderCursor:null, olderKnown:false, readIds:[], readCheckedAt:0 });
    attempted.current = null;
    requestUnreadRefresh();
    router.replace(`/chat/${res.thread.threadId}`);
  };
  const record = latest ? prepared?.ownRecord ?? null : null;
  return <div className="flex h-[calc(100dvh-0.5rem-env(safe-area-inset-top))] flex-col" data-testid="chat-draft">
    <PageHeader title={latest ? prepared?.counterpartName ?? "문의" : "문의"} backHref={`/${input.baseKind === "customer" ? "customers" : "properties"}/${encodeURIComponent(input.baseId)}`}
      right={<InquiryHeaderActions userId={userId} phone={latest ? prepared?.counterpartPhone ?? null : null}/>}/>
    {prepared && <InquiryOwnMiniCard record={record} initiatorKind={input.baseKind} onOpen={record && !sending && !attempted.current ? () => {
      rememberChatReturn(userId, getAuthEpoch(), path, draft, 0); router.push(ownInquiryDetailHref(record, path));
    } : undefined}/>}
    <div className="min-h-0 flex-1 overflow-y-auto py-6">
      {sending && attempted.current ? <div className="flex justify-end"><div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl bg-[#3182F6]/70 px-3 py-2 text-sm text-white">
        {attempted.current.body}<span className="mt-0.5 flex justify-end text-[10px] text-blue-100">전송 중</span>
      </div></div> : <p className="text-center text-sm text-gray-500">{prepared ? INQUIRY_PLACEHOLDER : error || "불러오는 중..."}</p>}
    </div>
    <form className="shrink-0 border-t border-gray-100 bg-white px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {error && <p role="alert" className="mb-1 text-xs font-semibold text-red-600">{error} 입력한 내용은 그대로 남아 있어요.</p>}
      <div className="flex items-end gap-2">
        <textarea rows={1} disabled={sending} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="메시지 입력" placeholder={INQUIRY_PLACEHOLDER}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={(e) => { if (!composing.current && isChatSendEnter({ key:e.key,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey,altKey:e.altKey,metaKey:e.metaKey,isComposing:e.nativeEvent.isComposing,keyCode:e.nativeEvent.keyCode })) { e.preventDefault(); if (!e.repeat) void send(); } }}
          className="max-h-28 min-h-[40px] min-w-0 flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#3182F6]"/>
        <button type="submit" disabled={!valid.ok || !latest || sending || cooldown>0} className="h-10 shrink-0 rounded-xl bg-[#3182F6] px-4 text-sm font-bold text-white disabled:opacity-50">{sending ? "전송 중" : cooldown>0 ? `${cooldown}초` : "보내기"}</button>
      </div>
      <p className="mt-0.5 text-right text-[10px] text-gray-400">{draft.length}/{INQUIRY_MESSAGE_MAX}</p>
    </form>
  </div>;
}
