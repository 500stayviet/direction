import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACK_MAX_ITEMS } from "./alertAcknowledgements";
import {
  addedPairs,
  classifyAckRequest,
  decideInternalAdmission,
  hasLocalShownForPair,
  internalAckItemOf,
  internalResultKey,
  isInternalAckCard,
  pairsFromEventKeys,
  parseInternalAckRequest,
} from "./internalMatchAck";

const C1 = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P1 = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P2 = "33333333-cccc-4ccc-8ccc-cccccccccccc";
const item = (kind: string, customerId = C1, propertyId = P1) => ({ kind, customerId, propertyId });

describe("내부 매칭 확인 요청 검증(parseInternalAckRequest)", () => {
  it("올바른 요청은 소문자로 정규화되고 같은 종류·쌍의 중복은 하나로 합친다", () => {
    const r = parseInternalAckRequest({ acks: [item("match"), item("match", C1.toUpperCase(), P1), item("newMatch")] });
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.items.length, 2, "match 와 newMatch 는 서로 다른 사건");
      assert.equal(r.items[0].customerId, C1);
    }
  });

  it("다른 사용자 지정·본문·알 수 없는 키는 거절한다", () => {
    assert.deepEqual(parseInternalAckRequest({ acks: [item("match")], userId: C1 }), { ok: false, reason: "shape" });
    assert.deepEqual(parseInternalAckRequest({ acks: [{ ...item("match"), userId: C1 }] }), { ok: false, reason: "item" });
    assert.deepEqual(parseInternalAckRequest({ acks: [{ ...item("match"), name: "홍길동" }] }), { ok: false, reason: "item" });
    assert.deepEqual(parseInternalAckRequest({ acks: [{ ...item("match"), phone: "010" }] }), { ok: false, reason: "item" });
  });

  it("종류는 match/newMatch 만 — 협업·공유·채팅·합성은 이 경로에서 거절한다", () => {
    for (const kind of ["external", "share", "chat", "synthetic", "", "MATCH"]) {
      assert.deepEqual(parseInternalAckRequest({ acks: [item(kind)] }), { ok: false, reason: "kind" }, kind);
    }
  });

  it("UUID 가 아닌 키(잘못된 키)·개수·모양 오류는 거절한다", () => {
    assert.equal(parseInternalAckRequest({ acks: [item("match", "c1", P1)] }).ok, false);
    assert.equal(parseInternalAckRequest({ acks: [item("match", C1, "p1")] }).ok, false);
    assert.equal(parseInternalAckRequest({ acks: [item("match", C1, `${P1}::x`)] }).ok, false);
    assert.equal(parseInternalAckRequest({ acks: [{ kind: "match", customerId: C1 }] }).ok, false);
    assert.deepEqual(parseInternalAckRequest({ acks: [] }), { ok: false, reason: "count" });
    const many = Array.from({ length: ACK_MAX_ITEMS + 1 }, (_, i) => item("match", C1, `${i.toString(16).padStart(8, "0")}-bbbb-4bbb-8bbb-bbbbbbbbbbbb`));
    assert.deepEqual(parseInternalAckRequest({ acks: many }), { ok: false, reason: "count" });
    assert.equal(parseInternalAckRequest({ acks: many.slice(0, ACK_MAX_ITEMS) }).ok, true);
    for (const bad of [null, "x", 3, [], { acks: "x" }, { acks: [null] }, { acks: [[]] }]) {
      assert.equal(parseInternalAckRequest(bad).ok, false);
    }
  });

  it("요청 분류: 합성/내부는 섞을 수 없다", () => {
    assert.equal(classifyAckRequest({ acks: [item("match")] }), "internal");
    assert.equal(classifyAckRequest({ acks: [item("match"), item("newMatch", C1, P2)] }), "internal");
    assert.equal(classifyAckRequest({ acks: [{ kind: "synthetic", eventId: C1, generation: 0 }] }), "synthetic");
    assert.equal(classifyAckRequest({ acks: [item("match"), { kind: "synthetic", eventId: C1, generation: 0 }] }), "invalid");
    assert.equal(classifyAckRequest({ acks: [item("chat")] }), "invalid");
    assert.equal(classifyAckRequest({ acks: [] }), "invalid");
    assert.equal(classifyAckRequest(null), "invalid");
  });
});

describe("내부 매칭 확인 키·집합", () => {
  it("쌍 키 → 확인 항목은 UUID 일 때만 만들고 소문자로 정규화한다", () => {
    assert.deepEqual(internalAckItemOf("match", `${C1.toUpperCase()}::${P1}`), { kind: "match", customerId: C1, propertyId: P1 });
    assert.equal(internalAckItemOf("match", "c1::p1"), null);
    assert.equal(internalAckItemOf("newMatch", "bad"), null);
    assert.equal(internalResultKey({ kind: "newMatch", customerId: C1, propertyId: P1 }), `newMatch|pair:${C1}::${P1}`);
  });

  it("확인 사건 키 목록 → 쌍 집합: 형식이 다른 키는 무시, 증가분만 계산", () => {
    const set = pairsFromEventKeys([`pair:${C1}::${P1}`, "syn:x:0", "ext:a:b:c", "pair:", "pair:nokey"]);
    assert.deepEqual([...set], [`${C1}::${P1}`]);
    assert.deepEqual(addedPairs(new Set(["a"]), new Set(["a", "b"])), ["b"]);
    assert.deepEqual(addedPairs(new Set(["a", "b"]), new Set(["a"])), []);
  });

  it("D1 대상 카드: 내부 매칭(pair:)만 — 협업(ext:)·공유·채팅은 아니다", () => {
    assert.equal(isInternalAckCard({ kind: "match", bannerKey: `pair:${C1}::${P1}` }), true);
    assert.equal(isInternalAckCard({ kind: "newMatch", bannerKey: `pair:${C1}::${P1}` }), true);
    assert.equal(isInternalAckCard({ kind: "external", bannerKey: "ext:customer:a:b" }), false);
    assert.equal(isInternalAckCard({ kind: "match", bannerKey: "ext:customer:a:b" }), false);
    assert.equal(isInternalAckCard({ kind: "share", bannerKey: undefined }), false);
    assert.equal(isInternalAckCard({ kind: "chat" }), false);
  });

  it("이 기기 승계는 로컬 표시 이력의 같은 쌍만 본다(발생 시각·종류·방향 무관, 다른 쌍은 아님)", () => {
    const history = { [`match:customer:${C1}::${P1}@111`]: 1, [`newMatch:property:${C1}::${P2}@5`]: 2, "share:customers:x@1": 3 };
    assert.equal(hasLocalShownForPair(history, `pair:${C1}::${P1}`), true);
    assert.equal(hasLocalShownForPair(history, `pair:${C1}::${P2}`), true);
    assert.equal(hasLocalShownForPair(history, `pair:${P1}::${C1}`), false);
    assert.equal(hasLocalShownForPair({}, `pair:${C1}::${P1}`), false);
  });
});

describe("입장 판정(decideInternalAdmission)", () => {
  const base = { ready: true, acked: false, stillCandidate: true, sameEpoch: true, shownOnDevice: false };

  it("준비되고 미확인·미표시인 유효 후보만 진행한다(이력이 없으면 신규 허용)", () => {
    assert.equal(decideInternalAdmission(base), "proceed");
  });

  it("서버와 맞추기 전·복귀 중에는 기다린다(오래된 카드 차단)", () => {
    assert.equal(decideInternalAdmission({ ...base, ready: false }), "wait");
  });

  it("이미 확인됐거나 후보가 사라졌거나 인증 세대가 바뀌었거나 이 기기에서 표시했다면 거둔다", () => {
    assert.equal(decideInternalAdmission({ ...base, acked: true }), "drop");
    assert.equal(decideInternalAdmission({ ...base, acked: true, ready: false }), "drop", "확인은 준비와 무관하게 우선");
    assert.equal(decideInternalAdmission({ ...base, stillCandidate: false }), "drop");
    assert.equal(decideInternalAdmission({ ...base, sameEpoch: false }), "drop");
    assert.equal(decideInternalAdmission({ ...base, shownOnDevice: true }), "drop");
  });

  it("같은 탭에 같은 쌍의 다른 종류 카드가 이미 있으면 거둔다(기기 이력은 쌍당 1건)", () => {
    assert.equal(decideInternalAdmission({ ...base, duplicateInTab: true }), "drop");
    assert.equal(decideInternalAdmission({ ...base, duplicateInTab: false }), "proceed");
  });
});
