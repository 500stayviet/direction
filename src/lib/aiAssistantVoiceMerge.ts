/**
 * 음성 인식 조각 모으기: 브라우저가 말이 잠깐 멈춘 것을 "한 문장 끝"으로 확정해도 바로 처리하지 않고,
 * 새 말이 없는 시간이 대기 시간만큼 이어지면 한꺼번에 처리한다(숨을 고르는 사이에 앞부분만 처리되는 것을 막는다).
 * 대기 시간은 말의 종류에 따라 다르다. 아래 숫자는 가설이며 실기기(T7)에서 맞춘다.
 */
export const VOICE_WAIT_SHORT_MS = 800;
export const VOICE_WAIT_LONG_MS = 2300;
export const VOICE_WAIT_MAX_MS = 6000;

/**
 * 짧은 답(네·아니요·버튼 말·한 칸 답)은 짧게, 여러 칸을 한 번에 말하는 때(multi: 등록 안내가 여러 칸을 보여 준 상태)의 긴 말은 길게 기다린다.
 * multi 가 아니면 한 번에 한 가지를 말하는 경우가 많아 글자 수로 가늠한다.
 */
export function voiceWaitMs(text: string, o: { multi: boolean }): number {
  const t = text.replace(/\s+/g, "");
  if (/^(?:네|예|응|아니요?|아뇨|맞아요?|그래요?|취소|저장|저장해줘|저장하기|그만|됐어요?|없어요?|없음|있어요?|무관|상관없어요?)$/.test(t)) return VOICE_WAIT_SHORT_MS;
  if (o.multi) return VOICE_WAIT_LONG_MS;
  return t.length <= 14 ? VOICE_WAIT_SHORT_MS : 1500;
}

export type VoiceBufferDeps = {
  onFlush: (text: string) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
};

/** 확정된 조각을 모아 두었다가 정해진 시간 동안 새 말이 없으면 합쳐서 내보낸다 */
export function createVoiceBuffer(deps: VoiceBufferDeps) {
  const now = deps.now ?? (() => Date.now());
  const setT = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = deps.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let pieces: string[] = [];
  let timer: unknown = null;
  let startedAt = 0;
  let lastWait = VOICE_WAIT_SHORT_MS;

  const clear = () => {
    if (timer !== null) clearT(timer);
    timer = null;
  };
  const flush = () => {
    clear();
    const text = pieces.join(" ").replace(/\s+/g, " ").trim();
    pieces = [];
    startedAt = 0;
    if (text) deps.onFlush(text);
  };
  const arm = (ms: number) => {
    clear();
    // 처음 조각이 들어온 뒤 최대 대기 시간을 넘기지 않는다(소음으로 끝없이 늘어나지 않게)
    const left = Math.max(0, VOICE_WAIT_MAX_MS - (now() - startedAt));
    timer = setT(flush, Math.min(ms, left));
  };
  return {
    /** 확정된 인식 조각을 넣는다 */
    push(piece: string, o: { multi: boolean }) {
      const p = piece.trim();
      if (!p) return;
      if (!pieces.length) startedAt = now();
      pieces.push(p);
      lastWait = voiceWaitMs(pieces.join(" "), o);
      arm(lastWait);
    },
    /** 아직 말하는 중이라는 신호(확정 전 글자가 들어옴): 기다리는 시간을 다시 센다 */
    speaking() {
      if (pieces.length) arm(lastWait);
    },
    /** 기다리지 않고 지금까지 모은 말을 바로 보낸다 */
    flush,
    /** 버린다(마이크를 끄거나 창을 닫을 때) */
    cancel() {
      clear();
      pieces = [];
      startedAt = 0;
    },
    pending: () => pieces.join(" ").replace(/\s+/g, " ").trim(),
  };
}
