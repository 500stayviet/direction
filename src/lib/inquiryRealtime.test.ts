import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { inquirySyncFailure, inquiryPollInterval, parseInquirySignal, mergeInquirySignal, inquirySignalForThread, hasInquiryRealtime, setInquiryRealtimeStatus, subscribeInquirySignals, publishInquirySignals, type InquirySignalBatch } from "./inquiryRealtime";
import { rememberPreparedInquiry, takePreparedInquiry, clearPreparedInquiry, validMessageDelta, type PreparedInquiry } from "./inquiryClient";
const A="123e4567-e89b-12d3-a456-426614174000", B="123e4567-e89b-12d3-a456-426614174001";
const blank: InquirySignalBatch={all:false,signals:[]};

describe("PLAN 25: 실시간 채팅 신호", () => {
  it("연결 정상 시 60초, 미적용 및 장애 때 원래 주기를 유지", () => {
    assert.equal(inquiryPollInterval(true,5000),60000);
    assert.equal(inquiryPollInterval(false,5000),5000);
    assert.equal(inquiryPollInterval(false,15000),15000);
  });
  it("첫 실패만 빠르게 재시도하고 반복 실패나 요청 제한에는 기존 갱신 주기를 쓴다", () => {
    const first = inquirySyncFailure("ok", 503);
    assert.equal(first, "retry");
    assert.equal(inquiryPollInterval(true, 5000, first), 3000);
    const second = inquirySyncFailure(first, 0);
    assert.equal(second, "failed");
    assert.equal(inquirySyncFailure(second, 500), "failed");
    assert.equal(inquiryPollInterval(true, 5000, second), 60000);
    const limited = inquirySyncFailure("ok", 429);
    assert.equal(inquiryPollInterval(false, 15000, limited), 15000);
    assert.equal(inquirySyncFailure(limited, 429), "failed");
  });
  it("자기 계정의 유효한 방/종류만 받아 원본 필드는 버린다", () => {
    assert.deepEqual(parseInquirySignal({user_id:"u1",thread_id:A,kind:"message",body:"secret"},"u1"),{threadId:A,kind:"message"});
    assert.equal(parseInquirySignal({user_id:"u2",thread_id:A,kind:"message"},"u1"),null);
    assert.equal(parseInquirySignal({user_id:"u1",thread_id:"invalid",kind:"read"},"u1"),null);
    assert.equal(parseInquirySignal({user_id:"u1",thread_id:A,kind:"other"},"u1"),null);
  });
  it("여러 방과 신호를 병합해 열린 방만 조회, 메타 변경이 있으면 전체 헤더를 갱신", () => {
    let batch=mergeInquirySignal(blank,{threadId:A,kind:"message"});
    batch=mergeInquirySignal(batch,{threadId:B,kind:"read"});
    batch=mergeInquirySignal(batch,{threadId:A,kind:"message"});
    assert.equal(batch.signals.length,2);
    assert.equal(inquirySignalForThread(batch,A),"message");
    assert.equal(inquirySignalForThread(batch,B),"read");
    assert.equal(inquirySignalForThread(batch,"other"),null);
    batch=mergeInquirySignal(batch,{threadId:A,kind:"metadata"});
    assert.equal(inquirySignalForThread(batch,A),"full");
    assert.equal(inquirySignalForThread(batch,B),"read");
    assert.equal(inquirySignalForThread({all:true,signals:[]},B),"full");
    batch=mergeInquirySignal(batch,{threadId:null,kind:"metadata"});
    assert.equal(inquirySignalForThread(batch,B),"full");
  });
  it("인증 계정 및 세대가 달라지면 기존 연결을 정상으로 취급하지 않는다", () => {
    const owner={userId:"u1",epoch:10};
    setInquiryRealtimeStatus(owner);
    assert.equal(hasInquiryRealtime("u1",10),true);
    assert.equal(hasInquiryRealtime("u2",10),false);
    assert.equal(hasInquiryRealtime("u1",11),false);
    assert.equal(hasInquiryRealtime(null,10),false);
    let seen=0;
    const unsub=subscribeInquirySignals((b,o)=>{assert.deepEqual(b,blank);assert.deepEqual(o,owner);seen++;});
    publishInquirySignals(blank,owner);unsub();publishInquirySignals(blank,owner);
    assert.equal(seen,1);
    setInquiryRealtimeStatus(null);assert.equal(hasInquiryRealtime("u1",10),false);
  });
  it("준비 결과는 일회성, 계정·세대·경로에 종속", () => {
    const prepared:PreparedInquiry={threadId:null,ownRecord:null,counterpartName:"업체",counterpartPhone:null,initiatorKind:"customer"};
    rememberPreparedInquiry("u1",1,"/chat/new?a",prepared);
    assert.equal(takePreparedInquiry("u2",1,"/chat/new?a"),null);
    rememberPreparedInquiry("u1",1,"/chat/new?a",prepared);
    assert.equal(takePreparedInquiry("u1",2,"/chat/new?a"),null);
    rememberPreparedInquiry("u1",1,"/chat/new?a",prepared);
    assert.equal(takePreparedInquiry("u1",1,"/chat/new?b"),null);
    rememberPreparedInquiry("u1",1,"/chat/new?a",prepared);
    assert.deepEqual(takePreparedInquiry("u1",1,"/chat/new?a"),prepared);
    assert.equal(takePreparedInquiry("u1",1,"/chat/new?a"),null);
    rememberPreparedInquiry("u1",1,"/chat/new?a",prepared);
    clearPreparedInquiry();assert.equal(takePreparedInquiry("u1",1,"/chat/new?a"),null);
  });
  it("증분 응답은 방과 커서/메시지 형태가 일치할 때만 성공", () => {
    const r={threadId:A,messages:[],hasMore:false,newestCursor:"cursor"};
    assert.equal(validMessageDelta(r,A),true);
    assert.equal(validMessageDelta(r,B),false);
    assert.equal(validMessageDelta({...r,newestCursor:""},A),false);
  });
  it("SQL 변경 신호는 소유자 RLS 및 SELECT만, 일반 비공개 등록 수정은 자기만 갱신", () => {
    const sql=readFileSync(new URL("../../supabase/migrations/041_inquiry_realtime_signals.sql",import.meta.url),"utf8");
    assert.match(sql,/enable row level security/i);
    assert.match(sql,/for select to authenticated\s+using \(user_id = \(select auth.uid\(\)\)\)/i);
    assert.match(sql,/grant select on public.property_inquiry_signals to authenticated/i);
    assert.doesNotMatch(sql,/grant (?:all|insert|update|delete).*to authenticated/i);
    assert.match(sql,/bump_property_inquiry_signals\(v_threads,'metadata',v_owner\)/);
    assert.match(sql,/referencing new table as signal_rows for each statement/);
    const table=sql.slice(sql.indexOf("create table"),sql.indexOf("alter table"));
    assert.doesNotMatch(table,/body|phone|payload|customer_id|property_id/);
  });
});
