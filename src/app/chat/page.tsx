"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import {
  LIST_POLL_MS,
  formatChatTime,
  listThreads,
  mergeThreadPages,
  moreResponseIsCurrent,
  threadSummary,
  threadTargetLabel,
  type InquiryThread,
} from "@/lib/inquiryClient";

type Status = "loading" | "ready" | "error" | "auth";

export default function ChatListPage() {
  const userId = useAuthUserId();
  const [threads, setThreads] = useState<InquiryThread[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const genRef = useRef(0);
  const inFlight = useRef(false);
  const stateRef = useRef({ threads, nextCursor });
  stateRef.current = { threads, nextCursor };

  // 계정이 바뀌면 이전 계정의 목록과 진행 중 응답을 버린다
  useEffect(() => {
    genRef.current += 1;
    inFlight.current = false;
    setThreads([]);
    setNextCursor(null);
    setMoreBusy(false);
    setMoreError(false);
    setStatus(userId ? "loading" : "auth");
  }, [userId]);

  // 화면을 떠난 뒤 도착하는 응답은 상태에 반영하지 않는다
  useEffect(
    () => () => {
      genRef.current += 1;
      inFlight.current = false;
    },
    []
  );

  /** 인증 실패 — 기존 목록과 커서를 모두 정리한다 */
  const clearAuth = useCallback(() => {
    genRef.current += 1; // 진행 중인 갱신·더 보기 응답이 목록을 다시 채우지 못하게 한다
    inFlight.current = false;
    setThreads([]);
    setNextCursor(null);
    setMoreBusy(false);
    setMoreError(false);
    setStatus("auth");
  }, []);

  const refresh = useCallback(async () => {
    if (!userId || inFlight.current) return;
    inFlight.current = true;
    const gen = genRef.current;
    const res = await listThreads();
    if (gen !== genRef.current) return; // 오래된 응답(계정 변경)은 버린다 — inFlight 는 새 세대가 관리
    inFlight.current = false;
    if (!res.ok) {
      if (res.status === 401) {
        clearAuth();
      } else {
        setStatus("error"); // 기존 목록은 유지하고 안내만 띄운다
      }
      return;
    }
    const merged = mergeThreadPages(
      stateRef.current.threads,
      res.threads,
      res.nextCursor,
      stateRef.current.nextCursor
    );
    setThreads(merged.threads);
    setNextCursor(merged.nextCursor);
    setStatus("ready");
  }, [userId, clearAuth]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useVisiblePolling(refresh, LIST_POLL_MS, Boolean(userId));

  const loadMore = async () => {
    const cursor = nextCursor;
    if (!cursor || moreBusy) return;
    const gen = genRef.current;
    setMoreBusy(true);
    setMoreError(false);
    const res = await listThreads(cursor);
    if (gen !== genRef.current) return; // 계정 변경·화면 이탈 — 초기화 쪽이 상태를 관리한다
    setMoreBusy(false);
    if (!res.ok) {
      if (res.status === 401) clearAuth();
      else setMoreError(true);
      return;
    }
    // 그사이 목록 갱신으로 커서가 바뀌었다면 이 응답은 일관되지 않으므로 버린다
    if (!moreResponseIsCurrent(cursor, stateRef.current.nextCursor)) return;
    setThreads((prev) => {
      const seen = new Set(prev.map((t) => t.threadId));
      return [...prev, ...res.threads.filter((t) => !seen.has(t.threadId))];
    });
    setNextCursor(res.nextCursor);
  };

  return (
    <div className="pb-4" data-testid="chat-list">
      <PageHeader title="채팅" />
      {status === "error" ? (
        <p role="status" className="mb-2 px-1 text-xs font-semibold text-amber-700">
          최신 상태를 확인하지 못했어요. 잠시 후 다시 확인해요.
        </p>
      ) : null}
      {status === "auth" ? (
        <Card className="!p-3">
          <p className="text-sm text-gray-500">로그인이 필요해요.</p>
        </Card>
      ) : status === "loading" && threads.length === 0 ? (
        <Card className="!p-3">
          <p className="text-sm text-gray-500">불러오는 중...</p>
        </Card>
      ) : threads.length === 0 && status === "ready" ? (
        <Card className="!p-3">
          <p className="text-sm leading-relaxed text-gray-500">
            아직 문의가 없어요. 고객·매물 상세의 협력업체 매칭에서 `채팅 문의`로 시작할 수 있어요.
          </p>
        </Card>
      ) : (
        <ul className="space-y-1.5">
          {threads.map((t) => {
            const s = threadSummary(t);
            const last = t.lastMessage;
            return (
              <li key={t.threadId}>
                <Link href={`/chat/${t.threadId}`} className="block">
                  <Card className="!p-3 text-left">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-bold text-gray-900">{t.counterpartName}</p>
                      <span className="shrink-0 text-[11px] text-gray-400">{formatChatTime(t.lastMessageAt)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-gray-500">
                      {threadTargetLabel(t)}
                      {s ? ` · ${s.title}` : ""}
                    </p>
                    <p className="mt-1 truncate text-xs text-gray-700">
                      {last ? `${last.mine ? "나: " : ""}${last.body}` : "대화를 시작해 보세요."}
                    </p>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {nextCursor ? (
        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={moreBusy}
            className="rounded-full bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-600 disabled:opacity-60"
          >
            {moreBusy ? "불러오는 중..." : "더 보기"}
          </button>
          {moreError ? (
            <p role="status" className="mt-1 text-xs font-semibold text-amber-700">
              더 불러오지 못했어요. 다시 시도해 주세요.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
