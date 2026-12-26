"use client";

import { useEffect, useRef, useState, type ReactNode, type PointerEvent, type Ref } from "react";
import { shouldDismissScheduleSheet } from "@/lib/scheduleNavigation";
import { registerScheduleBackDismiss,openModals } from "@/lib/registrationHistory";
import { useRegLook } from "@/lib/regLookContext";

interface ModalProps {
  open: boolean;
  title?: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  /** bottom: 하단 시트(기본) / center: 화면 중앙 */
  position?: "bottom" | "center";
  /** 여백·타이틀을 조금 더 촘촘하게 */
  dense?: boolean;
  /** 패널 추가 클래스 (너비·패딩 등) */
  className?: string;
  /** 우측 상단 X 닫기 버튼 */
  showClose?: boolean;
  /** 타이틀 행 우측 액션 (작은 버튼 등) */
  headerRight?: React.ReactNode;
  /** 모달 본문만 직접 스크롤하는 화면에서 사용한다. */
  bodyRef?: Ref<HTMLDivElement>;
  /** 본문과 겹치지 않게 하단에 고정 */
  footer?: ReactNode;
  /** 오버레이 z-index (기본 z-50) */
  overlayClassName?: string;
  /** 패널 전체를 덮는 중앙 오버레이 (분석 중 등) */
  cover?: ReactNode;
  /** 설명 글자 크기 등 */
  descriptionClassName?: string;
  /** 일정 화면에서만 사용. 하단 손잡이/제목을 아래로 드래그해 닫는다. */
  dismissOnDrag?: boolean;
  /** 일정 등록 단계의 기기 뒤로가기가 이 모달을 먼저 닫도록 한다. */
  scheduleBackDismiss?: boolean;
  /**
   * 하단 탭 바 위까지만 시트를 둔다(신규 대화 등록). 키보드가 열리면 키보드 위로 옮긴다.
   * 여백 값은 자손이 `var(--modal-pad)`로 읽는다.
   */
  aboveTabBar?: boolean;
  /** 화면 가운데 창도 키보드 위로 옮긴다(고객 등록 메시지 입력). */
  followKeyboard?: boolean;
  /** 고객 등록·수정에서만 — 흐린 남색 막 가운데에 이 그림과 문구를 바로 띄운다. */
  noticeIcon?: ReactNode;
}

/** 키보드가 가린 높이(px). visualViewport가 확대되어 있으면 0 */
function useKeyboardInset(enabled: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    const sync = () =>
      setInset(
        viewport.scale === 1
          ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
          : 0
      );
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [enabled]);
  return enabled ? inset : 0;
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  position = "bottom",
  dense = false,
  className = "",
  showClose = false,
  headerRight,
  bodyRef,
  footer,
  overlayClassName = "z-50",
  cover,
  descriptionClassName,
  dismissOnDrag=false,
  scheduleBackDismiss=false,
  aboveTabBar=false,
  followKeyboard=false,
  noticeIcon,
}: ModalProps) {
  const navy = useRegLook();
  const notice = navy && noticeIcon !== undefined;
  const followSheet = scheduleBackDismiss && dismissOnDrag && position === "bottom";
  const keyboardInset = useKeyboardInset((aboveTabBar || followSheet || followKeyboard) && open);
  const modalPad = aboveTabBar || ((followSheet || followKeyboard) && keyboardInset > 0)
    ? keyboardInset > 0
      ? `${keyboardInset}px`
      : "calc(60px + env(safe-area-inset-bottom))"
    : undefined;
  const start=useRef<{pointer:number;x:number;y:number}|null>(null);
  const [dragY,setDragY]=useState(0);
  const [dragging,setDragging]=useState(false);
  const closeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const dragEnabled=dismissOnDrag&&position==="bottom"&&!cover;
  useEffect(()=>{
    if(!open||!scheduleBackDismiss)return;
    return registerScheduleBackDismiss(onClose);
  },[open,scheduleBackDismiss,onClose]);
  useEffect(()=>{
    if(!open){start.current=null;setDragY(0);setDragging(false);}
    return()=>{if(closeTimer.current){clearTimeout(closeTimer.current);closeTimer.current=null;}};
  },[open]);
  const onDragStart=(e:PointerEvent<HTMLElement>)=>{
    if(!dragEnabled||e.button!==0||!e.isPrimary||start.current||closeTimer.current)return;
    if(e.target instanceof Element&&e.target.closest("button,input,select,textarea,a"))return;
    start.current={pointer:e.pointerId,x:e.clientX,y:e.clientY};setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragMove=(e:PointerEvent<HTMLElement>)=>{
    const origin=start.current;if(!origin||origin.pointer!==e.pointerId)return;
    setDragY(Math.max(0,e.clientY-origin.y));
  };
  const onDragEnd=(e:PointerEvent<HTMLElement>)=>{
    const origin=start.current;if(!origin||origin.pointer!==e.pointerId)return;
    start.current=null;setDragging(false);
    if(shouldDismissScheduleSheet(e.clientY-origin.y,e.clientX-origin.x)){
      setDragY(window.innerHeight);
      closeTimer.current=setTimeout(()=>{closeTimer.current=null;setDragY(0);onClose();},150);
    }else setDragY(0);
  };
  const onDragCancel=()=>{if(start.current){start.current=null;setDragging(false);setDragY(0);}};
  const dragHandlers=dragEnabled?{onPointerDown:onDragStart,onPointerMove:onDragMove,onPointerUp:onDragEnd,onPointerCancel:onDragCancel,onLostPointerCapture:onDragCancel,style:{touchAction:"none"}}:{};
  // 열려 있는 모달 수 — 등록 화면의 뒤로가기가 모달 위에서 입력 상태를 지우지 않게 한다
  useEffect(() => {
    if (!open) return;
    openModals.count += 1;
    return () => {
      openModals.count -= 1;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  const centered = position === "center";

  return (
    <div
      data-modal={navy ? (notice ? "notice" : "sheet") : undefined}
      className={[
        "fixed inset-0 flex justify-center px-4",
        overlayClassName,
        centered ? "items-center" : "items-end",
      ].join(" ")}
      style={
        modalPad
          ? ({ paddingBottom: "var(--modal-pad)", "--modal-pad": modalPad } as React.CSSProperties)
          : undefined
      }
    >
      <button
        type="button"
        aria-label="닫기"
        className="absolute inset-0 bg-black/45"
        onClick={onClose}
      />
      <div
        data-modal-panel
        className={[
          "relative flex w-full max-w-[430px] flex-col overflow-x-hidden bg-white shadow-xl animate-in",
          dense ? "px-4 pt-4" : "px-5 pt-5",
          footer ? (dense ? "pb-3" : "pb-4") : dense ? "pb-4" : "pb-5",
          centered ? "rounded-3xl" : "rounded-t-3xl",
          footer || centered || dragEnabled ? "max-h-[min(90vh,720px)]" : "",
          className,
        ].join(" ")}
        style={
          centered
            ? undefined
            : {
                ...(followSheet && keyboardInset > 0 ? {maxHeight: "min(90vh, 720px, 100%)"} : {}),
                ...(dragEnabled?{transform:`translateY(${dragY}px)`,transition:dragging?"none":"transform 150ms ease-out"}:{}),
                paddingBottom: footer
                  ? aboveTabBar
                    ? "0.75rem"
                    : "calc(0.75rem + env(safe-area-inset-bottom))"
                  : "calc(1.25rem + env(safe-area-inset-bottom))",
              }
        }
      >
        {showClose ? (
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-[18px] font-bold leading-none text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-800"
          >
            ×
          </button>
        ) : null}
        {!centered && (
          dragEnabled?<div data-sheet-drag-handle role="button" tabIndex={0} aria-label="아래로 내려 닫기" className="mx-auto -mt-2 mb-1 flex h-6 w-full shrink-0 cursor-grab items-center justify-center active:cursor-grabbing" {...dragHandlers} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onClose();}}}><span className="h-1 w-10 rounded-full bg-gray-300"/></div>:<div className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-gray-200" />
        )}
        {notice ? noticeIcon : null}
        {title || headerRight ? (
          <div
            {...dragHandlers}
            className={[
              "flex shrink-0 items-start gap-2",
              showClose ? "pr-10" : "",
            ].join(" ")}
          >
            {title ? (
              <h2
                className={[
                  "min-w-0 flex-1 font-bold text-gray-900",
                  dense ? "text-lg leading-snug" : "text-xl",
                ].join(" ")}
              >
                {title}
              </h2>
            ) : (
              <div className="flex-1" />
            )}
            {headerRight ? (
              <div className="shrink-0 pt-0.5">{headerRight}</div>
            ) : null}
          </div>
        ) : null}
        {description && (
          <p
            data-modal-desc
            className={[
              "mt-1 shrink-0 text-gray-500",
              descriptionClassName || "text-sm",
            ].join(" ")}
          >
            {description}
          </p>
        )}
        <div
          ref={bodyRef}
          data-modal-body
          className={[
            // 일정 시트의 스크롤 트랙은 바깥 여백으로 옮긴다. 겹치는 막대도 입력칸을 가리지 않는다.
            scheduleBackDismiss && dragEnabled ? "-mr-2 pr-2 min-w-0" : "",
            title || description ? (dense ? "mt-3" : "mt-5") : "",
            footer || dragEnabled
              ? "app-scroll flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
              : "",
          ].join(" ")}
        >
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-gray-100 pt-3">
            {footer}
          </div>
        ) : null}
        {cover ? (
          <div className="absolute inset-0 z-20 overflow-hidden rounded-[inherit]">
            {cover}
          </div>
        ) : null}
      </div>
    </div>
  );
}
