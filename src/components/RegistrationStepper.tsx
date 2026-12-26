"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { StickyActionBar } from "@/components/StickyActionBar";
import { INTAKE_STACK_BUTTON_CLASS, IntakeMethodCard } from "@/components/IntakeSourceBar";
import { NoticeIcon } from "@/components/RegNotice";
import { RegIcon, type RegIconName } from "@/components/RegIcons";
import { RegReviewTable } from "@/components/RegReviewTable";
import { useRegLook } from "@/lib/regLookContext";
import {
  revealNextStep,
  stepCounter,
  stepFlowState,
  syncRevealedSteps,
  type ReviewRow,
  type StepFlowState,
} from "@/lib/registrationFlow";
import { registrationSurfaceClass } from "@/lib/uiInvalid";
import { ensureRegistrationStepHistory, isAnyModalOpen, regNav } from "@/lib/registrationHistory";

export interface RegistrationStepDef {
  id: string;
  title: string;
  render: (fromReview?: boolean) => ReactNode;
  state?: StepFlowState;
  /** 비워 두고 건너뛸 수 있는 질문(연락처·추가내용·건물 정보) */
  optional?: boolean;
  requireComplete?: boolean;
  /**
   * 직접 `다음`을 눌렀을 때 질문 안의 다음 입력을 먼저 열어야 하면 열고 true를 반환한다.
   * true면 이동하지 않는다(매물 연락처의 두 번째 역할 칸).
   */
  onNext?: () => boolean;
  /**
   * 지정하면 이 질문은 부모 카드 안의 하위 질문이다. 단계 번호와 바깥 카드 수에 포함하지 않고,
   * 이전·다음은 평면 순서대로 한 칸씩 이동한다(예: 유형 카드 안의 방 수 → 화장실 수 → 평형).
   */
  parentId?: string;
  /** 확정한 두 선택값을 부모 카드 안에서 한 줄로 보여 준다. */
  compactChoice?: boolean;
}

type Phase =
  | { kind: "method" }
  | { kind: "step"; id: string; fromReview: boolean; rowKey?: string }
  | { kind: "review"; scrollKey?: string };

function placeBelowPageHeader(target: HTMLElement, viewportTop = 0) {
  const header = target.closest("main")?.querySelector("header");
  const headerHeight = header?.getBoundingClientRect().height ?? 0;
  window.scrollBy({
    top: target.getBoundingClientRect().top - viewportTop - headerHeight - 12,
    behavior: "instant",
  });
}

interface RegistrationStepperProps {
  steps: readonly RegistrationStepDef[];
  rows: readonly ReviewRow[];
  /** 입력 또는 인테이크로 채운 내용이 있는지 */
  hasContent: boolean;
  /** 메시지·대화·사진 입력 버튼 (기존 입력 기능을 연다) */
  intakeSource: ReactNode;
  /**
   * `다음` 전에 현재 슬라이드를 검사한다. 막히면 안내 문구를 반환.
   * silent면 자동 진행 확인용이므로 `입력 필요` 표시를 켜지 않는다.
   */
  validateStep: (stepId: string, silent?: boolean, fromReview?: boolean) => string | null;
  /** 현재 보이는 슬라이드가 바뀔 때(확인·시작 화면은 null) 호출한다. 오류 표시 정리용 */
  onStepChange?: (stepId: string | null) => void;
  /** 입력 방법 선택에서만 기존 헤더 뒤로가기를 보인다. */
  onMethodVisibilityChange?: (visible: boolean) => void;
  /** 대화 입력 취소 버튼과 동일한 크기(고객/매물). */
  cancelButtonClassName?: string;
  /** 첫 슬라이드에서 `이전`으로 입력 방법 화면에 돌아갈 때 초안·검증·재선택 상태를 초기화 */
  onBackToStart?: () => void;
  /** 뒤로가기로 모달을 닫아야 할 때 부모가 자기 모달(취소 확인 등)을 닫는다 */
  onDismissModals?: () => void;
  /** 슬라이드를 확인하고 넘어갈 때 호출 */
  onStepConfirmed?: (stepId: string, fromReview?: boolean) => void;
  /** 신규 매물의 한 페이지 입력에서만 사용한다. */
  fixedFlowActions?: boolean;
  onRegister: () => void;
  /** 입력 방법 선택 화면에서만 등록을 종료한다. */
  onCancelRequest: () => void;
  cancelRequestNonce?: number;
  /** 부모가 특정 슬라이드로 되돌릴 때 nonce를 올린다 */
  /** fromReview: false 면 확인 화면으로 돌아가지 않고 순서대로 이어간다(기본 true) */
  jumpTo?: { stepId: string; nonce: number; fromReview?: boolean; rowKey?: string } | null;
  /**
   * 단일 선택이 확정됐을 때 부모가 nonce를 올리면 현재 슬라이드가 해당 stepId일 때
   * `다음`과 같은 검증을 거쳐 진행한다. 금액·주소처럼 입력을 마쳐야 하는 단계는 요청하지 않는다.
   */
  advanceRequest?: { stepId: string; nonce: number } | null;
  /** 메시지·대화·사진 입력이 초안에 반영된 뒤 nonce를 올리면 공통 확인 화면으로 이동 */
  reviewRequest?: { nonce: number } | null;
  /** true가 되면 '직접 입력'을 누른 것처럼 첫 질문부터 시작한다(미리 채운 값을 이어 입력할 때). */
  autoStart?: boolean;
  saving?: boolean;
  registerLabel: string;
  /** 새 디자인의 등록 버튼 앞 그림 */
  registerIcon?: RegIconName;
}

const STATUS_TEXT: Record<ReviewRow["status"], string> = {
  filled: "",
  required: "입력 필요",
  optional: "미입력",
  reselect: "다시 선택 필요",
  check: "확인 필요",
};

export function RegistrationStepper({
  steps,
  rows,
  hasContent,
  intakeSource,
  validateStep,
  onStepChange,
  onMethodVisibilityChange,
  cancelButtonClassName = "!min-h-[52px] !py-0 !text-[15px]",
  onBackToStart,
  onDismissModals,
  onStepConfirmed,
  fixedFlowActions = false,
  onRegister,
  onCancelRequest,
  cancelRequestNonce = 0,
  jumpTo,
  advanceRequest,
  reviewRequest,
  autoStart = false,
  saving = false,
  registerLabel,
  registerIcon = "personAdd",
}: RegistrationStepperProps) {
  const navy = useRegLook();
  const [phase, setPhase] = useState<Phase>({ kind: "method" });
  const [warn, setWarn] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const lastJump = useRef(0);
  const lastAdvance = useRef(0);
  const lastReview = useRef(0);
  const goNextRef = useRef<(() => void) | null>(null);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current || !steps[0]) return;
    autoStarted.current = true;
    setRevealed([steps[0].id]);
    setLeft([]);
    setPhase({ kind: "step", id: steps[0].id, fromReview: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);
  const phaseStepId = phase.kind === "step" ? phase.id : null;
  const methodVisible = phase.kind === "method";
  useEffect(() => {
    onMethodVisibilityChange?.(methodVisible);
  }, [methodVisible, onMethodVisibilityChange]);
  const phaseStepMissing =
    phaseStepId !== null && !steps.some((s) => s.id === phaseStepId);
  const stepIds = steps.map((s) => s.id);
  /** 바깥 카드(하위 질문 제외)의 id. 단계 번호와 총 개수 계산에 쓴다. */
  const cardIds = steps.filter((s) => !s.parentId).map((s) => s.id);
  const cardIdOf = (id: string) => steps.find((s) => s.id === id)?.parentId ?? id;

  /** 한 페이지에 이미 열린 질문(순서는 steps 기준)과 지나간 질문. 열린 질문은 접지 않는다. */
  const [revealed, setRevealed] = useState<string[]>([]);
  const [left, setLeft] = useState<string[]>([]);
  const prevStepIdsRef = useRef<string[]>(stepIds);
  const scrollToRef = useRef<string | null>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const [keyboardSpace, setKeyboardSpace] = useState(0);
  const inDirectFlow = phase.kind === "step" && !phase.fromReview;
  const stepIdsSig = stepIds.join("|");
  useEffect(() => {
    const prev = prevStepIdsRef.current;
    const next = stepIdsSig ? stepIdsSig.split("|") : [];
    prevStepIdsRef.current = next;
    if (prev.join("|") === stepIdsSig) return;
    setRevealed((r) => syncRevealedSteps(r, prev, next));
    setLeft((l) => l.filter((id) => next.includes(id)));
    // 새로 적용된 앞쪽 질문은 지나간 질문처럼 입력 필요로 보이게 한다.
    const added = next.filter((id) => !prev.includes(id));
    if (added.length > 0) setLeft((l) => [...new Set([...l, ...added])]);
  }, [stepIdsSig]);

  const openFlowAt = (id: string, markLeft?: string, scroll = false) => {
    scrollToRef.current = scroll ? id : null;
    if (markLeft && markLeft !== id) setLeft((l) => (l.includes(markLeft) ? l : [...l, markLeft]));
    setRevealed((r) => (r.includes(id) ? r : syncRevealedSteps([...r, id], stepIds, stepIds)));
    setPhase({ kind: "step", id, fromReview: false });
  };

  // 새 질문·이동 뒤 현재 질문이 가려지지 않을 만큼만 스크롤한다.
  useEffect(() => {
    const id = scrollToRef.current;
    if (!id || phase.kind !== "step" || phase.id !== id) return;
    // 달력 모달이 닫히고 대상이 렌더링된 뒤 이동하도록 두 프레임 기다린다.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const question = flowRef.current?.querySelector<HTMLElement>(`[data-flow-step="${id}"]`);
        scrollToRef.current = null;
        if (!question) return;
        if (fixedFlowActions) placeBelowPageHeader(question);
        else question.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [fixedFlowActions, phase, revealed]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!fixedFlowActions || !inDirectFlow || !viewport) return;
    const syncKeyboardSpace = () => {
      const inset = viewport.scale === 1 ? window.innerHeight - viewport.height : 0;
      setKeyboardSpace(inset >= 100 ? inset : 0);
    };
    viewport.addEventListener("resize", syncKeyboardSpace);
    syncKeyboardSpace();
    return () => viewport.removeEventListener("resize", syncKeyboardSpace);
  }, [fixedFlowActions, inDirectFlow]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!inDirectFlow || keyboardSpace === 0 || !viewport) return;
    let frame = 0;
    const alignInput = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) ||
          field.readOnly || !flowRef.current?.contains(field)) return;
        if (field instanceof HTMLInputElement && !["text", "tel", "number", "search", "email", "url"].includes(field.type)) return;
        placeBelowPageHeader(field, viewport.offsetTop);
      });
    };
    document.addEventListener("focusin", alignInput);
    alignInput();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", alignInput);
    };
  }, [inDirectFlow, keyboardSpace]);

  useEffect(() => {
    if (!jumpTo || jumpTo.nonce === lastJump.current) return;
    lastJump.current = jumpTo.nonce;
    if (stepIds.includes(jumpTo.stepId)) {
      const fromReview = jumpTo.fromReview ?? true;
      if (fromReview) {
        setPhase({ kind: "step", id: jumpTo.stepId, fromReview: true, rowKey: jumpTo.rowKey });
      } else {
        openFlowAt(jumpTo.stepId, undefined, true);
      }
    }
    // stepIds는 steps 정의에서 파생되며 jumpTo.nonce 변경 때만 반응한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo]);

  // 브라우저·기기 뒤로가기: 입력 방법 선택 화면 → 단계/확인 화면으로 넘어가면 기록을 한 칸 쌓고,
  // 뒤로가기를 누르면 페이지를 떠나지 않고 입력 방법 선택 화면으로 돌아온다.
  const historyPushedRef = useRef(false);
  const returningToMethodRef = useRef(false);
  const phaseKindRef = useRef(phase.kind);
  const onBackToStartRef = useRef(onBackToStart);
  const warnOpenRef = useRef(false);
  const cancelOpenRef = useRef(false);
  const onDismissModalsRef = useRef(onDismissModals);
  useEffect(() => {
    phaseKindRef.current = phase.kind;
    onBackToStartRef.current = onBackToStart;
    warnOpenRef.current = warn !== null;
    cancelOpenRef.current = cancelOpen;
    onDismissModalsRef.current = onDismissModals;
  });
  const pushStepHistory = () => {
    if (historyPushedRef.current) return;
    // 메시지·대화 성공은 기존 모달 기록을 확인 기록으로 인계한다.
    ensureRegistrationStepHistory(window.history);
    historyPushedRef.current = true;
  };
  useEffect(() => {
    if (phase.kind !== "method" && !historyPushedRef.current) {
      pushStepHistory();
    } else if (phase.kind === "method" && historyPushedRef.current) {
      // 명시적인 취소로 선택 화면에 돌아온 경우: 현재 기록 표식만 정리한다
      historyPushedRef.current = false;
      if (window.history.state?.regStepper) window.history.back();
    }
  }, [phase.kind]);
  useEffect(() => {
    const onPop = () => {
      if (!historyPushedRef.current) return;
      historyPushedRef.current = false;
      // 저장·취소로 화면을 떠나는 중이면 선택 화면으로 되돌리지 않는다
      if (regNav.leaving) return;
      // 명시적 취소는 기록 정리가 끝난 후에만 새 입력 방법을 표시한다.
      // 취소 모달이 아직 렌더 상태여도 완료한 취소를 다시 되돌리지 않는다.
      if (returningToMethodRef.current) {
        returningToMethodRef.current = false;
        onBackToStartRef.current?.();
        setPhase({ kind: "method" });
        return;
      }
      // 경고·확인 모달이 열려 있으면 모달만 닫고(경고) 입력 상태는 그대로 둔다
      if (warnOpenRef.current || cancelOpenRef.current || isAnyModalOpen()) {
        setWarn(null);
        setCancelOpen(false);
        onDismissModalsRef.current?.();
        window.history.pushState({ ...window.history.state, regStepper: true }, "");
        historyPushedRef.current = true;
        return;
      }
      if (phaseKindRef.current !== "method") {
        setWarn(null);
        onBackToStartRef.current?.();
        setPhase({ kind: "method" });
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    onStepChange?.(phaseStepId);
    // 슬라이드가 바뀔 때만 알린다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseStepId]);

  useEffect(() => {
    if (!advanceRequest || advanceRequest.nonce === lastAdvance.current) return;
    lastAdvance.current = advanceRequest.nonce;
    if (phaseStepId === advanceRequest.stepId) goNextRef.current?.();
  }, [advanceRequest, phaseStepId]);

  useEffect(() => {
    if (!reviewRequest || reviewRequest.nonce === lastReview.current) return;
    lastReview.current = reviewRequest.nonce;
    pushStepHistory();
    setWarn(null);
    setPhase({ kind: "review" });
  }, [reviewRequest]);

  // 선택 결과로 현재 슬라이드가 적용 대상에서 빠지면 확인 화면으로 돌아간다.
  useEffect(() => {
    if (!phaseStepMissing) return;
    // 12-c: 돌아갈 행이 함께 사라졌으면 확인 화면 제목으로 포커스한다(아래 효과)
    setPhase((cur) => {
      // 한 페이지 입력 중이면 확인 화면으로 보내지 않고 남아 있는 가장 가까운 열린 질문에 머문다.
      if (cur.kind === "step" && !cur.fromReview) {
        const fallback = [...revealed].reverse().find((id) => stepIds.includes(id)) ?? stepIds[0];
        if (fallback) {
          scrollToRef.current = fallback;
          return { kind: "step", id: fallback, fromReview: false };
        }
      }
      return {
        kind: "review",
        scrollKey: cur.kind === "step" ? cur.rowKey : undefined,
      };
    });
    // 현재 질문이 사라질 때만 반응한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseStepMissing]);

  // 12-c: 수정 완료·취소로 확인 화면에 돌아오면 원래 행으로 스크롤·포커스한다.
  // 조건 변경으로 그 행이 사라졌으면 확인 화면 제목으로 포커스를 옮긴다.
  const reviewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (phase.kind !== "review" || !phase.scrollKey) return;
    const rowEl = document.querySelector<HTMLElement>(
      `[data-review-row="${phase.scrollKey}"]`
    );
    if (rowEl) {
      rowEl.scrollIntoView({ block: "center" });
      rowEl.focus({ preventScroll: true });
    } else {
      reviewHeadingRef.current?.focus();
    }
  }, [phase]);

  // 고객 등록: 확인 화면과 거기서 연 수정 카드는 이전 화면의 스크롤과 무관하게 맨 위부터 보여 준다.
  const topKey =
    phase.kind === "review" && !phase.scrollKey
      ? "review"
      : phase.kind === "step" && phase.fromReview
        ? `edit-${phase.id}`
        : null;
  useLayoutEffect(() => {
    if (navy && topKey) window.scrollTo({ top: 0, behavior: "instant" });
  }, [navy, topKey]);

  const returnToMethod = () => {
    setCancelOpen(false);
    setWarn(null);
    if (returningToMethodRef.current) return;
    if (historyPushedRef.current && window.history.state?.regStepper) {
      returningToMethodRef.current = true;
      window.history.back();
      return;
    }
    onBackToStart?.();
    setPhase({ kind: "method" });
  };
  const requestCancel = () => {
    if (saving) return;
    if (phase.kind === "method") onCancelRequest();
    else if (hasContent) setCancelOpen(true);
    else returnToMethod();
  };
  const lastCancelNonce = useRef(cancelRequestNonce);
  useEffect(() => {
    if (lastCancelNonce.current === cancelRequestNonce) return;
    lastCancelNonce.current = cancelRequestNonce;
    requestCancel();
    // nonce는 입력 방법 선택 화면의 헤더 뒤로가기 요청만 나타낸다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelRequestNonce]);

  const cancelModal = (
    <RegistrationCancelModal
      open={cancelOpen}
      onKeep={() => setCancelOpen(false)}
      onConfirm={returnToMethod}
      returnToMethod
    />
  );
  const cancelButton = (
    <Button
      variant="secondary"
      fullWidth
      className={cancelButtonClassName}
      onClick={requestCancel}
      disabled={saving}
      data-testid="registration-cancel"
    >
      취소
    </Button>
  );

  if (phase.kind === "method") {
    const startDirect = () => {
      if (!steps[0]) return;
      // 직접 탭과 같은 이벤트 안에서 기록을 추가해 브라우저 뒤로가기와의 경합을 줄인다.
      pushStepHistory();
      // 첫 질문만 열어 두고, 이후 질문은 다음을 누를 때 한 묶음씩 아래에 연다.
      setRevealed([steps[0].id]);
      setLeft([]);
      setPhase({ kind: "step", id: steps[0].id, fromReview: false });
    };
    if (navy) {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          <IntakeMethodCard label="직접 입력" icon="pencil" primary onClick={startDirect} />
          {intakeSource}
          {hasContent ? (
            <button
              type="button"
              className="col-span-2 flex min-h-[54px] items-center gap-2.5 rounded-[15px] border border-[#D7E3F0] bg-white px-[17px] text-[16px] font-bold text-[#142D49] outline-none focus-visible:ring-2 focus-visible:ring-[#284C91] active:bg-[#EDF3FB]"
              onClick={() => setPhase({ kind: "review" })}
            >
              <RegIcon name="list" className="h-5 w-5 text-[#2354B9]" />
              입력 내용 확인
              <RegIcon name="chevron" strokeWidth={2.2} className="ml-auto h-4 w-4 text-[#8496AC]" />
            </button>
          ) : null}
        </div>
      );
    }
    return (
      // 직접 입력·대화·메시지·사진·확인 버튼 사이 간격을 모두 8px로 통일한다
      <div className="space-y-2">
        <button
          type="button"
          className={INTAKE_STACK_BUTTON_CLASS}
          onClick={startDirect}
        >
          <svg
            className="h-[24px] w-[24px] shrink-0 text-[#3182F6]"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden
          >
            <path
              d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Zm9.5-13.5 3 3"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          직접 입력
        </button>
        {intakeSource}
        {hasContent ? (
          <button
            type="button"
            className={INTAKE_STACK_BUTTON_CLASS}
            onClick={() => setPhase({ kind: "review" })}
          >
            입력 내용 확인
          </button>
        ) : null}
      </div>
    );
  }

  if (phase.kind === "step") {
    const idx = steps.findIndex((s) => s.id === phase.id);
    const step = steps[idx];
    if (!step) return null;
    const counter = stepCounter(cardIds, cardIdOf(phase.id));
    /** 확인 화면에서 한 행을 고칠 때: 기존처럼 검증이 막히면 안내하고 확인 화면으로 돌아간다. */
    const finishReviewEdit = () => {
      const message = validateStep(step.id, false, true);
      if (message) {
        setWarn(message);
        return;
      }
      onStepConfirmed?.(step.id, true);
      setPhase({ kind: "review", scrollKey: phase.kind === "step" ? phase.rowKey : undefined });
    };
    /**
     * 한 페이지 입력에서 아래 질문으로 이동한다.
     * - auto(선택 확정): 필드가 완성된 경우만, 다음 질문이 아직 열리지 않았을 때만 진행한다.
     * - 수동 다음: 필수 누락이어도 이동하고 지나간 질문에 `입력 필요`를 표시한다.
     */
    const flowNext = (mode: "auto" | "next" | "skip") => {
      const complete = validateStep(step.id, true) === null;
      if (mode === "next" && step.requireComplete && !complete) {
        const message = validateStep(step.id);
        if (message) setWarn(message);
        return;
      }
      if (mode === "auto") {
        if (!complete) return;
        if (!fixedFlowActions && revealed.includes(steps[idx + 1]?.id ?? "")) return;
      } else if (mode === "next" && step.onNext?.()) {
        return;
      }
      if (complete) onStepConfirmed?.(step.id);
      if (idx + 1 < steps.length) {
        const nextId = steps[idx + 1].id;
        scrollToRef.current = nextId;
        setRevealed((r) => revealNextStep(r, stepIds, step.id));
        setLeft((l) => (l.includes(step.id) ? l : [...l, step.id]));
        setPhase({ kind: "step", id: nextId, fromReview: false });
      } else {
        setLeft((l) => (l.includes(step.id) ? l : [...l, step.id]));
        setPhase({ kind: "review" });
      }
    };
    goNextRef.current = () => (phase.fromReview ? finishReviewEdit() : flowNext("auto"));
    const goPrev = () => {
      if (phase.fromReview) {
        setPhase({ kind: "review", scrollKey: phase.rowKey });
      } else if (idx > 0) {
        openFlowAt(steps[idx - 1].id, step.id, true);
      }
    };
    const isLast = idx + 1 >= steps.length;

    if (!phase.fromReview) {
      const visibleIds = new Set(
        steps
          .filter((s) => revealed.includes(s.id) || s.id === step.id)
          .flatMap((s) => (s.parentId ? [s.id, s.parentId] : [s.id]))
      );
      const visible = steps.filter((s) => visibleIds.has(s.id));
      const nextLabel = isLast ? "입력 내용 확인" : "다음";
      const skipButton = step.optional && !isLast ? (
        <button
          type="button"
          className="mt-2 min-h-[44px] w-full text-[14px] font-bold text-gray-500"
          onClick={() => flowNext("skip")}
        >
          건너뛰기
        </button>
      ) : null;
      return (
        <div
          ref={flowRef}
          className={`${navy ? "space-y-2.5" : "space-y-3"} ${fixedFlowActions ? "pb-28" : ""}`}
          style={fixedFlowActions && keyboardSpace > 0 ? { paddingBottom: `calc(7rem + ${keyboardSpace}px)` } : undefined}
          data-testid="registration-flow"
        >
          {visible.filter((s) => !s.parentId).map((s) => {
            const children = visible.filter((c) => c.parentId === s.id);
            const ownCurrent = s.id === step.id;
            const current = ownCurrent || children.some((c) => c.id === step.id);
            const pairedChoices = children.filter((c) => c.compactChoice).length === 2;
            const state = s.state ?? stepFlowState(rows, s.id);
            const showState = left.includes(s.id);
            const sCounter = stepCounter(cardIds, s.id);
            const inChild = (target: EventTarget | null) =>
              target instanceof Element && target.closest("[data-flow-child]") !== null;
            return (
              <div
                key={s.id}
                data-flow-step={s.id}
                data-flow-state={showState ? state : undefined}
                data-flow-current={current ? "true" : undefined}
                className={fixedFlowActions ? "scroll-mt-3" : undefined}
                onPointerDownCapture={(e) => {
                  if (!ownCurrent && !inChild(e.target)) openFlowAt(s.id, step.id);
                }}
                onFocusCapture={(e) => {
                  if (!ownCurrent && !inChild(e.target)) openFlowAt(s.id, step.id);
                }}
              >
                <Card
                  data-step-card={navy || undefined}
                  className={navy ? "space-y-3" : `relative space-y-4 !p-4 ${registrationSurfaceClass} ${
                    current ? "ring-2 ring-blue-200" : ""
                  }`}
                >
                  {sCounter ? (
                    <span data-step-badge className="absolute right-4 top-3 text-[13px] font-bold text-gray-400">
                      {sCounter.current}/{sCounter.total}
                    </span>
                  ) : null}
                  <div className="pr-12">
                    <h2 className="text-[20px] font-extrabold text-gray-900">{s.title}</h2>
                    {showState && (!fixedFlowActions || state !== "done") ? (
                      <p
                        className={`mt-0.5 text-[12px] font-bold ${
                          state === "done"
                            ? "text-emerald-600"
                            : state === "check"
                              ? "text-orange-600"
                              : "text-red-500"
                        }`}
                        data-testid={`flow-state-${s.id}`}
                      >
                        {state === "done"
                          ? "✓ 완료"
                          : state === "required"
                            ? "입력 필요"
                            : state === "reselect"
                              ? "다시 선택 필요"
                              : "확인 필요"}
                      </p>
                    ) : null}
                  </div>
                  <div>{s.render()}</div>
                  {children.length > 0 ? (
                  <div className={`${pairedChoices ? "grid grid-cols-2 items-start gap-2" : "space-y-4"} ${navy ? "border-t border-[#E6EBF2] pt-3" : ""}`}>
                  {children.map((c) => {
                    const childCurrent = c.id === step.id;
                    const childState = c.state ?? stepFlowState(rows, c.id);
                    const childMissing = !c.compactChoice && left.includes(c.id) && childState === "required";
                    return (
                      <div
                        key={c.id}
                        data-flow-step={c.id}
                        data-flow-child={s.id}
                        data-flow-current={childCurrent ? "true" : undefined}
                        className={[
                          "min-w-0 scroll-mt-3",
                          pairedChoices && (c.compactChoice ? "has-[[data-expanded-choices]]:col-span-full" : "col-span-full"),
                        ].filter(Boolean).join(" ")}
                        onPointerDownCapture={() => {
                          if (!childCurrent) openFlowAt(c.id, step.id);
                        }}
                        onFocusCapture={() => {
                          if (!childCurrent) openFlowAt(c.id, step.id);
                        }}
                      >
                        {childMissing ? (
                          <p
                            className="mb-1 text-[12px] font-bold text-red-500"
                            data-testid={`flow-state-${c.id}`}
                          >
                            입력 필요
                          </p>
                        ) : null}
                        {c.render()}
                      </div>
                    );
                  })}
                  </div>
                  ) : null}
                </Card>
                {current && !fixedFlowActions ? (
                  <div className="mt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="secondary" size="lg" onClick={goPrev} disabled={idx === 0}>
                        이전
                      </Button>
                      <Button size="lg" onClick={() => flowNext("next")}>
                        {nextLabel}
                      </Button>
                    </div>
                    {skipButton}
                    <div className="mt-2">{cancelButton}</div>
                  </div>
                ) : null}
              </div>
            );
          })}
          {fixedFlowActions ? (
            <StickyActionBar followKeyboard aiFloor={navy}>
              <div data-testid="registration-flow-actions">
                {skipButton}
                <div className="grid grid-cols-[1fr_1.75fr_1fr] gap-2">
                  <Button variant="secondary" className="!px-1" onClick={goPrev} disabled={idx === 0}>
                    이전
                  </Button>
                  <Button className="!px-1 whitespace-nowrap" onClick={() => flowNext("next")}>
                    {nextLabel}
                  </Button>
                  <Button
                    variant="secondary"
                    className="!px-1"
                    onClick={requestCancel}
                    disabled={saving}
                    data-testid="registration-cancel"
                  >
                    취소
                  </Button>
                </div>
              </div>
            </StickyActionBar>
          ) : null}
          {cancelModal}
          <RequiredFieldWarnModal
            open={warn !== null}
            message={warn ?? ""}
            onClose={() => setWarn(null)}
          />
        </div>
      );
    }
    const editActions = (
      <div className={navy ? "grid grid-cols-[1fr_2fr] gap-2" : "grid grid-cols-2 gap-2"}>
        <Button variant="secondary" size="lg" onClick={goPrev}>
          취소
        </Button>
        <Button size="lg" onClick={finishReviewEdit}>
          수정 완료
        </Button>
      </div>
    );
    return (
      <div className={navy ? "pb-10" : undefined}>
        <Card
          data-step-card={navy || undefined}
          data-q-scope={navy || undefined}
          className={navy ? "space-y-3" : `relative mt-1 space-y-4 !p-4 ${registrationSurfaceClass}`}
        >
          {counter ? (
            <span data-step-badge className="absolute right-4 top-3 text-[13px] font-bold text-gray-400">
              {navy ? "수정 " : ""}{counter.current}/{counter.total}
            </span>
          ) : null}
          <h2 className="pr-12 text-[20px] font-extrabold text-gray-900">
            {step.title}
          </h2>
          <div key={step.id}>{step.render(true)}</div>
        </Card>
        {navy ? (
          <StickyActionBar followKeyboard aiFloor>{editActions}</StickyActionBar>
        ) : (
          <div className="mt-3">{editActions}</div>
        )}
        <RegistrationCancelModal
          open={cancelOpen}
          onKeep={() => setCancelOpen(false)}
          onConfirm={returnToMethod}
          returnToMethod
        />
        <RequiredFieldWarnModal
          open={warn !== null}
          message={warn ?? ""}
          onClose={() => setWarn(null)}
        />
      </div>
    );
  }

  // 12-c: 한 페이지 행 목록 — 항목명 | 값·상태 | 꺾쇠. 필수 누락·재선택만 조치 건수에 합산한다.
  const actionCount = rows.filter(
    (row) => row.status === "required" || row.status === "reselect" || row.status === "check"
  ).length;
  return (
    <div className={navy ? "pb-10" : undefined}>
      <div className={navy ? "mb-2.5 flex min-h-7 items-center justify-between gap-2" : "mb-2 mt-1 flex items-baseline justify-between gap-2"}>
        <h2
          ref={reviewHeadingRef}
          tabIndex={-1}
          className={navy ? "flex items-center gap-2 text-[20px] font-extrabold tracking-[-0.04em] text-[#142D49] outline-none" : "text-[20px] font-extrabold text-gray-900 outline-none"}
        >
          {navy ? <RegIcon name="list" className="h-5 w-5 text-[#284C91]" /> : null}
          입력 내용 확인
        </h2>
        {actionCount > 0 ? (
          <span
            className={navy ? "shrink-0 rounded-md bg-[#FFECEC] px-2 text-[13px] font-bold leading-6 text-[#B72E36]" : "shrink-0 text-[13px] font-bold text-red-500"}
            role="status"
            data-testid="review-action-count"
          >
            확인 필요 {actionCount}건
          </span>
        ) : null}
      </div>
      {navy ? (
        <RegReviewTable
          rows={rows}
          statusText={STATUS_TEXT}
          onEdit={(row) => setPhase({ kind: "step", id: row.stepId, fromReview: true, rowKey: row.key })}
        />
      ) : (
      <Card className="divide-y divide-gray-100 overflow-hidden !p-0">
        {rows.map((row) => {
          const statusText =
            row.status === "filled" ? "" : STATUS_TEXT[row.status];
          const valueText =
            row.status === "filled" || row.status === "reselect" || row.status === "check"
              ? row.value
              : row.status === "required" ? (row.partial ?? "") : "";
          return (
            <button
              key={row.key}
              type="button"
              data-review-row={row.key}
              data-review-status={row.status}
              aria-label={[row.label, valueText, statusText, "수정"]
                .filter(Boolean)
                .join(", ")}
              onClick={() =>
                setPhase({ kind: "step", id: row.stepId, fromReview: true, rowKey: row.key })
              }
              className={[
                "flex min-h-[44px] w-full items-center gap-2 px-4 py-2 text-left",
                "transition-colors duration-100 active:bg-gray-100",
                "focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500",
              ].join(" ")}
            >
              <span className="w-[84px] shrink-0 text-[13px] font-semibold leading-tight text-gray-500">
                {row.label}
              </span>
              <span
                className={[
                  "min-w-0 flex-1 whitespace-pre-wrap break-words text-right text-[14px] font-semibold leading-snug",
                  row.status === "required" || row.status === "reselect"
                    ? "text-red-500"
                    : row.status === "check"
                      ? "text-orange-600"
                      : row.status === "optional"
                      ? "text-gray-400"
                      : "text-gray-900",
                ].join(" ")}
              >
                {row.status === "filled" || row.status === "reselect" || row.status === "check" ? (
                  <>
                    <span className={row.status === "reselect" || row.status === "check" ? "text-gray-900" : undefined}>
                      {row.value}
                    </span>
                    {row.status === "reselect" || row.status === "check" ? (
                      <span className="block text-[11px] leading-tight">{STATUS_TEXT[row.status]}</span>
                    ) : null}
                  </>
                ) : (
                  valueText || STATUS_TEXT[row.status]
                )}
              </span>
              <svg
                viewBox="0 0 16 16"
                className="h-4 w-4 shrink-0 text-gray-300"
                fill="none"
                aria-hidden
              >
                <path
                  d="M6 3.5 10.5 8 6 12.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          );
        })}
      </Card>
      )}
      {navy ? (
        <StickyActionBar aiFloor>
          <div className="grid grid-cols-[2.9fr_1fr] gap-2">
            <Button
              className="!bg-[#23477F]"
              onClick={() => {
                if (!saving) onRegister();
              }}
              disabled={saving}
            >
              <RegIcon name={registerIcon} className="h-5 w-5" />
              {registerLabel}
            </Button>
            <Button
              variant="outline"
              className="!px-1 !text-[#364962]"
              onClick={requestCancel}
              disabled={saving}
              data-testid="registration-cancel"
            >
              취소
            </Button>
          </div>
        </StickyActionBar>
      ) : (
      <div className="mt-3">
        <Button
          fullWidth
          size="lg"
          onClick={() => {
            if (!saving) onRegister();
          }}
          disabled={saving}
        >
          {registerLabel}
        </Button>
        <div className="mt-2">{cancelButton}</div>
      </div>
      )}
      {cancelModal}
    </div>
  );
}

/** 등록 취소 확인. 호출 목적에 따라 입력 방법 선택 또는 목록으로 나간다. */
export function RegistrationCancelModal({
  open,
  onKeep,
  onConfirm,
  returnToMethod = false,
}: {
  open: boolean;
  onKeep: () => void;
  onConfirm: () => void;
  returnToMethod?: boolean;
}) {
  const navy = useRegLook();
  const lead = "입력한 내용이 저장되지 않습니다.";
  const question = returnToMethod ? "입력 방법 선택으로 돌아갈까요?" : "등록을 취소할까요?";
  return (
    <Modal
      open={open}
      onClose={onKeep}
      position="center"
      dense
      noticeIcon={<NoticeIcon tone="warn" />}
      title={navy ? <><small>{lead} </small>{question}</> : `${lead} ${question}`}
    >
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" data-tone="solid" onClick={onKeep}>
          계속 입력
        </Button>
        <Button data-tone="line" onClick={onConfirm}>등록 취소</Button>
      </div>
    </Modal>
  );
}
