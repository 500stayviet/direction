"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * AI 비서 전용 마이크(글자로 바꾸기만 한다). 일정 대화·등록 마이크와 분리돼 있다.
 * - listening: 듣는 중, off: 멈춤, denied: 허용 거부, unsupported: 이 기기에서 못 씀
 * - 한 번 말하면 결과를 넘기고 계속 듣는다. 말이 없어 끝나면 멈추고 onSilence 를 부른다.
 */
export type AiVoiceState = "listening" | "off" | "denied" | "unsupported";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

function recognitionConstructor(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function useAiAssistantVoice(o: {
  /** 대화창이 열려 있는 동안만 true. 닫히면 마이크를 끈다. */
  active: boolean;
  onTranscript: (text: string) => void;
  onSilence: () => void;
}) {
  const [state, setState] = useState<AiVoiceState>(() =>
    recognitionConstructor() ? "off" : "unsupported"
  );
  const [interim, setInterim] = useState("");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const gotResult = useRef(false);
  const restartTimer = useRef<number | undefined>(undefined);
  const callbacks = useRef(o);
  callbacks.current = o;

  const teardown = useCallback(() => {
    wanted.current = false;
    window.clearTimeout(restartTimer.current);
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onresult = null;
      r.onerror = null;
      r.onend = null;
      try {
        r.abort();
      } catch {
        /* 이미 멈춘 상태 */
      }
    }
    setInterim("");
  }, []);

  const begin = useCallback(() => {
    const Ctor = recognitionConstructor();
    if (!Ctor) {
      setState("unsupported");
      return;
    }
    const r = new Ctor();
    r.lang = "ko-KR";
    r.continuous = false;
    r.interimResults = true;
    gotResult.current = false;
    r.onresult = (event) => {
      let finalText = "";
      let partial = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const item = event.results[i]!;
        const piece = item[0]?.transcript ?? "";
        if (item.isFinal) finalText += piece;
        else partial += piece;
      }
      setInterim(partial);
      if (finalText.trim()) {
        gotResult.current = true;
        setInterim("");
        callbacks.current.onTranscript(finalText.trim());
      }
    };
    r.onerror = (event) => {
      const code = event.error ?? "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        wanted.current = false;
        setState("denied");
      } else if (code === "audio-capture") {
        wanted.current = false;
        setState("off");
      }
      // no-speech·aborted·network 는 onend 에서 이어서 처리한다
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      setInterim("");
      if (!wanted.current) return;
      if (gotResult.current) {
        // 한 문장을 처리했으니 다음 말을 계속 듣는다
        restartTimer.current = window.setTimeout(() => {
          if (wanted.current && callbacks.current.active) begin();
        }, 300);
        return;
      }
      wanted.current = false;
      setState("off");
      callbacks.current.onSilence();
    };
    rec.current = r;
    try {
      r.start();
      wanted.current = true;
      setState("listening");
    } catch {
      rec.current = null;
      wanted.current = false;
      setState("off");
    }
  }, []);

  const start = useCallback(() => {
    if (rec.current || !recognitionConstructor()) return;
    begin();
  }, [begin]);

  const stop = useCallback(() => {
    teardown();
    setState((prev) => (prev === "listening" ? "off" : prev));
  }, [teardown]);

  // 열리면 바로 듣고, 닫히면 끈다
  useEffect(() => {
    if (o.active) start();
    else stop();
    return () => teardown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.active]);

  return { state, interim, start, stop };
}
