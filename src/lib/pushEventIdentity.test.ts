import { test } from "node:test";
import assert from "node:assert/strict";
import { browserIdentity, validIdentity } from "./pushEventIdentity";
import { confirmedPushIds, pushAccountKey } from "./notificationBadgeSync";
import { inquirySyncAllowed } from "./alertAcknowledgements";
import { completeRows, MatchPoolLoadError } from "./serverWorkspaceEntities";

test("D5 • 계정·종류·공유 세대가 다른 알림과 미확정 요청을 구분한다", async () => {
  const uid = "c630f94a-258d-4702-9457-59a880781f11";
  const account = (await pushAccountKey(uid))!;
  const key = "share:navi:" + uid + ":g0:a:@한글";
  const a = await browserIdentity(uid,account,"share",key);
  const b = await browserIdentity(uid,account,"share",key.replace("g0","g1"));
  assert.notEqual(a.tag,b.tag);
  assert.notEqual(a.eventId,(await browserIdentity("other",account,"share",key)).eventId);
  assert.notEqual(a.eventId,(await browserIdentity(uid,account,"match",key)).eventId);
  assert.ok(validIdentity(a,a.tag));
  assert.equal(validIdentity({...a},b.tag),false);
  assert.ok(!validIdentity({...a,account:"bad"},a.tag));
  const ids = await confirmedPushIds(uid,account,{ackedKeys:(kind,pending) => {
    assert.equal(kind,"share");
    assert.equal(pending,false);
    return pending ? [key,b.tag] : [key];
  }},[a,b]);
  assert.deepEqual([...ids],["share:"+a.eventId]);
  const scope = await pushAccountKey(JSON.stringify(["navi",uid,"a:@한글"]));
  const tag = "rs2:"+account+":"+scope+":1000";
  const current = {...a,tag,shareGeneration:0};
  assert.ok(validIdentity(current,tag));
  const confirmed = (n:typeof current) => confirmedPushIds(uid,account,{ackedKeys:()=>[key]},[n]);
  assert.deepEqual([...(await confirmed(current))],["share:"+a.eventId]);
  assert.equal((await confirmed({...current,shareGeneration:1})).size,0);
  assert.equal((await confirmed({...current,tag:tag.replace(scope!,"0".repeat(16))})).size,0);
  assert.equal((await confirmed({...b,tag,shareGeneration:1})).size,0);
});

test("D5 • 지원 헤더가 없거나 서버가 운영 호스트이면 051 응답을 켜지 않는다", () => {
  assert.equal(inquirySyncAllowed(new Request("http://localhost/")),false);
  assert.equal(inquirySyncAllowed(new Request("https://example.org/",{headers:{"x-alert-sync":"2"}})),false);
});

test("D5 • 잘린 조회는 전체를 다시 읽고 중간 오류·건수 변화 시 보류한다", async () => {
  const first = Promise.resolve({data:[1],count:2,error:null});
  assert.deepEqual(await completeRows(first,async start => ({data:[start+1],count:2,error:null})),[1,2]);
  for (const page of [{data:[],count:2,error:null},{data:[1],count:3,error:null},{data:null,count:2,error:"failed"}]) {
    await assert.rejects(completeRows(first, async () => page),MatchPoolLoadError);
  }
});
