"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useAiAssistantVoice } from "@/hooks/useAiAssistantVoice";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useCustomersList, useSchedulesList } from "@/hooks/useEntityList";
import { AI_CALL_SAY, AI_EXAMPLES, AI_GREETING, AI_HELP_TEXT, AI_NAV_TARGETS, AI_NAVI_SAY } from "@/lib/aiAssistantActions";
import { routeAiText, type SearchAsk } from "@/lib/aiAssistantRouter";
import {
  BRIEF_FAILED,
  BRIEF_LOADING,
  briefReadText,
  briefSummary,
  buildScheduleBrief,
  type ScheduleBrief,
} from "@/lib/aiAssistantSchedule";
import { scheduleDate } from "@/lib/scheduleAgenda";
import { AgendaListCardBody } from "@/components/AgendaCardParts";
import { CustomerListCard } from "@/components/CustomerListCard";
import { PropertyListCard } from "@/components/PropertyListCard";
import {
  SEARCH_FAILED,
  SEARCH_LOADING,
  searchCustomers,
  searchListHref,
  searchProperties,
  searchReadText,
  searchSummaryAll,
  type SearchResult,
  type SearchTarget,
} from "@/lib/aiAssistantSearch";
import { loadListedPropertiesListForEntry } from "@/lib/storage";
import { speakText, speechSupported } from "@/lib/aiAssistantSpeech";

type Choice = { targetId: string; label: string; href: string };
type Message = {
  id: number;
  who: "bot" | "me";
  text: string;
  choices?: Choice[];
  /** 예시 문장 줄들 */
  lines?: readonly string[];
  /** 오늘·내일·모레 일정 요약 카드 */
  brief?: ScheduleBrief;
  /** 고객·매물 검색 결과 카드 */
  search?: SearchResult[];
};

const SILENCE_TEXT = "말씀이 없으시네요. 필요하면 마이크를 눌러 주세요.";

function MicIcon({ stroke }: { stroke: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

/**
 * AI 비서 대화창 안쪽. 열리면 소리로 인사하고, 인사가 끝나면 마이크가 켜진다(소리 안내를 끄면 바로 켜짐).
 * 마이크가 켜져 있으면 마이크가 길어지고 입력창은 작아지며, 멈추거나 쓸 수 없으면 글자 입력창이 커진다.
 * 규칙으로 화면 이동만 처리한다. 소리는 짧은 안내와 되묻기만 읽고, 예시 목록이나 값은 읽지 않는다.
 * 대화는 이 컴포넌트의 메모리에만 있고, 부모가 key 를 바꾸면 사라진다.
 */
export function AiAssistantPanel({
  active,
  sound,
  onNavigate,
}: {
  active: boolean;
  /** 소리 안내를 켰는지(머리말의 스피커 버튼) */
  sound: boolean;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const myId = useAuthUserId();
  const schedules = useSchedulesList();
  const customers = useCustomersList();
  // 인사 바로 다음에 말해 볼 수 있는 예시가 이어서 나온다
  const [messages, setMessages] = useState<Message[]>([
    { id: 0, who: "bot", text: AI_GREETING },
    { id: 1, who: "bot", text: AI_HELP_TEXT, lines: AI_EXAMPLES },
  ]);
  const [text, setText] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const nextId = useRef(2);
  // 직전에 "골라 주세요"라고 물은 곳들(다음 말을 그중에서 고른 것으로 해석)
  const pending = useRef<string[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const speech = useRef<{ cancel: () => void; then?: () => void } | null>(null);

  const push = (who: Message["who"], body: string, extra?: Pick<Message, "choices" | "lines" | "brief" | "search">) => {
    const id = nextId.current++;
    setMessages((prev) => [...prev, { id, who, text: body, ...extra }]);
  };

  /** 읽던 소리를 멈춘다. runThen 이면 읽은 뒤 하려던 일(마이크 켜기)도 바로 한다. */
  const endSpeech = (runThen: boolean) => {
    const current = speech.current;
    if (!current) return;
    speech.current = null;
    current.cancel();
    setSpeaking(false);
    if (runThen) current.then?.();
  };

  /** 소리 안내가 켜져 있으면 읽고, 끝나면 then 을 한다. 꺼져 있거나 못 읽는 기기면 바로 then. */
  const sayAloud = (line: string, then?: () => void) => {
    endSpeech(false);
    if (!soundRef.current || !speechSupported()) {
      then?.();
      return;
    }
    const entry: { cancel: () => void; then?: () => void } = { cancel: () => {}, then };
    speech.current = entry;
    setSpeaking(true);
    entry.cancel = speakText(line, () => {
      if (speech.current !== entry) return;
      speech.current = null;
      setSpeaking(false);
      entry.then?.();
    });
  };

  const voice = useAiAssistantVoice({
    active,
    autoStart: false,
    onTranscript: (spoken) => handle(spoken),
    onSilence: () => reply(SILENCE_TEXT),
  });
  const listening = voice.state === "listening";
  // 안내 소리가 나는 동안에도 마이크 자리는 유지한다(마이크를 쓸 수 있는 기기에서만)
  const micOk = voice.state === "listening" || voice.state === "off";
  const voiceLayout = listening || (speaking && micOk);

  /** 비서의 말을 글자로 보여 주고, 소리 안내가 켜져 있으면 읽는다. 듣던 중이면 읽는 동안 마이크를 잠시 끈다. */
  const reply = (line: string, extra?: Pick<Message, "choices" | "lines" | "brief" | "search">, spoken?: string) => {
    push("bot", line, extra);
    if (!soundRef.current || !speechSupported()) return;
    const wasListening = voice.state === "listening";
    if (wasListening) voice.pause();
    sayAloud(spoken ?? line, () => {
      if (wasListening) voice.start();
    });
  };

  const go = (say: string, href: string) => {
    pending.current = [];
    endSpeech(false);
    push("bot", say);
    router.push(href);
    onNavigate();
  };

  /** 고객·매물 검색. 목록 화면의 글자 검색과 같은 규칙으로 찾고, 결과는 작은 카드로 보여 준다. */
  const runSearch = async (target: SearchTarget | "both", words: string[], ask: SearchAsk) => {
    const parts: SearchResult[] = [];
    if (target !== "property") {
      if (customers.loading) return reply(SEARCH_LOADING);
      if (customers.failed) return reply(SEARCH_FAILED);
      parts.push(searchCustomers({ items: customers.items, words, myId }));
    }
    if (target !== "customer") {
      // 매물 목록은 처음 찾을 때만 불러온다(이미 불러왔으면 그대로 쓴다). 덜 불러온 목록은 결과 없음으로 말하지 않는다
      try {
        const loaded = await loadListedPropertiesListForEntry();
        if (!loaded.ok) return reply(SEARCH_FAILED);
        parts.push(searchProperties({ items: loaded.items, words, myId }));
      } catch {
        return reply(SEARCH_FAILED);
      }
    }
    const summary = searchSummaryAll(parts);
    const found = parts.some((r) => r.entries.length > 0);
    // 전화는 자동으로 걸지 않는다. 카드의 전화 버튼을 직접 누르게 안내하고, 네비는 상세 화면의 네비 버튼으로 안내한다
    const hint = !found ? "" : ask.call ? AI_CALL_SAY : ask.navi ? AI_NAVI_SAY : "";
    // 전화번호·주소를 물었을 때만 값을 소리로 읽는다(기본은 짧은 요약만)
    const spoken = found && (ask.phone || ask.address) ? searchReadText(parts) : undefined;
    reply(hint ? `${summary} ${hint}` : summary, { search: parts }, spoken ?? (hint ? `${summary} ${hint}` : undefined));
  };

  function handle(spoken: string) {
    push("me", spoken);
    const result = routeAiText(spoken, pending.current);
    if (result.kind === "empty") return;
    if (result.kind === "navigate") {
      go(result.say, result.href);
      return;
    }
    pending.current = [];
    if (result.kind === "search") {
      void runSearch(result.target, result.words, result.ask);
      return;
    }
    if (result.kind === "schedule") {
      if (schedules.loading) {
        reply(BRIEF_LOADING);
        return;
      }
      if (schedules.failed) {
        reply(BRIEF_FAILED);
        return;
      }
      const now = new Date();
      const brief = buildScheduleBrief({
        items: schedules.items,
        customers: customers.items,
        today: scheduleDate(now),
        offset: result.offset,
        now,
        myId,
      });
      // 값은 "읽어 줘"라고 한 때만 소리 내고, 아니면 짧은 요약만 읽는다
      reply(briefSummary(brief), { brief }, result.read ? briefReadText(brief) : undefined);
      return;
    }
    pending.current = result.kind === "choose" ? result.choices.map((c) => c.targetId) : [];
    reply(
      result.say,
      result.kind === "choose" ? { choices: result.choices } : result.kind === "help" ? { lines: AI_EXAMPLES } : undefined
    );
  }

  // 열리면 인사를 읽고 마이크를 켠다. 닫히면 소리를 멈춘다.
  useEffect(() => {
    if (active) sayAloud(AI_GREETING, () => voice.start());
    else endSpeech(false);
    return () => endSpeech(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // 소리 안내를 끄면 읽던 소리를 멈추고 바로 마이크를 켠다
  useEffect(() => {
    if (!sound) endSpeech(true);
  }, [sound]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, voiceLayout]);

  // 마이크 크기로 줄었던 입력창을 눌러 마이크를 멈추면, 입력창이 커진 뒤 바로 글자를 쓸 수 있게 한다
  useEffect(() => {
    if (!voiceLayout && wantFocus.current) {
      wantFocus.current = false;
      inputRef.current?.focus();
    }
  }, [voiceLayout]);

  const pick = (choice: Choice) => {
    endSpeech(false);
    push("me", choice.label);
    const target = AI_NAV_TARGETS.find((t) => t.id === choice.targetId);
    go(target?.say ?? "이동할게요.", choice.href);
  };

  /** 카드를 누르면 상세로 간다. 카드 안의 전화·버튼·링크는 그대로 동작한다 */
  const openCard = (event: MouseEvent<HTMLElement>, say: string, href: string) => {
    if ((event.target as HTMLElement).closest("a,button")) return;
    go(say, href);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const spoken = text.trim();
    if (!spoken) return;
    setText("");
    handle(spoken);
  };

  const onMicClick = () => {
    if (speaking) {
      // 안내 소리를 끊고 바로 듣는다
      endSpeech(false);
      voice.start();
    } else if (listening) {
      voice.stop();
    } else {
      voice.start();
    }
  };

  return (
    <>
      <div ref={bodyRef} className="aiasst-pb" aria-live="polite">
        {messages.map((m, index) => (
          <Fragment key={m.id}>
            <div className="aiasst-m" data-me={m.who === "me" ? "1" : undefined}>
              {m.text}
              {m.lines?.map((line) => (
                <div key={line} className="aiasst-eg">
                  “{line}”
                </div>
              ))}
              {m.brief && m.brief.entries.length > 0 ? (
                <div className="aiasst-br">
                  {m.brief.entries.map((e) => (
                    <div
                      key={e.id}
                      className="aiasst-card"
                      onClick={(ev) => openCard(ev, "일정 화면으로 이동할게요.", `/schedules/${e.id}?from=schedules`)}
                    >
                      <AgendaListCardBody s={e.schedule} customer={e.customer} />
                    </div>
                  ))}
                </div>
              ) : null}
              {m.search?.map((part) => (
                <div key={part.target} className="aiasst-sg">
                  {part.entries.map((e) => (
                    <div
                      key={e.id}
                      className="aiasst-card aiasst-card-list"
                      onClick={(ev) => openCard(ev, part.target === "customer" ? "고객 화면으로 이동할게요." : "매물 화면으로 이동할게요.", e.href)}
                    >
                      {e.customer ? (
                        <CustomerListCard customer={e.customer} variant="list" showDeadline={false} showListAlerts={false} />
                      ) : e.property ? (
                        <PropertyListCard property={e.property} variant="list" showListAlerts={false} />
                      ) : null}
                    </div>
                  ))}
                  {part.total > part.entries.length ? (
                    <button type="button" className="aiasst-sm" onClick={() => go("목록 화면으로 이동할게요.", searchListHref(part.target))}>
                      {part.target === "customer" ? "고객" : "매물"} 목록에서 더 보기
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            {m.choices && index === messages.length - 1 ? (
              <div className="aiasst-ch">
                {m.choices.map((c) => (
                  <button key={c.targetId} type="button" className="aiasst-chb" onClick={() => pick(c)}>
                    {c.label}
                  </button>
                ))}
              </div>
            ) : null}
          </Fragment>
        ))}
      </div>

      <form className="aiasst-pf" data-mode={voiceLayout ? "voice" : micOk ? "text" : "nomic"} onSubmit={submit}>
        {voiceLayout ? (
          // 듣는 동안 글자 입력창은 마이크 크기로 줄어든다. 누르면 마이크를 멈추고 입력창이 다시 커진다
          <button
            type="button"
            className="aiasst-kb"
            aria-label="글자로 입력"
            onClick={() => {
              wantFocus.current = true;
              endSpeech(false);
              voice.stop();
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="#7B45E6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="2" y="6" width="20" height="12" rx="2" />
              <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
            </svg>
          </button>
        ) : (
          <input
            ref={inputRef}
            className="aiasst-in"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="입력하세요"
            aria-label="메시지 입력"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={200}
          />
        )}
        {micOk ? (
          <button
            type="button"
            className="aiasst-mic"
            data-on={voiceLayout && !speaking ? "1" : undefined}
            aria-label={speaking ? "안내를 멈추고 말하기" : voiceLayout ? "마이크 끄기" : "마이크 켜기"}
            onClick={onMicClick}
          >
            <MicIcon stroke="#fff" />
            {voiceLayout ? (
              <span className="aiasst-ml" role="status">
                {speaking ? "안내 중이에요" : voice.interim ? `“${voice.interim}”` : "듣고 있어요"}
              </span>
            ) : null}
          </button>
        ) : null}
        <button type="submit" className="aiasst-ic aiasst-send" disabled={!text.trim()} aria-label="보내기">
          <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12h13M12 5l7 7-7 7" />
          </svg>
        </button>
      </form>
    </>
  );
}
