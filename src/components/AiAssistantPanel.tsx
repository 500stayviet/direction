"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAiAssistantVoice } from "@/hooks/useAiAssistantVoice";
import { AI_EXAMPLES, AI_GREETING, AI_HELP_TEXT, AI_NAV_TARGETS } from "@/lib/aiAssistantActions";
import { routeAiText } from "@/lib/aiAssistantRouter";

type Choice = { targetId: string; label: string; href: string };
type Message = {
  id: number;
  who: "bot" | "me";
  text: string;
  choices?: Choice[];
  /** 예시 문장 줄들 */
  lines?: readonly string[];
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
 * AI 비서 대화창 안쪽. 열리면 마이크가 바로 켜지고, 마이크가 켜져 있으면 큰 마이크가 중심이고
 * 마이크를 멈추거나 쓸 수 없으면 글자 입력창이 커진다. 규칙으로 화면 이동만 처리한다(0~1단계).
 * 대화는 이 컴포넌트의 메모리에만 있고, 부모가 key 를 바꾸면 사라진다.
 */
export function AiAssistantPanel({ active, onNavigate }: { active: boolean; onNavigate: () => void }) {
  const router = useRouter();
  // 인사 바로 다음에 말해 볼 수 있는 예시가 이어서 나온다
  const [messages, setMessages] = useState<Message[]>([
    { id: 0, who: "bot", text: AI_GREETING },
    { id: 1, who: "bot", text: AI_HELP_TEXT, lines: AI_EXAMPLES },
  ]);
  const [text, setText] = useState("");
  const nextId = useRef(2);
  // 직전에 "골라 주세요"라고 물은 곳들(다음 말을 그중에서 고른 것으로 해석)
  const pending = useRef<string[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);

  const push = (who: Message["who"], body: string, extra?: Pick<Message, "choices" | "lines">) => {
    const id = nextId.current++;
    setMessages((prev) => [...prev, { id, who, text: body, ...extra }]);
  };

  const go = (say: string, href: string) => {
    pending.current = [];
    push("bot", say);
    router.push(href);
    onNavigate();
  };

  const handle = (spoken: string) => {
    push("me", spoken);
    const result = routeAiText(spoken, pending.current);
    if (result.kind === "empty") return;
    if (result.kind === "navigate") {
      go(result.say, result.href);
      return;
    }
    pending.current = result.kind === "choose" ? result.choices.map((c) => c.targetId) : [];
    push(
      "bot",
      result.say,
      result.kind === "choose" ? { choices: result.choices } : result.kind === "help" ? { lines: AI_EXAMPLES } : undefined
    );
  };

  const voice = useAiAssistantVoice({
    active,
    onTranscript: handle,
    onSilence: () => push("bot", SILENCE_TEXT),
  });
  const listening = voice.state === "listening";

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, listening]);

  // 마이크 크기로 줄었던 입력창을 눌러 마이크를 멈추면, 입력창이 커진 뒤 바로 글자를 쓸 수 있게 한다
  useEffect(() => {
    if (!listening && wantFocus.current) {
      wantFocus.current = false;
      inputRef.current?.focus();
    }
  }, [listening]);

  const pick = (choice: Choice) => {
    push("me", choice.label);
    const target = AI_NAV_TARGETS.find((t) => t.id === choice.targetId);
    go(target?.say ?? "이동할게요.", choice.href);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const spoken = text.trim();
    if (!spoken) return;
    setText("");
    handle(spoken);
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

      <form className="aiasst-pf" data-mode={listening ? "voice" : voice.state === "off" ? "text" : "nomic"} onSubmit={submit}>
        {listening ? (
          // 듣는 동안 글자 입력창은 마이크 크기로 줄어든다. 누르면 마이크를 멈추고 입력창이 다시 커진다
          <button
            type="button"
            className="aiasst-kb"
            aria-label="글자로 입력"
            onClick={() => {
              wantFocus.current = true;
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
        {voice.state === "listening" || voice.state === "off" ? (
          <button
            type="button"
            className="aiasst-mic"
            data-on={listening ? "1" : undefined}
            aria-label={listening ? "마이크 끄기" : "마이크 켜기"}
            onClick={listening ? voice.stop : voice.start}
          >
            <MicIcon stroke="#fff" />
            {listening ? (
              <span className="aiasst-ml" role="status">
                {voice.interim ? `“${voice.interim}”` : "듣고 있어요"}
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
