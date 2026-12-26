"use client";

import { AppLoading } from "@/components/AppLoading";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { CHECK_ERROR_TEXT, ExcludeConfirmModal } from "@/components/MatchListPanel";
import type { CardCheck } from "@/lib/matchPoolFreshness";
import {
  networkChatOpen, summarizeNetworkItem,
  type NetworkBaseKind,
  type NetworkMatchItem,
} from "@/lib/networkMatchClient";
import type { NetworkMatchStatus } from "@/hooks/useNetworkMatches";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { getAuthEpoch } from "@/lib/auth";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { prepareInquiry, buildDraftInquiryPath, rememberPreparedInquiry } from "@/lib/inquiryClient";
import { NETWORK_MATCH_CARD_BADGE_SPACE, NetworkMatchCompactCard } from "@/components/NetworkMatchCompactCard";
import { NetworkMatchDetail } from "@/components/NetworkMatchDetail";
import { useUnreadMatchSnapshot } from "@/components/InquiryUnreadSync";
import { unreadForMatch } from "@/lib/inquiryUnread";
import { PhoneLink } from "@/components/PhoneLink";

/**
 * 외부 협력업체 매칭 카드 — 공개 요약(공개 DTO)만 표시한다.
 * 신규 그룹과 일반 그룹이 같은 미리보기·제외 확인을 공유하도록 상태를 컨트롤러 한 곳에서 관리한다
 * (신규 → 일반으로 옮겨져도 열린 미리보기는 유지된다).
 * 전화 버튼은 늘 표시하되 번호 미공개는 최신 조회로 확인한 뒤에만 안내하고, `채팅 문의`는 조회가 최신(ready)일 때 대상 공개 ID와 현재 금액 범위로 문의를 만든 뒤 대화로 이동한다.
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
  onPreview,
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
  /** 검증에 성공해 미리보기를 연 때만 — 읽음·채팅 이동(onOpen)과 분리 */
  onPreview?: (publicId: string) => void;
  onExclude: (publicId: string) => void;
}) {
  const userId = useAuthUserId();
  const unread = useUnreadMatchSnapshot();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [inquiring, setInquiring] = useState(false);
  // 전화번호 확인 — checked 는 강제 확인이 성공한 뒤에만 true (그 전에는 미공개라고 단정하지 않는다)
  const [phoneAsk, setPhoneAsk] = useState<{ id: string; checked: boolean } | null>(null);
  const phoneSeqRef = useRef(0);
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
    phoneSeqRef.current += 1;
    setPhoneAsk(null);
  }, [sessionKey]);

  const byId = useMemo(() => {
    const m = new Map<string, NetworkMatchItem>();
    for (const i of [...fresh, ...items]) m.set(i.publicId, i);
    return m;
  }, [fresh, items]);
  const preview = previewId ? (byId.get(previewId) ?? null) : null;
  const pending = pendingId ? (byId.get(pendingId) ?? null) : null;
  const phoneItem = phoneAsk?.checked && status === "ready" ? (byId.get(phoneAsk.id) ?? null) : null;
  const phoneNumber = phoneItem ? summarizeNetworkItem(kind, phoneItem).phone : null;
  const foundPhone = phoneNumber && /^[0-9]{8,11}$/.test(phoneNumber) ? phoneNumber : null;
  const phoneDialogOpen = Boolean(phoneItem && (foundPhone || !phoneItem.cachedPhoneAvailable));
  const checkingPhoneId = phoneAsk && !phoneAsk.checked ? phoneAsk.id : null;

  /** 다른 동작·닫기로 넘어가면 진행 중인 확인의 늦은 응답을 버린다 */
  const cancelPhoneAsk = () => {
    phoneSeqRef.current += 1;
    setPhoneAsk(null);
  };

  // 확인 뒤에 대상이 사라지거나(철회) 최신 상태가 아니게 되면 안내를 거둔다.
  useEffect(() => {
    if (!phoneAsk?.checked) return;
    if (!byId.has(phoneAsk.id)) {
      setPhoneAsk(null);
      setNotice(GONE_TEXT[kind]);
    } else if (status !== "ready") {
      setPhoneAsk(null);
      setNotice(CHECK_ERROR_TEXT);
    }
  }, [phoneAsk, byId, status, kind]);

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

  /** 번호 확인만 한다 — 읽음 처리·상세 열기는 하지 않는다 */
  const checkPhone = async (publicId: string) => {
    if (checkingPhoneId === publicId) return;
    const seq = ++phoneSeqRef.current;
    const startKey = keyRef.current;
    const epoch = getAuthEpoch();
    setNotice(null);
    setPhoneAsk({ id: publicId, checked: false });
    let result: CardCheck;
    try {
      result = await onVerify(publicId);
    } catch {
      result = "error";
    }
    // 계정·대상 변경, 이탈, 다른 동작 뒤의 늦은 응답은 무시한다
    if (!mountedRef.current || phoneSeqRef.current !== seq || keyRef.current !== startKey || epoch !== getAuthEpoch()) return;
    if (result === "ok") {
      setPhoneAsk({ id: publicId, checked: true });
      return;
    }
    setPhoneAsk(null);
    setNotice(result === "gone" ? GONE_TEXT[kind] : CHECK_ERROR_TEXT);
  };

  const openCard = async (publicId: string) => {
    if (checking) return;
    cancelPhoneAsk();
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
    onPreview?.(publicId);
    setPreviewId(publicId);
  };

  const startInquiry = async (publicId: string) => {
    if (inquiring) return; // 처리 중 중복 클릭 방지
    cancelPhoneAsk();
    const startKey = keyRef.current;
    setInquiring(true);
    const epoch = getAuthEpoch();
    const input = { baseKind: kind, baseId, targetPublicId: publicId, filter };
    const res = await prepareInquiry(input);
    // 지난 세션(계정·기준·금액이 바뀜)·이탈 뒤의 응답은 이동·안내하지 않는다
    if (!mountedRef.current || keyRef.current !== startKey || epoch !== getAuthEpoch()) return;
    setInquiring(false);
    if (res.ok) {
      onOpen?.(publicId);
      setPreviewId(null);
      const path = buildDraftInquiryPath(input);
      if (!res.threadId && userId) rememberPreparedInquiry(userId, epoch, path, res);
      router.push(res.threadId ? `/chat/${res.threadId}` : path);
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

  const modals: ReactNode = (
    <>
      <Modal
        // 번호 안내가 열린 동안에는 미리보기를 잠시 감춘다 — Escape 한 번에 두 모달이 함께 닫히지 않는다
        open={Boolean(preview) && !phoneDialogOpen}
        title={`${preview?.teamPrivate ? "팀원" : "협력업체"} ${target}`}
        onClose={() => {
          cancelPhoneAsk();
          setPreviewId(null);
        }}
        position="center"
        dense
        showClose
        overlayClassName="z-[70]"
        className="max-h-[85vh] overflow-hidden !px-3 !pb-3 !pt-3"
      >
        {preview ? (
          <div className="max-h-[55vh] space-y-1.5 overflow-y-auto text-sm text-gray-800">
            <NetworkMatchDetail kind={kind} item={preview} ready={status === "ready" && !inquiring}
              unread={unreadForMatch(unread, kind, baseId, preview.publicId)}
              onChat={() => void startInquiry(preview.publicId)}
              onCall={() => onOpen?.(preview.publicId)}
              onCheckPhone={() => void checkPhone(preview.publicId)}
              checkingPhone={checkingPhoneId === preview.publicId} />
            {notice && <p role="status" className="text-center text-xs font-semibold text-amber-700">{notice}</p>}
            {inquiring && <p role="status" className="text-center text-xs text-gray-500">문의 여는 중...</p>}
          </div>
        ) : null}
      </Modal>
      <Modal
        open={phoneDialogOpen}
        title={foundPhone ? "업체 전화번호를 확인했어요" : "공개된 업체 전화번호가 없어요"}
        description={foundPhone ? "전화를 걸어 주세요." : phoneItem && !networkChatOpen(phoneItem) ? "등록한 팀원에게 직접 확인해 주세요." : "채팅으로 문의해 주세요."}
        onClose={cancelPhoneAsk}
        position="center"
        dense
        overlayClassName="z-[80]"
      >
        <div className="grid auto-cols-fr grid-flow-col gap-2" data-testid="network-phone-dialog">
          <button type="button" onClick={cancelPhoneAsk} className="min-h-[44px] rounded-xl bg-gray-100 text-sm font-bold text-gray-700">
            닫기
          </button>
          {foundPhone ? (
            <PhoneLink phone={foundPhone} showIcon={false} onCall={() => { if (phoneItem) onOpen?.(phoneItem.publicId); }} className="!flex min-h-[44px] !items-center !justify-center !rounded-xl !bg-[#0E7490] text-sm !font-bold !text-white">
              전화 걸기
            </PhoneLink>
          ) : phoneItem && !networkChatOpen(phoneItem) ? null : (
            <button type="button" onClick={() => { if (phoneAsk) void startInquiry(phoneAsk.id); }} className="min-h-[44px] rounded-xl bg-[#0E7490] text-sm font-bold text-white">
              채팅 문의
            </button>
          )}
        </div>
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
    requestExclude: (id: string) => {
      cancelPhoneAsk();
      setPendingId(id);
    },
    checkPhone: (id: string) => void checkPhone(id),
    checkingPhoneId,
    startInquiry: (id: string) => { if (status === "ready") void startInquiry(id); },
    confirmCall: (id: string) => { if (status === "ready" && byId.has(id)) onOpen?.(id); },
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
  baseId,
  onChat,
  onCall,
  onCheckPhone,
  checkingPhoneId,
  freshIds,
  lastViewedId,
}: {
  baseId: string;
  /** 가장 최근에 미리보기를 연 협업 항목의 공개 ID */
  lastViewedId?: string | null;
  onChat: (publicId: string) => void;
  onCall: (publicId: string) => void;
  onCheckPhone: (publicId: string) => void;
  checkingPhoneId: string | null;
  /** 같은 섹션 안에서 새 매칭 배지를 표시할 공개 ID */
  freshIds?: ReadonlySet<string>;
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
  const unread = useUnreadMatchSnapshot();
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
          <AppLoading compact/>
        ) : status === "ready" || status === "refreshing" ? (
          <Card data-match-empty className="!p-3">
            <p className="text-sm leading-relaxed text-gray-500">{emptyText}</p>
          </Card>
        ) : null
      ) : (
        items.map((item) => {
          return (
            <div key={item.publicId} id={`ext-match-${item.publicId}`} className="relative">
              <SwipeRevealRow
                actionTopInset={NETWORK_MATCH_CARD_BADGE_SPACE}
                revealActionsOnDrag
                onTap={() => onOpenCard(item.publicId)}
                leftActionLabel="제외"
                rightActionLabel="제외"
                leftActionClassName="bg-gray-500"
                rightActionClassName="bg-gray-500"
                onSwipeLeft={() => onRequestExclude(item.publicId)}
                onSwipeRight={() => onRequestExclude(item.publicId)}
              >
                <NetworkMatchCompactCard
                  kind={kind}
                  item={item}
                  fresh={freshIds?.has(item.publicId)}
                  lastViewed={lastViewedId === item.publicId}
                  ready={status === "ready"}
                  unread={unreadForMatch(unread, kind, baseId, item.publicId)}
                  onChat={() => onChat(item.publicId)}
                  onCall={() => onCall(item.publicId)}
                  onCheckPhone={() => onCheckPhone(item.publicId)}
                  checkingPhone={checkingPhoneId === item.publicId}
                  onExclude={() => onRequestExclude(item.publicId)}
                />
              </SwipeRevealRow>
            </div>
          );
        })
      )}
    </div>
  );
}
