"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { IntakeSourceBar, type IntakeMethod } from "@/components/IntakeSourceBar";
import { IntakeResetModal } from "@/components/IntakeResetModal";
import { IntakeMessageModal, IntakeTalkModal } from "@/components/intakeLazy";
import { IntakeAiBusyOverlay } from "@/components/IntakeAiBusyOverlay";
import { AlertDot } from "@/components/RegIcons";
import { useModalBackClose } from "@/hooks/useModalBackClose";
import { getAccessToken } from "@/lib/auth";
import type { IntakeKind, IntakeParseResult } from "@/lib/intakeParse";
import {
  recordIntakeSample,
  type IntakeSampleSource,
} from "@/lib/intakeSampleCollect";

const IntakePhotoPicker = dynamic(
  () =>
    import("@/components/IntakePhotoPicker").then((m) => m.IntakePhotoPicker),
  { ssr: false }
);

export function useIntakeApply(opts: {
  kind: IntakeKind;
  enabled?: boolean;
  hasDraftContent: boolean;
  onResetDraft: () => void;
  onApplyParsed: (parsed: IntakeParseResult, reviewKeys?: readonly string[]) => void;
  sourceClassName?: string;
  /** 소스 버튼 배치. 단계형 등록 첫 화면은 stack */
  sourceLayout?: "grid" | "stack";
  /** stack 버튼 순서. 지정한 화면에서만 바뀐다 */
  sourceOrder?: IntakeMethod[];
  /** 신규 등록: 대화 입력을 카드 단위로 진행하고 `다음`을 기다린다 */
  waitForNext?: boolean;
  /** 고객 등록 첫 화면: 입력 방식 카드 2×2 아래에 사진 오류를 안내 상자로 보여 준다. */
  cards?: boolean;
  /** 단계형 신규 등록 성공 시 모달 기록을 확인 화면에 인계한다. */
  reviewOnApply?: boolean;
  photoErrorClassName?: string;
}): {
  filledFromIntake: boolean;
  setFilledFromIntake: (next: boolean) => void;
  aiBusy: boolean;
  setAiBusy: (next: boolean) => void;
  overlay: ReactNode;
  sourceSection: ReactNode;
  modals: ReactNode;
  talkPage: ReactNode;
} {
  const enabled = opts.enabled !== false;
  const [filledFromIntake, setFilledFromIntake] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [pendingMethod, setPendingMethod] = useState<IntakeMethod | null>(null);
  const [messageOpen, setMessageOpen] = useState(false);
  const [messageError, setMessageError] = useState("");
  const [talkOpen, setTalkOpen] = useState(false);
  const [photoRequestId, setPhotoRequestId] = useState(0);
  const [photoError, setPhotoError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const applyingIntakeRef = useRef(false);
  const cancelledRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const hasDraftContentRef = useRef(opts.hasDraftContent);
  const onResetDraftRef = useRef(opts.onResetDraft);
  const onApplyParsedRef = useRef(opts.onApplyParsed);
  hasDraftContentRef.current = opts.hasDraftContent;
  onResetDraftRef.current = opts.onResetDraft;
  onApplyParsedRef.current = opts.onApplyParsed;

  useEffect(() => {
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
      abortRef.current?.abort();
    };
  }, []);

  const startIntake = useCallback((method: IntakeMethod) => {
    setPhotoError("");
    setMessageError("");
    if (method === "message") setMessageOpen(true);
    if (method === "talk") setTalkOpen(true);
    if (method === "photo") setPhotoRequestId((n) => n + 1);
  }, []);

  const requestIntake = useCallback((method: IntakeMethod) => {
    if (filledFromIntake || hasDraftContentRef.current) {
      setPendingMethod(method);
      setResetOpen(true);
      return;
    }
    startIntake(method);
  }, [filledFromIntake, startIntake]);

  const intakeModalOpen = enabled && (messageOpen || talkOpen);
  const closeIntakeModalFromBack = useCallback(() => {
    if (talkOpen) {
      setTalkOpen(false);
      return true;
    }
    if (messageOpen) {
      if (aiBusy) return false;
      setMessageOpen(false);
      return true;
    }
    return false;
  }, [talkOpen, messageOpen, aiBusy]);

  const promoteModalHistory = useModalBackClose({
    open: intakeModalOpen,
    onRequestClose: closeIntakeModalFromBack,
  });

  const applyParsed = useCallback((parsed: IntakeParseResult, reviewKeys?: readonly string[]) => {
    if (cancelledRef.current) return;
    if (opts.reviewOnApply) promoteModalHistory();
    onApplyParsedRef.current(parsed, reviewKeys);
    setFilledFromIntake(true);
    setMessageOpen(false);
    setTalkOpen(false);
  }, [opts.reviewOnApply, promoteModalHistory]);

  const applyIntakeText = useCallback(
    async (raw: string, source: IntakeSampleSource, ocrConfidence?: number) => {
      if (applyingIntakeRef.current || cancelledRef.current) return;
      applyingIntakeRef.current = true;
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setAiBusy(true);
      setMessageError("");
      setPhotoError("");
      const reportError = (message: string) => source === "message" ? setMessageError(message) : setPhotoError(message);
      if (source !== "message") setMessageOpen(false);
      const started = Date.now();
      try {
        const accessToken = await getAccessToken();
        if (ac.signal.aborted || cancelledRef.current) return;
        const { INTAKE_AI_MIN_WAIT_MS, resolveIntakeWithAi } = await import(
          "@/lib/intakeAiClient"
        );
        const result = await resolveIntakeWithAi({
          raw,
          kind: opts.kind,
          source,
          accessToken,
          signal: ac.signal,
          ocrConfidence,
          explicitCountsOnly: opts.waitForNext,
        });
        if (ac.signal.aborted || cancelledRef.current) return;
        const wait = Math.max(0, INTAKE_AI_MIN_WAIT_MS - (Date.now() - started));
        if (wait) {
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, wait);
            const onAbort = () => {
              window.clearTimeout(timer);
              resolve();
            };
            ac.signal.addEventListener("abort", onAbort, { once: true });
          });
        }
        if (ac.signal.aborted || cancelledRef.current) return;
        if (!result.recognized) {
          reportError(source === "message" ? "입력 내용을 인식하지 못했습니다. 메시지를 확인하고 다시 시도해 주세요." : "사진에서 등록 정보를 인식하지 못했습니다. 다시 촬영하거나 메시지로 입력해 주세요.");
          return;
        }
        const { parsed, reviewKeys } = result;
        void recordIntakeSample({
          raw,
          kind: opts.kind,
          source,
          parsed,
          accessToken,
        });
        applyParsed(parsed, opts.waitForNext ? reviewKeys : undefined);
      } catch {
        if (!ac.signal.aborted && !cancelledRef.current) reportError("입력 내용을 분석하지 못했습니다. 다시 시도해 주세요.");
      } finally {
        applyingIntakeRef.current = false;
        if (!cancelledRef.current) setAiBusy(false);
      }
    },
    [applyParsed, opts.kind, opts.waitForNext]
  );

  const applyFromTalk = useCallback(
    (parsed: IntakeParseResult) => {
      if (applyingIntakeRef.current || cancelledRef.current) return;
      applyParsed(parsed);
    },
    [applyParsed]
  );

  const overlay = <IntakeAiBusyOverlay open={aiBusy} />;

  const sourceSection = enabled ? (
    <div className={opts.cards ? "contents" : opts.sourceClassName}>
      <IntakeSourceBar
        onSelect={requestIntake}
        layout={opts.sourceLayout}
        order={opts.sourceOrder}
      />
      {photoError && opts.cards ? (
        <div role="alert" className="col-span-2 mt-1.5 flex items-start gap-2.5 rounded-[13px] border border-[#F3C9C6] bg-[#FFF1F0] px-3.5 py-3 text-[15px] leading-[23px] [word-break:keep-all]">
          <AlertDot className="mt-[3px]" />
          <p className="min-w-0 text-[#3E4F65]">
            {photoError.split(/(?<=\.)\s+/).map((line, i) => (
              <span key={i} className={i === 0 ? "block font-bold text-[#A62B31]" : "block"}>{line}{" "}</span>
            ))}
          </p>
        </div>
      ) : photoError ? (
        <p
          className={
            opts.photoErrorClassName ??
            "text-[12px] font-semibold text-red-400"
          }
        >
          {photoError}
        </p>
      ) : null}
    </div>
  ) : null;

  const talk = enabled && talkOpen ? (
    <IntakeTalkModal
      open={talkOpen}
      kind={opts.kind}
      waitForNext={opts.waitForNext}
      onClose={() => setTalkOpen(false)}
      onApply={applyFromTalk}
    />
  ) : null;

  const modals = enabled ? (
    <>
      {photoRequestId > 0 ? (
        <IntakePhotoPicker
          requestId={photoRequestId}
          onBusyChange={setAiBusy}
          onText={(text, confidence) => applyIntakeText(text, "photo", confidence)}
          onError={setPhotoError}
        />
      ) : null}
      <IntakeResetModal
        open={resetOpen}
        onClose={() => {
          setResetOpen(false);
          setPendingMethod(null);
        }}
        onConfirm={() => {
          const method = pendingMethod;
          setResetOpen(false);
          setPendingMethod(null);
          onResetDraftRef.current();
          setFilledFromIntake(false);
          setPhotoError("");
          if (method) startIntake(method);
        }}
      />
      {messageOpen ? (
        <IntakeMessageModal
          open={messageOpen}
          busy={aiBusy}
          error={messageError}
          onClose={() => {
            if (aiBusy) return;
            setMessageOpen(false);
          }}
          onApply={(text) => void applyIntakeText(text, "message")}
        />
      ) : null}
      {opts.waitForNext ? null : talk}
    </>
  ) : null;

  return {
    filledFromIntake,
    setFilledFromIntake,
    aiBusy,
    setAiBusy,
    overlay,
    sourceSection,
    modals,
    talkPage: opts.waitForNext ? talk : null,
  };
}
