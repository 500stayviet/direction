import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  callAiJson,
  describeAiResult,
  hasAnyAiKey,
  resetAiProviderState,
  OPENAI_COOLDOWN_MS,
} from "./aiProvider";

const ok = (content: string) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
    { status: 200 }
  );
const err = (status: number, body = "x") => new Response(body, { status });

type Call = { url: string; model: string };

function fakeFetch(handlers: Record<string, () => Response | Promise<Response>>, calls: Call[]) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const body = JSON.parse(String(init?.body ?? "{}")) as { model: string };
    calls.push({ url: u, model: body.model });
    const key = u.includes("openai") ? "openai" : "deepseek";
    return handlers[key]!();
  }) as typeof fetch;
}

const base = { system: "s", user: "u", maxTokens: 100 };
const both: Record<string, string> = { OPENAI_API_KEY: "o", DEEPSEEK_API_KEY: "d" };

describe("callAiJson", () => {
  beforeEach(() => resetAiProviderState());

  it("OpenAI 키가 있으면 OpenAI가 먼저 답한다", async () => {
    const calls: Call[] = [];
    const r = await callAiJson({ ...base, env: both, fetchImpl: fakeFetch({ openai: () => ok("{}"), deepseek: () => ok("{}") }, calls) });
    assert.equal(r.ok && r.provider, "openai");
    assert.equal(calls.length, 1);
    assert.match(describeAiResult("테스트", r), /openai/);
  });

  it("OpenAI가 실패하면 DeepSeek로 넘기고 기록에 남는다", async () => {
    const calls: Call[] = [];
    const r = await callAiJson({ ...base, env: both, fetchImpl: fakeFetch({ openai: () => err(429), deepseek: () => ok("{}") }, calls) });
    assert.equal(r.ok && r.provider, "deepseek");
    assert.equal(r.attempts.length, 2);
    assert.match(describeAiResult("테스트", r), /openai 429 실패/);
  });

  it("4xx 뒤에는 한동안 OpenAI를 건너뛰고, 시간이 지나면 다시 시도한다", async () => {
    const calls: Call[] = [];
    const f = fakeFetch({ openai: () => err(402), deepseek: () => ok("{}") }, calls);
    await callAiJson({ ...base, env: both, fetchImpl: f, now: 1000 });
    await callAiJson({ ...base, env: both, fetchImpl: f, now: 2000 });
    assert.equal(calls.filter((c) => c.url.includes("openai")).length, 1);
    await callAiJson({ ...base, env: both, fetchImpl: f, now: 1000 + OPENAI_COOLDOWN_MS + 1 });
    assert.equal(calls.filter((c) => c.url.includes("openai")).length, 2);
  });

  it("5xx는 건너뛰기 없이 바로 DeepSeek로만 넘긴다", async () => {
    const calls: Call[] = [];
    const f = fakeFetch({ openai: () => err(500), deepseek: () => ok("{}") }, calls);
    await callAiJson({ ...base, env: both, fetchImpl: f, now: 1000 });
    await callAiJson({ ...base, env: both, fetchImpl: f, now: 2000 });
    assert.equal(calls.filter((c) => c.url.includes("openai")).length, 2);
  });

  it("OpenAI 키가 없으면 DeepSeek만 쓴다", async () => {
    const calls: Call[] = [];
    const r = await callAiJson({ ...base, env: { DEEPSEEK_API_KEY: "d" }, fetchImpl: fakeFetch({ openai: () => ok("{}"), deepseek: () => ok("{}") }, calls) });
    assert.equal(r.ok && r.provider, "deepseek");
    assert.equal(calls.length, 1);
  });

  it("DeepSeek 키가 없고 OpenAI가 실패하면 실패로 돌려준다", async () => {
    const r = await callAiJson({ ...base, env: { OPENAI_API_KEY: "o" }, fetchImpl: fakeFetch({ openai: () => err(401), deepseek: () => ok("{}") }, []) });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.status, 401);
  });

  it("키가 둘 다 없으면 503", async () => {
    const r = await callAiJson({ ...base, env: {}, fetchImpl: fakeFetch({}, []) });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.status, 503);
    assert.equal(hasAnyAiKey({}), false);
    assert.equal(hasAnyAiKey({ OPENAI_API_KEY: " o " }), true);
  });

  it("OPENAI_MODEL로 모델을 바꾸고, 빈 답은 실패로 본다", async () => {
    const calls: Call[] = [];
    await callAiJson({ ...base, env: { ...both, OPENAI_MODEL: "m-x" }, fetchImpl: fakeFetch({ openai: () => ok("{}"), deepseek: () => ok("{}") }, calls) });
    assert.equal(calls[0]!.model, "m-x");
    resetAiProviderState();
    const r = await callAiJson({ ...base, env: both, fetchImpl: fakeFetch({ openai: () => ok(""), deepseek: () => ok("{}") }, []) });
    assert.equal(r.ok && r.provider, "deepseek");
  });
});
