/**
 * 서버에서 AI(JSON 답변)를 부르는 공용 도우미.
 * OpenAI 키가 있으면 OpenAI를 먼저 쓰고, 한도·결제·키 문제나 오류가 나면 DeepSeek로 넘긴다.
 * OpenAI 키가 없으면 지금처럼 DeepSeek만 쓴다. 서버 전용(키가 브라우저로 가지 않는다).
 */

export type AiProviderName = "openai" | "deepseek";

export const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
export const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
/** OPENAI_MODEL 환경변수로 바꿀 수 있다. */
export const OPENAI_DEFAULT_MODEL = "gpt-6-luna";
export const DEEPSEEK_DEFAULT_MODEL = "deepseek-v4-flash";
/** 4xx(한도·결제·키·모델 이름 오류)가 나면 이 시간 동안 OpenAI를 건너뛰고 바로 DeepSeek로 간다. */
export const OPENAI_COOLDOWN_MS = 5 * 60 * 1000;
/** 두 곳을 연달아 불러도 서버 제한(15초) 안에 끝나도록 나눈 시간. */
export const OPENAI_TIMEOUT_MS = 5_000;
export const FALLBACK_TIMEOUT_MS = 7_000;
export const SOLO_TIMEOUT_MS = 8_000;

export type AiAttempt = {
  provider: AiProviderName;
  model: string;
  ok: boolean;
  status: number;
  body: string;
  ms: number;
};

export type AiJsonResult =
  | {
      ok: true;
      content: string;
      provider: AiProviderName;
      model: string;
      ms: number;
      usage?: { prompt: number; completion: number };
      attempts: AiAttempt[];
    }
  | { ok: false; status: number; body: string; attempts: AiAttempt[] };

type FetchLike = typeof fetch;
export type AiEnv = Record<string, string | undefined>;

let openAiSkipUntil = 0;

export function resetAiProviderState() {
  openAiSkipUntil = 0;
}

export function hasAnyAiKey(env: AiEnv = process.env): boolean {
  return Boolean(env.OPENAI_API_KEY?.trim() || env.DEEPSEEK_API_KEY?.trim());
}

/** 서버 기록에 남길 한 줄: 어느 AI가 답했는지. */
export function describeAiResult(label: string, r: AiJsonResult): string {
  if (r.ok) {
    const fell = r.attempts.filter((a) => !a.ok);
    const note = fell.length
      ? ` (먼저 ${fell.map((a) => `${a.provider} ${a.status}`).join(", ")} 실패)`
      : "";
    return `[ai] ${label} → ${r.provider}/${r.model} ${r.ms}ms${note}`;
  }
  const tried = r.attempts.map((a) => `${a.provider} ${a.status}`).join(", ") || "키 없음";
  return `[ai] ${label} → 실패 (${tried})`;
}

async function callOne(
  provider: AiProviderName,
  o: {
    key: string;
    model: string;
    system: string;
    user: string;
    maxTokens: number;
    temperature?: number;
    timeoutMs: number;
    fetchImpl: FetchLike;
  }
): Promise<{ attempt: AiAttempt; content?: string; usage?: { prompt: number; completion: number } }> {
  const started = Date.now();
  const done = (
    status: number,
    body: string,
    ok: boolean
  ): AiAttempt => ({ provider, model: o.model, ok, status, body, ms: Date.now() - started });

  const payload =
    provider === "openai"
      ? {
          model: o.model,
          messages: [
            { role: "system", content: o.system },
            { role: "user", content: o.user },
          ],
          response_format: { type: "json_object" },
          // 생각하는 모델은 답 앞에 토큰을 쓸 수 있어 DeepSeek보다 여유를 둔다.
          max_completion_tokens: o.maxTokens * 3,
        }
      : {
          model: o.model,
          messages: [
            { role: "system", content: o.system },
            { role: "user", content: o.user },
          ],
          thinking: { type: "disabled" },
          response_format: { type: "json_object" },
          max_tokens: o.maxTokens,
          stream: false,
          ...(o.temperature !== undefined ? { temperature: o.temperature } : {}),
        };

  try {
    const res = await o.fetchImpl(provider === "openai" ? OPENAI_URL : DEEPSEEK_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(o.timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) return { attempt: done(res.status, text.slice(0, 300), false) };
    let json: {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    try {
      json = JSON.parse(text);
    } catch {
      return { attempt: done(502, "empty content", false) };
    }
    const content = json.choices?.[0]?.message?.content?.trim() ?? "";
    if (!content) return { attempt: done(502, "empty content", false) };
    const p = json.usage?.prompt_tokens;
    const c = json.usage?.completion_tokens;
    const usage =
      Number.isSafeInteger(p) && Number.isSafeInteger(c) && p! >= 0 && c! >= 0
        ? { prompt: p!, completion: c! }
        : undefined;
    return { attempt: done(200, "", true), content, usage };
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return {
      attempt: done(timedOut ? 504 : 502, e instanceof Error ? e.message.slice(0, 200) : "fetch failed", false),
    };
  }
}

export async function callAiJson(o: {
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  env?: AiEnv;
  fetchImpl?: FetchLike;
  now?: number;
}): Promise<AiJsonResult> {
  const env = o.env ?? process.env;
  const fetchImpl = o.fetchImpl ?? fetch;
  const now = o.now ?? Date.now();
  const openKey = env.OPENAI_API_KEY?.trim();
  const deepKey = env.DEEPSEEK_API_KEY?.trim();
  const attempts: AiAttempt[] = [];

  if (!openKey && !deepKey) {
    return { ok: false, status: 503, body: "missing key", attempts };
  }

  const tryOpenAi = Boolean(openKey) && now >= openAiSkipUntil;
  const base = { system: o.system, user: o.user, maxTokens: o.maxTokens, temperature: o.temperature, fetchImpl };

  if (tryOpenAi && openKey) {
    const r = await callOne("openai", {
      ...base,
      key: openKey,
      model: env.OPENAI_MODEL?.trim() || OPENAI_DEFAULT_MODEL,
      timeoutMs: deepKey ? OPENAI_TIMEOUT_MS : SOLO_TIMEOUT_MS,
    });
    attempts.push(r.attempt);
    if (r.attempt.ok && r.content) {
      return {
        ok: true,
        content: r.content,
        provider: "openai",
        model: r.attempt.model,
        ms: r.attempt.ms,
        usage: r.usage,
        attempts,
      };
    }
    if (r.attempt.status >= 400 && r.attempt.status < 500) {
      openAiSkipUntil = now + OPENAI_COOLDOWN_MS;
    }
  }

  if (deepKey) {
    const r = await callOne("deepseek", {
      ...base,
      key: deepKey,
      model: env.DEEPSEEK_MODEL?.trim() || DEEPSEEK_DEFAULT_MODEL,
      timeoutMs: attempts.length ? FALLBACK_TIMEOUT_MS : SOLO_TIMEOUT_MS,
    });
    attempts.push(r.attempt);
    if (r.attempt.ok && r.content) {
      return {
        ok: true,
        content: r.content,
        provider: "deepseek",
        model: r.attempt.model,
        ms: r.attempt.ms,
        usage: r.usage,
        attempts,
      };
    }
  }

  const last = attempts[attempts.length - 1]!;
  return { ok: false, status: last.status, body: last.body, attempts };
}
