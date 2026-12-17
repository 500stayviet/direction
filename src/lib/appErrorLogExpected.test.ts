import assert from "node:assert/strict";
import test from "node:test";
import { withApiErrorLog } from "./appErrorLog.ts";

test("예상한 503은 응답 본문을 오류 로그용으로 읽지 않는다", async (t) => {
  // 이 경로의 오류 기록은 DB 쓰기 없이 종료된다.
  const request = new Request("http://localhost/api/admin/error-logs/fixture");
  const expected = new Response("{}", { status: 503 });
  const expectedClone = t.mock.method(expected, "clone");
  const getVersion = withApiErrorLog((_request: Request) => expected, {
    expectedStatuses: [503],
  });

  assert.equal(await getVersion(request), expected);
  assert.equal(expectedClone.mock.callCount(), 0);

  const unexpected = new Response("{}", { status: 503 });
  const unexpectedClone = t.mock.method(unexpected, "clone");
  const regularHandler = withApiErrorLog((_request: Request) => unexpected);

  assert.equal(await regularHandler(request), unexpected);
  assert.equal(unexpectedClone.mock.callCount(), 1);
});
