import { test } from "node:test";
import assert from "node:assert/strict";
import { canPreviewOwnDetail, withDetailDeadline } from "./detailLoad";

test("상세 미리보기는 최근 확인된 현재 계정 소유 데이터만 허용", () => {
  const item = {ownerUserId:"me"};
  assert.equal(canPreviewOwnDetail(item,"me",true),true);
  assert.equal(canPreviewOwnDetail(item,"me",false),false);
  assert.equal(canPreviewOwnDetail(item,"other",true),false);
  assert.equal(canPreviewOwnDetail(item,null,true),false);
  assert.equal(canPreviewOwnDetail({}, "me",true),false);
  assert.equal(canPreviewOwnDetail(undefined,"me",true),false);
});

test("상세 조회 성공·실제 부재·실패를 구별", async () => {
  assert.equal(await withDetailDeadline(Promise.resolve("data")), "data");
  assert.equal(await withDetailDeadline(Promise.resolve(undefined)), undefined);
  await assert.rejects(withDetailDeadline(Promise.reject(new Error("network"))), /network/);
});

test("상세 요청 대기 제한으로 무한 로딩을 막고 나중 응답으로 바뀌지 않는다", async () => {
  let finish!: (n: number) => void;
  const late = new Promise<number>(resolve => { finish=resolve; });
  const timed = withDetailDeadline(late, 5);
  await assert.rejects(timed, /초과/);
  finish(1);
  await assert.rejects(timed, /초과/);
});
