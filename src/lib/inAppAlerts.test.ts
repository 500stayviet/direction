import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deepLinkForMatchPair, deepLinkForShareAlert } from "./alertMessaging.ts";
import { readFileSync } from "node:fs";
import { emptyExternalState, externalAlertHref, externalNameMap, externalPairKey, type ExternalAlertState } from "./externalMatchAlerts.ts";
import type { AlertState } from "./teamAlerts.ts";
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
const build = (t: AlertState, e: ExternalAlertState, c: ChatEvent[] = []) => buildInAppCandidates({ team: t, external: e, chatEvents: c, now: NOW });
const al = (id: string, href = `/x/${id}`): InAppAlert => ({ id, kind: "share", target: "customer", title: "신규 팀공유 · 고객", text: "t", href, since: 1 });

describe("제목·본문·상대 업체명(8-23)", () => {
  const withNames = (t: AlertState, e: ExternalAlertState, c: ChatEvent[], names: Parameters<typeof buildInAppCandidates>[0]["names"]) =>
    buildInAppCandidates({ team: t, external: e, chatEvents: c, now: NOW, names });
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
    const a = buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: 1 });
    const b = buildInAppCandidates({ team: t, external: ext(), chatEvents: [], now: 999 });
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
    assert.deepEqual(Object.keys(out).sort(), ["match:customer:c1::p1@10", `ext:${extItem.key}@5`].sort());
  });

  it("상한을 넘으면 채팅·공유 이력부터 줄이고 매칭 이력은 마지막에 줄인다", () => {
    const hist: Record<string, number> = {};
    for (let i = 0; i < HISTORY_MAX; i++) hist[`match:customer:c${i}::p${i}@1`] = NOW + i;
    for (let i = 0; i < 5; i++) hist[`chat:t${i}@x`] = NOW + 1_000 + i;
    const out = pruneHistory(hist, new Set(), NOW + 1);
    assert.equal(Object.keys(out).length, HISTORY_MAX);
    assert.ok(!Object.keys(out).some((k) => k.startsWith("chat:")), "채팅 이력이 먼저 정리");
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
    assert.match(banner, /const cards = useAlertAdmission\(queue, eligible, claimBanner, dropLost, deferAlert\)/);
    assert.match(banner, /for \(const card of cards\) next = recordShown/);
    assert.match(banner, /paused=\{paused \|\| index !== 0\}/);
    assert.match(banner, /paused=\{!visible\}/);
    const css = readFileSync("src/app/globals.css","utf8");
    assert.match(css, /\.alert-stack-row\[data-exiting="true"\]\s*\{\s*grid-template-rows: 0fr/);
  });
});
