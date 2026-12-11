import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readBodyLimited } from "./readBodyLimited.ts";

function streamRequest(chunks: Uint8Array[]): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (const x of chunks) c.enqueue(x);
      c.close();
    },
  });
  return new Request("http://localhost/x", {
    method: "POST",
    body: stream,
    // @ts-expect-error Node(undici) 스트림 본문 옵션
    duplex: "half",
  });
}

describe("readBodyLimited", () => {
  it("상한 이하 본문은 청크가 나뉘어도(한글 경계 포함) 그대로 읽는다", async () => {
    const bytes = new TextEncoder().encode("가나다");
    const req = streamRequest([bytes.slice(0, 4), bytes.slice(4)]);
    assert.equal(await readBodyLimited(req, 64), "가나다");
  });

  it("정확히 상한이면 읽고 1바이트 넘으면 null", async () => {
    const ok = streamRequest([new Uint8Array(100).fill(97)]);
    assert.equal((await readBodyLimited(ok, 100))?.length, 100);
    const over = streamRequest([new Uint8Array(60).fill(97), new Uint8Array(41).fill(97)]);
    assert.equal(await readBodyLimited(over, 100), null);
  });

  it("본문이 없으면 빈 문자열", async () => {
    assert.equal(await readBodyLimited(new Request("http://localhost/x", { method: "POST" }), 10), "");
  });
});
