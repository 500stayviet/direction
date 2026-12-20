import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildInAppCandidates } from "@/lib/inAppAlerts";
import { emptyExternalState, externalPairKey } from "@/lib/externalMatchAlerts";
import {
  formatAlertBannerText,
  formatDocumentTitleAlertSuffix,
  formatOwnMatchBadgeLabel,
} from "@/lib/alertLabels";
import {
  cleanAlertShopName,
  formatChatAlertText,
  formatChatAlertTitle,
  formatExternalMatchAlertText,
  formatExternalMatchAlertTitle,
  formatMatchAlertBody,
  formatMatchAlertText,
  formatMatchAlertTitle,
  formatShareAlertBody,
  formatShareAlertTitle,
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
    assert.equal(formatMatchAlertTitle("match"), "내매칭");
    const body = formatMatchAlertBody(customer, property);
    assert.equal(body, "새로운 매칭 1건이 있어요.");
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
      assert.equal(body, "새로운 매칭 1건이 있어요.");
      assert.doesNotMatch(body, /비공개고객|오너부동산|멤버부동산|천호동|010/);
    }
    // 유형 구분은 제목이 한다(내매칭 / 내매칭 · 사이트내)
    assert.notEqual(formatMatchAlertTitle("newMatch"), formatMatchAlertTitle("match"));
  });
});

describe("알림 공통 문구(8-21-6)", () => {
  it("팀공유는 고객·매물·일정 모두 제목에 유형이 있고 같은 문장 틀이다", () => {
    assert.equal(formatShareAlertTitle("customers"), "팀공유 고객");
    assert.equal(formatShareAlertTitle("properties"), "팀공유 매물");
    assert.equal(formatShareAlertTitle("navi"), "팀공유 일정");
    assert.equal(formatShareAlertBody("customers"), "팀원이 고객 1건을 공유했어요.");
    assert.equal(formatShareAlertBody("properties"), "팀원이 매물 1건을 공유했어요.");
    assert.equal(formatShareAlertBody("navi"), "팀원이 일정 1건을 공유했어요.");
    assert.equal(formatShareAlertBody("customers", 3), "팀원이 고객 3건을 공유했어요.");
    assert.equal(formatShareAlertTitle(), "팀공유"); // 유형 미지정(호환)
  });

  it("종류는 제목이, 건수는 본문이 나타낸다 — '현장동선 · ' 접두어는 없다", () => {
    assert.equal(formatMatchAlertTitle("match"), "내매칭");
    assert.equal(formatMatchAlertTitle("newMatch"), "내매칭 · 사이트내");
    assert.equal(formatExternalMatchAlertTitle("행복부동산"), "협업매칭 · 행복부동산");
    assert.equal(formatChatAlertTitle("행복부동산"), "채팅 · 행복부동산");
    assert.equal(formatMatchAlertText("match"), "새로운 매칭 1건이 있어요.");
    assert.equal(formatExternalMatchAlertText(), "새로운 매칭 1건이 있어요.");
    assert.equal(formatChatAlertText(3), "새 메시지 3건이 도착했어요.");
    for (const t of [
      formatMatchAlertTitle("match"),
      formatMatchAlertTitle("newMatch"),
      formatExternalMatchAlertTitle("가"),
      formatChatAlertTitle("가"),
      formatShareAlertTitle("customers"),
    ]) {
      assert.doesNotMatch(t, /현장동선/);
    }
  });

  it("건수는 양의 정수만 쓰고 아니면 1건으로 표기한다", () => {
    for (const bad of [0, -2, 1.5, Number.NaN, Infinity, undefined as unknown as number, "3" as unknown as number]) {
      assert.equal(formatChatAlertText(bad), "새 메시지 1건이 도착했어요.");
      assert.equal(formatMatchAlertText("match", bad), "새로운 매칭 1건이 있어요.");
    }
    assert.equal(formatChatAlertText(12), "새 메시지 12건이 도착했어요.");
  });

  it("상대 업체명이 없거나 비정상이면 종류만 표시하고, 개인명·ID 로 대체하지 않는다", () => {
    for (const bad of [undefined, null, "", "   ", String.fromCharCode(7, 0x200b), 123, {}]) {
      assert.equal(formatExternalMatchAlertTitle(bad), "협업매칭");
      assert.equal(formatChatAlertTitle(bad), "채팅");
    }
  });

  it("긴 업체명은 줄이고 제어문자·연속 공백은 정리하며 HTML 은 그대로 문자로 둔다", () => {
    assert.equal(cleanAlertShopName(["  가나다 ", "  부동산  "].join(String.fromCharCode(10))), "가나다 부동산");
    const long = "가".repeat(80);
    const cleaned = cleanAlertShopName(long) ?? "";
    assert.ok(cleaned.endsWith("…") && [...cleaned].length === 31);
    assert.equal(cleanAlertShopName("<b>행복</b>"), "<b>행복</b>"); // 텍스트로만 그려지므로 변환하지 않는다
  });

  it("페이지 OS 알림은 체험 표시 없이 제목·본문·태그·링크를 그대로 쓴다", async () => {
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
      const customer = { id: "c1", name: "실고객" } as Customer;
      const property = { id: "p1", address: "서울 실동" } as ListedProperty;
      showMatchWebNotification({
        kind: "match",
        customer,
        property,
        url: "/customers/c1",
        userId: "u1",
        pairKey: "c1::p1",
      });
      // 실제로 알림이 만들어져야 한다(생성 0건이어도 통과하던 조건부 검증을 필수로)
      assert.equal(created.length, 1);
      assert.equal(created[0].title, "내매칭");
      assert.equal(created[0].opts.body, "새로운 매칭 1건이 있어요.");
      assert.equal(created[0].opts.data.url, "/customers/c1");
      assert.match(created[0].opts.tag, /c1::p1/);
      assert.doesNotMatch(JSON.stringify(created), /체험|실고객|실동|현장동선/);
    } finally {
      g.window = prev.window;
      g.Notification = prev.Notification;
      g.localStorage = prev.localStorage;
    }
    const src = readFileSync("src/lib/webNotifications.ts", "utf8");
    assert.doesNotMatch(src, /markDemoAlertText|체험|demo_/);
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

  it("앱 내부 카드의 대상별 설명과 안전한 공통 문구(소스 계약)", () => {
    const src = readFileSync("src/lib/inAppAlerts.ts", "utf8");
    for (const fn of ["matchDescription", "formatShareAlertBody", "formatChatAlertText", "cleanAlertShopName"]) {
      assert.ok(src.includes(`${fn}(`), fn);
    }
    // 앱 내부만 대상(고객/매물) 설명을 추가. OS 제목/본문/링크 검증은 위에서 그대로 유지한다.
    assert.match(src, /matchDescription\(g\.side, false, teamProperty\)/);
    assert.match(src, /matchDescription\(u\.baseKind, true\)/);
    assert.ok(!/팀에서 공유한/.test(src));
  });

  it("소유 관계를 전달해도 본인·역방향·사이트내·협업 문구는 유지하고 팀원 매물만 구분한다", () => {
    const own = matchPairKey("c1", "p1");
    const shared = matchPairKey("c2", "p2");
    const reverse = matchPairKey("c3", "p3");
    const site = matchPairKey("c4", "p4");
    const cards = buildInAppCandidates({
      team: {
        shareSeeded: { customers: true, properties: true, navi: true },
        matchSeeded: true, newMatchSeeded: true,
        knownShare: { customers: [], properties: [], navi: [] },
        unseenShare: { customers: [], properties: [], navi: [] },
        knownMatch: [own, shared, reverse], knownNewMatch: [site],
        unseenMatchCustomer: [own, shared], unseenMatchProperty: [reverse],
        unseenNewMatchCustomer: [site], unseenNewMatchProperty: [], alertSince: {},
      },
      teamPropertyPairs: new Set([shared, reverse, site]),
      external: {
        ...emptyExternalState(), baselineDone: true,
        unseen: [{ baseKind: "customer", baseId: "c5", publicId: "pub",
          key: externalPairKey("customer", "c5", "pub"), since: 5 }],
      },
      chatEvents: [], now: 10,
    });
    const labels = cards.map(({ title, text }) => [title, text]);
    assert.deepEqual(labels.sort(), [
      ["새 매칭 · 고객", "내 고객 조건에 맞는 매물 1건이 있어요."],
      ["새 매칭 · 팀원 매물", "내 고객 조건에 맞는 팀원 매물 1건이 있어요."],
      ["새 매칭 · 매물", "내 매물 조건에 맞는 고객 1명이 있어요."],
      ["새 매칭 · 고객 · 사이트내", "내 고객 조건에 맞는 매물 1건이 있어요."],
      ["협업매칭 · 고객", "협업 조건에 맞는 매물 1건이 있어요."],
    ].sort());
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
      // T5: 적용 조건은 고객이 무관을 명시해야 매칭된다
      loanNeeded: "무",
      insuranceNeeded: "무",
      parkingType: "무",
      elevatorNeeded: "무",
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
      // T5: 매물도 적용 조건의 가능 여부가 확인되어야 한다
      loanAvailable: "유",
      insuranceType: "유",
      parkingType: "유",
      elevator: true,
      address: "강동구 천호동",
    } as ListedProperty;
    const pairs = computeWorkspaceMatchPairs([customer], [property], userId);
    assert.ok(pairs.own.length >= 1);
    const candidates = pairKeysToCandidates(pairs);
    assert.equal(candidates[0]?.kind, "match");
    assert.equal(candidates[0]?.side, "customer");
  });
});

describe("OS 푸시 실제 직렬화(8-23)", () => {
  it("매칭·팀공유 푸시 payload 에 업체명·이름·주소·전화·'현장동선 ·' 접두어가 없고 태그·링크·계정 키는 유지된다", async () => {
    const webpush = (await import("web-push")).default;
    const keys = webpush.generateVAPIDKeys();
    const saved = {
      pub: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
      priv: process.env.VAPID_PRIVATE_KEY,
      subj: process.env.VAPID_SUBJECT,
    };
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = "mailto:test@example.com";
    const sent: string[] = [];
    const m = mock.method(webpush, "sendNotification", async (_sub: unknown, payload: unknown) => {
      sent.push(String(payload));
      return {} as never;
    });
    try {
      const { sendMatchWebPush, sendShareWebPush, pushAccountKey } = await import("@/lib/webPushSend");
      const sub = { endpoint: "https://push.example/abc", p256dh: "k", auth: "a" };
      const customer = { id: "c1", name: "비밀고객", phone: "010-1234-5678", createdByShopName: "행복부동산" } as unknown as Customer;
      const property = { id: "p1", address: "서울 비밀동 1-2", createdByShopName: "하나공인" } as unknown as ListedProperty;
      for (const kind of ["match", "newMatch"] as const) {
        assert.equal(
          await sendMatchWebPush({ subscription: sub, kind, customer, property, customerId: "c1", propertyId: "p1", userId: "u1" }),
          true
        );
      }
      assert.equal(
        await sendShareWebPush({ subscription: sub, tab: "properties", entityId: "p1", label: "비밀동 매물", userId: "u1" }),
        true
      );
      assert.equal(sent.length, 3);
      const parsed = sent.map((x) => JSON.parse(x) as { title: string; body: string; url: string; tag: string; account?: string });
      assert.deepEqual(parsed.map((p) => p.title), ["내매칭", "내매칭 · 사이트내", "팀공유 매물"]);
      assert.deepEqual(parsed.map((p) => p.body), ["새로운 매칭 1건이 있어요.", "새로운 매칭 1건이 있어요.", "팀원이 매물 1건을 공유했어요."]);
      for (const p of parsed) {
        assert.equal(p.account, pushAccountKey("u1"));
        assert.doesNotMatch(JSON.stringify(p), /비밀|행복부동산|하나공인|010-|현장동선/);
      }
      assert.match(parsed[0].tag, /^match:c1::p1$/);
      assert.match(parsed[2].tag, /^share:properties:p1$/);
      assert.match(parsed[2].url, /scrollShare=p1/);
    } finally {
      m.mock.restore();
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = saved.pub;
      process.env.VAPID_PRIVATE_KEY = saved.priv;
      process.env.VAPID_SUBJECT = saved.subj;
    }
  });
});
