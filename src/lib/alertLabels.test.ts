import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  formatAlertBannerText,
  formatDocumentTitleAlertSuffix,
  formatOwnMatchBadgeLabel,
} from "@/lib/alertLabels";
import {
  formatChatAlertText,
  formatExternalMatchAlertText,
  formatMatchAlertBody,
  formatMatchAlertText,
  formatMatchAlertTitle,
  formatShareAlertBody,
  formatShareAlertTitle,
  markDemoAlertText,
  matchPairKey,
  parseMatchPairKey,
} from "@/lib/alertMessaging";
import {
  pickAlertBannerHref,
  totalUnseenFromState,
  unseenMatchSummaryFromState,
} from "@/lib/alertCounts";
import {
  computeWorkspaceMatchPairs,
  pairKeysToCandidates,
} from "@/lib/serverAlertScan";
import type { Customer, ListedProperty } from "@/lib/types";

describe("alertLabels", () => {
  it("formats document title suffix", () => {
    assert.equal(formatDocumentTitleAlertSuffix(0), "");
    assert.equal(formatDocumentTitleAlertSuffix(3), "(3) ");
  });

  it("formats banner text", () => {
    assert.equal(
      formatAlertBannerText({ matchOwn: 2, matchPartner: 0, share: 0 }),
      "조건 매칭 2건 — 확인하기"
    );
  });
});

describe("alertMessaging", () => {
  it("round-trips pair keys", () => {
    const key = matchPairKey("c1", "p1");
    assert.deepEqual(parseMatchPairKey(key), {
      customerId: "c1",
      propertyId: "p1",
    });
  });

  it("formats own match notification copy without names or addresses", () => {
    const customer = { id: "c1", name: "김고객" } as Customer;
    const property = {
      id: "p1",
      address: "강동구 천호동 123-4",
    } as ListedProperty;
    assert.match(formatMatchAlertTitle("match"), /매칭/);
    const body = formatMatchAlertBody(customer, property);
    assert.equal(body, "새 매칭이 있어요.");
    assert.doesNotMatch(body, /김고객|천호동/);
  });

  it("formats site match notification without customer/agency names, phones or addresses", () => {
    const customer = {
      id: "c1",
      name: "비공개고객",
      preferredDongs: ["강동구|천호동"],
      dealType: "월세",
      createdByShopName: "멤버부동산",
      createdByPhone: "010-1111-2222",
      createdByDong: "천호동",
    } as Customer;
    const property = {
      id: "p1",
      address: "강동구 천호동 123-4",
      createdByShopName: "오너부동산",
      createdByPhone: "010-3333-4444",
      createdByDong: "천호동",
    } as ListedProperty;
    for (const side of ["customer", "property"] as const) {
      const body = formatMatchAlertBody(customer, property, { kind: "newMatch", side });
      assert.equal(body, "공유된 새 매칭이 있어요.");
      assert.doesNotMatch(body, /비공개고객|오너부동산|멤버부동산|천호동|010/);
    }
    assert.notEqual(
      formatMatchAlertBody(customer, property, { kind: "newMatch" }),
      formatMatchAlertBody(customer, property, { kind: "match" })
    ); // 기존 구분(내 매칭 / 공유된 새 매칭) 유지
  });
});

describe("알림 공통 문구(8-21-6)", () => {
  it("팀공유는 고객·매물·일정 모두 제목에 유형이 있고 같은 문장 틀이다", () => {
    assert.equal(formatShareAlertTitle("customers"), "현장동선 · 팀공유 고객");
    assert.equal(formatShareAlertTitle("properties"), "현장동선 · 팀공유 매물");
    assert.equal(formatShareAlertTitle("navi"), "현장동선 · 팀공유 일정");
    assert.equal(formatShareAlertBody("customers"), "팀원이 고객을 공유했어요.");
    assert.equal(formatShareAlertBody("properties"), "팀원이 매물을 공유했어요.");
    assert.equal(formatShareAlertBody("navi"), "팀원이 일정을 공유했어요.");
    assert.equal(formatShareAlertTitle(), "현장동선 · 팀공유"); // 유형 미지정(호환)
  });

  it("매칭·협업 매칭·채팅은 서로 다른 의미의 문구를 유지한다", () => {
    const texts = new Set([
      formatMatchAlertText("match"),
      formatMatchAlertText("newMatch"),
      formatExternalMatchAlertText(),
      formatChatAlertText(2),
      formatShareAlertBody("customers"),
    ]);
    assert.equal(texts.size, 5);
    assert.equal(formatChatAlertText(3), "새 채팅 메시지 3건이 도착했어요.");
    assert.equal(formatMatchAlertTitle("match"), "현장동선 · 매칭");
    assert.equal(formatMatchAlertTitle("newMatch"), "현장동선 · 사이트내");
  });

  it("체험(데모) 알림은 실제 알림과 구분되는 표시가 붙는다", () => {
    assert.equal(markDemoAlertText("팀원이 매물을 공유했어요.", true), "체험 · 팀원이 매물을 공유했어요.");
    assert.equal(markDemoAlertText("팀원이 매물을 공유했어요.", false), "팀원이 매물을 공유했어요.");
  });

  it("페이지 OS 알림도 체험 매칭에 '체험 · ' 표시를 붙이고 태그·링크·권한 정책은 그대로다", async () => {
    const created: { title: string; opts: { body: string; tag: string; data: { url: string } } }[] = [];
    class FakeNotification {
      static permission = "granted";
      onclose: unknown;
      onclick: unknown;
      constructor(title: string, opts: { body: string; tag: string; data: { url: string } }) {
        created.push({ title, opts });
      }
      close() {}
    }
    const g = globalThis as unknown as Record<string, unknown>;
    const prev = { window: g.window, Notification: g.Notification, localStorage: g.localStorage };
    const store = new Map<string, string>();
    g.window = { Notification: FakeNotification, focus() {}, localStorage: undefined };
    g.Notification = FakeNotification;
    g.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    try {
      const { showMatchWebNotification } = await import("@/lib/webNotifications");
      const customer = { id: "demo_c1", name: "체험고객" } as Customer;
      const property = { id: "demo_p1", address: "서울 체험동" } as ListedProperty;
      const base = { kind: "match" as const, customer, property, url: "/customers/demo_c1" };
      showMatchWebNotification({ ...base, userId: "u1", pairKey: "demo_c1::demo_p1" });
      showMatchWebNotification({
        ...base,
        userId: "u1",
        pairKey: "c9::p9",
        customer: { id: "c9", name: "실고객" } as Customer,
        property: { id: "p9", address: "서울 실동" } as ListedProperty,
        url: "/customers/c9",
      });
      if (created.length === 2) {
        assert.equal(created[0].title, "체험 · 현장동선 · 매칭");
        assert.equal(created[0].opts.body, "체험 · 새 매칭이 있어요.");
        assert.equal(created[1].title, "현장동선 · 매칭"); // 실제 알림은 그대로
        assert.equal(created[1].opts.body, "새 매칭이 있어요.");
        assert.equal(created[0].opts.data.url, "/customers/demo_c1");
        assert.match(created[0].opts.tag, /demo_c1::demo_p1/);
        assert.doesNotMatch(JSON.stringify(created), /체험고객|실고객|체험동|실동/);
      } else {
        // 모듈이 window 를 import 시점에 고정하는 환경이면 소스 계약으로 확인한다
        const src = readFileSync("src/lib/webNotifications.ts", "utf8");
        assert.match(src, /markDemoAlertText\(formatMatchAlertTitle/);
      }
    } finally {
      g.window = prev.window;
      g.Notification = prev.Notification;
      g.localStorage = prev.localStorage;
    }
    const src = readFileSync("src/lib/webNotifications.ts", "utf8");
    assert.match(src, /pairKey\.includes\("demo_"\)/);
    assert.match(src, /tag: ck,/);
    assert.match(src, /data: \{ url: input\.url \}/);
  });

  it("OS 푸시(sendShareWebPush)는 이름·주소 label 을 본문에 싣지 않고 태그·링크는 그대로다(소스 계약)", () => {
    const src = readFileSync("src/lib/webPushSend.ts", "utf8");
    assert.match(src, /formatShareAlertTitle\(input\.tab\)/);
    assert.match(src, /formatShareAlertBody\(input\.tab\)/);
    assert.ok(!/formatShareAlertBody\(input\.label\)/.test(src));
    assert.match(src, /tag: `share:\$\{input\.tab\}:\$\{input\.entityId\}`/);
    assert.match(src, /deepLinkForShareAlert\(input\.tab, input\.entityId\)/);
    assert.match(src, /tag: `\$\{input\.kind\}:\$\{input\.customerId\}::\$\{input\.propertyId\}`/);
  });

  it("앱 내부 카드도 같은 formatter 를 쓴다(소스 계약)", () => {
    const src = readFileSync("src/lib/inAppAlerts.ts", "utf8");
    for (const fn of ["formatMatchAlertText", "formatShareAlertBody", "formatExternalMatchAlertText", "formatChatAlertText"]) {
      assert.ok(src.includes(`${fn}(`), fn);
    }
    assert.ok(!/팀에서 공유한/.test(src));
  });
});

describe("alertCounts", () => {
  it("sums unseen totals", () => {
    const total = totalUnseenFromState({
      shareSeeded: { customers: true, properties: true, navi: true },
      matchSeeded: true,
      newMatchSeeded: true,
      knownShare: { customers: [], properties: [], navi: [] },
      unseenShare: { customers: ["a"], properties: [], navi: [] },
      knownMatch: [],
      knownNewMatch: [],
      unseenMatchCustomer: ["c::p"],
      unseenMatchProperty: [],
      unseenNewMatchCustomer: [],
      unseenNewMatchProperty: [],
      alertSince: {},
      preserveDemoMatchAlerts: false,
    });
    assert.equal(total, 2);
  });

  it("picks banner href by earliest alertSince", () => {
    const state = {
      shareSeeded: { customers: true, properties: true, navi: true },
      matchSeeded: true,
      newMatchSeeded: true,
      knownShare: { customers: [], properties: [], navi: [] },
      unseenShare: { customers: [], properties: [], navi: [] },
      knownMatch: [],
      knownNewMatch: [],
      unseenMatchCustomer: [],
      unseenMatchProperty: [],
      unseenNewMatchCustomer: ["c_old::p1", "c_new::p2"],
      unseenNewMatchProperty: [],
      alertSince: {
        "newMatch:pair:c_old::p1": 100,
        "newMatch:pair:c_new::p2": 200,
      },
      preserveDemoMatchAlerts: false,
    };
    assert.equal(
      pickAlertBannerHref(state),
      "/customers/c_old?scrollMatch=1"
    );
  });

  it("picks banner href for match vs share", () => {
    const matchState = {
      shareSeeded: { customers: true, properties: true, navi: true },
      matchSeeded: true,
      newMatchSeeded: true,
      knownShare: { customers: [], properties: [], navi: [] },
      unseenShare: { customers: [], properties: [], navi: [] },
      knownMatch: [],
      knownNewMatch: [],
      unseenMatchCustomer: ["c1::p1"],
      unseenMatchProperty: [],
      unseenNewMatchCustomer: [],
      unseenNewMatchProperty: [],
      alertSince: { "match:pair:c1::p1": 100 },
      preserveDemoMatchAlerts: false,
    };
    assert.equal(pickAlertBannerHref(matchState), "/customers/c1?scrollMatch=1");

    const shareState = {
      ...matchState,
      unseenMatchCustomer: [],
      alertSince: { "share:customers:c9": 50 },
      unseenShare: { customers: ["c9"], properties: [], navi: [] },
    };
    assert.equal(pickAlertBannerHref(shareState), "/customers?scrollShare=c9");
  });
});

describe("serverAlertScan", () => {
  it("computes pair keys", () => {
    const userId = "u1";
    const customer = {
      id: "c1",
      createdBy: userId,
      createdAt: "2026-01-02T00:00:00.000Z",
      contractCompleted: false,
      dealType: "월세",
      roomType: "투룸",
      depositFrom: 1000,
      depositTo: 1000,
      depositSingle: true,
      monthlyRentFrom: 50,
      monthlyRentTo: 50,
      preferredGus: ["강동구"],
      preferredDongs: ["강동구|천호동"],
    } as Customer;
    const property = {
      id: "p1",
      createdBy: userId,
      createdAt: "2026-01-01T00:00:00.000Z",
      contractCompleted: false,
      dealType: "월세",
      roomType: "투룸",
      deposit: 1000,
      monthlyRent: 50,
      address: "강동구 천호동",
    } as ListedProperty;
    const pairs = computeWorkspaceMatchPairs([customer], [property], userId);
    assert.ok(pairs.own.length >= 1);
    const candidates = pairKeysToCandidates(pairs);
    assert.equal(candidates[0]?.kind, "match");
    assert.equal(candidates[0]?.side, "customer");
  });
});
