/** AI 비서 버튼의 위치 계산과 안내 말풍선 규칙(화면과 무관한 순수 함수). */

/** 안내 문구. */
export const AI_HINT_MESSAGES = [
  "제가 가리면 옆으로 밀어 주세요",
  "저를 옮기실 수 있어요",
  "일정 등록도 저한테 맡겨 보세요",
  "매물 등록도 대화로 등록해 보세요",
  "고객 등록도 대화로 쉽게 할 수 있어요",
] as const;

/** 마지막 안내 뒤 사용 시간이 이만큼 쌓이면 다음 안내 후보가 된다. */
export const AI_HINT_INTERVAL_MS = 5 * 60 * 1000;
/** 비서를 한 번이라도 열어 본 사람에게는 안내 간격을 늘린다. */
export const AI_HINT_INTERVAL_USED_MS = 15 * 60 * 1000;
/** 화면을 만지지 않고 이만큼 멈춰 있어야 안내가 뜬다. */
export const AI_HINT_IDLE_MS = 10_000;
/** 말풍선이 떠 있는 시간. */
export const AI_HINT_SHOW_MS = 9_000;
/** 점 세 개("입력 중") 표시 시간. */
export const AI_HINT_TYPING_MS = 1_000;

export const AI_POS_KEY = "ai-assistant:pos";
export const AI_HINT_KEY = "ai-assistant:hint";
export const AI_USED_KEY = "ai-assistant:used";
/** 소리 안내를 켰는지 꺼 두었는지 기억하는 키("0"이면 끔) */
export const AI_SOUND_KEY = "ai-assistant:sound";

/** 말이 없어도 마이크가 이만큼은 계속 기다린다(브라우저가 중간에 끝내면 다시 듣는다). */
export const AI_SILENCE_LIMIT_MS = 15_000;

/** 말이 없던 시간이 기다리는 한도를 넘었는지. */
export function silenceExpired(sinceMs: number, nowMs: number, limitMs = AI_SILENCE_LIMIT_MS): boolean {
  return nowMs - sinceMs >= limitMs;
}

/** 저장값이 없거나 이상하면 소리 안내는 켜짐이다. */
export function parseSoundPref(raw: string | null): boolean {
  return raw !== "0";
}

/**
 * 소리 안내가 끝났다는 신호(onend)를 못 받는 기기를 위한 안전 시간.
 * 이 시간이 지나면 끝난 것으로 보고 다음 단계(마이크 켜기)로 넘어간다.
 */
export function speechFallbackMs(text: string): number {
  return 2500 + Array.from(text).length * 350;
}

export type AiHintStore = { sinceMs: number; index: number };
export type AiPosRatio = { xr: number; yr: number };
export type AiRange = { minX: number; maxX: number; minY: number; maxY: number };

/** 기본 자리: 하단바 바로 위 가운데. */
export const AI_DEFAULT_POS: AiPosRatio = { xr: 0.5, yr: 1 };

/** 로그인·로그아웃 때 기억한 위치를 지워 다음에 기본 자리에서 시작하게 한다. */
export function clearAiAssistantPosition(): void {
  try {
    if (typeof window !== "undefined") window.localStorage.removeItem(AI_POS_KEY);
  } catch {
    /* ignore */
  }
}

export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/** 버튼 왼쪽 위 좌표가 움직일 수 있는 범위. 위·아래 여백은 제목 줄과 하단바를 피하는 값이다. */
export function buttonRange(o: {
  width: number;
  height: number;
  btnW: number;
  btnH: number;
  top: number;
  bottom: number;
  side?: number;
}): AiRange {
  const side = o.side ?? 8;
  const minX = side;
  const maxX = Math.max(minX, o.width - o.btnW - side);
  const minY = o.top;
  const maxY = Math.max(minY, o.height - o.bottom - o.btnH);
  return { minX, maxX, minY, maxY };
}

export function ratioToPx(r: AiPosRatio, g: AiRange) {
  return {
    x: g.minX + clamp(r.xr, 0, 1) * (g.maxX - g.minX),
    y: g.minY + clamp(r.yr, 0, 1) * (g.maxY - g.minY),
  };
}

export function pxToRatio(p: { x: number; y: number }, g: AiRange): AiPosRatio {
  const dx = g.maxX - g.minX;
  const dy = g.maxY - g.minY;
  return {
    xr: dx > 0 ? clamp((p.x - g.minX) / dx, 0, 1) : 1,
    yr: dy > 0 ? clamp((p.y - g.minY) / dy, 0, 1) : 1,
  };
}

export function clampToRange(p: { x: number; y: number }, g: AiRange) {
  return { x: clamp(p.x, g.minX, g.maxX), y: clamp(p.y, g.minY, g.maxY) };
}

/** 가장자리에서 이 거리(화면 폭의 4분의 1) 안에서 놓으면 그 가장자리에 붙는다. */
export function snapZone(width: number): number {
  return width * 0.25;
}

export function snapToSide(x: number, g: AiRange, zone: number): number {
  if (x - g.minX < zone) return g.minX;
  if (g.maxX - x < zone) return g.maxX;
  return x;
}

export function hintIsDue(o: {
  sinceMs: number;
  idleMs: number;
  blocked: boolean;
  /** 비서를 열어 본 적이 있으면 true */
  used?: boolean;
}): boolean {
  return (
    !o.blocked &&
    o.sinceMs >= (o.used ? AI_HINT_INTERVAL_USED_MS : AI_HINT_INTERVAL_MS) &&
    o.idleMs >= AI_HINT_IDLE_MS
  );
}

export function hintMessageAt(
  index: number,
  messages: readonly string[] = AI_HINT_MESSAGES
): string {
  const n = messages.length;
  if (n === 0) return "";
  const i = Number.isFinite(index) ? Math.floor(index) : 0;
  return messages[((i % n) + n) % n]!;
}

export function parseHintStore(raw: string | null): AiHintStore {
  const empty: AiHintStore = { sinceMs: 0, index: 0 };
  if (!raw) return empty;
  try {
    const v = JSON.parse(raw) as Partial<AiHintStore>;
    const sinceMs =
      typeof v.sinceMs === "number" && Number.isFinite(v.sinceMs) && v.sinceMs >= 0
        ? v.sinceMs
        : 0;
    const index =
      typeof v.index === "number" && Number.isFinite(v.index) && v.index >= 0
        ? Math.floor(v.index)
        : 0;
    return { sinceMs, index };
  } catch {
    return empty;
  }
}

export function parsePos(raw: string | null): AiPosRatio {
  if (!raw) return AI_DEFAULT_POS;
  try {
    const v = JSON.parse(raw) as Partial<AiPosRatio>;
    if (
      typeof v.xr === "number" &&
      typeof v.yr === "number" &&
      Number.isFinite(v.xr) &&
      Number.isFinite(v.yr)
    ) {
      return { xr: clamp(v.xr, 0, 1), yr: clamp(v.yr, 0, 1) };
    }
  } catch {
    /* 저장값이 깨져 있으면 기본 위치 */
  }
  return AI_DEFAULT_POS;
}

/**
 * 말풍선이 들어갈 쪽을 고른다. 기본은 버튼 위이고, 위에 자리가 없을 때만 아래로 보낸다.
 * 가로는 화면 밖으로 잘리지 않는 쪽에 붙이고, 버튼이 화면 왼쪽 절반이면 왼쪽을 먼저 쓴다.
 */
export function bubblePlacement(o: {
  btnX: number;
  btnY: number;
  btnW: number;
  bubbleW: number;
  bubbleH: number;
  containerW: number;
}): { below: boolean; left: boolean } {
  const fitsRight = o.btnX + o.btnW - o.bubbleW >= 4;
  const fitsLeft = o.btnX + o.bubbleW <= o.containerW - 4;
  const preferLeft = o.btnX + o.btnW / 2 < o.containerW / 2;
  return {
    below: o.btnY < o.bubbleH + 28,
    left: preferLeft ? fitsLeft : !fitsRight,
  };
}
