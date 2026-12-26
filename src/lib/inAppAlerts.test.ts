import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deepLinkForMatchPair, deepLinkForShareAlert } from "./alertMessaging.ts";
import { readFileSync } from "node:fs";
import { emptyExternalState, externalAlertHref, externalNameMap, externalPairKey, type ExternalAlertState } from "./externalMatchAlerts.ts";
import type { AlertState, ShareMeta } from "./teamAlerts.ts";
import { legacyShownBannerKeys } from "./matchBannerHistory.ts";
import {
  ALERT_STACK_TOP,
  ALERT_ENTER_INTERVAL_MS,
  AUTO_HIDE_MS,
  EMPTY_ALERT_ADMISSION,
  admittedAlerts,
  admitNextAlert,
  nextAlertAdmission,
  HISTORY_GRACE_MS,
  HISTORY_MAX,
  alertsHiddenOnPath,
  canRecordShown,
  buildInAppCandidates,
  classifyGesture,
  alertSwipeDirection,
  dismissAlert,
  visibleAlerts,
  MAX_VISIBLE_ALERTS,
  loadShownHistory,
  mergeQueue,
  pruneHistory,
  parseShareAlertId,
  recordShown,
  saveShownHistory,
  type ChatEvent,
  type InAppAlert,
} from "./inAppAlerts.ts";

const team = (p: Partial<AlertState> = {}): AlertState => ({
  shareSeeded: { customers: true, properties: true, navi: true },
  matchSeeded: true,
  newMatchSeeded: true,
  knownShare: { customers: [], properties: [], navi: [] },
  unseenShare: { customers: [], properties: [], navi: [] },
  knownMatch: [],
  knownNewMatch: [],
  unseenMatchCustomer: [],
  unseenMatchProperty: [],
  unseenNewMatchCustomer: [],
  unseenNewMatchProperty: [],
  alertSince: {},
  ...p,
});
const ext = (unseen: ExternalAlertState["unseen"] = []): ExternalAlertState => ({ ...emptyExternalState(), baselineDone: true, unseen });
const NOW = 1_000_000;

it("D4 묶음은 입장 후 새 수신을 흡수하지 않고 일부 확인 시 남은 건만 유지한다", () => {
  const a = `chat:${THREAD}@${AT1}|${MSG_A}`;
  const b = `chat:${THREAD}@${AT1}|${MSG_B}`;
  const c = `chat:${THREAD}@${AT2}|${OWNER}`;
  const cards = (keys: string[]) => buildInAppCandidates({
    team: team(), external: ext(), now: NOW,
    chatEvents: keys.map(id => ({ id, threadId: THREAD, groupKey: id === c ? c : b, at: id === c ? 2 : 1, added: 1 })),
  });
  const first = cards([a, b]);
  assert.deepEqual(first[0].chatKeys, [a, b]);
  assert.equal(first[0].serverClaim, undefined);
  const active = new Set([first[0].id]);
  assert.equal(mergeQueue(first, cards([a, b, c]), new Set(), active), first);
  const partial = mergeQueue(first, cards([a, c]), new Set(), active);
  assert.deepEqual(partial[0].chatKeys, [a]);
  assert.match(partial[0].text, /1건/);
  const successor = mergeQueue(partial, cards([c]), new Set(), active);
  assert.deepEqual(successor.map(x => x.chatKeys), [[c]]);
});
const OWNER = "11111111-1111-4111-8111-111111111111";
const THREAD = "22222222-2222-4222-8222-222222222222";
const MSG_A = "33333333-3333-4333-8333-333333333333";
const MSG_B = "44444444-4444-4444-8444-444444444444";
const AT1 = "2026-12-17T01:02:03.123456Z";
const AT2 = "2026-12-17T01:02:03.123457Z"; // 마이크로초 한 칸 차이 — 밀리초까지만 보면 같은 시각
/** 일반 후보 테스트용 — 서버가 세대·위치를 준 상태(소유자·세대 1, 사건 시각 기준의 고유 위치). 이 값이 없으면 공유·채팅은 후보가 되지 않는다 */
const metaOf = (t: AlertState): ReadonlyMap<string, ShareMeta> => {
  const m = new Map<string, ShareMeta>();
  for (const tab of ["customers", "properties", "navi"] as const) for (const id of t.unseenShare[tab]) m.set(`${tab}:${id}`, { ownerId: OWNER, generation: 1 });
  return m;
};
const posOf = (n: number) => ({ at: `2026-12-17T01:02:03.${String(n).padStart(6, "0")}Z`, messageId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` });
const withPos = (c: ChatEvent[]): ChatEvent[] => c.map((e) => (e.position ? e : { ...e, position: posOf(e.at) }));
const build = (t: AlertState, e: ExternalAlertState, c: ChatEvent[] = []) =>
  buildInAppCandidates({ team: t, external: e, chatEvents: withPos(c), now: NOW, shareMeta: metaOf(t) });
const al = (id: string, href = `/x/${id}`): InAppAlert => ({ id, kind: "share", target: "customer", title: "신규 팀공유 · 고객", text: "t", href, since: 1 });

describe("제목·본문·상대 업체명(8-23)", () => {
  const withNames = (t: AlertState, e: ExternalAlertState, c: ChatEvent[], names: Parameters<typeof buildInAppCandidates>[0]["names"]) =>
    buildInAppCandidates({ team: t, external: e, chatEvents: withPos(c), now: NOW, names, shareMeta: metaOf(t) });
  const extItem = { baseKind: "customer" as const, baseId: "c2", publicId: "pub", key: "k1", since: 5 };

  it("종류별 제목과 건수 본문이 나온다", () => {
    const list = build(
      team({
        unseenMatchCustomer: ["c1::p1"],
        unseenNewMatchProperty: ["c3::p3"],
        unseenShare: { customers: ["c9"], properties: ["p9"], navi: ["s9"] },
      }),
      ext([extItem]),
      [{ id: "a1", threadId: "t1", added: 3, at: 7 }]
    );
    const by = (kind: string, href?: string) => list.find((a) => a.kind === kind && (!href || a.href.includes(href)))!;
    assert.deepEqual([by("match").title, by("match").text], ["새 매칭 · 고객", "내 고객 조건에 맞는 매물 1건이 있어요."]);
    assert.deepEqual([by("newMatch").title, by("newMatch").text], ["새 매칭 · 매물 · 사이트내", "내 매물 조건에 맞는 고객 1명이 있어요."]);
    assert.deepEqual([by("share", "customers").title, by("share", "customers").text], ["신규 팀공유 · 고객", "팀원이 고객 1건을 공유했어요."]);
    assert.equal(by("share", "properties").title, "신규 팀공유 · 매물");
    assert.equal(by("share", "schedules").title, "신규 팀공유 · 일정");
    assert.deepEqual([by("external").title, by("external").text], ["협업매칭 · 고객", "협업 조건에 맞는 매물 1건이 있어요."]); // 이름 없음 → 종류만
    assert.deepEqual([by("chat").title, by("chat").text], ["채팅 · 새 메시지", "새 메시지 3건이 도착했어요."]);
    assert.ok(list.every((a) => !a.title.includes("현장동선") && !a.title.includes("체험")));
    assert.equal(by("match").target, "customer");
    assert.equal(by("newMatch").target, "property");
    assert.equal(by("share","customers").target, "customer");
    assert.equal(by("share","properties").target, "property");
    assert.equal(by("share","schedules").target, "schedule");
    assert.equal(by("share","schedules").href,"/schedules?scrollShare=s9");
    assert.equal(by("external").target, "customer");
    assert.equal(by("chat").target, "chat");
  });

  it("실제 협업 쌍 키(externalPairKey)로 고객·매물 양방향 모두 업체명이 표시된다", () => {
    const pairs = [
      { baseKind: "customer" as const, baseId: "c1", publicId: "pubP", counterpartShopName: "행복부동산" },
      { baseKind: "property" as const, baseId: "p1", publicId: "pubC", counterpartShopName: "하나공인" },
      { baseKind: "customer" as const, baseId: "c2", publicId: "pubQ" }, // 이름 없음
    ];
    const unseen = pairs.map((p, i) => ({
      baseKind: p.baseKind,
      baseId: p.baseId,
      publicId: p.publicId,
      key: externalPairKey(p.baseKind, p.baseId, p.publicId),
      since: 10 + i,
    }));
    const names = externalNameMap(pairs);
    assert.equal(names.size, 2);
    const list = withNames(team(), ext(unseen), [], { external: names });
    const title = (u: (typeof unseen)[number]) => list.find((a) => a.href === externalAlertHref(u))!.title;
    assert.equal(title(unseen[0]), "협업매칭 · 고객 · 행복부동산");
    assert.equal(title(unseen[1]), "협업매칭 · 매물 · 하나공인");
    assert.equal(title(unseen[2]), "협업매칭 · 고객");
    // 이름만 바뀌어도 알림 ID·링크는 같고 새 알림이 생기지 않는다
    const renamed = withNames(team(), ext(unseen), [], { external: externalNameMap([{ ...pairs[0], counterpartShopName: "새이름" }]) });
    assert.deepEqual(
      renamed.map((a) => a.id).sort(),
      list.map((a) => a.id).sort()
    );
  });

  it("상호는 저장되는 알림 상태에 넘기지 않는다(훅은 쌍 식별 필드만 적용)", () => {
    const hook = readFileSync("src/hooks/useExternalMatchAlerts.ts", "utf8");
    assert.match(hook, /plainPairs/);
    assert.match(hook, /applyExternalSnapshot\(userId, plainPairs, isExcluded\)/);
    assert.doesNotMatch(hook, /applyExternalSnapshot\(userId, res\.pairs/);
    assert.match(hook, /externalNameMap\(res\.pairs\)/);
  });

  it("협업·채팅 카드는 해당 업체명을 제목에 쓰고, 다른 업체·방과 섞이지 않는다", () => {
    const e2 = { baseKind: "property" as const, baseId: "p5", publicId: "pub2", key: "k2", since: 6 };
    const list = withNames(
      team(),
      ext([extItem, e2]),
      [
        { id: "a1", threadId: "t1", added: 1, at: 7 },
        { id: "a2", threadId: "t2", added: 2, at: 8 },
      ],
      {
        external: new Map([["k1", "행복부동산"]]),
        chat: new Map([["t2", "하나공인중개사사무소"]]),
      }
    );
    const title = (href: string) => list.find((a) => a.href === href)!.title;
    assert.equal(title(externalAlertHref(extItem)), "협업매칭 · 고객 · 행복부동산");
    assert.equal(title(externalAlertHref(e2)), "협업매칭 · 매물"); // 이름 없는 카드는 종류만
    assert.equal(title("/chat/t1"), "채팅 · 새 메시지");
    assert.equal(title("/chat/t2"), "채팅 · 새 메시지 · 하나공인중개사사무소");
  });

  it("상호만 바뀌어도 알림 ID·표시 이력·링크는 그대로다(새 알림이 생기지 않는다)", () => {
    const a = withNames(team(), ext([extItem]), [], { external: new Map([["k1", "가게A"]]) });
    const b = withNames(team(), ext([extItem]), [], { external: new Map([["k1", "가게B"]]) });
    assert.equal(a[0].id, b[0].id);
    assert.equal(a[0].href, b[0].href);
    assert.notEqual(a[0].title, b[0].title);
    // 큐는 같은 알림이면 순서를 유지하되 제목이 바뀌면 새 배열로 반영한다
    const merged = mergeQueue(a, b, new Set());
    assert.equal(merged.length, 1);
    assert.equal(merged[0].title, "협업매칭 · 고객 · 가게B");
  });

  it("업체명에 숨은 제어문자·긴 문자열·HTML 이 있어도 제목은 안전한 일반 텍스트다", () => {
    const list = withNames(team(), ext([extItem]), [], {
      external: new Map([["k1", "가".repeat(100) + String.fromCharCode(7)]]),
    });
    assert.ok(list[0].title.startsWith("협업매칭 · 고객 · 가"));
    assert.ok([...list[0].title].length <= "협업매칭 · 고객 · ".length + 31);
    assert.doesNotMatch(list[0].title, /\u0007/);
  });
});

describe("후보 생성", () => {
  it("매칭·공유·협업·채팅이 각자 고유 ID와 정확한 기존 링크를 가진다", () => {
    const list = build(
      team({ unseenMatchCustomer: ["c1::p1"], unseenShare: { customers: ["c9"], properties: [], navi: [] } }),
      ext([{ baseKind: "customer", baseId: "c2", publicId: "pub", key: "k1", since: 5 }]),
      [{ id: "a1", threadId: "t1", added: 2, at: 7 }]
    );
    assert.equal(list.length, 4);
    assert.equal(new Set(list.map((a) => a.id)).size, 4);
    const hrefs = list.map((a) => a.href);
    assert.ok(hrefs.includes(deepLinkForMatchPair("c1", "p1", "customer")));
    assert.ok(hrefs.includes(deepLinkForShareAlert("customers", "c9")));
    assert.ok(hrefs.includes(externalAlertHref({ baseKind: "customer", baseId: "c2", publicId: "pub" })));
    assert.ok(hrefs.includes("/chat/t1"));
    assert.equal(new Set(hrefs).size, 4);
  });

  it("같은 방의 여러 사건은 한 카드로 묶고 같은 링크는 한 번만", () => {
    const list = build(team(), ext(), [
      { id: "a3", threadId: "t1", added: 1, at: 9 },
      { id: "a4", threadId: "t1", added: 2, at: 10 },
      { id: "a5", threadId: "t2", added: 1, at: 11 },
    ]);
    assert.equal(list.length, 2);
    const t1 = list.find((a) => a.href === "/chat/t1")!;
    assert.deepEqual(t1.eventIds, ["a3", "a4"]);
    assert.match(t1.text, /3건/);
    const dup = build(team({ unseenShare: { customers: ["a", "a"], properties: [], navi: [] } }), ext());
    assert.equal(dup.length, 1);
  });

  it("문구에 이름·주소·메시지 본문이 들어가지 않는다", () => {
    const list = build(team({ unseenMatchCustomer: ["홍길동::서울시청"] }), ext());
    for (const a of list) assert.ok(!/홍길동|서울시청/.test(a.text));
  });

  it("같은 대상이 사라졌다 다시 생기면(발생 시각이 다르면) 다른 ID", () => {
    const a = build(team({ unseenShare: { customers: ["c"], properties: [], navi: [] }, alertSince: { "share:customers:c": 10 } }), ext());
    const b = build(team({ unseenShare: { customers: ["c"], properties: [], navi: [] }, alertSince: { "share:customers:c": 20 } }), ext());
    assert.notEqual(a[0].id, b[0].id);
  });
});

describe("안정 ID·초기화 게이트", () => {
  it("발생 시각이 없는 기존 알림도 재계산해도 ID 가 같다", () => {
    const t = team({ unseenShare: { customers: ["c"], properties: [], navi: [] }, unseenMatchCustomer: ["c::p"] });
    const a = buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: 1, shareMeta: metaOf(t) });
    const b = buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: 999, shareMeta: metaOf(t) });
    assert.deepEqual(a.map((x) => x.id).sort(), b.map((x) => x.id).sort());
  });

  it("초기화되지 않은 상태는 후보로 쓰지 않는다", () => {
    const t = team({
      matchSeeded: false,
      newMatchSeeded: false,
      shareSeeded: { customers: false, properties: false, navi: false },
      unseenShare: { customers: ["c"], properties: [], navi: [] },
      unseenMatchCustomer: ["c::p"],
      unseenNewMatchProperty: ["c::p"],
    });
    assert.equal(build(t, { ...ext([{ baseKind: "customer", baseId: "c", publicId: "p", key: "k", since: 1 }]), baselineDone: false }).length, 0);
  });

  it("새로고침 뒤 채팅 사건 번호가 다시 시작해도 이전 표시 이력과 겹치지 않는다", () => {
    const before = build(team(), ext(), [{ id: "m1a-1", threadId: "t", added: 1, at: 1 }])[0];
    const after = build(team(), ext(), [{ id: "m9z-1", threadId: "t", added: 1, at: 2 }])[0];
    assert.notEqual(before.id, after.id);
    assert.equal(mergeQueue([], [after], new Set([before.id])).length, 1, "새 사건은 표시");
    assert.equal(mergeQueue([], [before], new Set([before.id])).length, 0, "같은 사건은 재표시 안 함");
  });
});

describe("큐", () => {
  it("이미 보여 준 알림은 넣지 않고, 새 알림은 뒤에 합류하며 순서가 유지된다", () => {
    let q = mergeQueue([], [al("a"), al("b")], new Set());
    assert.deepEqual(q.map((x) => x.id), ["a", "b"]);
    q = mergeQueue(q, [al("a"), al("b"), al("c")], new Set());
    assert.deepEqual(q.map((x) => x.id), ["a", "b", "c"]);
    q = mergeQueue(q, [al("a"), al("b"), al("c")], new Set(["c"]));
    assert.deepEqual(q.map((x) => x.id), ["a", "b"]);
    assert.deepEqual(mergeQueue([], [al("z")], new Set(["z"])), []);
  });

  it("같은 대상(링크)은 큐에 중복되지 않고, 다른 곳에서 해제된 대기 알림은 빠진다", () => {
    const q = mergeQueue([al("a", "/same")], [al("a", "/same"), al("b", "/same")], new Set());
    assert.deepEqual(q.map((x) => x.id), ["a"]);
    assert.deepEqual(mergeQueue(q, [], new Set()), []);
  });

  it("내용이 같으면 같은 배열을 돌려준다", () => {
    const q = mergeQueue([], [al("a")], new Set());
    assert.equal(mergeQueue(q, [al("a")], new Set()), q);
  });

  it("앞 3개만 쌓이고 중간 카드를 닫으면 해당 카드만 빠져 다음 카드가 아래에 합류한다", () => {
    const q = [al("a"), al("b"), al("c"), al("d"), al("e")];
    assert.equal(MAX_VISIBLE_ALERTS, 3);
    assert.deepEqual(visibleAlerts(q).map(x=>x.id), ["a","b","c"]);
    const after = dismissAlert(q, "b");
    assert.deepEqual(visibleAlerts(after).map(x=>x.id), ["a","c","d"]);
    assert.deepEqual(visibleAlerts(dismissAlert(after, "a")).map(x=>x.id), ["c","d","e"]);
    assert.equal(dismissAlert(after, "b"), after);
  });

  it("표시 이력을 기록한 활성 3개는 재동기화에 남고 종료된 ID는 재표시하지 않는다", () => {
    const all = [al("a"),al("b"),al("c"),al("d"),al("e")];
    const shown = new Set(["a","b","c"]);
    const active = new Set(visibleAlerts(all).map(x=>x.id));
    const merged = mergeQueue(all,all,shown,active);
    assert.equal(merged,all);
    const after = dismissAlert(merged,"b");
    const joined = mergeQueue(after,all,shown,new Set(visibleAlerts(after).map(x=>x.id)));
    assert.deepEqual(joined.map(x=>x.id),["a","c","d","e"]);
    // 중간 건의 종료가 맨 위 순서를 바꾸지 않고, 맨 위 종료 뒤 다음이 올라온다
    assert.equal(visibleAlerts(joined)[0].id,"a");
    assert.equal(visibleAlerts(dismissAlert(joined,"a"))[0].id,"c");
  });

  it("큐 길이를 제한하되 한도 밖 대기 후보는 앞 카드가 끝나면 다시 합류한다", () => {
    const many = Array.from({ length: 50 }, (_, i) => al(`n${i}`));
    let q = mergeQueue([], many, new Set());
    assert.equal(q.length, 20);
    const shown = new Set<string>();
    const seen = new Set<string>();
    while (q.length > 0) {
      seen.add(q[0].id);
      shown.add(q[0].id);
      q = mergeQueue(dismissAlert(q, q[0].id), many, shown);
    }
    assert.equal(seen.size, 50, "표시하지 않은 알림이 누락되지 않는다");
  });

  it("이미 표시한 알림은 정리된 뒤 같은 후보로 다시 들어오지 않는다", () => {
    const shown = new Set(["a"]);
    assert.deepEqual(mergeQueue([], [al("a"), al("b")], shown).map((x) => x.id), ["b"]);
  });
});

describe("표시 이력", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it("계정별로 저장·복원하고 망가진 값은 빈 이력으로 본다", () => {
    const s = mem();
    saveShownHistory("u1", { a: 1 }, s);
    assert.deepEqual(loadShownHistory("u1", s), { a: 1 });
    assert.deepEqual(loadShownHistory("u2", s), {});
    s.setItem("realty_inapp_alert_shown_v1:u3", "{oops");
    assert.deepEqual(loadShownHistory("u3", s), {});
    s.setItem("realty_inapp_alert_shown_v1:u4", JSON.stringify({ a: "x", b: 2 }));
    assert.deepEqual(loadShownHistory("u4", s), { b: 2 });
    assert.deepEqual(loadShownHistory("u1", null), {});
  });

  it("기록은 한 번만, 정리는 사라진 알림 중 유예가 지난 것만", () => {
    const h = recordShown({}, "a", 100);
    assert.equal(recordShown(h, "a", 999), h);
    const hist = { keep: 0, gone: 0, recentGone: NOW + HISTORY_GRACE_MS };
    // 유예 안에서는 사라진 알림의 이력도 유지(동기화 지연으로 되살아나는 재표시 방지)
    const within = pruneHistory({ gone: NOW }, new Set(), NOW + HISTORY_GRACE_MS - 1);
    assert.deepEqual(Object.keys(within), ["gone"]);
    const out2 = pruneHistory(hist, new Set(["keep"]), NOW + HISTORY_GRACE_MS + 1);
    assert.deepEqual(Object.keys(out2), ["keep"].concat(Object.keys(out2).filter((k) => k === "recentGone")));
    assert.equal(pruneHistory({ k: 0 }, new Set(["k"]), NOW * 10).k, 0, "존재하는 알림 이력은 유지");
  });

  it("상한을 넘으면 존재하지 않는 오래된 것부터 줄인다", () => {
    const hist: Record<string, number> = {};
    for (let i = 0; i < HISTORY_MAX + 10; i++) hist[`h${i}`] = NOW + i;
    const out = pruneHistory(hist, new Set(["h0"]), NOW + 1);
    assert.equal(Object.keys(out).length, HISTORY_MAX);
    assert.ok("h0" in out);
    assert.ok(!("h1" in out));
  });
});

describe("매칭 배너 계정별 쌍 키(U5)", () => {
  const extItem = { baseKind: "customer" as const, baseId: "c2", publicId: "pub", key: externalPairKey("customer", "c2", "pub"), since: 5 };

  it("종류·방향·발생 시각이 달라도 같은 고객·매물 쌍은 같은 키다", () => {
    const a = build(team({ unseenMatchCustomer: ["c1::p1"], alertSince: { "match:c1::p1": 10 } }), ext());
    const b = build(
      team({ unseenNewMatchProperty: ["c1::p1"], unseenMatchCustomer: ["c1::p1"], alertSince: { "match:c1::p1": 99, "newMatch:c1::p1": 50 } }),
      ext()
    );
    const keys = new Set([...a, ...b].map((x) => x.bannerKey));
    assert.deepEqual([...keys], ["pair:c1::p1"]);
    assert.ok(new Set(b.map((x) => x.id)).size === b.length);
  });

  it("협업은 쌍 키 기준이고 발생 시각이 바뀌어도 같으며 채팅·공유에는 키가 없다", () => {
    const first = build(team(), ext([extItem]));
    const again = build(team(), ext([{ ...extItem, since: 777 }]));
    assert.notEqual(first[0].id, again[0].id);
    assert.equal(first[0].bannerKey, again[0].bannerKey);
    assert.equal(first[0].bannerKey, `ext:${extItem.key}`);
    const others = build(
      team({ unseenShare: { customers: ["c9"], properties: [], navi: [] } }),
      ext(),
      [{ id: "a1", threadId: "t1", added: 1, at: 7 }]
    );
    assert.ok(others.length === 2 && others.every((x) => x.bannerKey === undefined));
  });

  it("기존 로컬 표시 이력(발생 시각 포함 ID)을 쌍 키로 변환하고 채팅·공유는 변환하지 않는다", () => {
    const keys = legacyShownBannerKeys({
      "match:customer:c1::p1@10": 100,
      "newMatch:property:c1::p1@20": 50,
      [`ext:${extItem.key}@5`]: 70,
      "chat:t1@x": 1,
      "share:customers:c9@3": 2,
      "match:customer:broken@1": 3,
    });
    assert.deepEqual(keys, { "pair:c1::p1": 50, [`ext:${extItem.key}`]: 70 });
  });

  it("매칭 표시 이력은 후보가 비어도 1시간이 지나도 지우지 않는다", () => {
    const hist = { "match:customer:c1::p1@10": NOW, [`ext:${extItem.key}@5`]: NOW, "chat:t1@x": NOW };
    const out = pruneHistory(hist, new Set(), NOW + HISTORY_GRACE_MS * 5);
    assert.deepEqual(Object.keys(out).sort(), ["chat:t1@x", "match:customer:c1::p1@10", `ext:${extItem.key}@5`].sort());
  });

  it("상한은 제거 가능한 기록 안에서만 적용하고 매칭·채팅·미확인 공유는 보존한다", () => {
    const hist: Record<string, number> = {};
    for (let i = 0; i < HISTORY_MAX; i++) hist[`match:customer:c${i}::p${i}@1`] = NOW + i;
    for (let i = 0; i < 5; i++) hist[`chat:t${i}@x`] = NOW + 1_000 + i;
    for (let i = 0; i < 3; i++) hist[`share:customers:s${i}@1`] = NOW + 2_000 + i;
    for (let i = 0; i < 4; i++) hist[`old${i}`] = NOW + i;
    const out = pruneHistory(hist, new Set(), NOW + 1);
    assert.equal(Object.keys(out).length, HISTORY_MAX + 8, "보호 대상은 상한을 넘어도 유지");
    assert.ok(!Object.keys(out).some((k) => k.startsWith("old")), "제거 가능한 기록만 정리");
  });

  it("공유 이력은 서버 전체 목록에서 부재가 확인될 때만 유예 뒤 정리한다", () => {
    const hist = { "share:customers:c1@5": NOW, "share:properties:p1@5": NOW, "share:navi:n1@5": NOW };
    const later = NOW + HISTORY_GRACE_MS + 1;
    assert.deepEqual(Object.keys(pruneHistory(hist, new Set(), later)).sort(), Object.keys(hist).sort(), "근거 없음(첫 응답 전·실패·부분·계정 전환)");
    assert.deepEqual(Object.keys(pruneHistory(hist, new Set(), later, { shareAbsent: () => false })).sort(), Object.keys(hist).sort());
    const onlyCustomers = pruneHistory(hist, new Set(), later, { shareAbsent: (tab) => tab === "customers" });
    assert.deepEqual(Object.keys(onlyCustomers).sort(), ["share:navi:n1@5", "share:properties:p1@5"], "일부 종류만 전체 조회 성공");
    assert.ok(pruneHistory(hist, new Set(), NOW + 1000, { shareAbsent: () => true }) === hist, "1시간 유예 안에서는 유지");
    assert.deepEqual(Object.keys(pruneHistory(hist, new Set(["share:customers:c1@5"]), later, { shareAbsent: () => true })), ["share:customers:c1@5"], "대기·표시 중 카드 보호");
  });

  it("채팅 이력은 큐가 비어도 1시간이 지나도 지우지 않는다", () => {
    const hist = { "chat:t1@a": NOW, "chat:t2@b": NOW };
    assert.ok(pruneHistory(hist, new Set(), NOW + HISTORY_GRACE_MS * 10, { shareAbsent: () => true }) === hist);
  });

  it("공유 이력 ID 를 종류와 항목 ID 로 해석한다", () => {
    assert.deepEqual(parseShareAlertId("share:navi:abc-1@10"), { tab: "navi", id: "abc-1" });
    assert.deepEqual(parseShareAlertId(`share:navi:${OWNER}:g0:abc-1@10`), { tab: "navi", id: "abc-1" }, "소유자·세대가 들어간 현재 형식");
    assert.deepEqual(parseShareAlertId(`share:customers:${OWNER}:g12:id:with:colon@10`), { tab: "customers", id: "id:with:colon" });
    assert.equal(parseShareAlertId("share:bad:x@1"), null);
    assert.equal(parseShareAlertId("chat:t@1"), null);
  });
});

describe("제스처", () => {
  it("짧은 탭은 이동, 좌우 및 위쪽 쓸기는 닫기, 아래와 짧은 드래그는 이동하지 않음", () => {
    assert.equal(classifyGesture({ dy: 0, dx: 0, elapsedMs: 80 }), "tap");
    assert.equal(classifyGesture({ dy: -8, dx: 4, elapsedMs: 80 }), "tap");
    assert.equal(classifyGesture({ dy: 2, dx: 40, elapsedMs: 300 }), "dismiss");
    assert.equal(classifyGesture({ dy: 2, dx: 20, elapsedMs: 20 }), "dismiss", "빠른 우측 쓸기");
    assert.equal(classifyGesture({ dy: 2, dx: 36, elapsedMs: 600 }), "dismiss");
    assert.equal(classifyGesture({ dy: 0, dx: 20, elapsedMs: 600 }), "none");
    assert.equal(classifyGesture({ dy: -50, dx: 6, elapsedMs: 100 }), "dismiss");
    assert.equal(classifyGesture({ dy: 30, dx: 5, elapsedMs: 100 }), "none");
    assert.equal(classifyGesture({ dy: 2, dx: -80, elapsedMs: 100 }), "dismiss");
    assert.equal(classifyGesture({ dy: 80, dx: 45, elapsedMs: 100 }), "none");
    assert.equal(classifyGesture({ dy: Number.NaN, dx: 0, elapsedMs: 100 }), "tap");
    assert.equal(classifyGesture({ dy: 2, dx: -20, elapsedMs: 20 }), "dismiss");
    assert.equal(classifyGesture({ dy: -24, dx: 4, elapsedMs: 600 }), "dismiss");
    assert.equal(classifyGesture({ dy: -16, dx: 0, elapsedMs: 20 }), "dismiss");
    assert.equal(classifyGesture({ dy: -12, dx: 0, elapsedMs: 600 }), "none");
    assert.equal(classifyGesture({ dy: 100, dx: 20, elapsedMs: 10 }), "none");
    assert.equal(alertSwipeDirection(-80, -10), "left");
    assert.equal(alertSwipeDirection(80, -10), "right");
    assert.equal(alertSwipeDirection(10, -50), "up");
    assert.equal(alertSwipeDirection(10, 50), null);

  });
});

describe("표시 화면", () => {
  it("관리자·로그인·가입에서는 숨긴다", () => {
    for (const p of ["/admin", "/admin/users", "/login", "/signup"]) assert.equal(alertsHiddenOnPath(p), true, p);
    for (const p of ["/", "/customers", "/properties", "/customers/new", "/properties/new", "/properties/p1", "/chat", "/chat/t1", "/customers/c1", "/navi", "/schedules", "/schedules/new", "/account", "/adminx"]) assert.equal(alertsHiddenOnPath(p), false, p);
  });
});

describe("표시 기록 조건", () => {
  const ok = { hasHead: true, mounted: true, hiddenPath: false, docVisible: true };
  it("카드가 실제로 그려진 상태에서만 기록한다", () => {
    assert.equal(canRecordShown(ok), true);
    for (const k of ["hasHead", "mounted", "docVisible"] as const) assert.equal(canRecordShown({ ...ok, [k]: false }), false, k);
    assert.equal(canRecordShown({ ...ok, hiddenPath: true }), false);
  });
});

describe("실제 순차 입장과 공통 최상단 위치", () => {
  const q = [al("a"), al("b"), al("c"), al("d"), al("e")];
  const ids = (cards: readonly InAppAlert[]) => cards.map((card) => card.id);
  it("첫 카드는 즉시, 두 번째부터 320ms 간격을 두고 실제 한 장씩 최대 3장", () => {
    const empty = EMPTY_ALERT_ADMISSION;
    assert.deepEqual(admittedAlerts(q, empty), []);
    assert.deepEqual(nextAlertAdmission(q, empty, 1000, true), {id:"a", delayMs:0});
    const first = admitNextAlert(q, empty, "a", 1000);
    assert.deepEqual(ids(admittedAlerts(q, first)), ["a"]);
    assert.deepEqual(nextAlertAdmission(q, first, 1100, true), {id:"b", delayMs:220});
    assert.equal(admitNextAlert(q, first, "b", 1319), first);
    const second = admitNextAlert(q, first, "b", 1320);
    assert.deepEqual(ids(admittedAlerts(q, second)), ["a","b"]);
    assert.equal(ALERT_ENTER_INTERVAL_MS, 320);
    const third = admitNextAlert(q, second, "c", 1640);
    assert.deepEqual(ids(admittedAlerts(q, third)), ["a","b","c"]);
    assert.equal(nextAlertAdmission(q, third, 3000, true), null);
    assert.equal(AUTO_HIDE_MS, 5000);
  });
  it("중간 닫기는 기존 두 장을 유지하고 대기 카드를 맨 아래에 추가한다", () => {
    let a = admitNextAlert(q, EMPTY_ALERT_ADMISSION, "a", 0);
    a = admitNextAlert(q, a, "b", 320);
    a = admitNextAlert(q, a, "c", 640);
    const after = dismissAlert(q, "b");
    assert.deepEqual(ids(admittedAlerts(after, a)), ["a","c"]);
    assert.deepEqual(nextAlertAdmission(after, a, 800, true), {id:"d",delayMs:160});
    a = admitNextAlert(after, a, "d", 960);
    assert.deepEqual(ids(admittedAlerts(after, a)), ["a","c","d"]);
    const afterHead = dismissAlert(after, "a");
    assert.deepEqual(ids(admittedAlerts(afterHead, a)), ["c","d"]);
    a = admitNextAlert(afterHead, a, "e", 5000);
    assert.deepEqual(ids(admittedAlerts(afterHead, a)), ["c","d","e"]);
  });
  it("숨김 경로/백그라운드에서는 예약 중단, 미표시 알림 이력 기록 없음", () => {
    let state = admitNextAlert(q, EMPTY_ALERT_ADMISSION, "a", 0);
    assert.equal(nextAlertAdmission(q, state, 400, false), null);
    const history = admittedAlerts(q,state).reduce((h, card) => recordShown(h,card.id,1000), {});
    assert.deepEqual(Object.keys(history), ["a"]);
    const kept = mergeQueue(q, q, new Set(Object.keys(history)), new Set(["a"]));
    assert.equal(kept.length,5);
    const afterHidden = dismissAlert(kept,"a");
    assert.deepEqual(ids(admittedAlerts(afterHidden,state)),[]);
    assert.deepEqual(nextAlertAdmission(afterHidden,state,500,true),{id:"b",delayMs:0});
    state = admitNextAlert(afterHidden,state,"b",500);
    assert.deepEqual(ids(admittedAlerts(afterHidden,state)),["b"]);
  });
  it("대기 대상이 취소되면 오래된 예약은 입장시키지 않는다", () => {
    const state = admitNextAlert(q, EMPTY_ALERT_ADMISSION,"a",0);
    const after = dismissAlert(q,"b");
    assert.equal(admitNextAlert(after,state,"b",320),state);
    assert.deepEqual(nextAlertAdmission(after,state,320,true),{id:"c",delayMs:0});
    assert.deepEqual(ids(admittedAlerts(after,admitNextAlert(after,state,"c",320))),["a","c"]);
  });
  it("공통 알림 호스트는 헤더·스크롤 측정 없이 안전영역 +8px에 고정되고 실제 입장한 카드만 기록", () => {
    const banner = readFileSync("src/components/AlertBanner.tsx","utf8");
    assert.equal(ALERT_STACK_TOP, "calc(env(safe-area-inset-top, 0px) + 8px)");
    assert.match(banner, /data-alert-overlay className="[^"]*fixed inset-x-0[^"]*" style=\{\{ top: ALERT_STACK_TOP \}\}/);
    assert.doesNotMatch(banner, /useHeaderBottom|ResizeObserver|getBoundingClientRect|data-alert-anchor/);
    assert.match(banner, /const cards = useAlertAdmission\(queue, eligible, prefsReady, claimBanner, dropLost, deferAlert, canAdmitRecovered, d1Control, d1\.ready\)/);
    assert.match(banner, /const d1Control = useMemo<DeviceAdmissionControl \| null>\(\(\) => \{\s+if \(!d1Active\) return null;/);
    assert.match(banner, /return !!card\.chatKeys \|\| card\.kind === "share" \|\| card\.kind === "external" \|\| isInternalAckCard\(card\)/);
    // 실제 for 본문: D1 내부 매칭 카드는 기기 이력 확정(confirmedShownRef) 전에는 건너뛰고, 그 외에만 recordShown
    const recordLoop = banner.match(/for \(const card of cards\) \{([^{}]*?)\r?\n    \}\r?\n    if \(next !== history\)/);
    assert.ok(recordLoop, "표시 이력 기록 for 본문을 찾을 수 없음");
    const loopBody = recordLoop[1];
    assert.match(loopBody, /if \(d1Active && isDeviceBanner\(card\) && !confirmedShownRef\.current\.has\(card\.id\)\) continue;/);
    assert.match(loopBody, /for \(const key of card\.chatKeys \?\? \[card\.id\]\) next = recordShown\(next, key, Date\.now\(\)\);/);
    assert.ok(
      loopBody.indexOf("confirmedShownRef.current.has(card.id)") < loopBody.indexOf("recordShown("),
      "D1 방어가 recordShown 보다 먼저여야 한다"
    );
    assert.doesNotMatch(banner, /for \(const card of cards\) next = recordShown/);
    assert.match(banner, /paused=\{paused \|\| index !== 0\}/);
    assert.match(banner, /paused=\{!visible\}/);
    const css = readFileSync("src/app/globals.css","utf8");
    assert.match(css, /\.alert-stack-row\[data-exiting="true"\]\s*\{\s*grid-template-rows: 0fr/);
  });
});

// ---------------------------------------------------------------------------
// ALERT-MULTI 2단계 — 여러 기기 중복 방지(서버 선점 요청·후보·큐·이관)
// ---------------------------------------------------------------------------
import {
  bannerClaimKey,
  buildShareClaim,
  createClaimErrorTracker,
  decideClaimRetry,
  interpretClaimResponse,
  parseBannerClaim,
  pruneClaimErrorTracker,
  trackerForEpoch,
} from "./inAppBannerClaim.ts";
import { chatClaimOf, legacyShareAlertId } from "./inAppAlerts.ts";

describe("서버 선점 요청 형식(ALERT-MULTI 2단계)", () => {
  it("공유 요청: 소유자 UUID·항목 ID·세대 0 이상만, 알 수 없는 필드(본문·이름·전화)는 버린다", () => {
    const c = parseBannerClaim({ type: "share", kind: "customers", ownerId: OWNER.toUpperCase(), itemId: "c-1", generation: 2, name: "홍길동", phone: "010", body: "x" });
    assert.deepEqual(c, { type: "share", kind: "customers", ownerId: OWNER, itemId: "c-1", generation: 2 });
    for (const bad of [
      { type: "share", kind: "other", ownerId: OWNER, itemId: "c", generation: 1 },
      { type: "share", kind: "navi", ownerId: "not-uuid", itemId: "c", generation: 1 },
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "", generation: 1 },
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "x".repeat(201), generation: 1 },
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "c", generation: -1 },
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "c" }, // 세대 필드 없음 = 미확정
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "c", generation: null },
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "c", generation: 1.5 },
      { type: "share", kind: "navi", ownerId: OWNER, itemId: "c", generation: "2" },
      null, [], "x", { type: "unknown" },
    ]) assert.equal(parseBannerClaim(bad), null);
    // 038·040 이전부터 공유된 행의 서버 세대 0 은 유효하다
    assert.deepEqual(parseBannerClaim({ type: "share", kind: "customers", ownerId: OWNER, itemId: "c-0", generation: 0 }), { type: "share", kind: "customers", ownerId: OWNER, itemId: "c-0", generation: 0 });
  });

  it("채팅 요청: 방·메시지 UUID 와 마이크로초 UTC 시각 문자열만 — 밀리초 형식·Date 변환값은 거절", () => {
    assert.deepEqual(parseBannerClaim({ type: "chat", threadId: THREAD, at: AT1, messageId: MSG_A }), { type: "chat", threadId: THREAD, at: AT1, messageId: MSG_A });
    for (const at of ["2026-12-17T01:02:03.123Z", "2026-12-17T01:02:03Z", "2026-12-17 01:02:03.123456+00", "2026-12-17T01:02:03.123456+09:00", 1766000000000]) {
      assert.equal(parseBannerClaim({ type: "chat", threadId: THREAD, at, messageId: MSG_A }), null);
    }
    assert.equal(parseBannerClaim({ type: "chat", threadId: "x", at: AT1, messageId: MSG_A }), null);
    assert.equal(parseBannerClaim({ type: "chat", threadId: THREAD, at: AT1, messageId: "x" }), null);
  });

  it("세대 필드·소유자를 모르는 공유(구 DB)는 선점 요청을 만들지 않고, 세대 0 은 유효한 값으로 요청한다", () => {
    assert.equal(buildShareClaim("customers", "c", undefined), null);
    assert.equal(buildShareClaim("customers", "c", { ownerId: OWNER }), null, "세대 필드 없음 = 미확정");
    assert.equal(buildShareClaim("customers", "c", { ownerId: OWNER, generation: null }), null);
    assert.deepEqual(buildShareClaim("customers", "c", { ownerId: OWNER, generation: 0 }), { type: "share", kind: "customers", ownerId: OWNER, itemId: "c", generation: 0 });
    assert.equal(buildShareClaim("customers", "c", { ownerId: null, generation: 3 }), null);
    assert.deepEqual(buildShareClaim("navi", "s", { ownerId: OWNER, generation: 3 }), { type: "share", kind: "navi", ownerId: OWNER, itemId: "s", generation: 3 });
  });

  it("응답 해석: 200 won/lost 와 409 rejected 만 결과 — 그 밖(네트워크·500·503·형식 오류)은 error 이며 승인으로 취급하지 않는다", () => {
    assert.equal(interpretClaimResponse(200, { ok: true, result: "won" }), "won");
    assert.equal(interpretClaimResponse(200, { ok: true, result: "lost" }), "lost");
    assert.equal(interpretClaimResponse(409, { ok: false, result: "rejected" }), "rejected");
    for (const [s, j] of [[200, { ok: true }], [200, { ok: false, result: "won" }], [200, null], [401, { ok: false }], [500, { ok: false }], [503, { ok: false }], [409, { ok: false }]] as const) {
      assert.equal(interpretClaimResponse(s, j), "error");
    }
  });

  it("요청 키는 세대·위치가 다르면 다르다(동시 호출 병합이 새 건을 삼키지 않는다)", () => {
    const a = parseBannerClaim({ type: "chat", threadId: THREAD, at: AT1, messageId: MSG_A })!;
    const b = parseBannerClaim({ type: "chat", threadId: THREAD, at: AT2, messageId: MSG_A })!;
    assert.notEqual(bannerClaimKey(a), bannerClaimKey(b));
    const s1 = buildShareClaim("customers", "c", { ownerId: OWNER, generation: 1 })!;
    const s2 = buildShareClaim("customers", "c", { ownerId: OWNER, generation: 2 })!;
    assert.notEqual(bannerClaimKey(s1), bannerClaimKey(s2));
  });
});

describe("공유·채팅 후보의 선점 요청(ALERT-MULTI 2단계)", () => {
  const sharedTeam = team({ unseenShare: { customers: ["c1"], properties: [], navi: ["s1"] }, alertSince: { "share:customers:c1": 10, "share:navi:s1": 20 } });
  const meta = new Map<string, ShareMeta>([
    ["customers:c1", { ownerId: OWNER, generation: 2 }],
    ["navi:s1", { ownerId: OWNER, generation: 1 }],
  ]);

  it("메타가 있으면 소유자·세대가 후보 ID 와 선점 요청에 붙고 링크·문구는 기존과 같다", () => {
    const out = buildInAppCandidates({ team: sharedTeam, external: ext(), chatEvents: [], now: NOW, shareMeta: meta });
    const c1 = out.find((a) => a.href === deepLinkForShareAlert("customers", "c1"))!;
    assert.equal(c1.id, `share:customers:${OWNER}:g2:c1@10`);
    assert.equal(c1.legacyId, "share:customers:c1@10");
    assert.deepEqual(c1.serverClaim, { type: "share", kind: "customers", ownerId: OWNER, itemId: "c1", generation: 2 });
    assert.deepEqual([c1.title, c1.text], ["신규 팀공유 · 고객", "팀원이 고객 1건을 공유했어요."]);
    assert.equal(out.every((a) => a.serverClaim !== undefined), true);
  });

  it("이번 세션 목록으로 확인되지 않은 공유(메타 없음)는 복원 상태만으로 먼저 표시하지 않는다", () => {
    const partial = new Map([["navi:s1", { ownerId: OWNER, generation: 1 }]]) as ReadonlyMap<string, ShareMeta>;
    const out = buildInAppCandidates({ team: sharedTeam, external: ext(), chatEvents: [], now: NOW, shareMeta: partial });
    assert.deepEqual(out.map((a) => a.id), [`share:navi:${OWNER}:g1:s1@20`]);
  });

  it("서버 세대·소유자가 없는 새 클라이언트는 로컬 승인으로 표시하지 않는다 — 메타 생략·세대 필드 없음·소유자 없음", () => {
    const t = team({ unseenShare: { customers: ["c1"], properties: [], navi: [] } });
    const none = (shareMeta?: ReadonlyMap<string, ShareMeta>) => buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: NOW, shareMeta });
    assert.equal(none().length, 0, "shareMeta 생략");
    assert.equal(none(new Map([["customers:c1", { ownerId: OWNER, generation: null }]])).length, 0, "세대 필드 없음(미확정)");
    assert.equal(none(new Map([["customers:c1", { ownerId: null, generation: 2 }]])).length, 0, "소유자 없음");
  });

  it("서버 행의 기존 공유 세대 0 은 유효한 값이라 선점 후보가 된다(필드 없음과 구분)", () => {
    const t = team({ unseenShare: { customers: ["c1"], properties: [], navi: [] } });
    const out = buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: NOW, shareMeta: new Map([["customers:c1", { ownerId: OWNER, generation: 0 }]]) });
    assert.equal(out.length, 1);
    assert.deepEqual(out[0].serverClaim, { type: "share", kind: "customers", ownerId: OWNER, itemId: "c1", generation: 0 });
    // 0→1 재공유는 다른 세대 = 다른 카드 ID
    const again = buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: NOW, shareMeta: new Map([["customers:c1", { ownerId: OWNER, generation: 1 }]]) });
    assert.notEqual(again[0].id, out[0].id);
  });

  it("구 표시 이력(소유자·세대 없는 ID)은 로컬에 보존되고 후보의 legacyId 로만 대응한다 — 서버 선점으로 이관하는 함수는 없다", () => {
    const src = readFileSync("src/lib/inAppAlerts.ts", "utf8");
    assert.doesNotMatch(src, /migratableShareClaims/);
    assert.equal(legacyShareAlertId("navi", "s1", 20), "share:navi:s1@20");
    const out = buildInAppCandidates({ team: sharedTeam, external: ext(), chatEvents: [], now: NOW, shareMeta: meta });
    const history = { "share:customers:c1@10": 1000 }; // 예전 로컬 이력
    const shown = new Set(Object.keys(history));
    for (const c of out) if (c.legacyId && history[c.legacyId as keyof typeof history] !== undefined) shown.add(c.id);
    const queue = mergeQueue([], out, shown);
    assert.deepEqual(queue.map((q) => q.href), [deepLinkForShareAlert("navi", "s1")], "예전에 표시한 건만 첫 화면에서 재생되지 않는다");
    // 이력 정리는 구·신 형식 모두 같은 항목으로 해석하되 부재 확인 전에는 보존한다
    assert.deepEqual(Object.keys(pruneHistory(history, new Set(), NOW + HISTORY_GRACE_MS + 1)), ["share:customers:c1@10"]);
  });

  it("재공유(세대 증가)는 새 발생 시각으로 새 ID 가 된다 — 같은 링크라도 이전 표시 이력과 겹치지 않는다", () => {
    const first = buildInAppCandidates({ team: sharedTeam, external: ext(), chatEvents: [], now: NOW, shareMeta: meta });
    const again = buildInAppCandidates({
      team: { ...sharedTeam, alertSince: { ...sharedTeam.alertSince, "share:customers:c1": 99 } },
      external: ext(), chatEvents: [], now: NOW,
      shareMeta: new Map([...meta, ["customers:c1", { ownerId: OWNER, generation: 3 }]]),
    });
    const a = first.find((c) => c.id.startsWith("share:customers:"))!;
    const b = again.find((c) => c.id.startsWith("share:customers:"))!;
    assert.notEqual(a.id, b.id);
    assert.equal(a.href, b.href);
    const shown = new Set([a.id]);
    assert.equal(mergeQueue([], again, shown).some((q) => q.id === b.id), true, "이전 세대의 표시 이력이 재공유 카드를 막지 않는다");
  });

  it("채팅: 같은 방 사건 묶음은 가장 최신 위치로 선점하고, 위치가 없는 사건뿐이면 카드를 만들지 않는다(로컬 승인 없음)", () => {
    const e = (id: string, position?: { at: string; messageId: string }): ChatEvent => ({ id, threadId: "t1", added: 1, at: 5, ...(position ? { position } : {}) });
    assert.equal(chatClaimOf("t1", [e("e1")]), null);
    const claim = chatClaimOf(THREAD, [
      { id: "e1", threadId: THREAD, added: 1, at: 5, position: { at: AT2, messageId: MSG_A } },
      { id: "e2", threadId: THREAD, added: 1, at: 6, position: { at: AT1, messageId: MSG_B } },
      { id: "x", threadId: "other", added: 1, at: 7, position: { at: "2099-01-01T00:00:00.000000Z", messageId: MSG_B } },
    ]);
    assert.deepEqual(claim, { type: "chat", threadId: THREAD, at: AT2, messageId: MSG_A }, "마이크로초 한 칸 차이도 더 최신으로 본다");
    const cards = build(team(), ext(), [{ id: "e1", threadId: THREAD, added: 1, at: 5, position: { at: AT1, messageId: MSG_A } }]);
    assert.deepEqual(cards[0].serverClaim, { type: "chat", threadId: THREAD, at: AT1, messageId: MSG_A });
    assert.equal(cards[0].href, `/chat/${THREAD}`);
    assert.equal(cards[0].id, `chat:${THREAD}@e1#${AT1}|${MSG_A}`, "카드 ID 에 최신 메시지 위치가 들어 있다");
    const noPos = buildInAppCandidates({ team: team(), external: ext(), chatEvents: [{ id: "e1", threadId: "t1", added: 1, at: 5 }], now: NOW });
    assert.equal(noPos.length, 0, "위치 없는 사건은 후보 없음(배지·읽음은 별개)");
  });

  const E1: ChatEvent = { id: "e1", threadId: THREAD, added: 1, at: 5, position: { at: AT1, messageId: MSG_A } };
  const E2: ChatEvent = { id: "e2", threadId: THREAD, added: 1, at: 6, position: { at: AT2, messageId: MSG_B } };
  const ID1 = `chat:${THREAD}@e1#${AT1}|${MSG_A}`;
  const ID2 = `chat:${THREAD}@e1#${AT2}|${MSG_B}`; // 묶음의 첫 사건 e1 + 최신 위치(e2)

  it("같은 링크의 대기 카드에 새 위치가 생기면 새 위치의 새 카드가 되고, 이전 위치의 늦은 승패는 새 카드를 건드리지 못한다", () => {
    let queue = mergeQueue([], build(team(), ext(), [E1]), new Set());
    assert.equal(queue[0].id, ID1);
    // 아직 입장 전(활성 아님)인 대기 카드에 새 수신 → 새 위치의 카드로 교체(이전 위치로 새 수신을 대신 선점하지 않는다)
    queue = mergeQueue(queue, build(team(), ext(), [E1, E2]), new Set());
    assert.equal(queue.length, 1);
    assert.equal(queue[0].id, ID2);
    assert.deepEqual(queue[0].eventIds, ["e1", "e2"]);
    assert.deepEqual(queue[0].serverClaim, { type: "chat", threadId: THREAD, at: AT2, messageId: MSG_B });
    // 이전 위치(ID1)의 늦은 선점 결과가 lost 로 와서 ID1 을 제거하려 해도 새 카드는 그대로다
    assert.equal(dismissAlert(queue, ID1).length, 1);
    assert.equal(dismissAlert(queue, ID1)[0].id, ID2);
  });

  it("이미 입장한 카드는 새 위치를 흡수하지 않는다 — 자기 사건만 소비하고 끝난 뒤 남은 새 수신이 새 카드가 된다", () => {
    let queue = mergeQueue([], build(team(), ext(), [E1]), new Set());
    const active = new Set([queue[0].id]);
    queue = mergeQueue(queue, build(team(), ext(), [E1, E2]), new Set([ID1]), active);
    assert.equal(queue.length, 1);
    assert.equal(queue[0].id, ID1, "표시 중인 카드는 그대로");
    assert.deepEqual(queue[0].eventIds, ["e1"], "이 카드가 끝나면 e1 만 소비");
    queue = dismissAlert(queue, ID1);
    queue = mergeQueue(queue, build(team(), ext(), [E2]), new Set([ID1]));
    assert.equal(queue.length, 1);
    assert.equal(queue[0].id, `chat:${THREAD}@e2#${AT2}|${MSG_B}`);
    assert.deepEqual(queue[0].serverClaim, { type: "chat", threadId: THREAD, at: AT2, messageId: MSG_B });
  });

  it("개수가 그대로여도 위치가 전진하면 새 카드 ID — 같은 방의 다른 메시지는 다른 카드", () => {
    const a = build(team(), ext(), [{ ...E1, id: "x1" }]);
    const b = build(team(), ext(), [{ ...E2, id: "x1" }]);
    assert.notEqual(a[0].id, b[0].id);
    assert.equal(a[0].href, b[0].href);
  });
});

describe("AlertBanner 선점 연결(ALERT-MULTI 2단계 소스 계약)", () => {
  const banner = readFileSync("src/components/AlertBanner.tsx", "utf8");
  it("구 표시 이력을 로컬 시각 비교로 서버 선점에 이관하지 않고 legacyId 로 재생만 막는다", () => {
    assert.doesNotMatch(banner, /migratableShareClaims|getShareGenRecord/);
    assert.match(banner, /c\.legacyId && hist\[c\.legacyId\] !== undefined/);
  });

  it("선점 요청은 계정·epoch 를 fetch 직전과 응답 직후에 비교하고 유한 시간 제한을 둔다", () => {
    const claim = readFileSync("src/lib/inAppBannerClaim.ts", "utf8");
    assert.match(claim, /CLAIM_TIMEOUT_MS/);
    assert.match(claim, /signal: controller\.signal/);
    const beforeFetch = claim.slice(claim.indexOf("getAccessToken"), claim.indexOf("await fetch("));
    assert.match(beforeFetch, /getAuthEpoch\(\) !== epoch \|\| auth\.peekCurrentUser\(\)\?\.id !== uid/, "fetch 직전 재확인");
    const afterFetch = claim.slice(claim.indexOf("await fetch("));
    assert.match(afterFetch, /getAuthEpoch\(\) !== epoch \|\| auth\.peekCurrentUser\(\)\?\.id !== uid/, "응답 직후 재확인");
    const route = readFileSync("src/app/api/alerts/banner-claim/route.ts", "utf8");
    assert.match(route, /readBodyLimited\(request, BODY_MAX_BYTES\)/);
    assert.doesNotMatch(route, /request\.json\(\)/);
  });

  it("공유·채팅은 서버 선점, 매칭은 기존 claimMatchBanner 를 유지하고 승패 콜백이 새 카드를 유실하지 않는다", () => {
    assert.match(banner, /claimServerBanner\(uid, alert\.serverClaim, epoch\)/);
    const claimSrc = readFileSync("src/lib/inAppBannerClaim.ts", "utf8");
    assert.doesNotMatch(claimSrc, /authModule/, "전역 auth 모듈 캐시 없음");
    assert.doesNotMatch(claimSrc, /^import .*["']\.\/auth["']/m, "서버도 쓰는 파일이라 정적 auth import 금지");
    assert.match(claimSrc, /`\$\{uid\}\|\$\{epoch\}\|\$\{bannerClaimKey\(claim\)\}`/, "진행 중 키에 호출부 epoch");
    assert.match(claimSrc, /claim: ServerBannerClaim, epoch: number/, "epoch 는 필수 인자");
    assert.match(banner, /claimMatchBanner\(uid, alert\.bannerKey!\)/);
    assert.match(banner, /\(card\?\.bannerKey \|\| card\?\.serverClaim\) && !wonRef\.current\.has\(card\.id\)/);
    // 오프라인·응답 손실(error)은 승인으로 바꾸지 않는다 — 판정은 순수 함수 decideClaimRetry 가 한다(2-C)
    assert.match(banner, /decideClaimRetry\(erroredBefore, result\)/);
    assert.match(banner, /case "defer": return "error"/);
    // 진 카드는 이 카드의 사건만 소비한다. 표시되지 않은 카드는 로컬 표시 이력에 남기지 않는다(2-C)
    assert.match(banner, /target\?\.serverClaim && target\.eventIds\?\.length\) consumeUnreadEvents\(uid, target\.eventIds\)/);
    const dropLost = banner.slice(banner.indexOf("const dropLost"), banner.indexOf("const deferAlert"));
    assert.doesNotMatch(dropLost, /recordShown|saveShownHistory/, "dropLost 는 표시 이력을 만들지 않는다");
    assert.match(dropLost, /suppressedRef\.current\.add\(id\)/);
    // D1: 닫는 중인 카드(exiting)는 후보에서 빠져도 합류 목록에 더하고, joinable 은 D1 내부 매칭만 d1Ready 로 거른다. 기존 suppression·visibleAlerts 보호는 그대로
    assert.match(banner, /const exiting = d1Active\s+\? q\.filter\(\(a\) => pendingTimers\.current\.has\(a\.id\) && !joinable\.some\(\(j\) => j\.id === a\.id\)\)\s+: \[\];/);
    assert.match(banner, /prefsReady && !d1Active\s+\? candidates\s+: candidates\.filter\(/);
    // 내부 매칭은 새 방식에서도 계정 설정(전환 전 다른 기기의 읽음)을 받은 뒤에 합류·입장한다
    assert.match(banner, /\(d1Active && isDeviceBanner\(c\) \? d1Ready && \(!isInternalAckCard\(c\) \|\| prefsReady\) : prefsReady\)/);
    assert.match(banner, /isInternalAckReady\(uid\) && \(!isInternalAckCard\(a\) \|\| isUiPrefsReady\(uid\)\)/);
    assert.match(
      banner,
      /mergeQueue\(\s*q,\s*exiting\.length > 0 \? \[\.\.\.joinable, \.\.\.exiting\] : joinable,\s*shown,\s*new Set\(visibleAlerts\(q\)\.map\(\(a\) => a\.id\)\),\s*suppressedRef\.current\s*\)/
    );
    // 오류 뒤 재시도 매칭은 최신 설정을 다시 읽는다 / 원격 기록 선도착이 추적 중 후보를 지우지 않는다
    assert.match(banner, /retryMatchBanner\(uid, alert\.bannerKey!\)/);
    assert.match(banner, /bannerShown\[c\.bannerKey\] !== undefined && !tracked/);
    // 선점·복구 확정 뒤 입장 판정까지 원격 기록 선도착으로 제거하지 않는다
    assert.match(banner, /awaitingAdmitRef\.current\.has\(c\.id\)/);
    // 응답 대기 중 사라진 후보의 승리는 쓰지 않는다
    assert.match(banner, /latestRef\.current\.queue\.some\(\(a\) => a\.id === id\)\) \{\s+wonRef\.current\.add\(id\)/);
  });
});

// ---------------------------------------------------------------------------
// 2-C — 선점 오류 뒤 같은 사건의 재시도 lost 는 한 번 표시(복구). 서버 결과·표시 이력과 분리.
// ---------------------------------------------------------------------------
describe("선점 재시도 판정(2-C)", () => {
  it("처음부터 won → 표시, 처음부터 lost → 표시 0회(재시도 없음)", () => {
    assert.deepEqual(decideClaimRetry(false, "won"), { action: "admit", errored: false });
    assert.deepEqual(decideClaimRetry(false, "lost"), { action: "drop", errored: false });
  });

  it("오류 뒤 won → 표시, 오류 뒤 lost → 복구 표시 1회, 오류 뒤 rejected → 표시 0회", () => {
    assert.equal(decideClaimRetry(true, "won").action, "admit");
    assert.equal(decideClaimRetry(true, "lost").action, "recover");
    assert.equal(decideClaimRetry(true, "rejected").action, "drop");
    assert.equal(decideClaimRetry(false, "rejected").action, "drop");
  });

  it("오류가 반복되는 동안은 보류 — 오류만으로 표시하지 않고 오류 기록은 유지된다", () => {
    let errored = false;
    for (let i = 0; i < 4; i += 1) {
      const d = decideClaimRetry(errored, "error");
      assert.equal(d.action, "defer");
      errored = d.errored;
      assert.equal(errored, true);
    }
    // 반복 오류 뒤 lost → 복구 1회, 이어서 종결(오류 기록 해제)
    const done = decideClaimRetry(errored, "lost");
    assert.deepEqual(done, { action: "recover", errored: false });
  });

  it("서버 응답 해석은 200 lost 와 409 rejected 를 끝까지 구별한다", () => {
    assert.equal(interpretClaimResponse(200, { ok: true, result: "lost" }), "lost");
    assert.equal(interpretClaimResponse(409, { result: "rejected" }), "rejected");
    assert.equal(interpretClaimResponse(500, null), "error");
  });

  it("추적기는 인증 세대가 바뀌면 통째로 폐기하고, 활성 사건만 남긴다", () => {
    const t0 = createClaimErrorTracker(1);
    t0.events.set("chat|a", { errored: true });
    t0.events.set("chat|b", { errored: true });
    assert.equal(trackerForEpoch(t0, 1), t0, "같은 세대는 유지");
    const t1 = trackerForEpoch(t0, 2);
    assert.notEqual(t1, t0);
    assert.equal(t1.events.size, 0, "다른 인증 세대의 오류는 승계하지 않는다");
    pruneClaimErrorTracker(t0, new Set(["chat|b"]));
    assert.deepEqual([...t0.events.keys()], ["chat|b"], "종결·교체된 사건 정리");
  });

  it("같은 방의 새 메시지는 다른 사건 키 — 이전 사건의 오류가 새 사건으로 번지지 않는다", () => {
    const a = bannerClaimKey({ type: "chat", threadId: THREAD, at: AT1, messageId: MSG_A });
    const b = bannerClaimKey({ type: "chat", threadId: THREAD, at: AT2, messageId: MSG_B });
    assert.notEqual(a, b);
    const share1 = bannerClaimKey({ type: "share", kind: "properties", ownerId: THREAD, itemId: "p1", generation: 1 });
    const share2 = bannerClaimKey({ type: "share", kind: "properties", ownerId: THREAD, itemId: "p1", generation: 2 });
    assert.notEqual(share1, share2, "재공유(새 세대)는 별도 사건");
    const t = createClaimErrorTracker(1);
    t.events.set(a, { errored: true });
    assert.equal(t.events.get(b)?.errored ?? false, false);
  });
});

describe("실제 표시 이력과 재합류 억제 분리(2-C)", () => {
  const cand = (id: string): InAppAlert => ({ id, kind: "share", target: "property", title: "t", text: "x", href: `/p/${id}`, since: 1 });

  it("억제 대상은 shown 이력 없이도 큐에 다시 합류하지 않고, 억제를 풀면 합류한다", () => {
    const suppressed = new Set(["a"]);
    const q = mergeQueue([], [cand("a"), cand("b")], new Set(), new Set(), suppressed);
    assert.deepEqual(q.map((x) => x.id), ["b"]);
    assert.equal(suppressed.size, 1, "억제 집합을 변경하지 않는다");
    const again = mergeQueue([], [cand("a"), cand("b")], new Set(), new Set(), new Set());
    assert.deepEqual(again.map((x) => x.id), ["a", "b"]);
  });

  it("억제 인자를 생략하면 기존 동작과 같다", () => {
    const base = mergeQueue([], [cand("a")], new Set());
    assert.deepEqual(base.map((x) => x.id), ["a"]);
    assert.equal(mergeQueue(base, [cand("a")], new Set()), base, "변화 없으면 같은 배열");
  });
});

it("팀원 매물 문구만 갱신하고 배너 키, 링크, 역방향과 사이트내 매칭은 유지한다", () => {
  const pair = "c::p";
  const inputs = { team: team({ unseenMatchCustomer: [pair] }), external: ext(), chatEvents: [], now: NOW };
  const before = buildInAppCandidates(inputs);
  const teamPropertyPairs = new Set([pair]);
  const after = buildInAppCandidates({ ...inputs, teamPropertyPairs });
  assert.equal(before[0].title, "새 매칭 · 고객");
  assert.deepEqual(after, [{ ...before[0], title: "새 매칭 · 팀원 매물", text: "내 고객 조건에 맞는 팀원 매물 1건이 있어요." }]);
  assert.deepEqual(mergeQueue(before, after, new Set()), after);
  assert.deepEqual(mergeQueue([], after, new Set([before[0].id])), []);
  for (const state of [team({ unseenMatchProperty: [pair] }), team({ unseenNewMatchCustomer: [pair] })]) {
    assert.deepEqual(buildInAppCandidates({ ...inputs, team: state, teamPropertyPairs }),
      buildInAppCandidates({ ...inputs, team: state }));
  }
});
