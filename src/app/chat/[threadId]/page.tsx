"use client";

import { AppLoading } from "@/components/AppLoading";

import { InquiryHeaderActions } from "@/components/InquiryOwnMiniCard";
import { InquiryMatchCardsView } from "@/components/InquiryMatchCards";
import { keepEnrichment } from "@/lib/inquiryMatchCards";
import { takeChatReturn, clearChatReturn } from "@/lib/inquiryOwnCard";
import { getAuthEpoch } from "@/lib/auth";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useInquiryRealtimeReady, useInquirySignals } from "@/hooks/useInquiryRealtime";
import { type InquirySync, inquirySyncFailure, inquiryPollInterval, inquirySignalForThread } from "@/lib/inquiryRealtime";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import {
  AFTER_PAGE_LIMIT,
  EMPTY_READ_VIEW,
  INQUIRY_CLOSED_TEXT,
  INQUIRY_GONE_TEXT,
  INQUIRY_MESSAGE_MAX,
  INQUIRY_PLACEHOLDER,
  PHONE_UNDISCLOSED_TEXT,
  READ_DOT_LABEL,
  readDotClassName,
  replyReminderText,
  THREAD_POLL_MS,
  applyReadCheck,
  canSendIn,
  dropExpiredMessages,
  cooldownSeconds,
  canDispatchSend,
  canStartSend,
  hasFailedOutbox,
  outboxAdd,
  outboxDropConfirmed,
  outboxFail,
  outboxRemove,
  outboxSending,
  type OutboxItem,
  formatChatTime,
  isNearBottom,
  incomingAfter,
  isChatSendEnter,
  loadLatestMessages,
  loadNewerMessages,
  loadMessageDelta,
  loadOlderMessages,
  loadReadStatuses,
  markReadCheckFailed,
  markMessagesRead,
  mergeMessages,
  newRequestId,
  phoneStatus,
  readCheckIds,
  readDotState,
  reconcileLatest,
  replyReminderDueAt,
  scrollTopAfterPrepend,
  scrollTopToKeepAnchor,
  sendInquiryMessage,
  serverNowMs,
  shouldShowReplyReminder,
  validateDraft,
  type InquiryMessage,
  type InquiryThread,
  type ReadView,
} from "@/lib/inquiryClient";
import {
  canMarkRead,
  clearUnread,
  createReadQueue,
  isBubbleReadable,
  requestUnreadRefresh,
} from "@/lib/inquiryUnread";
import {
  forgetMatchSummary,
  getThreadCache,
  peekScrollAnchor,
  peekThreadCache,
  rememberMatchSummary,
  rememberScrollAnchor,
  removeThreadCache,
  setThreadCache,
  takeScrollAnchor,
  type ScrollAnchor,
} from "@/lib/inquiryThreadCache";
import { matchSummary } from "@/lib/inquiryMatchCards";

type Status = "loading" | "ready" | "gone" | "auth" | "error";

function findMessageNode(root: HTMLElement, id: string): HTMLElement | null {
  for (const n of root.querySelectorAll<HTMLElement>("[data-msg-id]")) if (n.dataset.msgId === id) return n;
  return null;
}

/** 스크롤 영역에서 보이는 첫 메시지와 영역 위쪽으로부터의 거리 */
function readScrollAnchor(root: HTMLElement): ScrollAnchor | null {
  const top = root.getBoundingClientRect().top;
  for (const n of root.querySelectorAll<HTMLElement>("[data-msg-id]")) {
    const r = n.getBoundingClientRect();
    if (r.bottom > top + 1) return n.dataset.msgId ? { messageId: n.dataset.msgId, offset: r.top - top } : null;
  }
  return null;
}

/** 내 발신 말풍선의 읽음 점 — 회색(미확인)·초록(상대가 실제 확인)·빈 원(확인 중/불가), 의미는 aria-label 로도 구분 */
function ReadDot({ state }: { state: ReturnType<typeof readDotState> }) {
  return (
    <span
      role="img"
      aria-label={READ_DOT_LABEL[state]}
      title={READ_DOT_LABEL[state]}
      data-read-state={state}
      className={readDotClassName(state)}
    />
  );
}

/**
 * 확정 메시지 목록 — 입력(초안) 변경으로 부모가 다시 그려져도 messages·readView 가 같으면 다시 그리지 않는다.
 * data-incoming-id 는 읽음 관찰기가 증분으로 찾는다.
 */
const ThreadMessages = memo(function ThreadMessages({ messages, readView, boundary }: {
  messages: InquiryMessage[]; readView: ReadView; boundary: string | null;
}) {
  return (
    <>
      {messages.map((m) => (
        <Fragment key={m.id}>
        {m.id === boundary && (
          <div data-testid="chat-read-boundary" className="flex items-center gap-2 py-2 text-[11px] font-semibold text-slate-500">
            <span className="h-px flex-1 bg-slate-300" />
            여기까지 읽으셨습니다
            <span className="h-px flex-1 bg-slate-300" />
          </div>
        )}
        <div
          data-msg-id={m.id}
          data-incoming-id={m.mine ? undefined : m.id}
          className={`flex ${m.mine ? "justify-end" : "justify-start"}`}
        >
          <div
            className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
              m.mine ? "bg-[#3182F6] text-white" : "bg-white text-gray-800 shadow-sm"
            }`}
          >
            {m.body}
            <span
              className={`mt-0.5 flex items-center gap-1.5 text-[10px] ${m.mine ? "justify-end text-blue-100" : "text-gray-400"}`}
            >
              {m.mine ? <ReadDot state={readDotState(readView, m.id)} /> : null}
              {formatChatTime(m.createdAt)}
            </span>
          </div>
        </div>
        </Fragment>
      ))}
    </>
  );
});

/**
 * 소유 경계(계정·방)를 key 로 지정 — 경계가 바뀌면 본문 상태·refs 를 통째로 새로 마운트해
 * 이전 계정·방의 내용이 한 프레임도 표시·조작되지 않고, 첫 렌더 캐시 스냅샷이 항상 현재 경계와 일치한다.
 * 같은 계정·같은 방에서 인증 세대만 바뀐 경우는 초안을 지우지 않는 기존 경로(stateEpoch 재확인)로 처리한다.
 */
export default function ChatThreadPage() {
  const params = useParams<{ threadId: string }>();
  const userId = useAuthUserId(); // 인증 변경 시 다시 렌더된다
  return (
    <ChatThreadView
      key={`${userId ?? "anon"}:${params.threadId}`}
      userId={userId}
      threadId={params.threadId}
      epoch={getAuthEpoch()}
    />
  );
}

function ChatThreadView({ userId, threadId, epoch }: { userId: string | null; threadId: string; epoch: number }) {
  const router = useRouter();

  // 첫 렌더 스냅샷 — 같은 계정·인증 세대·방의 메모리 캐시를 한 번에 복원(읽기 전용, 공유 Map 변경 없음).
  // 메모리 전용 캐시라 새로고침 직후(hydration)에는 항상 비어 서버 HTML 과 어긋나지 않는다.
  const [initial] = useState(() => peekThreadCache(userId, epoch, threadId));
  // 이전 대화를 읽다 나간 위치 — 캐시된 메시지가 있을 때만 같은 메시지 위치로 복원한다(읽기 전용 조회)
  const [initialAnchor] = useState(() => (initial ? peekScrollAnchor(userId, epoch, threadId) : null));
  /** 복원 대기 중인 위치 — 적용되면 비운다 */
  const restoreAnchor = useRef<ScrollAnchor | null>(initialAnchor);
  /** 지금 화면의 읽던 위치(보이는 첫 메시지) — 위쪽이 갱신돼도 같은 메시지가 같은 자리에 남게 하고, 나갈 때 기억한다 */
  const anchorRef = useRef<ScrollAnchor | null>(null);
  const anchorFrame = useRef<number | null>(null);
  const anchorApplied = useRef(false);
  const [thread, setThread] = useState<InquiryThread | null>(initial?.thread ?? null);
  const [messages, setMessages] = useState<InquiryMessage[]>(initial?.messages ?? []);
  const [olderCursor, setOlderCursor] = useState<string | null>(initial?.olderCursor ?? null);
  const [sync, setSync] = useState<InquirySync>("ok");
  const [status, setStatus] = useState<Status>(initial ? "ready" : "loading");
  /** 가장 최근 조회가 성공했는가 — 실패하면 이전 번호를 최신처럼 보이지 않도록 전화 버튼을 숨긴다 */
  const [awaitingFirstPage, setAwaitingFirstPage] = useState(true);
  const [latestOk, setLatestOk] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  /** 서버 응답 전·실패한 내 메시지(임시 말풍선) — 메모리 전용, 확정 메시지와 분리 */
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  /** 429 이후 다시 보낼 수 있을 때까지 남은 초 */
  const [cooldown, setCooldown] = useState(0);

  // 보관 기간이 지난 메시지는 서버 정리·응답 전에도 열린 방 캐시에서 빼기 위해 1분마다 다시 판정한다
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const shownMessages = useMemo(() => dropExpiredMessages(messages, new Date(clock)), [messages, clock]);

  // 상대 읽음 상태 — 확정된 읽음은 후속 오류로 되돌리지 않는다. 방·계정 변경과 401/404 에서 비운다.
  const [readView, setReadView] = useState<ReadView>(() =>
    initial ? { ...EMPTY_READ_VIEW, read: new Set(initial.readIds) } : EMPTY_READ_VIEW
  );
  const readViewRef = useRef<ReadView>(EMPTY_READ_VIEW);
  readViewRef.current = readView;
  const readCheckBusy = useRef(false);
  /** 메모리 캐시로 복원했고 아직 최신 조회로 서버가 확인하지 않음 — 이 동안 전송·읽음 저장만 막고 작성은 허용 */
  const [unconfirmed, setUnconfirmed] = useState(Boolean(initial));
  const unconfirmedRef = useRef(Boolean(initial));
  /** 복원 직후 첫 최신 조회 결과와 합칠 때 쓰는 캐시 경계 */
  const restoredRef = useRef<{ olderCursor: string | null; olderKnown: boolean } | null>(null);
  /** 서버가 확인한 방 ID — 새 방 상태가 헌 방 키로 저장되지 않게 한다 */
  const loadedFor = useRef<string | null>(null);
  const lastReadCheckAt = useRef(0);
  /** 현재 화면 상태를 확정한 인증 세대 — 다르면 저장하지 않고 첫 조회부터 다시 확정한다 */
  const stateEpoch = useRef<number | null>(null);
  const immediateRead = useRef(false);
  /** 요청 소유권 — 이전 요청의 finally·완료가 새 요청의 잠금(inFlight·readCheckBusy·sending)을 풀지 못하게 한다 */
  const reqSeq = useRef(0);
  const readSeq = useRef(0);
  const sendSeq = useRef(0);
  const olderSeq = useRef(0);
  /** 마지막으로 반영한 인증 세대 — 바뀌면 즉시 잠정 전환 후 재확인 */
  const seenEpoch = useRef(epoch);
  /** 렌더 단계 판정 — 확정 세대(stateEpoch)와 현재 세대가 다르면 effect 실행 전에도 잠정으로 본다 */
  const epochStale = stateEpoch.current !== null && stateEpoch.current !== epoch;
  if (epochStale) unconfirmedRef.current = true;
  const unconfirmedView = unconfirmed || epochStale;
  /** 조작 경로 판정 — 렌더 사이에도 현재 세대와 확정 세대의 불일치를 잠정으로 본다 */
  const unconfirmedNow = useCallback(() => {
    if (stateEpoch.current !== null && stateEpoch.current !== getAuthEpoch()) unconfirmedRef.current = true;
    return unconfirmedRef.current;
  }, []);

  const genRef = useRef(0);
  const messagesRef = useRef<InquiryMessage[]>([]);
  messagesRef.current = shownMessages;
  const inFlight = useRef(false);
  const pendingRefresh = useRef(false);
  const metadataFresh = useRef(false);
  const pendingReadCheck = useRef(false);
  const newestRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const composingRef = useRef(false);
  const outboxRef = useRef<OutboxItem[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const returnScroll = useRef<number | null>(null);
  const stickBottom = useRef(true);
  const forceBottom = useRef(false);
  const prependSnapshot = useRef<{ top: number; height: number } | null>(null);
  const lastIdRef = useRef<string | null>(null);
  /** 하단에서 떨어져 읽는 중 새 메시지가 도착했는지 */
  const [newBelow, setNewBelow] = useState(0);
  const [boundary, setBoundary] = useState<string | null>(null);
  const entering = useRef(true);
  const positionBoundary = useRef(false);
  // 실제로 보인 수신 메시지만 읽음 저장 — 큐·관찰 세대는 방·계정 변경과 종료 때 끊는다
  const readQueueRef = useRef<ReturnType<typeof createReadQueue> | null>(null);
  const intersecting = useRef<Set<string>>(new Set());
  /** 지금 화면 캐시에 남은 상대 메시지 ID — 만료로 빠진 메시지는 읽음 대상에서도 뺀다 */
  const shownIncoming = useRef<Set<string>>(new Set());
  const readGen = useRef(0);
  /** 협업 카드 상세 모달이 열려 있는 동안 뒤의 새 메시지를 읽음 처리하지 않는다 */
  const matchModalOpen = useRef(false);
  // 만료로 화면 캐시에서 빠진 메시지는 읽음 대상·관찰 대상에서도 실제로 뺀다
  useEffect(() => {
    const ids = new Set(shownMessages.filter((m) => !m.mine).map((m) => m.id));
    shownIncoming.current = ids;
    for (const id of [...intersecting.current]) if (!ids.has(id)) intersecting.current.delete(id);
  }, [shownMessages]);

  // 방·계정이 바뀌면 이전 대화와 진행 중 응답, 입력 중이던 전송 상태를 모두 정리한다
  useEffect(() => {
    genRef.current += 1;
    inFlight.current = false;
    pendingRefresh.current = false; metadataFresh.current = false; pendingReadCheck.current = false;
    newestRef.current = null;
    sendingRef.current = false;
    prependSnapshot.current = null;
    stickBottom.current = true;
    forceBottom.current = true;
    setThread(null);
    setMessages([]);
    setOlderCursor(null);
    setLatestOk(false);
    setOlderError(false);
    setOlderBusy(false);
    const returned = takeChatReturn(userId, getAuthEpoch(), `/chat/${threadId}`);
    setDraft(returned?.draft ?? "");
    returnScroll.current = returned?.scrollTop ?? null;
    if (returned) { stickBottom.current = false; forceBottom.current = false; }
    // 재입장 위치는 한 번만 쓴다 — 이미 복원했다면 하단 이동으로 되돌리지 않고, 복원 못 했으면 버린다
    takeScrollAnchor(userId, getAuthEpoch(), threadId);
    if (!returned && anchorApplied.current) {
      const box = scrollRef.current;
      stickBottom.current = box ? isNearBottom(box) : false;
      forceBottom.current = false;
    } else {
      restoreAnchor.current = null;
    }
    setSending(false);
    setOutbox([]);
    setSendError(null);
    setCooldown(0);
    readCheckBusy.current = false; // 이전 방의 읽음 조회 잠금이 새 방에 남지 않게 한다(이전 응답은 gen 검사로 무시)
    loadedFor.current = null;
    stateEpoch.current = null;
    restoredRef.current = null;
    immediateRead.current = false;
    lastReadCheckAt.current = 0;
    const cached = userId ? getThreadCache(userId, getAuthEpoch(), threadId) : null;
    if (cached) {
      // 같은 계정·인증 세대·방의 확정분 — 잠정 표시(번호 없음), 최신 조회 전에는 전송·읽음 저장 불가
      restoredRef.current = { olderCursor: cached.olderCursor, olderKnown: cached.olderKnown };
      lastReadCheckAt.current = cached.readCheckedAt;
      setThread(cached.thread);
      setMessages(cached.messages);
      setOlderCursor(cached.olderCursor);
      setReadView({ ...EMPTY_READ_VIEW, read: new Set(cached.readIds) });
      unconfirmedRef.current = true;
      setUnconfirmed(true);
      setStatus("ready");
      return;
    }
    unconfirmedRef.current = false;
    setUnconfirmed(false);
    setReadView(EMPTY_READ_VIEW);
    setStatus(userId ? "loading" : "auth");
  }, [threadId, userId]);

  // 화면을 떠난 뒤 도착하는 응답은 상태에 반영하지 않는다
  useEffect(
    () => () => {
      genRef.current += 1;
      inFlight.current = false;
      sendingRef.current = false;
    },
    []
  );

  // 보관 기간이 지났거나 없는 방 — 안내를 잠깐 보여 준 뒤 목록으로 돌아간다
  useEffect(() => {
    if (status !== "gone") return;
    const t = window.setTimeout(() => router.replace("/chat"), 2500);
    return () => window.clearTimeout(t);
  }, [status, router]);

  // 429 대기 — 1초마다 줄이고, 방 변경·이탈·0초에서 타이머를 정리한다
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  /** 인증 실패·대화 없음 — 대화·상호·번호·커서·보내던 상태를 모두 정리한다 */
  const clearAll = useCallback((next: "gone" | "auth") => {
    removeThreadCache(threadId);
    clearChatReturn();
    loadedFor.current = null;
    stateEpoch.current = null;
    restoredRef.current = null;
    immediateRead.current = false;
    unconfirmedRef.current = false;
    setUnconfirmed(false);
    genRef.current += 1; // 진행 중인 다른 응답도 무효화
    readGen.current += 1; // 읽음 큐·관찰기의 늦은 콜백 무효화
    readQueueRef.current?.dispose();
    readQueueRef.current = null;
    intersecting.current = new Set();
    inFlight.current = false;
    pendingRefresh.current = false; metadataFresh.current = false; pendingReadCheck.current = false;
    newestRef.current = null;
    sendingRef.current = false;
    prependSnapshot.current = null;
    setThread(null);
    setMessages([]);
    setOlderCursor(null);
    setLatestOk(false);
    setOlderBusy(false);
    setOlderError(false);
    setSending(false);
    setOutbox([]);
    setSendError(null);
    setCooldown(0);
    setDraft(""); // 인증 종료·대화 없음 — 보내지 못한 초안도 남기지 않는다
    readCheckBusy.current = false;
    setReadView(EMPTY_READ_VIEW);
    setStatus(next);
  }, [threadId]);

  /** 조회 실패 — 인증·404 는 전부 정리, 일시 오류는 내용을 유지하고 전화만 숨긴다 */
  const fail = useCallback(
    (statusCode: number) => {
      setAwaitingFirstPage(false);
      metadataFresh.current = false;
      if (statusCode === 404) return clearAll("gone");
      if (statusCode === 401) return clearAll("auth");
      forgetMatchSummary(threadId); // 최신 확인 실패 — 낡은 매칭 요약은 다음 재입장에 쓰지 않는다
      setLatestOk(false);
      setSync(prev => inquirySyncFailure(prev, statusCode));
      setStatus((s) => (s === "loading" ? "error" : s));
    },
    [clearAll, threadId]
  );

  const commitRead = useCallback(() => {
    const q = readQueueRef.current;
    if (!q || q.isClosed() || unconfirmedNow()) return; // 서버 확인 전 캐시 본문으로는 읽음 저장하지 않는다
    // 화면 숨김·포커스 상실, 협업 카드 모달이 덮고 있는 동안에는 보인 것으로 치지 않는다
    if (!matchModalOpen.current && canMarkRead(typeof document === "undefined" ? null : document)) {
      q.see([...intersecting.current].filter((id) => shownIncoming.current.has(id)));
    }
    void q.flush(); // 일시 실패한 ID 는 큐에 남아 있어 다음 호출(폴링·재노출·포커스)에서 다시 보낸다
  }, [unconfirmedNow]);

  /** 협업 카드 모달 열림 — 닫히면 그때 실제로 보이는 메시지부터 읽음 후보로 다시 평가한다 */
  const onMatchModal = useCallback((open: boolean) => {
    matchModalOpen.current = open;
    if (!open) commitRead();
  }, [commitRead]);

  useEffect(() => {
    if (!userId) return;
    const gen = (readGen.current += 1);
    const queue = createReadQueue({
      send: async (ids) => {
        const res = await markMessagesRead(threadId, ids);
        return res.ok ? { ok: true } : { ok: false, status: res.status };
      },
      onSaved: () => {
        if (gen === readGen.current) requestUnreadRefresh(); // 읽음 성공 뒤 전역 미읽음 즉시 갱신
      },
      // 인증 만료/방 없음 — 전역 미읽음과 이 방 화면을 함께 정리한다(이전 콜백이면 무시)
      onAuthLost: () => {
        if (gen !== readGen.current) return;
        clearUnread(userId);
        fail(401);
      },
      onGone: () => {
        if (gen === readGen.current) fail(404);
      },
    });
    readQueueRef.current = queue;
    intersecting.current = new Set();
    const onWake = () => {
      if (gen === readGen.current) commitRead();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("blur", onWake);
    return () => {
      readGen.current += 1;
      queue.dispose();
      if (readQueueRef.current === queue) readQueueRef.current = null;
      intersecting.current = new Set();
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("blur", onWake);
    };
    // epoch: 인증 세대가 바뀌면 이전 세대의 큐를 dispose 하고 현재 세대의 큐·이벤트를 다시 연결한다
  }, [threadId, userId, epoch, commitRead, fail]);

  // 스크롤 영역에서 읽을 수 있게 보이는 상대 말풍선만 대상(이전 페이지·본인 메시지 제외).
  // 영역보다 큰 긴 말풍선은 영역의 절반 이상이 보이면 된다. 방·계정이 바뀐 뒤의 옛 콜백은 무시한다.
  // 관찰기는 방·계정·세대 단위로 한 번 만들고, 메시지가 바뀔 때는 새로 생기거나 사라진 말풍선만 증분으로 관찰한다.
  const observerRef = useRef<IntersectionObserver | null>(null);
  const observedRef = useRef(new Map<string, Element>());
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || unconfirmedView || typeof IntersectionObserver === "undefined") return;
    const gen = readGen.current;
    const obs = new IntersectionObserver(
      (entries) => {
        if (gen !== readGen.current) return;
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.incomingId;
          if (!id) continue;
          const readable =
            e.isIntersecting &&
            isBubbleReadable({
              visibleHeight: e.intersectionRect.height,
              targetHeight: e.boundingClientRect.height,
              rootHeight: e.rootBounds?.height ?? root.clientHeight,
            });
          if (readable) intersecting.current.add(id);
          else intersecting.current.delete(id);
        }
        commitRead();
      },
      { root, threshold: Array.from({ length: 21 }, (_, i) => i / 20) }
    );
    observerRef.current = obs;
    return () => {
      obs.disconnect();
      if (observerRef.current === obs) observerRef.current = null;
      observedRef.current = new Map();
      intersecting.current = new Set();
    };
    // epoch: 큐와 함께 관찰기도 현재 세대의 readGen 으로 다시 연결한다
  }, [status, threadId, userId, epoch, commitRead, unconfirmedView]);

  useEffect(() => {
    const obs = observerRef.current;
    const root = scrollRef.current;
    if (!obs || !root) return;
    const present = new Map<string, Element>();
    root.querySelectorAll<HTMLElement>("[data-incoming-id]").forEach((el) => {
      const id = el.dataset.incomingId;
      if (!id) return;
      present.set(id, el);
      const prev = observedRef.current.get(id);
      if (prev === el) return;
      if (prev) obs.unobserve(prev);
      obs.observe(el);
      observedRef.current.set(id, el);
    });
    for (const [id, el] of [...observedRef.current]) {
      if (present.get(id) === el) continue;
      obs.unobserve(el);
      observedRef.current.delete(id);
      intersecting.current.delete(id);
    }
  }, [shownMessages, status, threadId, userId, epoch, commitRead, unconfirmedView]);

  /** 최신 페이지(첫 진입) 또는 이후 새 메시지를 끝까지 읽는다. */
  const refresh = useCallback(async (light = false): Promise<void> => {
    if (!userId) return;
    if (inFlight.current) { pendingRefresh.current = true; return; }
    if (!metadataFresh.current) light = false;
    inFlight.current = true;
    const token = (reqSeq.current += 1); // 요청 소유권 — 이전 요청의 finally 가 새 요청의 잠금을 풀지 못하게 한다
    const gen = genRef.current;
    const epoch = getAuthEpoch(); // 조회 시작 시점의 인증 세대 — 응답 때 다르면 버린다
    try {
      if (newestRef.current !== null && stateEpoch.current !== epoch) {
        newestRef.current = null; // 세대가 바뀐 뒤에는 최신 첫 조회로 다시 확정
        loadedFor.current = null;
        // 이전 세대의 확정 상태는 새 확정으로 보지 않는다 — 확인 전까지 전송·과거/읽음 조회·읽음 저장 제한(초안은 유지)
        readCheckBusy.current = false;
        unconfirmedRef.current = true;
        setUnconfirmed(true);
        setLatestOk(false);
      }
      if (newestRef.current === null) {
        const res = await loadLatestMessages(threadId, userId, epoch);
        if (gen !== genRef.current || epoch !== getAuthEpoch()) return;
        if (!res.ok) return fail(res.status);
        setAwaitingFirstPage(false);
        setThread(res.thread); // 최신 전체 응답의 카드 보강 실패는 이전 상대 카드로 채우지 않는다(표시·모달에서 제외)
        metadataFresh.current = true;
        if (entering.current) {
          entering.current = false;
          setBoundary(res.firstUnreadId ?? null);
          positionBoundary.current = !!res.firstUnreadId;
        }
        const restored = restoredRef.current;
        if (res.hasNewer) {
          // 첫 미읽음이 최신 페이지 밖인 방. 캐시와 사이가 비지 않도록 여기서부터 증분 조회한다.
          restoredRef.current = null;
          setMessages(res.messages);
          setOlderCursor(res.olderCursor ?? null);
        } else if (restored) {
          // 복원 후 첫 확인 — 겹칠 때만 병합, 아니면 서버 최신 페이지·실제 커서만 사용(빈틈·가짜 커서 방지)
          restoredRef.current = null;
          const rec = reconcileLatest(
            { messages: messagesRef.current, olderCursor: restored.olderCursor, olderKnown: restored.olderKnown },
            { messages: res.messages, olderCursor: res.olderCursor ?? null, hasMore: res.hasMore }
          );
          setMessages(rec.messages);
          setOlderCursor(rec.olderCursor);
        } else {
          setMessages((prev) => (prev.length === 0 ? res.messages : mergeMessages(prev, res.messages)));
          setOlderCursor((prev) => (prev === null && res.hasMore ? (res.olderCursor ?? null) : prev));
        }
        newestRef.current = res.newestCursor;
        loadedFor.current = threadId;
        stateEpoch.current = epoch;
        immediateRead.current = true; // 첫 최신 조회 직후 내 메시지 읽음 상태를 바로 확인
        unconfirmedRef.current = false;
        setUnconfirmed(false);
        setSync("ok");
        setLatestOk(true);
        setStatus("ready");
        if (!res.hasNewer || !newestRef.current) return;
        light = true;
      }
      let cursor: string = newestRef.current;
      for (let i = 0; i < AFTER_PAGE_LIMIT; i += 1) {
        const res = light ? await loadMessageDelta(threadId, cursor) : await loadNewerMessages(threadId, cursor);
        if (gen !== genRef.current || epoch !== getAuthEpoch()) return;
        if (!res.ok) return fail(res.status);
        if ("thread" in res) {
          // 경량 delta 는 카드를 다시 조회하지 않으므로 이전 값을 잇고, 전체 응답은 그대로 반영한다
          setThread((prev) => (light ? keepEnrichment(prev, res.thread) : res.thread));
          metadataFresh.current = true;
        } else {
          const last = res.messages.at(-1);
          if (last) setThread(prev => prev ? { ...prev, lastMessage: last, lastMessageAt: last.createdAt } : prev);
        }
        setMessages((prev) => mergeMessages(prev, res.messages));
        if (res.newestCursor) {
          if (res.hasMore && res.newestCursor === cursor) break;
          newestRef.current = res.newestCursor;
          cursor = res.newestCursor;
        }
        setSync("ok");
        setLatestOk(true);
        setStatus("ready");
        if (!res.hasMore) break; // hasMore 면 끝까지 이어서 읽는다
      }
    } finally {
      if (gen === genRef.current && token === reqSeq.current) {
        inFlight.current = false;
        if (pendingRefresh.current) { pendingRefresh.current = false; immediateRead.current = true; void refresh(); }
      }
    }
  }, [threadId, userId, fail]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // 같은 계정·방에서 인증 세대만 바뀐 경우 — 즉시 잠정 전환하고 현재 세대로 최신 조회를 지연 없이 다시 시작한다.
  // 초안은 지우지 않는다. 진행 중 전송은 같은 요청 ID 로 다시 보낼 수 있게 실패로 남기고 잠금을 푼다.
  useEffect(() => {
    if (seenEpoch.current === epoch) return; // 같은 세대에서는 추가 조회 없음
    seenEpoch.current = epoch;
    setSync("ok");
    reqSeq.current += 1; // 이전 세대의 조회·읽음 확인·전송 응답은 새 상태를 덮거나 잠금을 풀지 못한다
    readSeq.current += 1;
    sendSeq.current += 1;
    olderSeq.current += 1;
    setOlderBusy(false); // 진행 중이던 과거 조회의 busy 를 정리(재시도 가능, 오류 표시는 유지하지 않는다)
    setOlderError(false);
    inFlight.current = false;
    pendingRefresh.current = false; metadataFresh.current = false; pendingReadCheck.current = false;
    readCheckBusy.current = false;
    newestRef.current = null;
    loadedFor.current = null;
    restoredRef.current = null;
    immediateRead.current = false;
    unconfirmedRef.current = true;
    setUnconfirmed(true);
    setLatestOk(false);
    if (sendingRef.current) {
      sendingRef.current = false;
      setSending(false);
      const ids = outboxRef.current.filter((o) => o.state === "sending").map((o) => o.id);
      setOutbox((prev) => ids.reduce((l, id) => outboxFail(l, id, "인증이 바뀌어 전송 결과를 확인하지 못했어요."), prev));
    }
    void refresh();
  }, [epoch, refresh]);

  /** 내 발신 메시지의 상대 읽음 상태 — 아직 확정되지 않은 것만 100개 이하로 묻는다(읽음 확인된 항목은 재조회하지 않음) */
  const checkReadStatus = useCallback(async (): Promise<void> => {
    if (!userId || unconfirmedNow()) return;
    if (readCheckBusy.current) { pendingReadCheck.current = true; return; } // 서버 최신 확인 전에는 읽음 조회도 하지 않는다
    const ids = readCheckIds(messagesRef.current, readViewRef.current);
    if (ids.length === 0) return;
    readCheckBusy.current = true;
    const tok = (readSeq.current += 1);
    lastReadCheckAt.current = Date.now();
    const gen = genRef.current;
    const epoch = getAuthEpoch();
    const res = await loadReadStatuses(threadId, ids);
    if (gen !== genRef.current) return; // 방·계정 변경·정리 — 새 세대가 상태를 관리한다
    if (tok !== readSeq.current) return; // 세대 변경으로 무효화된 이전 요청 — 새 요청의 잠금을 풀지 않는다
    readCheckBusy.current = false;
    if (epoch !== getAuthEpoch()) return; // 인증 세대가 바뀐 뒤의 읽음 응답은 반영하지 않는다
    if (!res.ok) {
      if (res.status === 401 || res.status === 404) return fail(res.status);
      pendingReadCheck.current = false;
      setReadView((v) => markReadCheckFailed(v)); // 확정된 읽음은 유지, 미확정은 "확인 불가"
      return;
    }
    setReadView((v) => applyReadCheck(v, res.statuses, ids)); // 물은 ID 전체를 시도로 기록 — 다음 배치는 다른 항목부터
    if (pendingReadCheck.current) { pendingReadCheck.current = false; void checkReadStatus(); }
  }, [threadId, userId, fail, unconfirmedNow]);

  // 첫 최신 조회 직후 읽음 확인 1회 — 최근 5초 안에 확인했다면 건너뛴다(기존 5초 주기·100개 순환 유지)
  useEffect(() => {
    if (!immediateRead.current || unconfirmedView) return;
    immediateRead.current = false;
    if (Date.now() - lastReadCheckAt.current < THREAD_POLL_MS) return;
    void checkReadStatus();
  }, [shownMessages, unconfirmedView, checkReadStatus]);

  // 서버가 확인한 확정 메시지·확정 읽음만 저장 — 임시 전송분·초안·번호는 넣지 않는다
  useEffect(() => {
    if (!userId || unconfirmedView || status !== "ready" || !latestOk || !thread) return;
    if (loadedFor.current !== threadId) return;
    if (stateEpoch.current === null || stateEpoch.current !== getAuthEpoch()) return; // 확정 세대가 현재와 다르면 저장 금지
    setThreadCache({
      userId,
      epoch: stateEpoch.current,
      threadId,
      thread,
      messages: shownMessages,
      olderCursor,
      newestCursor: newestRef.current,
      readIds: readView.read,
      readCheckedAt: lastReadCheckAt.current,
    });
  }, [userId, unconfirmedView, status, latestOk, thread, threadId, shownMessages, olderCursor, readView]);

  // 최신 응답이 확인한 공개 요약만 기억 — 철회·보강 실패(없음)면 기존 요약을 지운다.
  // 메시지·읽음 상태 변화로는 다시 쓰지 않아(deps 에 없음) 요약의 5분 보관 시각이 연장되지 않는다.
  const summaryCards = thread?.matchCards;
  const hasThread = !!thread;
  useEffect(() => {
    if (!userId || unconfirmedView || status !== "ready" || !latestOk || !hasThread) return;
    if (loadedFor.current !== threadId) return;
    if (stateEpoch.current === null || stateEpoch.current !== getAuthEpoch()) return;
    rememberMatchSummary({ userId, epoch: stateEpoch.current }, threadId, matchSummary(summaryCards));
  }, [userId, unconfirmedView, status, latestOk, hasThread, threadId, summaryCards]);

  // 기존 5초 갱신 유지 — 같은 주기에 읽음 저장 실패분과 상대 읽음 상태도 다시 확인한다
  const pollThread = useCallback(async () => {
    await refresh();
    commitRead();
    // 첫 확인 직후 이미 읽음을 조회했다면 같은 주기에서 중복 조회하지 않는다
    if (Date.now() - lastReadCheckAt.current < THREAD_POLL_MS / 2) return;
    await checkReadStatus();
  }, [refresh, commitRead, checkReadStatus]);
  const realtimeReady = useInquiryRealtimeReady(userId);
  useInquirySignals(userId, batch => {
    if (status === "gone" || status === "auth") return;
    const action = inquirySignalForThread(batch, threadId);
    if (action === "read") { void checkReadStatus(); return; }
    if (!action) return;
    void (async () => {
      await refresh(action === "message");
      commitRead();
      // 읽음·메시지 힌트가 같은 배치에 병합되더라도 읽음 확인을 생략하지 않는다.
      await checkReadStatus();
    })();
  });
  useVisiblePolling(pollThread, inquiryPollInterval(realtimeReady, THREAD_POLL_MS, sync), Boolean(userId) && status !== "gone" && status !== "auth");
  useEffect(() => {
    const online = () => {
      if (document.visibilityState === "visible" && userId && status !== "gone" && status !== "auth") void pollThread();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [pollThread, status, userId]);

  const loadOlder = async () => {
    if (!olderCursor || olderBusy || unconfirmedNow()) return; // 최신 확인 전에는 과거 조회 금지
    const gen = genRef.current;
    const epoch = getAuthEpoch();
    const el = scrollRef.current;
    const olderTok = (olderSeq.current += 1);
    setOlderBusy(true);
    setOlderError(false);
    const res = await loadOlderMessages(threadId, olderCursor);
    if (gen !== genRef.current) return;
    if (olderTok !== olderSeq.current) return; // 세대 변경으로 이미 정리된 이전 요청 — 새 진행 상태를 건드리지 않는다
    setOlderBusy(false);
    if (epoch !== getAuthEpoch()) return; // 세대가 바뀐 뒤의 과거 응답은 버린다
    if (!res.ok) {
      if (res.status === 401 || res.status === 404) return fail(res.status);
      setLatestOk(false); // 일시 오류 — 내용은 두되 번호는 최신으로 보이지 않게 한다
      setOlderError(true);
      return;
    }
    if (el) prependSnapshot.current = { top: el.scrollTop, height: el.scrollHeight };
    setMessages((prev) => mergeMessages(prev, res.messages));
    setOlderCursor(res.hasMore ? (res.olderCursor ?? null) : null);
  };

  // 과거 메시지를 붙인 뒤에는 보던 위치를 유지하고, 새 메시지는 하단에 있을 때만(또는 내가 보냈을 때) 따라간다
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // 끝에 새로 붙은 메시지인지(과거 페이지 붙임·첫 로딩 제외)
    const lastId = messages.at(-1)?.id ?? null;
    const appended = incomingAfter(messages, lastIdRef.current);
    lastIdRef.current = lastId;
    if (positionBoundary.current && boundary) {
      positionBoundary.current = false;
      const marker = el.querySelector<HTMLElement>('[data-testid="chat-read-boundary"]');
      if (marker) {
        forceBottom.current = false;
        el.scrollTop += marker.getBoundingClientRect().top - el.getBoundingClientRect().top - 16;
        stickBottom.current = isNearBottom(el);
        setNewBelow(0);
        return;
      }
    }
    const snap = prependSnapshot.current;
    if (snap) {
      prependSnapshot.current = null;
      el.scrollTop = scrollTopAfterPrepend(snap.top, snap.height, el.scrollHeight);
      return;
    }
    // 재입장 — 이전 대화를 읽다 나갔다면 같은 메시지가 같은 자리에 오도록 복원한다(없으면 기본 동작)
    const restore = restoreAnchor.current;
    if (restore && messages.length > 0) {
      restoreAnchor.current = null;
      const node = findMessageNode(el, restore.messageId);
      if (node) {
        forceBottom.current = false;
        el.scrollTop = scrollTopToKeepAnchor(el.scrollTop, node.getBoundingClientRect().top, el.getBoundingClientRect().top, restore.offset);
        stickBottom.current = isNearBottom(el);
        anchorApplied.current = true;
        anchorRef.current = stickBottom.current ? null : restore;
        return;
      }
    }
    if (forceBottom.current || stickBottom.current) {
      el.scrollTop = el.scrollHeight;
      if (messages.length > 0) forceBottom.current = false;
      setNewBelow(0);
    } else {
      // 과거를 읽는 중 위쪽 내용이 갱신돼도 읽던 메시지가 같은 자리에 남게 한다(화면 점프 방지)
      const a = anchorRef.current;
      const node = a ? findMessageNode(el, a.messageId) : null;
      if (a && node) {
        const next = scrollTopToKeepAnchor(el.scrollTop, node.getBoundingClientRect().top, el.getBoundingClientRect().top, a.offset);
        if (Math.abs(next - el.scrollTop) >= 1) el.scrollTop = next;
      }
      // 새 메시지 이동 버튼만 보여 준다
      if (appended) setNewBelow(n => n + appended);
    }
  }, [messages, boundary]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickBottom.current = isNearBottom(el);
    if (stickBottom.current) {
      anchorRef.current = null;
      setNewBelow(0);
      return;
    }
    // 읽던 위치(보이는 첫 메시지)는 프레임당 한 번만 기록한다
    if (anchorFrame.current !== null) return;
    anchorFrame.current = window.requestAnimationFrame(() => {
      anchorFrame.current = null;
      const box = scrollRef.current;
      if (box && !stickBottom.current) anchorRef.current = readScrollAnchor(box);
    });
  };

  // 나갈 때 이전 대화를 읽던 위치를 기억한다(하단이면 지움) — 캐시된 방일 때만, 메모리 전용
  useEffect(
    () => () => {
      if (anchorFrame.current !== null) {
        window.cancelAnimationFrame(anchorFrame.current);
        anchorFrame.current = null;
      }
      if (!userId) return;
      const owner = { userId, epoch: getAuthEpoch() };
      const keep = !stickBottom.current && peekThreadCache(userId, owner.epoch, threadId) !== null;
      rememberScrollAnchor(owner, threadId, keep ? anchorRef.current : null);
    },
    [userId, threadId]
  );
  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickBottom.current = true;
    el.scrollTop = el.scrollHeight;
    setNewBelow(0);
  };

  // 포커스 뒤 고정 지연 대신 실제 크기 변경(키보드·입력창 높이·카드 접기)에 맞춘다 — 하단에 있을 때만 하단 유지
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (stickBottom.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [status]);

  /** 임시 항목 하나를 서버로 보낸다 — 같은 본문·같은 요청 ID 로 재시도해도 중복 전송이 되지 않는다 */
  const dispatchOutbox = async (id: string, body: string) => {
    const gen = genRef.current;
    const epoch = getAuthEpoch();
    const token = (sendSeq.current += 1);
    sendingRef.current = true;
    setSending(true);
    setOutbox((prev) => outboxSending(prev, id));
    const res = await sendInquiryMessage(threadId, body, id);
    if (gen !== genRef.current) return; // 방·계정이 바뀐 뒤의 응답은 버린다
    // 인증 세대 변경으로 이미 실패 처리·잠금 해제된 이전 전송 — 새 전송 상태를 건드리지 않는다(같은 요청 ID 로 다시 보낼 수 있다)
    if (token !== sendSeq.current) return;
    sendingRef.current = false;
    setSending(false);
    if (epoch !== getAuthEpoch()) {
      // 인증 세대가 바뀐 뒤의 응답은 반영하지 않는다 — 같은 요청 ID 로 다시 보내 확인할 수 있게 실패로 남긴다
      setOutbox((prev) => outboxFail(prev, id, "인증이 바뀌어 전송 결과를 확인하지 못했어요."));
      void refresh();
      return;
    }
    if (!res.ok) {
      if (res.status === 401 || res.status === 404) return fail(res.status);
      if (res.status === 429) {
        const secs = cooldownSeconds(res.retryAfterSeconds);
        setCooldown(secs);
        setOutbox((prev) => outboxFail(prev, id, `너무 자주 보냈어요. ${secs}초 뒤에 다시 보낼 수 있어요.`));
      } else {
        setOutbox((prev) => outboxFail(prev, id, res.message));
        // 거래 종료 등 상태가 바뀐 경우 — 바로 다시 확인해 읽기 전용 표시를 맞춘다
        if (res.status === 409) void refresh();
      }
      return;
    }
    // 확정 — 임시 말풍선을 서버 ID·시각의 확정 메시지로 교체한다
    // 전송 응답은 목록에만 병합한다 — 새 메시지 커서(newestRef)는 폴링 응답으로만 움직인다
    setOutbox((prev) => outboxRemove(prev, id));
    forceBottom.current = true;
    setMessages((prev) => mergeMessages(prev, [res.message]));
  };

  const send = async () => {
    if (unconfirmedNow()) return; // 최신 조회 전에는 전송만 제한(작성·초안은 유지)
    if (!canStartSend(sendingRef.current, outboxRef.current)) return; // 중복 클릭·실패 항목 미해결 시 새 전송 금지
    if (!dispatchAllowed()) return; // 429 대기·최신 조회 실패·거래 종료 시 차단(재전송과 같은 조건)
    const v = validateDraft(draft);
    if (!v.ok) {
      setSendError(v.message);
      return;
    }
    const id = newRequestId();
    setSendError(null);
    // 검증된 본문을 즉시 임시 말풍선으로 보여주고 입력창을 비운 뒤 하단으로 이동
    setOutbox((prev) => outboxAdd(prev, id, v.body));
    outboxRef.current = outboxAdd(outboxRef.current, id, v.body);
    setDraft("");
    stickBottom.current = true;
    forceBottom.current = true;
    await dispatchOutbox(id, v.body);
  };

  // 일반 전송과 다시 보내기에 같은 조건 적용 — 복구되어 정상 조회에 성공하면 다시 활성화된다
  const dispatchAllowed = () =>
    canDispatchSend({ sending: sendingRef.current, cooldown, canSend: canSendIn(thread), ready: status === "ready" && !unconfirmedNow() });

  const resendOutbox = (id: string) => {
    const item = outboxRef.current.find((o) => o.id === id);
    if (!item || item.state !== "failed" || !dispatchAllowed()) return; // 거래 종료 확인 시 함수에서도 차단
    void dispatchOutbox(item.id, item.body);
  };

  const cancelOutbox = (id: string) => {
    setOutbox((prev) => outboxRemove(prev, id));
  };

  // 폴링이 먼저 저장된 내 메시지를 받으면(요청 ID 일치) 임시 말풍선은 숨기고 정리한다
  const visibleOutbox = useMemo(() => outboxDropConfirmed(outbox, messages), [outbox, messages]);
  outboxRef.current = visibleOutbox;
  useEffect(() => {
    if (visibleOutbox.length !== outbox.length) setOutbox(visibleOutbox);
  }, [visibleOutbox, outbox.length]);
  const sendBlocked = hasFailedOutbox(visibleOutbox);

  // 임시 말풍선이 생기거나 바뀌면 하단 유지(내가 막 보냈을 때·하단에 있을 때)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && (forceBottom.current || stickBottom.current)) el.scrollTop = el.scrollHeight;
  }, [visibleOutbox]);

  useLayoutEffect(() => {
    if (latestOk && returnScroll.current !== null && scrollRef.current) {
      scrollRef.current.scrollTop = returnScroll.current;
      returnScroll.current = null;
    }
  }, [latestOk, messages]);
  const latestEff = latestOk && !epochStale; // 세대가 달라진 확정 상태는 최신으로 보지 않는다(번호·안내)
  const contact = phoneStatus(thread, latestEff);

  // 30분 무응답 안내 — 서버 기준 시각으로 판단하고, 기준 시각에 맞춰 정확히 한 번 다시 계산한다
  const dueAt = replyReminderDueAt(shownMessages, thread, latestEff && status === "ready");
  const [, setTick] = useState(0);
  useEffect(() => {
    if (dueAt === null) return;
    const wait = dueAt - serverNowMs();
    if (wait <= 0) return;
    const t = window.setTimeout(() => setTick((n) => n + 1), Math.min(wait + 50, 2_147_000_000));
    return () => window.clearTimeout(t);
  }, [dueAt]);
  const showReminder = shouldShowReplyReminder(dueAt, serverNowMs());
  const over = draft.length > INQUIRY_MESSAGE_MAX;
  const canSend = canSendIn(thread); // 종료된 방은 읽기 전용, 복구되면 다음 갱신에서 다시 활성화
  const canSubmit = canSend && !sending && !sendBlocked && cooldown <= 0 && !!draft.trim() && !over && status === "ready" && !unconfirmedView;
  const resendEnabled = canDispatchSend({ sending, cooldown, canSend, ready: status === "ready" && !unconfirmedView });

  return (
    <div
      className="flex h-full flex-col"
      data-testid="chat-thread"
    >
      <PageHeader title={thread?.counterpartName ?? "문의"} backHref="/chat" right={<InquiryHeaderActions userId={userId} phone={contact?.kind === "dial" ? contact.phone : null}/>} />
      {contact?.kind === "undisclosed" ? <p role="status" className="mb-0.5 px-1 text-[11px] font-semibold text-gray-500">
        {PHONE_UNDISCLOSED_TEXT}
      </p> : null}
      <InquiryMatchCardsView key={epoch} cards={thread && latestEff ? thread.matchCards : undefined} ownRecord={thread?.ownRecord} onModalChange={onMatchModal}
        userId={userId} epoch={epoch} threadId={threadId} phase={thread && latestEff ? "latest" : awaitingFirstPage && !epochStale ? "loading" : "failed"} />

      {thread?.closed ? (
        <p role="status" className="mb-1 rounded-lg bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-600">
          {INQUIRY_CLOSED_TEXT}
        </p>
      ) : null}

      {sync === "failed" && (status === "error" || status === "ready") ? (
        <p role="status" className="mb-1 px-1 text-xs font-semibold text-amber-700">
          채팅을 새로 불러오지 못했어요. 연결 상태를 확인해 주세요.
        </p>
      ) : null}

      {status === "gone" ? (
        <div role="status" className="px-1 py-6 text-center text-sm text-gray-500">
          <p>{INQUIRY_GONE_TEXT}</p>
          <button
            type="button"
            onClick={() => router.replace("/chat")}
            className="mt-3 rounded-full bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-600"
          >
            채팅 목록으로
          </button>
        </div>
      ) : status === "auth" ? (
        <p role="status" className="px-1 py-6 text-center text-sm text-gray-500">
          로그인이 필요해요.
        </p>
      ) : (
        <>
          <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scrollRef}
            onScroll={onScroll}
            className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-1 py-2"
          >
            {olderCursor ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={olderBusy || unconfirmedView}
                  className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-600 disabled:opacity-60"
                >
                  {olderBusy ? "불러오는 중..." : "이전 메시지 더 보기"}
                </button>
                {olderError ? (
                  <p role="status" className="mt-1 text-xs font-semibold text-amber-700">
                    불러오지 못했어요. 다시 시도해 주세요.
                  </p>
                ) : null}
              </div>
            ) : null}
            {status === "loading" || (status === "error" && sync !== "failed") ? <AppLoading compact label="대화 내용을 불러오는 중입니다."/> : null}
            {status === "ready" && shownMessages.length === 0 ? (
              <p className="py-6 text-center text-sm text-gray-500">
                {canSend ? INQUIRY_PLACEHOLDER : "표시할 메시지가 없어요."}
              </p>
            ) : null}
            <ThreadMessages messages={shownMessages} readView={readView} boundary={boundary} />
            {visibleOutbox.map((o) => (
              <div key={`outbox-${o.id}`} data-outbox-id={o.id} className="flex justify-end">
                <div className="max-w-[80%]">
                  <div
                    className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm text-white ${
                      o.state === "failed" ? "bg-[#3182F6]/60 ring-1 ring-red-400" : "bg-[#3182F6]/70"
                    }`}
                  >
                    {o.body}
                    <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-blue-100">
                      {o.state === "sending" ? "전송 중" : "전송 실패"}
                    </span>
                  </div>
                  {o.state === "failed" ? (
                    <div role="alert" className="mt-1 text-right text-xs">
                      <p className="font-semibold text-red-600">{o.error ?? "전송하지 못했어요."}</p>
                      {!canSend ? (
                        <p className="mt-0.5 font-semibold text-gray-500">거래가 종료되어 다시 보낼 수 없어요.</p>
                      ) : null}
                      <div className="mt-1 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => resendOutbox(o.id)}
                          disabled={!resendEnabled}
                          className="rounded-full bg-[#3182F6] px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {cooldown > 0 ? `다시 보내기 (${cooldown}초)` : "다시 보내기"}
                        </button>
                        <button
                          type="button"
                          onClick={() => cancelOutbox(o.id)}
                          disabled={sending}
                          className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600 disabled:opacity-50"
                        >
                          취소
                        </button>
                      </div>
                      <p className="mt-1 text-[10px] text-gray-400">내 화면에서만 지워지며, 이미 전송된 메시지는 삭제되지 않아요.</p>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          {newBelow ? (
            <button
              type="button"
              onClick={jumpToBottom}
              data-testid="chat-new-message"
              className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-gray-900/85 px-3 py-1.5 text-xs font-bold text-white shadow-md"
            >
              새 메시지 {newBelow}개 ↓
            </button>
          ) : null}
          </div>

          {showReminder ? (
            <div role="status" className="mx-1 mb-1 shrink-0 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <p className="font-semibold">{replyReminderText(contact)}</p>
              {contact?.kind === "dial" ? (
                <a
                  href={`tel:${contact.phone}`}
                  className="mt-1.5 block rounded-lg bg-[#3182F6] py-1.5 text-center text-xs font-bold text-white"
                >
                  전화하기
                </a>
              ) : null}
            </div>
          ) : null}

          {canSend ? (
          <form
            data-ai-assistant-hide
            className="shrink-0 border-t border-gray-100 bg-white px-1 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit) void send();
            }}
          >
            {sendError ? (
              <p role="alert" className="mb-1 text-xs font-semibold text-red-600">
                {sendError} 입력한 내용은 그대로 남아 있어요.
              </p>
            ) : null}
            {unconfirmedView && draft.trim() ? (
              <p role="status" className="mb-1 text-xs font-semibold text-gray-500">
                최신 내용을 확인하는 중이에요. 확인되면 보낼 수 있어요. 쓰던 내용은 그대로 보관돼요.
              </p>
            ) : null}
            {sendBlocked ? (
              <p role="status" className="mb-1 text-xs font-semibold text-amber-700">
                보내지 못한 메시지를 먼저 다시 보내거나 취소해 주세요. 새로 쓰는 내용은 그대로 보관돼요.
              </p>
            ) : null}
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                enterKeyHint="send"
                onCompositionStart={() => { composingRef.current = true; }}
                onCompositionEnd={() => { composingRef.current = false; }}
                onKeyDown={(e) => {
                  if (composingRef.current || !isChatSendEnter({
                    key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey,
                    metaKey: e.metaKey, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode,
                  })) return;
                  e.preventDefault();
                  if (!e.repeat && canSubmit) void send();
                }}
                rows={1}
                disabled={!canSend}
                aria-label="메시지 입력"
                placeholder={INQUIRY_PLACEHOLDER}
                className="max-h-28 min-h-[40px] min-w-0 flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#3182F6]"
              />
              <button
                type="submit"
                disabled={!canSubmit}
                className="h-10 shrink-0 rounded-xl bg-[#3182F6] px-4 text-sm font-bold text-white disabled:opacity-50"
              >
                {sending ? "전송 중" : cooldown > 0 ? `${cooldown}초` : "보내기"}
              </button>
            </div>
            <p className={`mt-0.5 text-right text-[10px] ${over ? "text-red-600" : "text-gray-400"}`}>
              {draft.length}/{INQUIRY_MESSAGE_MAX}
            </p>
          </form>
          ) : null}
        </>
      )}
    </div>
  );
}
