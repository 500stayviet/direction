/** 비서가 소리로 안내할 때 쓰는 브라우저 음성 합성(ko-KR). 화면과 무관한 얇은 도우미. */
import { speechFallbackMs } from "@/lib/aiAssistant";

export function speechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

/**
 * 글을 소리로 읽는다. 끝나면 onEnd 가 한 번 불린다(끝 신호가 없는 기기는 안전 시간 뒤).
 * 돌려준 함수를 부르면 읽기를 멈추고 onEnd 는 부르지 않는다.
 */
export function speakText(text: string, onEnd: () => void): () => void {
  if (!speechSupported()) {
    onEnd();
    return () => {};
  }
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ko-KR";
  utterance.rate = 1;
  const korean = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith("ko"));
  if (korean) utterance.voice = korean;

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timer);
    onEnd();
  };
  const timer = window.setTimeout(finish, speechFallbackMs(text));
  utterance.onend = finish;
  utterance.onerror = finish;
  synth.speak(utterance);

  return () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timer);
    try {
      synth.cancel();
    } catch {
      /* 이미 멈춘 상태 */
    }
  };
}
