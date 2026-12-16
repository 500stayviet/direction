import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createNotificationRestorer,
  discardPendingIfArrived,
  hasArrivedAt,
  normalizeNotificationPath as n,
  peekPendingNotificationPath,
  savePendingNotificationPath,
  takePendingNotificationPath,
} from "./notificationNavigation.ts";
import { deepLinkForMatchPair, deepLinkForShareAlert } from "./alertMessaging.ts";

const ORIGIN = "https://app.example.com";

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("notificationNavigation", () => {
  it("실제 알림 경로(매칭·팀공유·네비·채팅·협업 알림)를 그대로 허용한다", () => {
    assert.equal(n(deepLinkForMatchPair("c1", "p1", "customer")), "/customers/c1?scrollMatch=1&match=p1");
    assert.equal(n(deepLinkForMatchPair("c1", "p1", "property")), "/properties/p1?scrollMatch=1&match=c1");
    assert.equal(n(deepLinkForShareAlert("navi", "s1")), "/schedules?scrollShare=s1");
    assert.equal(n("/schedules"), "/schedules");
    assert.equal(n("/schedules/"), "/schedules");
    assert.equal(n("/schedules?scrollShare=s1&token=x"), "/schedules?scrollShare=s1");
    assert.equal(n(deepLinkForShareAlert("customers", "c9")), "/customers?scrollShare=c9");
    assert.equal(n("/customers/c1?extAlert=1&extTarget=nm_p_abc"), "/customers/c1?extAlert=1&extTarget=nm_p_abc");
    assert.equal(n("/chat"), "/chat");
    assert.equal(n("/chat/thr_1"), "/chat/thr_1");
    assert.equal(n("/"), "/");
    assert.equal(n("/customers/"), "/customers");
  });

  it("옛 /navi 목록 알림은 /schedules 로 정규화하고 상세 경로는 허용하지 않는다", () => {
    assert.equal(n("/navi"), "/schedules");
    assert.equal(n("/navi/"), "/schedules");
    assert.equal(n("/navi?scrollShare=s1&x=1"), "/schedules?scrollShare=s1");
    assert.equal(n(`${ORIGIN}/navi?scrollShare=s1`, ORIGIN), "/schedules?scrollShare=s1");
    for (const bad of ["/navi/s1", "/schedules/s1", "/schedules/new", "/schedules//x", "/schedules/../admin"]) {
      assert.equal(n(bad, ORIGIN), null, bad);
    }
  });

  it("이전 같은 서비스 절대 링크는 경로로 바꾸고 다른 origin·이상한 스킴은 거부한다", () => {
    assert.equal(n(`${ORIGIN}/customers/c1?scrollMatch=1&match=p1`, ORIGIN), "/customers/c1?scrollMatch=1&match=p1");
    assert.equal(n(`${ORIGIN}/customers/c1`), null); // origin 을 모르면 거부
    assert.equal(n("https://evil.example.com/customers/c1", ORIGIN), null);
    assert.equal(n(`https://user:pw@app.example.com/customers/c1`, ORIGIN), null);
    assert.equal(n("javascript:alert(1)", ORIGIN), null);
    assert.equal(n("//evil.example.com/customers", ORIGIN), null);
    assert.equal(n("/\\evil.example.com", ORIGIN), null);
  });

  it("관리자·API·로그인·알 수 없는 경로와 경로 우회를 거부한다", () => {
    for (const bad of ["/admin", "/admin/users", "/api/alerts", "/login", "/signup", "/account", "/customers/../admin", "/customers/%2e%2e", "/customers/a/b", "/customers//c1", "/chat/a%2Fb", "customers/c1", "", "  ", 5, null]) {
      assert.equal(n(bad as never, ORIGIN), null, String(bad));
    }
  });

  it("필요한 쿼리만 남기고 값·길이를 제한하며 해시는 버린다", () => {
    assert.equal(n("/customers/c1?scrollMatch=1&token=secret&match=p1#frag"), "/customers/c1?scrollMatch=1&match=p1");
    assert.equal(n("/customers/c1?match=<script>"), "/customers/c1");
    assert.equal(n(`/customers/c1?match=${"a".repeat(129)}`), "/customers/c1");
    assert.equal(n("/customers/c1?match=a&match=b"), "/customers/c1?match=a");
  });

  it("로그인 전 목적지는 경로만 한 번 보관하고 만료·손상·홈은 복원하지 않는다", () => {
    const s = memStore();
    assert.equal(savePendingNotificationPath("/customers/c1?scrollMatch=1", 1000, s), true);
    assert.equal(takePendingNotificationPath(2000, s), "/customers/c1?scrollMatch=1");
    assert.equal(takePendingNotificationPath(2000, s), null, "한 번만");
    assert.equal(savePendingNotificationPath("/", 1000, s), false);
    assert.equal(savePendingNotificationPath("/admin", 1000, s), false);
    savePendingNotificationPath("/schedules", 1000, s);
    assert.equal(takePendingNotificationPath(1000 + 31 * 60 * 1000, s), null, "만료");
    s.setItem("realty_pending_notification_path_v1", "{bad");
    assert.equal(takePendingNotificationPath(1, s), null);
  });

  it("도착 판정은 경로와 목적지 쿼리가 모두 맞을 때만 참이고, 그때만 보관 목적지를 지운다", () => {
    assert.equal(hasArrivedAt("/customers/c1?scrollMatch=1&match=p1", "/customers/c1?scrollMatch=1&match=p1"), true);
    assert.equal(hasArrivedAt("/customers/c1?match=p1&scrollMatch=1&x=1", "/customers/c1?scrollMatch=1&match=p1"), true);
    assert.equal(hasArrivedAt("/customers/c1", "/customers/c1?match=p1"), false); // 쿼리 불일치
    assert.equal(hasArrivedAt("/customers", "/customers/c1"), false);
    assert.equal(hasArrivedAt("/login", "/customers/c1"), false);
    const s = memStore();
    savePendingNotificationPath("/customers/c1?match=p1", 1000, s);
    assert.equal(discardPendingIfArrived("/", 1000, s), false, "아무 화면 도착으로는 지우지 않는다");
    assert.equal(discardPendingIfArrived("/schedules", 1000, s), false);
    assert.equal(peekPendingNotificationPath(1000, s), "/customers/c1?match=p1");
    assert.equal(discardPendingIfArrived("/customers/c1?match=p1", 1000, s), true);
    assert.equal(peekPendingNotificationPath(1000, s), null);
  });
});

function harness(over: { user?: () => Promise<unknown>; loc?: { v: string } } = {}) {
  const store = memStore();
  const loc = over.loc ?? { v: "/" };
  const pushes: string[] = [];
  let logins = 0;
  let clock = 1000;
  const mk = () =>
    createNotificationRestorer({
      resolveUser: over.user ?? (async () => ({ id: "u1" })),
      push: (p) => {
        pushes.push(p);
        loc.v = p; // 이동 즉시 도착한 것으로 흉내
      },
      toLogin: () => {
        logins += 1;
      },
      location: () => loc.v,
      origin: ORIGIN,
      store,
      now: () => clock,
      watchIntervalMs: 5,
      watchMs: 200,
    });
  return { store, loc, pushes, logins: () => logins, mk, advance: (ms: number) => (clock += ms) };
}
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("notificationRestorer", () => {
  it("인증 확인 뒤 한 번만 이동하고 도착이 확인되면 보관 목적지를 지운다", async () => {
    const h = harness();
    const r = h.mk();
    assert.equal(r.handle("/customers/c1?match=p1"), true);
    assert.equal(peekPendingNotificationPath(1000, h.store), "/customers/c1?match=p1", "인증 확인 전에는 보관");
    await tick();
    assert.deepEqual(h.pushes, ["/customers/c1?match=p1"]);
    assert.equal(peekPendingNotificationPath(1000, h.store), null, "도착 확인 뒤 제거");
    r.dispose();
  });

  it("부팅 중 홈에서 인증이 늦게 복원돼도 목적지를 잃지 않고 이동한다", async () => {
    let release: (v: unknown) => void = () => {};
    const h = harness({ user: () => new Promise((res) => (release = res)) });
    const r = h.mk();
    r.handle("/navi?scrollShare=s1"); // 옛 알림 경로도 새 목록으로 정규화
    await tick();
    assert.equal(h.pushes.length, 0);
    assert.equal(peekPendingNotificationPath(1000, h.store), "/schedules?scrollShare=s1");
    release({ id: "u1" });
    await tick();
    assert.deepEqual(h.pushes, ["/schedules?scrollShare=s1"]);
    r.dispose();
  });

  it("세션이 없으면 이동하지 않고 로그인 화면으로 보내며 목적지는 유지한다", async () => {
    const h = harness({ user: async () => null });
    const r = h.mk();
    r.handle("/chat/t1");
    await tick();
    assert.equal(h.pushes.length, 0);
    assert.equal(h.logins(), 1);
    assert.equal(peekPendingNotificationPath(1000, h.store), "/chat/t1");
    r.dispose();
  });

  it("가장 최근 클릭이 이기고 이전 비동기 콜백은 이동하지 않는다", async () => {
    const gates: ((v: unknown) => void)[] = [];
    const h = harness({ user: () => new Promise((res) => gates.push(res)) });
    const r = h.mk();
    r.handle("/customers/c1");
    r.handle("/properties/p2");
    gates[0]({ id: "u1" }); // 먼저 시작한 확인이 나중에 끝나도
    gates[1]({ id: "u1" });
    await tick();
    assert.deepEqual(h.pushes, ["/properties/p2"]);
    r.dispose();
  });

  it("재마운트: 이전 인스턴스는 이동하지 않고 새 인스턴스가 보관 목적지를 이어서 처리한다", async () => {
    let release: (v: unknown) => void = () => {};
    const h = harness({ user: () => new Promise((res) => (release = res)) });
    const first = h.mk();
    first.handle("/customers/c1?match=p1");
    first.dispose(); // 세션 키 변경으로 하위 트리가 다시 마운트
    const second = h.mk();
    assert.equal(second.resume(), true);
    release({ id: "u1" });
    await tick();
    assert.deepEqual(h.pushes, ["/customers/c1?match=p1"], "한 번만 이동");
    assert.equal(peekPendingNotificationPath(1000, h.store), null);
    second.dispose();
  });

  it("오래된 클릭 보관분·로그인 전 막힌 경로는 재마운트로 되살리지 않는다", async () => {
    const h = harness();
    const a = h.mk();
    a.handle("/schedules");
    a.dispose();
    h.advance(20_000);
    assert.equal(h.mk().resume(), false, "15초가 지난 클릭");
    const g = harness();
    savePendingNotificationPath("/customers/c1", 1000, g.store, "guest");
    assert.equal(g.mk().resume(), false, "guest 보관분은 로그인 화면이 처리");
  });

  it("이미 목적지에 있으면 다시 이동하지 않고 보관분만 지운다", async () => {
    const h = harness({ loc: { v: "/customers/c1?match=p1" } });
    const r = h.mk();
    r.handle("/customers/c1?match=p1");
    await tick();
    assert.equal(h.pushes.length, 0);
    assert.equal(peekPendingNotificationPath(1000, h.store), null);
    r.dispose();
  });

  it("도착이 확인되지 않으면 보관 목적지를 지우지 않는다", async () => {
    const h = harness();
    const r = h.mk();
    // push 가 실제로 위치를 바꾸지 못하는 상황(가드가 막음)을 흉내
    const r2 = createNotificationRestorer({
      resolveUser: async () => ({ id: "u1" }),
      push: (p) => void h.pushes.push(p),
      toLogin: () => {},
      location: () => "/",
      origin: ORIGIN,
      store: h.store,
      now: () => 1000,
      watchIntervalMs: 5,
      watchMs: 50,
    });
    r2.handle("/customers/c1");
    await tick(100);
    assert.deepEqual(h.pushes, ["/customers/c1"]);
    assert.equal(peekPendingNotificationPath(1000, h.store), "/customers/c1");
    r.dispose();
    r2.dispose();
  });

  it("안전하지 않은 목적지는 보관도 이동도 하지 않는다", async () => {
    const h = harness();
    const r = h.mk();
    assert.equal(r.handle("/admin"), false);
    assert.equal(r.handle("https://evil.example.com/customers/c1"), false);
    await tick();
    assert.equal(h.pushes.length, 0);
    assert.equal(peekPendingNotificationPath(1000, h.store), null);
    r.dispose();
  });
});
