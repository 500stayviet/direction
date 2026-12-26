"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AlertDot, RegIcon } from "@/components/RegIcons";
import { PageHeader } from "@/components/ui/PageHeader";
import { PROPERTY_OPTIONS } from "@/lib/constants";
import { moneyStepExample, type IntakeStepKey } from "@/lib/intakeSteps";
import type { IntakeKind } from "@/lib/intakeParse";
import type { DealType } from "@/lib/types";

/**
 * 고객·매물 등록 → 대화로 입력 화면(보여 주기만 한다. 음성 인식·진행 규칙은 IntakeTalkModal이 맡는다).
 * 지금 질문 하나만 가운데에 두고, 이미 답한 내용은 제목줄 아래 한 줄로 작게 모은다.
 */

export type IntakeTalkChip = {
  key: IntakeStepKey;
  label: string;
  /** 입력 필요: 필수인데 비어 있음 · 건너뜀: 비워 둔 선택 항목 */
  state?: { cardId: string; text: "입력 필요" | "건너뜀" };
};

type PhoneKey = "tenantPhone" | "landlordPhone";

/** 매물 연락처 질문: 누구 번호인지 고른 뒤 그 번호를 받는다 */
export type IntakeTalkContact = {
  /** 임대인(매매는 매도인) */
  ownerRole: string;
  /** 아직 누구 번호인지 고르지 않았으면 역할 버튼만 보인다 */
  needsRole: boolean;
  onPickRole: (key: PhoneKey) => void;
  /** 첫 번호를 받는 동안 바로 바꿀 수 있는 다른 역할 */
  switchTo?: PhoneKey;
  /** 이미 받은 다른 역할의 번호 */
  saved?: { key: PhoneKey; phone: string };
  /** 번호를 모를 때 넘어가는 방법 안내 */
  showSkipHint: boolean;
};

type IntakeTalkViewProps = {
  kind: IntakeKind;
  hidden: boolean;
  cardId: string;
  questionKey: IntakeStepKey;
  progress: string;
  title: string;
  itemName: string;
  /** 인식 중이거나 저장된 답. 비어 있으면 예시를 보여 준다 */
  value: string;
  example: string;
  roomType?: string;
  dealType?: DealType | "";
  chips: IntakeTalkChip[];
  onSelectChip: (key: IntakeStepKey) => void;
  /** 옵션 고르기 질문일 때만 넘긴다 */
  pickedOptions?: readonly string[];
  onToggleOption: (option: string) => void;
  /** 매물 연락처 질문일 때만 넘긴다 */
  contact?: IntakeTalkContact;
  error: string;
  notice: string;
  listening: boolean;
  live: string;
  listeningText?: string;
  speechSupported: boolean;
  primaryLabel: string;
  reviewReady: boolean;
  /** 추가내용을 아직 말하지 않은 마지막 질문 */
  memoEmpty: boolean;
  prevDisabled: boolean;
  nextDisabled: boolean;
  nextLabel: string;
  onPrimary: () => void;
  onPrev: () => void;
  onNext: () => void;
  onApply: () => void;
  onManual: () => void;
  onClose: () => void;
};

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#4A7BF4] focus-visible:ring-offset-1";
const EXAMPLE = "font-semibold tracking-[-0.05em] text-[#707070]";

/** 예시를 두 칸으로 나누는 가는 세로선 */
function Halves({ left, right, className }: { left: string; right: string; className: string }) {
  return (
    <div className={`flex items-center justify-center whitespace-nowrap ${EXAMPLE} ${className}`}>
      <span className="mr-[5%]">예)</span>
      <span>{left}</span>
      <span className="mx-[4%] h-[22px] w-px shrink-0 bg-[#C3D2E0]" aria-hidden />
      <span>{right}</span>
    </div>
  );
}

function QuestionExample({ kind, questionKey, example, roomType, dealType }: {
  kind: IntakeKind;
  questionKey: IntakeStepKey;
  example: string;
  roomType?: string;
  dealType?: DealType | "";
}) {
  const property = kind === "property";
  const [yes, no] = property ? ["가능", "불가"] : ["필요", "무관"];
  switch (questionKey) {
    case "dealType":
      return <p className={`${EXAMPLE} text-[30px] max-[345px]:text-[26px]`}>예) 매매, 전세, 월세</p>;
    case "roomType": {
      // 토지·건물은 매매만 있다
      const last = dealType === "전세" || dealType === "월세" ? "사무실" : "사무실 · 토지 · 건물";
      return (
        <div className={`flex justify-center gap-2.5 text-[22px] leading-8 ${EXAMPLE}`}>
          <span>예)</span>
          <span className="text-left">
            아파트 · 2룸 · 3룸<br />원룸 · 오피스텔 · 상가<br />{last}
          </span>
        </div>
      );
    }
    case "roomBath":
      return (
        <div className={`flex justify-center gap-2.5 text-[22px] leading-[30px] ${EXAMPLE}`}>
          <span>예)</span>
          <span className="text-left">방 3개 화장실 1개<br />또는 방3 화1</span>
        </div>
      );
    case "dates":
      return (
        <div className={`flex items-center justify-center whitespace-nowrap ${EXAMPLE}`}>
          <span className="mr-[7%] text-[22px]">예)</span>
          <span className="text-center">
            <span className="block text-[17px] leading-6">단일</span>
            <span className="block pt-2 text-[22px] leading-9 max-[345px]:text-[20px]">1월 5일</span>
          </span>
          <span className="mx-[5.5%] h-16 w-px shrink-0 bg-[#C3D2E0]" aria-hidden />
          <span className="text-center">
            <span className="block text-[17px] leading-6">기간</span>
            <span className="block text-[19px] leading-6 max-[345px]:text-[17px]">1월 5일부터<br />1월 10일까지</span>
          </span>
        </div>
      );
    case "loan":
      return <Halves left={`대출 ${yes}`} right={`대출 ${no}`} className="text-[21px]" />;
    case "insurance":
      return <Halves left={`보증보험 ${yes}`} right={`보증보험 ${no}`} className="text-[clamp(16px,4.9vw,19px)]" />;
    case "parking":
      return <Halves left={`주차 ${yes}`} right={`주차 ${no}`} className="text-[21px]" />;
    case "elevator":
      if (property) return <Halves left="엘리베이터 유" right="엘리베이터 무" className="text-[clamp(16px,4.9vw,19px)]" />;
      return <Halves left="엘리베이터 필요" right="엘리베이터 무관" className="text-[clamp(14px,4.3vw,17px)]" />;
    case "options":
      if (property) return <Halves left="에어컨, 세탁기" right="옵션 없음" className="text-[clamp(16px,5.1vw,20px)]" />;
      return <Halves left="옵션 필요" right="옵션 무관" className="text-[21px]" />;
    case "maintenance":
      return <Halves left="15만원" right="관리비 없음" className="text-[21px]" />;
    case "name":
      return (
        <div className={`flex items-center justify-center whitespace-nowrap text-[21px] max-[345px]:text-[18px] ${EXAMPLE}`}>
          <span className="mr-3.5">예)</span>
          <RegIcon name="person" className="mr-1.5 h-5 w-5 text-[#7387A0]" />
          <span>홍길동</span>
          <span className="mx-3.5 h-[50px] w-px shrink-0 bg-[#C3D2E0]" aria-hidden />
          <RegIcon name="tag" className="mr-1.5 h-5 w-5 text-[#7387A0]" />
          <span className="text-left leading-[29px]">포레온 30평대<br />전세 고객</span>
        </div>
      );
    case "notes": {
      const home = !["토지", "건물", "상가", "사무실"].includes(roomType ?? "");
      return (
        <p className={`text-[21px] leading-[30px] text-balance break-keep max-[345px]:text-[19px] ${EXAMPLE}`}>
          예) {!home ? example : property ? <>현관·호실 비밀번호,<br />남향 저층</> : "고층에 남향이면 좋겠어요"}
        </p>
      );
    }
    case "money":
      return <p className={`text-[21px] leading-[30px] ${EXAMPLE}`}>예) {property ? example : moneyStepExample(dealType || undefined)}</p>;
    default:
      return <p className={`text-[21px] leading-[30px] ${EXAMPLE}`}>예) {example}</p>;
  }
}

/** 예시와 답이 바뀌어도 아래 선과 파형이 움직이지 않도록 질문마다 자리를 잡아 둔다 */
function valueMinHeight(key: IntakeStepKey): string {
  if (key === "roomType") return "min-h-[100px]";
  if (key === "dates" || key === "name" || key === "notes") return "min-h-[72px]";
  if (key === "roomBath") return "min-h-[64px]";
  return "min-h-[44px]";
}

function valueSize(value: string): string {
  if (value.length > 22) return "text-[21px] leading-[30px]";
  if (value.length > 13) return "text-[25px] leading-8 max-[345px]:text-[22px]";
  return "text-[30px] leading-9 max-[345px]:text-[27px]";
}

const WAVE_W = 240;
const WAVE_H = 30;

function wavePath(phase: number, power: number): string {
  let d = "";
  for (let x = 0; x <= WAVE_W; x += 3) {
    const at = (x - WAVE_W / 2) / 38;
    const y = WAVE_H / 2 - 13 * power * Math.exp(-at * at) * Math.cos(at * 6.2 + phase);
    d += `${x === 0 ? "M" : "L"}${x + 1} ${y.toFixed(1)}`;
  }
  return d;
}

/** 듣는 중 파형. 말이 들어오는 동안 크게 움직인다(움직임 줄이기 설정이면 멈춘 그림). */
function TalkWave({ talking }: { talking: boolean }) {
  const pathRef = useRef<SVGPathElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let phase = 0;
    let power = 0.6;
    const paint = () => {
      phase += talking ? 0.16 : 0.05;
      power += ((talking ? 1 : 0.5) - power) * 0.08;
      pathRef.current?.setAttribute("d", wavePath(phase, power));
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [talking]);
  return (
    <svg
      viewBox={`0 0 ${WAVE_W + 2} ${WAVE_H}`}
      className="mx-auto block h-[30px] w-[242px]"
      fill="none"
      stroke="#F04E2A"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path ref={pathRef} d={wavePath(0, 1)} />
    </svg>
  );
}

function ChipRow({ chips, onSelect }: { chips: IntakeTalkChip[]; onSelect: (key: IntakeStepKey) => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const count = chips.length;
  // 방금 답한 내용이 보이도록 끝으로 옮긴다
  useEffect(() => {
    const row = rowRef.current;
    if (row) row.scrollLeft = row.scrollWidth;
  }, [count]);
  return (
    <div
      className="mt-[clamp(8px,calc((100dvh-700px)*0.55),78px)] h-[60px] shrink-0"
      data-testid="intake-talk-answers"
    >
      {count > 0 ? (
        <>
          <p className="px-2 text-[13px] font-semibold leading-[18px] tracking-[-0.03em] text-[#52647C]">
            답한 내용 · 누르면 다시 말할 수 있어요
          </p>
          <div
            ref={rowRef}
            className="-mx-3 flex gap-1.5 overflow-x-auto px-5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => onSelect(chip.key)}
                data-testid={`intake-talk-row-${chip.key}`}
                className={[
                  "inline-flex h-[32px] max-w-[260px] shrink-0 items-center gap-1 rounded-full border px-[11px] text-[14px] font-bold tracking-[-0.03em]",
                  FOCUS,
                  chip.state?.text === "입력 필요"
                    ? "border-[#F0A9A6] bg-[#FFF3F2] text-[#A62B31]"
                    : chip.state
                      ? "border-[#D5DDE7] bg-[#F5F7FA] text-[#5B6B80]"
                      : "border-[#BCD0EC] bg-[#F4F8FF] text-[#284C91]",
                ].join(" ")}
              >
                <span className="truncate">{chip.label}</span>
                {chip.state ? (
                  <span className="shrink-0" data-testid={`intake-talk-card-state-${chip.state.cardId}`}>
                    {chip.state.text}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function OptionButtons({ selected, onToggle }: {
  selected: readonly string[];
  onToggle: (option: string) => void;
}) {
  const button = (option: string) => {
    const on = selected.includes(option);
    return (
      <button
        key={option}
        type="button"
        aria-pressed={on}
        onClick={() => onToggle(option)}
        className={[
          "inline-flex h-11 w-full items-center justify-center gap-1 rounded-[14px] border text-[18px] font-bold tracking-[-0.05em] max-[345px]:text-[16px]",
          on ? "border-[#284C91] bg-[#284C91] text-white" : "border-[#DCE3EC] bg-[#F5F7FB] text-[#68758A]",
          FOCUS,
        ].join(" ")}
      >
        {on ? <RegIcon name="check" className="-ml-1 h-4 w-4" strokeWidth={2.8} /> : null}
        {option}
      </button>
    );
  };
  return (
    <div
      className="mx-auto flex max-w-[322px] flex-col items-center gap-[9px]"
      role="group"
      aria-label="옵션 선택"
      data-testid="intake-talk-options"
    >
      <div className="grid w-full grid-cols-3 gap-2">{PROPERTY_OPTIONS.slice(0, 3).map(button)}</div>
      <div className="grid w-[84%] grid-cols-2 gap-2">{PROPERTY_OPTIONS.slice(3).map(button)}</div>
    </div>
  );
}

function PinkNotice({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <p
      role="alert"
      data-testid={testId}
      className="mt-2 flex min-h-[42px] items-center justify-center gap-2.5 rounded-[10px] bg-[#FFF0EF] px-3 py-1.5 text-center text-[14px] font-bold leading-[19px] tracking-[-0.04em] text-[#A62B31]"
    >
      <AlertDot />
      <span className="min-w-0 whitespace-pre-line break-keep">{children}</span>
    </p>
  );
}

const WIDE_BUTTON = `mx-auto flex h-11 w-full max-w-[265px] items-center justify-center rounded-[13px] bg-[#23477F] text-[16px] font-bold tracking-[-0.04em] text-white active:bg-[#1B3967] ${FOCUS}`;
const SIDE_BUTTON = `inline-flex h-12 min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-full text-[17px] font-bold tracking-[-0.05em] text-[#142D49] active:bg-black/5 disabled:text-[#9AA9BA] disabled:active:bg-transparent max-[345px]:gap-1 max-[345px]:text-[15px] ${FOCUS}`;

const ROLE_BUTTON = `rounded-full bg-[#E8EFFA] font-bold tracking-[-0.05em] text-[#1D3A6B] active:bg-[#D8E4F6] ${FOCUS}`;

function ContactRoleQuestion({ contact }: { contact: IntakeTalkContact }) {
  return (
    <div
      className="mt-4 border-y border-[#D3DFEA] pb-[26px] pt-[22px]"
      data-testid="intake-talk-contact-role"
      aria-current="step"
    >
      <p className="text-[17px] font-semibold leading-6 tracking-[-0.05em] text-[#52647C] max-[345px]:text-[15px]">
        누구의 번호인지 말하거나 선택해 주세요.
      </p>
      <div className="-mx-1 mt-5 grid grid-cols-2 gap-3">
        {(["tenantPhone", "landlordPhone"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => contact.onPickRole(key)}
            data-testid={`intake-talk-role-${key}`}
            className={`h-14 text-[21px] ${ROLE_BUTTON}`}
          >
            {key === "tenantPhone" ? "임차인" : contact.ownerRole}
          </button>
        ))}
      </div>
    </div>
  );
}

export function IntakeTalkView(p: IntakeTalkViewProps) {
  const title = p.pickedOptions
    ? "어떤 옵션이 필요하세요?"
    : p.questionKey === "maintenance" ? "관리비는 얼마인가요?" : p.title;
  const itemName = p.pickedOptions ? "옵션 선택" : p.itemName;
  const showManual = !p.speechSupported || Boolean(p.error);
  const showMemoEmpty = p.memoEmpty && !showManual;
  return (
    <section
      hidden={p.hidden}
      className="-mx-4 -mb-[15px] -mt-[max(0.5rem,env(safe-area-inset-top))] flex h-[calc(100dvh-65px-env(safe-area-inset-bottom))] flex-col bg-white px-3"
      data-testid="intake-talk-page"
    >
      <div className="shrink-0">
        <PageHeader
          variant="navy"
          title={p.kind === "property" ? "매물 - 대화로 입력" : "고객 - 대화로 입력"}
          subtitle="말하면 다음 질문이 열려요."
          onBack={p.onClose}
        />
      </div>
      <div className="-mx-3 -mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-3">
        <ChipRow chips={p.chips} onSelect={p.onSelectChip} />
        <div
          className="mx-auto mt-[clamp(8px,calc((100dvh-700px)*0.25),34px)] w-full max-w-[340px] shrink-0 px-3 text-center"
          data-testid={`intake-talk-card-${p.cardId}`}
          data-active="true"
        >
          <p className="flex items-center justify-center gap-[13px] text-[18px] font-bold leading-6 text-[#46608A]">
            <span className="h-px w-6 bg-[#C3D2E0]" aria-hidden />
            <span data-testid="intake-talk-progress">{p.progress}</span>
            <span className="h-px w-6 bg-[#C3D2E0]" aria-hidden />
          </p>
          <h2 className="-mx-3 mt-3 whitespace-nowrap text-[28px] font-extrabold leading-9 tracking-[-0.06em] text-[#142D49] max-[345px]:text-[25px]">
            {title}
          </h2>
          {p.error ? (
            <PinkNotice testId="intake-talk-error">{p.error}</PinkNotice>
          ) : p.notice ? (
            <PinkNotice testId="intake-talk-notice">{p.notice}</PinkNotice>
          ) : null}
          {p.contact?.needsRole ? (
            <ContactRoleQuestion contact={p.contact} />
          ) : (
            <div
              className={`${p.error || p.notice ? "mt-3" : "mt-4"} border-y border-[#D3DFEA] ${p.contact ? "pb-[18px] pt-[13px]" : "pb-[26px] pt-[17px]"}`}
              data-testid={`intake-talk-row-${p.questionKey}`}
              aria-current="step"
            >
              {p.contact?.saved ? (
                <button
                  type="button"
                  onClick={() => p.contact?.saved && p.onSelectChip(p.contact.saved.key)}
                  data-testid={`intake-talk-row-${p.contact.saved.key}`}
                  className={`mb-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] bg-[#EFF4FC] px-3 text-[16px] font-bold tracking-[-0.04em] text-[#284C91] ${FOCUS}`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <RegIcon name="check" className="h-4 w-4" strokeWidth={2.6} />
                    {p.contact.saved.key === "tenantPhone" ? "임차인" : p.contact.ownerRole}
                  </span>
                  <span className="tabular-nums">{p.contact.saved.phone}</span>
                </button>
              ) : null}
              <p className="flex items-center justify-center gap-2.5 text-[24px] font-extrabold leading-8 tracking-[-0.05em] text-[#1D3A5F]">
                <span className="h-4 w-1 rounded-full bg-[#F04444]" aria-hidden />
                {itemName}
              </p>
              {p.pickedOptions ? (
                <div className="-mx-3 -mb-2 pt-3">
                  <OptionButtons selected={p.pickedOptions} onToggle={p.onToggleOption} />
                </div>
              ) : (
                <div
                  className={`-mx-2 flex flex-col justify-center ${p.contact ? "mt-1 min-h-[36px]" : `mt-3 ${valueMinHeight(p.questionKey)}`}`}
                  data-testid="intake-talk-card-value"
                >
                  {p.value ? (
                    <p
                      className={`whitespace-pre-line break-keep font-extrabold tracking-[-0.05em] text-[#284C91] [overflow-wrap:anywhere] ${valueSize(p.value)}`}
                    >
                      {p.value}
                    </p>
                  ) : (
                    <QuestionExample
                      kind={p.kind}
                      questionKey={p.questionKey}
                      example={p.example}
                      roomType={p.roomType}
                      dealType={p.dealType}
                    />
                  )}
                </div>
              )}
              {p.contact?.showSkipHint ? (
                <p className="mt-1 text-[15px] font-semibold leading-[21px] tracking-[-0.05em] text-[#52647C] max-[345px]:text-[14px]">
                  번호를 모르면 ‘없음’이라고 말하거나<br />‘다음’을 눌러 주세요.
                </p>
              ) : null}
              {p.contact?.switchTo ? (
                <button
                  type="button"
                  onClick={() => p.contact?.switchTo && p.contact.onPickRole(p.contact.switchTo)}
                  data-testid="intake-talk-role-switch"
                  className={`-mb-1 mt-2 inline-flex h-11 items-center justify-center px-7 text-[16px] ${ROLE_BUTTON}`}
                >
                  {p.contact.switchTo === "tenantPhone" ? "임차인" : p.contact.ownerRole}으로 변경
                </button>
              ) : null}
            </div>
          )}
          {p.listening ? (
            <div className="pt-4" role="status">
              <TalkWave talking={p.live.trim().length > 0} />
              <p className="mt-2.5 text-[20px] font-semibold leading-7 tracking-[-0.05em] text-[#24364F]">{p.listeningText || "듣는 중…"}</p>
            </div>
          ) : !p.reviewReady && !showManual && !showMemoEmpty ? (
            <p
              className="pt-5 text-[14px] font-semibold leading-5 tracking-[-0.04em] text-[#52647C]"
              role="status"
            >
              ‘말하기’ 버튼을 눌러 대화를 이어가세요.
            </p>
          ) : null}
        </div>
        <div className="min-h-3 flex-1" aria-hidden />
      </div>
      <div className="shrink-0 px-0.5 pb-1 pt-1" data-testid="intake-talk-controls">
        {/* AI 비서 버튼은 이 선보다 위에 머문다. 아래 버튼 수가 바뀌면 key가 달라져 자리를 다시 잰다. */}
        <div key={showManual ? "manual" : showMemoEmpty ? "memo" : "none"} data-ai-floor aria-hidden />
        {showManual ? (
          <div className="pb-6 pt-1 [@media(max-height:700px)]:pb-2">
            <button type="button" className={WIDE_BUTTON} onClick={p.onManual} data-testid="intake-talk-manual">
              직접 입력으로 이어가기
            </button>
          </div>
        ) : showMemoEmpty ? (
          <div className="pb-6 pt-1 text-center [@media(max-height:700px)]:pb-2">
            <p className="mb-2.5 text-[18px] font-bold leading-[25px] tracking-[-0.05em] text-[#1D3A5F] [@media(max-height:700px)]:mb-1.5 [@media(max-height:700px)]:text-[15px]">
              추가할 내용이 없으면 <br className="[@media(max-height:700px)]:hidden" />
              <span className="text-[#2353AE]">아래 버튼을 눌러 주세요.</span>
            </p>
            <button
              type="button"
              className={WIDE_BUTTON}
              onClick={p.onApply}
              data-testid="intake-talk-memo-empty-review"
            >
              추가내용 없음
            </button>
          </div>
        ) : null}
        <div
          className={`grid h-12 items-center rounded-full bg-[#EDF1F6] ${
            p.reviewReady
              ? "grid-cols-[70px_minmax(0,1fr)_70px]"
              : "grid-cols-[minmax(0,1fr)_126px_minmax(0,1fr)] max-[345px]:grid-cols-[minmax(0,1fr)_112px_minmax(0,1fr)]"
          }`}
        >
          <button
            type="button"
            disabled={p.prevDisabled}
            onClick={p.onPrev}
            className={SIDE_BUTTON}
            data-testid="intake-talk-prev"
          >
            <RegIcon name="chevron" className="h-4 w-4 rotate-180" strokeWidth={2.6} />
            이전
          </button>
          {p.reviewReady ? (
            <button
              type="button"
              onClick={p.onPrimary}
              data-testid="intake-talk-apply"
              className={`flex h-11 items-center justify-center gap-2 rounded-[13px] bg-[#23477F] text-[16px] font-bold tracking-[-0.04em] text-white active:bg-[#1B3967] ${FOCUS}`}
            >
              입력 내용 확인
              <svg
                viewBox="0 0 24 24"
                className="h-[18px] w-[18px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M4 12h16m-6-6 6 6-6 6" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={p.onPrimary}
              disabled={!p.speechSupported}
              data-testid="intake-talk-primary"
              className={`flex h-[44px] items-center justify-center whitespace-nowrap rounded-full border border-[#D5DFEA] bg-white font-bold tracking-[-0.05em] text-[#142D49] shadow-[0_1px_3px_rgba(20,45,73,0.12)] active:bg-[#F6F9FC] disabled:opacity-50 ${
                p.primaryLabel.length > 4 ? "gap-1 text-[15px]" : "gap-2 text-[17px]"
              } ${FOCUS}`}
            >
              {p.listening ? (
                <span className="h-[13px] w-[13px] rounded-[3px] bg-[#F04E2A]" aria-hidden />
              ) : (
                <RegIcon name="mic" className="h-[19px] w-[19px] text-[#E5432F]" strokeWidth={2.2} />
              )}
              {p.primaryLabel}
            </button>
          )}
          <button
            type="button"
            disabled={p.nextDisabled}
            onClick={p.onNext}
            className={SIDE_BUTTON}
            data-testid="intake-talk-next"
          >
            {p.nextLabel}
            <RegIcon name="chevron" className="h-4 w-4" strokeWidth={2.6} />
          </button>
        </div>
        <button
          type="button"
          onClick={p.onClose}
          data-testid="intake-talk-cancel"
          className={`mx-auto mt-1 block h-11 w-28 rounded-xl text-[16px] font-semibold tracking-[-0.04em] text-[#52647C] ${FOCUS}`}
        >
          취소
        </button>
      </div>
    </section>
  );
}
