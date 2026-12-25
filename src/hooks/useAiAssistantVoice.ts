"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { silenceExpired } from "@/lib/aiAssistant";
import { createVoiceBuffer } from "@/lib/aiAssistantVoiceMerge";

/**
 * AI 비서 전용 마이크(글자로 바꾸기만 한다). 일정 대화·등록 마이크와 분리돼 있다.
 * - listening: 듣는 중, off: 멈춤, denied: 허용 거부, unsupported: 이 기기에서 못 씀
 * - 확정된 인식 조각은 바로 넘기지 않고 모아 두었다가, 새 말이 없는 시간이 대기 시간만큼 이어지면 합쳐서 넘긴다(숨 고르는 사이에 앞부분만 처리되는 것을 막는다).
 * - 말이 없어 끝나면 멈추고 onSilence 를 부른다.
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
  /** false 면 열려도 스스로 켜지 않는다(인사가 끝난 뒤 start 를 부르는 쪽이 켠다). 기본 true */
  autoStart?: boolean;
  onTranscript: (text: string) => void;
  onSilence: () => void;
  /** 지금 여러 칸을 한 번에 말하는 때(등록 안내가 여러 칸을 보여 준 상태)인지. 그러면 더 오래 기다린다 */
  multi?: () => boolean;
}) {
  const [state, setState] = useState<AiVoiceState>(() =>
    recognitionConstructor() ? "off" : "unsupported"
  );
  const [interim, setInterim] = useState("");
  /** 확정됐지만 아직 처리하지 않고 기다리는 말 */
  const [pending, setPending] = useState("");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const gotResult = useRef(false);
  /** 마지막으로 말을 기다리기 시작한 시각(말이 들어오거나 사용자가 켜면 새로 센다) */
  const silentSince = useRef(0);
  const restartTimer = useRef<number | undefined>(undefined);
  const callbacks = useRef(o);
  callbacks.current = o;
  const buffer = useRef<ReturnType<typeof createVoiceBuffer> | null>(null);
  if (!buffer.current) {
    buffer.current = createVoiceBuffer({
      onFlush: (text) => {
        setPending("");
        callbacks.current.onTranscript(text);
      },
    });
  }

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
      if (partial.trim()) {
        silentSince.current = Date.now();
        buffer.current?.speaking();
      }
      if (finalText.trim()) {
        gotResult.current = true;
        silentSince.current = Date.now();
        setInterim("");
        buffer.current?.push(finalText, { multi: callbacks.current.multi?.() ?? false });
        setPending(buffer.current?.pending() ?? "");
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
      if (!silenceExpired(silentSince.current, Date.now())) {
        // 브라우저가 말이 없어 끝냈어도 정해 둔 시간까지는 계속 듣는다
        restartTimer.current = window.setTimeout(() => {
          if (wanted.current && callbacks.current.active) begin();
        }, 200);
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
    silentSince.current = Date.now();
    begin();
  }, [begin]);

  /** 안내 소리가 마이크에 섞이지 않게 잠시 끈다. 상태 표시는 그대로 두고, 다시 켜려면 start 를 부른다. */
  const pause = useCallback(() => {
    buffer.current?.flush();
    teardown();
  }, [teardown]);

  const stop = useCallback(() => {
    buffer.current?.flush();
    teardown();
    setState((prev) => (prev === "listening" ? "off" : prev));
  }, [teardown]);

  // 열리면 바로 듣고, 닫히면 끈다
  useEffect(() => {
    if (!o.active) stop();
    else if (o.autoStart ?? true) start();
    return () => {
      buffer.current?.cancel();
      teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.active]);

  /** 기다리지 않고 지금까지 말한 것을 바로 보낸다 */
  const flush = useCallback(() => buffer.current?.flush(), []);

  return { state, interim, pending, start, stop, pause, flush };
}
