"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { CHECK_ERROR_TEXT, ExcludeConfirmModal } from "@/components/MatchListPanel";
import type { CardCheck } from "@/lib/matchPoolFreshness";
import {
  summarizeNetworkItem,
  type NetworkBaseKind,
  type NetworkMatchItem,
} from "@/lib/networkMatchClient";
import type { NetworkMatchStatus } from "@/hooks/useNetworkMatches";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { createInquiry } from "@/lib/inquiryClient";
import { DetailNetworkMatchCard } from "@/components/CustomerDetailMatchCard";
import type { PublicNetworkProperty } from "@/lib/publicNetworkMatch";

/**
 * 외부 협력업체 매칭 카드 — 공개 요약(공개 DTO)만 표시한다.
 * 신규 그룹과 일반 그룹이 같은 미리보기·제외 확인을 공유하도록 상태를 컨트롤러 한 곳에서 관리한다
 * (신규 → 일반으로 옮겨져도 열린 미리보기는 유지된다).
 * 전화 버튼은 번호가 확인된 경우에만, `채팅 문의`는 조회가 최신(ready)일 때 대상 공개 ID와 현재 금액 범위로 문의를 만든 뒤 대화로 이동한다.
 */

const GONE_TEXT = { customer: "이 매물은 더 이상 조회할 수 없습니다.", property: "이 고객은 더 이상 조회할 수 없습니다." } as const;

export function useNetworkCardController({
  sessionKey,
  kind,
  baseId,
  filter,
  status,
  fresh,
  items,
  onVerify,
  onOpen,
  onExclude,
}: {
  /** 계정·기준·금액·활성 상태가 바뀌면 달라지는 키 — 바뀌면 모달·확인·안내를 초기화한다 */
  sessionKey: string;
  kind: NetworkBaseKind;
  /** 문의의 기준 기록(내 고객·매물) ID */
  baseId: string;
  /** 현재 화면에 적용된(저장된) 수동 금액 범위 — 문의 판정에 같은 범위를 전달한다 */
  filter: MatchAmountFilter | null;
  /** 최신 조회 상태 — ready 가 아니면(오류·갱신 중) 이전 결과의 전화번호를 최신처럼 보이지 않는다 */
  status: NetworkMatchStatus;
  fresh: NetworkMatchItem[];
  items: NetworkMatchItem[];
  /** 최신 서버 조회에서 공개 ID를 확인 */
  onVerify: (publicId: string) => Promise<CardCheck>;
  onOpen?: (publicId: string) => void;
  onExclude: (publicId: string) => void;
}) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [inquiring, setInquiring] = useState(false);
  const router = useRouter();
  const target = kind === "customer" ? "매물" : "고객";
  const keyRef = useRef(sessionKey);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false; // 화면을 떠난 뒤의 문의 응답으로는 이동·안내하지 않는다
    };
  }, []);

  useEffect(() => {
    keyRef.current = sessionKey;
    setPreviewId(null);
    setPendingId(null);
    setNotice(null);
    setChecking(false);
    setInquiring(false);
  }, [sessionKey]);

  const byId = useMemo(() => {
    const m = new Map<string, NetworkMatchItem>();
    for (const i of [...fresh, ...items]) m.set(i.publicId, i);
    return m;
  }, [fresh, items]);
  const preview = previewId ? (byId.get(previewId) ?? null) : null;
  const pending = pendingId ? (byId.get(pendingId) ?? null) : null;

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // 열린 미리보기의 대상이 사라지면(철회·완료·삭제·제외) 닫고 안내한다.
  useEffect(() => {
    if (previewId && !byId.has(previewId)) {
      setPreviewId(null);
      setNotice(GONE_TEXT[kind]);
    }
    if (pendingId && !byId.has(pendingId)) setPendingId(null);
  }, [previewId, pendingId, byId, kind]);

  const openCard = async (publicId: string) => {
    if (checking) return;
    const startKey = keyRef.current;
    setChecking(true);
    let result: CardCheck;
    try {
      result = await onVerify(publicId);
    } finally {
      if (keyRef.current === startKey) setChecking(false);
    }
    // 지난 세션(계정·기준·금액이 바뀜)에서 시작한 확인은 열기·확인 처리·안내를 모두 무시한다
    if (keyRef.current !== startKey) return;
    if (result === "gone") {
      setNotice(GONE_TEXT[kind]);
      return;
    }
    if (result === "error") {
      setNotice(CHECK_ERROR_TEXT);
      return;
    }
    // 확인된 뒤에만 열고, 신규 → 일반 이동(확인 처리)도 이때 한다
    onOpen?.(publicId);
    setPreviewId(publicId);
  };

  const startInquiry = async (publicId: string) => {
    if (inquiring) return; // 처리 중 중복 클릭 방지
    const startKey = keyRef.current;
    setInquiring(true);
    const res = await createInquiry({ baseKind: kind, baseId, targetPublicId: publicId, filter });
    // 지난 세션(계정·기준·금액이 바뀜)·이탈 뒤의 응답은 이동·안내하지 않는다
    if (!mountedRef.current || keyRef.current !== startKey) return;
    setInquiring(false);
    if (res.ok && res.thread?.threadId) {
      setPreviewId(null);
      router.push(`/chat/${res.thread.threadId}`);
      return;
    }
    setPreviewId(null);
    if (!res.ok && (res.status === 409 || res.status === 404)) {
      // 대상이 사라졌거나 조건이 바뀜 — 안내 뒤 실제 최신 조회로 목록을 갱신한다
      void onVerify(publicId).catch(() => undefined);
    }
    setNotice(
      res.ok
        ? "문의를 열지 못했어요. 잠시 후 다시 시도해 주세요."
        : res.status === 409 || res.status === 404
          ? `${res.message} 목록을 새로 확인해요.`
          : res.status === 401
            ? "로그인이 필요해요."
            : res.message
    );
  };

  const summary = preview ? summarizeNetworkItem(kind, preview) : null;
  const modals: ReactNode = (
    <>
      <Modal
        open={Boolean(preview)}
        title={kind === "customer" ? "협력업체 매물" : "협력업체 고객"}
        onClose={() => setPreviewId(null)}
        position="center"
        dense
        showClose
        overlayClassName="z-[70]"
        className="max-h-[85vh] overflow-hidden"
      >
        {summary ? (
          <div className="max-h-[55vh] space-y-1 overflow-y-auto text-sm text-gray-800">
            <p className="font-bold">{summary.title}</p>
            {summary.lines.map((line) => (
              <p key={line} className="text-gray-600">
                {line}
              </p>
            ))}
            <p className="pt-1 text-xs text-gray-500">
              {summary.agencyName}
              {summary.registeredDate ? ` · ${summary.registeredDate} 등록` : ""}
            </p>
            {summary.phone && status === "ready" ? (
              <a
                href={`tel:${summary.phone}`}
                className="mt-2 block rounded-xl bg-[#3182F6] py-2.5 text-center text-sm font-bold text-white"
              >
                전화하기
              </a>
            ) : null}
            <button
              type="button"
              disabled={inquiring || status !== "ready"}
              onClick={() => preview && void startInquiry(preview.publicId)}
              className="mt-2 block w-full rounded-xl border border-[#3182F6] py-2.5 text-center text-sm font-bold text-[#3182F6] disabled:opacity-50"
            >
              {inquiring ? "문의 여는 중..." : "채팅 문의"}
            </button>
          </div>
        ) : null}
      </Modal>
      <ExcludeConfirmModal
        open={Boolean(pending)}
        target={target}
        onCancel={() => setPendingId(null)}
        onConfirm={() => {
          if (!pendingId) return;
          const id = pendingId;
          setPendingId(null);
          if (previewId === id) setPreviewId(null);
          onExclude(id);
        }}
      />
    </>
  );

  return {
    notice,
    modals,
    openCard: (id: string) => void openCard(id),
    requestExclude: (id: string) => setPendingId(id),
  };
}

export function NetworkMatchList({
  kind,
  title,
  items,
  status,
  emptyText,
  notice,
  extraNotice,
  onOpenCard,
  onRequestExclude,
  variant = "default",
  freshGroup = false,
}: {
  /** 고객 상세 전용 카드 표시(기본은 기존 요약 카드) */
  variant?: "default" | "customer-detail";
  /** 신규 매칭 그룹 여부(상세 카드의 새 매칭 표시) */
  freshGroup?: boolean;
  kind: NetworkBaseKind;
  title: string;
  items: NetworkMatchItem[];
  status: NetworkMatchStatus;
  emptyText: string;
  notice?: string | null;
  /** 목록 위 추가 안내(예: 기본 범위 보기 전환) */
  extraNotice?: ReactNode;
  onOpenCard: (publicId: string) => void;
  onRequestExclude: (publicId: string) => void;
}) {
  return (
    <div className="space-y-1.5" data-testid={`network-section-${kind}`}>
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="min-w-0 text-sm font-bold text-gray-700">
          {title}
          {items.length > 0 ? ` ${items.length}건` : ""}
        </p>
      </div>
      {extraNotice}
      {notice ? (
        <p role="status" className="px-1 text-xs font-semibold text-amber-700">
          {notice}
        </p>
      ) : null}
      {status === "error" ? (
        <p role="status" className="px-1 text-xs font-semibold text-amber-700">
          최신 상태를 확인하지 못했어요. 잠시 후 다시 확인해요.
        </p>
      ) : null}
      {status === "gone" ? (
        <p role="status" className="px-1 text-xs font-semibold text-amber-700">
          기준 기록을 찾을 수 없어 협력업체 매칭을 표시하지 않아요.
        </p>
      ) : null}
      {status === "auth" ? (
        <p role="status" className="px-1 text-xs font-semibold text-amber-700">
          로그인이 필요해요. 다시 로그인하면 협력업체 매칭을 볼 수 있어요.
        </p>
      ) : null}
      {items.length === 0 ? (
        status === "loading" ? (
          <Card className="!p-3">
            <p className="text-sm text-gray-500">불러오는 중...</p>
          </Card>
        ) : status === "ready" ? (
          <Card className="!p-3">
            <p className="text-sm leading-relaxed text-gray-500">{emptyText}</p>
          </Card>
        ) : null
      ) : (
        items.map((item) => {
          const s = summarizeNetworkItem(kind, item);
          return (
            <div key={item.publicId} id={`ext-match-${item.publicId}`} className="relative">
              <SwipeRevealRow
                onTap={() => onOpenCard(item.publicId)}
                leftActionLabel="제외"
                rightActionLabel="제외"
                leftActionClassName="bg-gray-500"
                rightActionClassName="bg-gray-500"
                onSwipeLeft={() => onRequestExclude(item.publicId)}
                onSwipeRight={() => onRequestExclude(item.publicId)}
              >
                {variant === "customer-detail" && kind === "customer" ? (
                  <div className="mb-1.5 text-left">
                    <DetailNetworkMatchCard
                      item={item as PublicNetworkProperty}
                      isNew={freshGroup}
                      right={
                        <button
                          type="button"
                          aria-label="매칭에서 제외"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onRequestExclude(item.publicId);
                          }}
                          className="relative z-20 shrink-0 whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-500 shadow-sm transition-colors hover:bg-red-50 hover:text-red-500"
                        >
                          매칭에서 제외
                        </button>
                      }
                    />
                  </div>
                ) : (
                <Card className="!mb-1.5 !p-3 text-left">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-gray-900">{s.title}</p>
                      {s.lines.map((line) => (
                        <p key={line} className="truncate text-xs text-gray-600">
                          {line}
                        </p>
                      ))}
                      <p className="mt-1 truncate text-xs text-gray-500">
                        {s.agencyName}
                        {s.registeredDate ? ` · ${s.registeredDate} 등록` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="매칭에서 제외"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onRequestExclude(item.publicId);
                      }}
                      className="relative z-20 shrink-0 whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-500 shadow-sm transition-colors hover:bg-red-50 hover:text-red-500"
                    >
                      매칭에서 제외
                    </button>
                  </div>
                </Card>
                )}
              </SwipeRevealRow>
            </div>
          );
        })
      )}
    </div>
  );
}
