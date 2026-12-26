import { randomUUID } from "crypto";
import { build } from "esbuild";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  getAppAuth,
  hasE2eBackendEnv,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
  type TestUser,
} from "./helpers";
import { isAlertD0TestEnabled, syntheticEventKey } from "../src/lib/alertAcknowledgements";

/**
 * 2-D0 공통 기반 — 합성 사건만으로 확인 API·동기화 컨트롤러·기기 이력을 실제 로컬 API/DB/브라우저 IndexedDB 에서 검증한다.
 * - 별도 앱 라우트나 테스트 UI 를 만들지 않는다. 실제 모듈(alertAcknowledgements, deviceBannerHistory)을 esbuild 로 번들해
 *   테스트 브라우저 페이지에만 주입하고, 카드 DOM 은 그 주입 코드가 만드는 탐침(data-d0-card)이다.
 * - 실행 조건: 서버 프로세스에 ALERT_D0_TEST_ENABLED=1 과 localhost Supabase. 조건이 아니면 전부 건너뛴다.
 * - 실서비스 종류는 어떤 경우에도 켜지 않는다(앱의 기존 알림 경로와 무관).
 */

const GATE_OPEN = hasE2eBackendEnv() && isAlertD0TestEnabled({
  ALERT_D0_TEST_ENABLED: process.env.ALERT_D0_TEST_ENABLED,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
});

const ACK_URL = "/api/alerts/acknowledgements";

const HARNESS = `
import { createAckSync, syntheticEventKey, emitAlertEnd, subscribeAlertEnd } from "./src/lib/alertAcknowledgements";
import { createDeviceBannerHistory } from "./src/lib/deviceBannerHistory";
import { createClient } from "@supabase/supabase-js";

function authInfo() { try { return JSON.parse(localStorage.getItem("realty_app_auth_v1") || "null"); } catch { return null; } }

window.__d0 = {
  async init(cfg) {
    const uid = authInfo().user.id;
    const history = createDeviceBannerHistory();
    const stats = { signals: 0, displayed: [], rejected: [] };
    const events = [];
    history.subscribe((e) => events.push({ type: e.type, eventKey: e.eventKey }));
    const cards = new Map();
    const sync = createAckSync({
      userId: uid,
      enabledKinds: ["synthetic"],
      getToken: async () => (authInfo() && authInfo().access_token) || null,
      isCurrent: () => !!authInfo() && authInfo().user.id === uid,
      storage: localStorage,
      safetyIntervalMs: cfg.safetyMs,
      subscribe: async (onSignal) => {
        const sb = createClient(cfg.url, cfg.anon, { auth: { persistSession: false, autoRefreshToken: false } });
        sb.realtime.setAuth(authInfo().access_token);
        const ch = sb.channel("d0-ack-" + uid + "-" + Math.random().toString(36).slice(2))
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "alert_acknowledgements", filter: "user_id=eq." + uid }, () => { stats.signals += 1; onSignal(); })
          .subscribe();
        return () => { void sb.removeChannel(ch); };
      },
      onResume: (cb) => {
        const online = () => cb();
        const vis = () => { if (document.visibilityState === "visible") cb(); };
        window.addEventListener("online", online);
        document.addEventListener("visibilitychange", vis);
        return () => { window.removeEventListener("online", online); document.removeEventListener("visibilitychange", vis); };
      },
    });
    const remove = (key) => { const el = cards.get(key); if (el) el.remove(); cards.delete(key); };
    const render = (key) => {
      const el = document.createElement("div");
      el.setAttribute("data-d0-card", key);
      document.body.appendChild(el);
      cards.set(key, el);
    };
    // 원격 확인 적용 — 표시 중인 카드를 거둔다(재전송·가짜 표시 이력 없음)
    sync.onChange(() => { for (const key of [...cards.keys()]) if (sync.isAcknowledged("synthetic", key)) remove(key); });
    sync.onRejected((_kind, key) => { stats.rejected.push(key); });
    // AlertCard.end 의 사유 → 수동이면 확인 요청, 자동(timeout)이면 카드만 거둔다
    subscribeAlertEnd((e) => {
      if (e.manual) {
        const m = /^syn:(.+):(\\d+)$/.exec(e.alertId);
        if (m) sync.acknowledge({ kind: "synthetic", eventId: m[1], generation: Number(m[2]) });
      }
      remove(e.alertId);
    });
    // 조회가 겹치는 동안에는 잠깐 준비 안 됨이 된다. 앱(AlertBanner)처럼 버리지 않고 기다린다. 오프라인은 기다리지 않는다.
    async function whenReady() {
      const until = Date.now() + 10_000;
      while (navigator.onLine && !sync.isReady() && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
    }
    async function begin(key) {
      await whenReady();
      if (!sync.canAdmit("synthetic", key)) return "blocked";
      return history.reserve(uid, key);
    }
    async function enter(key) {
      await sync.resync();
      if (!sync.isReady() || sync.isAcknowledged("synthetic", key)) { await history.release(uid, key); return "vanished"; }
      render(key);
      const c = await history.confirm(uid, key);
      if (c !== "confirmed") { remove(key); return c === "lost" ? "lost" : "duplicate"; }
      stats.displayed.push(key);
      return "displayed";
    }
    window.__d0c = {
      uid: () => uid,
      begin, enter,
      admit: async (key) => { const r = await begin(key); return r === "reserved" ? enter(key) : r; },
      end: (key, reason) => { emitAlertEnd(key, reason); },
      cards: () => [...cards.keys()],
      stats: () => stats,
      events: () => events,
      ack: (key) => { const m = /^syn:(.+):(\\d+)$/.exec(key); return sync.acknowledge({ kind: "synthetic", eventId: m[1], generation: Number(m[2]) }).accepted; },
      isAcked: (key) => sync.isAcknowledged("synthetic", key),
      isServerAcked: (key) => sync.isServerAcknowledged("synthetic", key),
      canAdmit: (key) => sync.canAdmit("synthetic", key),
      isReady: () => sync.isReady(),
      resync: () => sync.resync(),
      snapshot: () => sync.snapshot(),
      shown: () => history.listShown(uid),
      reserveFor: (u, key) => history.reserve(u, key),
      confirmFor: (u, key) => history.confirm(u, key),
      historyStatus: () => history.status(),
      start: () => sync.start(),
      key: syntheticEventKey,
    };
    await sync.start();
  },
};
`;

let bundle = "";
async function buildHarness(): Promise<string> {
  if (bundle) return bundle;
  const out = await build({
    stdin: { contents: HARNESS, resolveDir: process.cwd(), sourcefile: "d0-harness.js", loader: "js" },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2020",
    define: { "process.env.NODE_ENV": '"test"' },
    logLevel: "silent",
  });
  bundle = out.outputFiles[0].text;
  return bundle;
}

async function attach(page: Page, safetyMs = 1500) {
  await page.addScriptTag({ content: await buildHarness() });
  await page.evaluate(
    async (cfg) => {
      await (window as unknown as { __d0: { init(c: unknown): Promise<void> } }).__d0.init(cfg);
    },
    { url: requireEnv("NEXT_PUBLIC_SUPABASE_URL"), anon: requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"), safetyMs }
  );
}

/** 주입한 컨트롤 객체의 메서드 호출 */
async function call<R = unknown>(page: Page, method: string, ...args: unknown[]): Promise<R> {
  return page.evaluate(
    async ({ m, a }) => {
      const c = (window as unknown as { __d0c: Record<string, (...x: unknown[]) => unknown> }).__d0c;
      return (await c[m](...a)) as unknown;
    },
    { m: method, a: args }
  ) as Promise<R>;
}

async function cardCount(page: Page, key: string): Promise<number> {
  return page.locator(`[data-d0-card="${key}"]`).count();
}

const admin = () => serviceSupabase();

async function newEvent(userId: string, generation = 0, validMs = 3_600_000): Promise<string> {
  const id = randomUUID();
  const { error } = await admin().from("alert_synthetic_events").insert({
    event_id: id,
    user_id: userId,
    generation,
    valid_until: new Date(Date.now() + validMs).toISOString(),
  });
  if (error) throw new Error(`synthetic event: ${error.message}`);
  return id;
}

async function serverKeys(userId: string): Promise<string[]> {
  const { data, error } = await admin().from("alert_acknowledgements").select("event_key, seq").eq("user_id", userId).order("seq");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => (r as { event_key: string }).event_key);
}

function tokenOf(auth: Awaited<ReturnType<typeof getAppAuth>>): string {
  if (!auth?.access_token) throw new Error("no auth");
  return auth.access_token;
}

test.describe("알림 확인 공통 기반 D0 (합성 사건)", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!GATE_OPEN, "ALERT_D0_TEST_ENABLED=1 + localhost Supabase + 백엔드 env 가 필요합니다");

  const user1 = uniqueUser("d0a");
  const user2 = uniqueUser("d0b");
  let ctxA: BrowserContext;
  let ctxB: BrowserContext;
  let ctxC: BrowserContext;
  let a1: Page; // 기기 A 의 첫 탭
  let a2: Page; // 기기 A 의 두 번째 탭(같은 프로필)
  let b: Page; // 기기 B(독립 저장소)
  let c: Page; // 다른 계정 기기
  let id1 = "";
  let id2 = "";
  let tok1 = "";
  let tok2 = "";

  async function loginIn(browser: Browser, user: TestUser, signup: boolean) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    if (signup) await signupViaUi(page, user);
    await loginViaUi(page, user);
    return { ctx, page };
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const first = await loginIn(browser, user1, true);
    ctxA = first.ctx; a1 = first.page;
    const second = await loginIn(browser, user1, false);
    ctxB = second.ctx; b = second.page;
    const third = await loginIn(browser, user2, true);
    ctxC = third.ctx; c = third.page;
    id1 = (await getAppAuth(a1))!.user.id;
    id2 = (await getAppAuth(c))!.user.id;
    tok1 = tokenOf(await getAppAuth(a1));
    tok2 = tokenOf(await getAppAuth(c));
    a2 = await ctxA.newPage();
    await prepareAppPage(a2);
    await a2.goto("/", { waitUntil: "domcontentloaded" });
    for (const p of [a1, a2, b, c]) await attach(p);
  });

  test.afterAll(async () => {
    await Promise.all([ctxA, ctxB, ctxC].map((x) => x?.close().catch(() => undefined)));
    await purgeE2eUser(id1);
    await purgeE2eUser(id2);
  });

  test("앱은 D0 에서 구독·요청·저장을 추가하지 않는다(모든 실서비스 종류 OFF)", async ({ browser }) => {
    test.skip(process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED === "1", "새 방식(D1)을 끈 조합 전용");
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const hits: string[] = [];
    page.on("request", (r) => { if (r.url().includes(ACK_URL)) hits.push(r.url()); });
    await loginViaUi(page, user1);
    await page.waitForTimeout(4_000);
    expect(hits).toEqual([]);
    const probe = await page.evaluate(async () => {
      const dbs = (await indexedDB.databases?.()) ?? [];
      return {
        db: dbs.some((d) => d.name === "direction-alert-device-history-v1"),
        keys: Object.keys(localStorage).filter((k) => k.startsWith("realty_alert_ack_")),
      };
    });
    expect(probe).toEqual({ db: false, keys: [] });
    await ctx.close();
  });

  test("API 인증·검증·권한: 토큰 없음/불량, 형식, 크기, 키, 개수, 종류, 타 계정·세대·만료 사건", async () => {
    const post = (token: string | null, data: unknown, headers: Record<string, string> = {}) =>
      a1.request.post(ACK_URL, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        data,
      });
    const e1 = await newEvent(id1);
    const valid = { kind: "synthetic", eventId: e1, generation: 0 };

    expect((await post(null, { acks: [valid] })).status()).toBe(401);
    expect((await post("not-a-token", { acks: [valid] })).status()).toBe(401);
    expect((await a1.request.get(ACK_URL)).status()).toBe(401);
    expect((await post(tok1, "x", { "Content-Type": "text/plain" })).status()).toBe(415);
    expect((await post(tok1, JSON.stringify({ acks: [valid], pad: "x".repeat(5_000) }), { "Content-Type": "application/json" })).status()).toBe(413);
    expect((await post(tok1, { acks: [valid], userId: id2 })).status()).toBe(400);
    expect((await post(tok1, { acks: [{ ...valid, userId: id2 }] })).status()).toBe(400);
    expect((await post(tok1, { acks: [{ ...valid, kind: "match" }] })).status()).toBe(400);
    expect((await post(tok1, { acks: [] })).status()).toBe(400);
    expect((await post(tok1, { acks: Array.from({ length: 21 }, (_, i) => ({ ...valid, generation: i })) })).status()).toBe(400);
    expect((await post(tok1, { acks: [{ ...valid, eventId: "nope" }] })).status()).toBe(400);
    expect(await serverKeys(id1)).toEqual([]);

    // 타 계정 사건·없는 사건·틀린 세대·만료 사건은 모두 거절(행 0)
    const others = await newEvent(id2);
    const expired = await newEvent(id1, 0, -60_000);
    const results = async (item: unknown) => ((await (await post(tok1, { acks: [item] })).json()) as { results: Array<{ result: string }> }).results[0].result;
    expect(await results({ kind: "synthetic", eventId: others, generation: 0 })).toBe("rejected");
    expect(await results({ kind: "synthetic", eventId: randomUUID(), generation: 0 })).toBe("rejected");
    expect(await results({ ...valid, generation: 3 })).toBe("rejected");
    expect(await results({ kind: "synthetic", eventId: expired, generation: 0 })).toBe("rejected");
    expect(await serverKeys(id1)).toEqual([]);
    expect(await serverKeys(id2)).toEqual([]);

    // 정상 → 같은 요청은 멱등(같은 순번)
    const first = (await (await post(tok1, { acks: [valid] })).json()) as { results: Array<{ result: string; seq: number }> };
    const again = (await (await post(tok1, { acks: [valid] })).json()) as { results: Array<{ result: string; seq: number }> };
    expect(first.results[0].result).toBe("acked");
    expect(again.results[0]).toEqual({ key: syntheticEventKey(e1, 0), result: "duplicate", seq: first.results[0].seq });
    expect(await serverKeys(id1)).toEqual([syntheticEventKey(e1, 0)]);
  });

  test("동시 쓰기: 순번은 중복·공백 없이 부여되고 증분 조회는 모두 따라잡는다", async () => {
    const before = await serverKeys(id1);
    const ids = await Promise.all(Array.from({ length: 10 }, () => newEvent(id1)));
    const responses = await Promise.all(ids.map((eventId) =>
      a1.request.post(ACK_URL, { headers: { Authorization: `Bearer ${tok1}` }, data: { acks: [{ kind: "synthetic", eventId, generation: 0 }] } })
    ));
    const seqs = (await Promise.all(responses.map(async (r) => ((await r.json()) as { results: Array<{ seq: number }> }).results[0].seq))).sort((x, y) => x - y);
    expect(new Set(seqs).size).toBe(10);
    expect(seqs[9] - seqs[0]).toBe(9);

    const page1 = (await (await a1.request.get(`${ACK_URL}?after=0&limit=5`, { headers: { Authorization: `Bearer ${tok1}` } })).json()) as { acks: Array<{ seq: number }>; hasMore: boolean; reset: boolean; latest: number };
    expect(page1.acks).toHaveLength(5);
    expect(page1.hasMore).toBe(true);
    expect(page1.reset).toBe(false);
    const rest = (await (await a1.request.get(`${ACK_URL}?after=${page1.acks[4].seq}&limit=100`, { headers: { Authorization: `Bearer ${tok1}` } })).json()) as { acks: Array<{ seq: number }>; hasMore: boolean };
    expect(page1.acks.length + rest.acks.length).toBe(before.length + 10);
    expect(rest.hasMore).toBe(false);
    const ahead = (await (await a1.request.get(`${ACK_URL}?after=${page1.latest + 100}`, { headers: { Authorization: `Bearer ${tok1}` } })).json()) as { reset: boolean; acks: unknown[] };
    expect(ahead.reset).toBe(true);
    expect(ahead.acks.length).toBe(before.length + 10);
    expect((await a1.request.get(`${ACK_URL}?after=abc`, { headers: { Authorization: `Bearer ${tok1}` } })).status()).toBe(400);
  });

  test("RLS: 본인 행만 조회, 직접 쓰기 거부, 타 계정 조회에 내 확인이 보이지 않는다", async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const anon = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const as = (token: string) => createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const mine = await as(tok1).from("alert_acknowledgements").select("event_key");
    expect(mine.error).toBeNull();
    expect((mine.data ?? []).length).toBe((await serverKeys(id1)).length);
    const theirs = await as(tok2).from("alert_acknowledgements").select("event_key");
    expect(theirs.data ?? []).toEqual([]);
    const write = await as(tok1).from("alert_acknowledgements").insert({ user_id: id1, kind: "synthetic", event_key: "x", seq: 9_999 });
    expect(write.error).not.toBeNull();
    const del = await as(tok1).from("alert_acknowledgements").delete().eq("user_id", id1);
    expect(del.error).not.toBeNull();
    const syn = await as(tok1).from("alert_synthetic_events").select("event_id");
    expect(syn.data ?? []).toEqual([]);
  });

  test("두 기기 + 한 프로필 두 탭: 각 기기 1회 표시, 같은 프로필 두 번째 탭은 0회", async () => {
    const e = await newEvent(id1);
    const key = syntheticEventKey(e, 0);
    const [ra, rb, ra2] = await Promise.all([call<string>(a1, "admit", key), call<string>(b, "admit", key), call<string>(a2, "admit", key)]);
    expect(rb).toBe("displayed");
    const aResults = [ra, ra2];
    expect(aResults.filter((r) => r === "displayed")).toHaveLength(1);
    expect(aResults.filter((r) => r !== "displayed").every((r) => ["busy", "shown", "duplicate", "lost"].includes(r))).toBe(true);
    const total = (await cardCount(a1, key)) + (await cardCount(a2, key));
    expect(total).toBe(1);
    expect(await cardCount(b, key)).toBe(1);
    expect(await call<string[]>(b, "shown")).toEqual([key]);
    // 재시도해도 같은 기기에서는 다시 표시되지 않는다
    expect(["shown", "duplicate"]).toContain(await call<string>(a2, "admit", key));
    expect(await call<string>(b, "admit", key)).toBe("shown");
    expect(await serverKeys(id1)).not.toContain(key); // 표시만으로는 확인이 생기지 않는다
  });

  test("수동 닫기(X) → 다른 기기·다른 탭 카드 정리, 서버 기록은 1건", async () => {
    const e = await newEvent(id1);
    const key = syntheticEventKey(e, 0);
    await Promise.all([call(a1, "admit", key), call(b, "admit", key)]);
    expect(await cardCount(a1, key)).toBe(1);
    expect(await cardCount(b, key)).toBe(1);
    await call(b, "end", key, "close");
    await expect.poll(() => cardCount(a1, key), { timeout: 20_000 }).toBe(0);
    await expect.poll(async () => (await serverKeys(id1)).filter((k) => k === key).length, { timeout: 20_000 }).toBe(1);
    expect(await cardCount(b, key)).toBe(0);
    for (const p of [a1, a2]) await expect.poll(() => call<boolean>(p, "isServerAcked", key), { timeout: 20_000 }).toBe(true);
    // 실시간 신호가 실제로 도착했다(주기 조회에만 의존하지 않음)
    await expect.poll(async () => (await call<{ signals: number }>(a1, "stats")).signals, { timeout: 20_000 }).toBeGreaterThan(0);
  });

  test("tap·스와이프도 수동, timeout 은 자동 — 자동 종료는 확인을 만들지 않고 재접속에도 재등장하지 않는다", async () => {
    const swipeEv = await newEvent(id1);
    const autoEv = await newEvent(id1);
    const swipeKey = syntheticEventKey(swipeEv, 0);
    const autoKey = syntheticEventKey(autoEv, 0);
    await Promise.all([call(a1, "admit", swipeKey), call(a1, "admit", autoKey), call(b, "admit", swipeKey), call(b, "admit", autoKey)]);
    const before = (await serverKeys(id1)).length;

    await call(a1, "end", autoKey, "timeout");
    expect(await cardCount(a1, autoKey)).toBe(0);
    await a1.waitForTimeout(2_500);
    expect(await cardCount(b, autoKey)).toBe(1); // 다른 기기의 카드는 그대로
    expect((await serverKeys(id1)).length).toBe(before); // 확인 0건

    // 새로고침·재접속 — 이 기기에서 이미 표시한 건은 다시 나타나지 않는다
    await a1.reload({ waitUntil: "domcontentloaded" });
    await attach(a1);
    expect(await call<string>(a1, "admit", autoKey)).toBe("shown");
    expect(await cardCount(a1, autoKey)).toBe(0);

    // 스와이프(수동)는 양쪽을 정리한다. 자동 종료했던 건은 B 가 닫을 때 A 의 미확인 상태도 정리된다
    await call(a2, "admit", swipeKey).catch(() => undefined);
    await call(a1, "end", swipeKey, "swipe");
    await expect.poll(() => cardCount(b, swipeKey), { timeout: 20_000 }).toBe(0);
    await call(b, "end", autoKey, "tap");
    await expect.poll(() => call<boolean>(a1, "isServerAcked", autoKey), { timeout: 20_000 }).toBe(true);
  });

  test("표시 전 소멸: 예약 뒤 다른 기기가 확인하면 입장하지 않고 표시 이력도 남지 않는다", async () => {
    const e = await newEvent(id1);
    const key = syntheticEventKey(e, 0);
    expect(await call<string>(b, "begin", key)).toBe("reserved");
    await call(a1, "ack", key);
    await expect.poll(() => serverKeys(id1).then((k) => k.includes(key)), { timeout: 20_000 }).toBe(true);
    expect(await call<string>(b, "enter", key)).toBe("vanished");
    expect(await cardCount(b, key)).toBe(0);
    expect(await call<string[]>(b, "shown")).not.toContain(key);
    expect((await call<{ displayed: string[] }>(b, "stats")).displayed).not.toContain(key);
    // 이미 확인된 건은 입장 시도 자체가 차단된다
    expect(await call<string>(b, "admit", key)).toBe("blocked");
  });

  test("오프라인: 끊긴 동안 새 카드 입장 차단, 오프라인 확인은 복구 후 재전송, 중복 기록 없음", async () => {
    const seen = await newEvent(id1);
    const fresh = await newEvent(id1);
    const offlineAck = await newEvent(id1);
    const kSeen = syntheticEventKey(seen, 0);
    const kFresh = syntheticEventKey(fresh, 0);
    const kOff = syntheticEventKey(offlineAck, 0);
    await Promise.all([call(a1, "admit", kSeen), call(b, "admit", kSeen), call(b, "admit", kOff), call(a1, "admit", kOff)]);

    await ctxB.setOffline(true);
    // A 가 확인하는 동안 B 는 알 수 없다 → B 의 오래된 카드는 남지만 새 카드는 입장하지 못한다
    await call(a1, "end", kSeen, "close");
    await expect.poll(() => serverKeys(id1).then((k) => k.includes(kSeen)), { timeout: 20_000 }).toBe(true);
    await call(b, "resync").catch(() => undefined);
    expect(await call<boolean>(b, "isReady")).toBe(false);
    expect(await call<string>(b, "admit", kFresh)).toMatch(/blocked|vanished/);
    expect(await cardCount(b, kFresh)).toBe(0);
    // B 의 오프라인 확인 — 기기 정리는 즉시, 서버 확정은 아직 아님
    await call(b, "end", kOff, "swipe");
    expect(await cardCount(b, kOff)).toBe(0);
    expect(await call<boolean>(b, "isServerAcked", kOff)).toBe(false);
    expect((await call<{ outbox: number }>(b, "snapshot")).outbox).toBe(1);
    expect(await serverKeys(id1)).not.toContain(kOff);

    await ctxB.setOffline(false);
    await b.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => serverKeys(id1).then((k) => k.includes(kOff)), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => cardCount(a1, kOff), { timeout: 20_000 }).toBe(0);
    await expect.poll(() => call<boolean>(b, "isServerAcked", kSeen), { timeout: 20_000 }).toBe(true);
    expect(await cardCount(b, kSeen)).toBe(0); // 복귀 후 A 의 확인이 반영되어 정리됨
    expect((await serverKeys(id1)).filter((k) => k === kOff || k === kSeen)).toHaveLength(2);
    // 복구 뒤 새 건은 각 기기에서 한 번 입장
    await expect.poll(() => call<boolean>(b, "isReady"), { timeout: 20_000 }).toBe(true);
    expect(await call<string>(b, "admit", kFresh)).toBe("displayed");
    expect(await call<string>(a1, "admit", kFresh)).toBe("displayed");
  });

  test("같은 프로필 두 탭이 각자 다른 사건을 오프라인 확인해도 전송 대기가 서로 지워지지 않고 복구 후 모두 전송된다", async () => {
    const [e1, e2] = [await newEvent(id1), await newEvent(id1)];
    const [k1, k2] = [syntheticEventKey(e1, 0), syntheticEventKey(e2, 0)];
    await ctxA.setOffline(true);
    expect(await call<boolean>(a1, "ack", k1)).toBe(true);
    expect(await call<boolean>(a2, "ack", k2)).toBe(true);
    await call(a1, "resync").catch(() => undefined);
    await call(a2, "resync").catch(() => undefined);
    // 저장소는 사건별 키 — 두 탭의 대기가 모두 남아 있다
    const stored = await a1.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("realty_alert_ack_outbox_v2:")).length);
    expect(stored).toBe(2);
    expect((await call<{ outbox: number }>(a1, "snapshot")).outbox).toBe(2);
    expect(await serverKeys(id1)).not.toContain(k1);
    expect(await serverKeys(id1)).not.toContain(k2);

    await ctxA.setOffline(false);
    await a1.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => serverKeys(id1).then((k) => k.includes(k1) && k.includes(k2)), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => a1.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("realty_alert_ack_outbox_v2:")).length), { timeout: 20_000 }).toBe(0);
  });

  test("세대 교체: 이전 세대 확인은 새 세대에 번지지 않고, 이전 세대 확인 요청은 거절된다", async () => {
    const e = await newEvent(id1, 0);
    const k0 = syntheticEventKey(e, 0);
    const k1 = syntheticEventKey(e, 1);
    await Promise.all([call(a1, "admit", k0), call(b, "admit", k0)]);
    await call(a1, "end", k0, "close");
    await expect.poll(() => call<boolean>(b, "isServerAcked", k0), { timeout: 20_000 }).toBe(true);

    const { error } = await admin().from("alert_synthetic_events").update({ generation: 1 }).eq("event_id", e);
    expect(error).toBeNull();
    await expect.poll(() => call<boolean>(b, "canAdmit", k1), { timeout: 10_000 }).toBe(true);
    expect(await Promise.all([call<string>(a1, "admit", k1), call<string>(b, "admit", k1)])).toEqual(["displayed", "displayed"]);

    // 세대가 이미 올라간 뒤 지연 도착한 이전 세대 확인 요청은 거절된다 — 새 세대는 그대로 미확인
    const stale = await a1.request.post(ACK_URL, { headers: { Authorization: `Bearer ${tok1}` }, data: { acks: [{ kind: "synthetic", eventId: e, generation: 0 }] } });
    expect(((await stale.json()) as { results: Array<{ result: string }> }).results[0].result).toBe("rejected");
    expect(await serverKeys(id1)).toContain(k0); // 이전 세대에서 이미 기록된 확인은 그대로
    expect(await serverKeys(id1)).not.toContain(k1);
    expect(await cardCount(a1, k1)).toBe(1);
    expect(await cardCount(b, k1)).toBe(1);
  });

  test("계정 분리: 다른 계정은 내 확인을 보지 못하고, 내 사건을 확인할 수 없으며, 기기 이력도 계정별이다", async () => {
    const mine = await newEvent(id1);
    const kMine = syntheticEventKey(mine, 0);
    await call(a1, "admit", kMine);
    await call(a1, "ack", kMine);
    await expect.poll(() => serverKeys(id1).then((k) => k.includes(kMine)), { timeout: 20_000 }).toBe(true);

    await call(c, "resync");
    expect(await call<boolean>(c, "isAcked", kMine)).toBe(false);
    await expect.poll(() => call<boolean>(c, "canAdmit", kMine), { timeout: 10_000 }).toBe(true); // 다른 계정의 확인에 막히지 않는다(사건 자체는 권한이 없다)
    // 다른 계정이 내 사건을 확인하려 하면 서버가 거절하고 내 기록은 변하지 않는다
    const before = await serverKeys(id1);
    const res = await c.request.post(ACK_URL, { headers: { Authorization: `Bearer ${tok2}` }, data: { acks: [{ kind: "synthetic", eventId: mine, generation: 0 }] } });
    expect(((await res.json()) as { results: Array<{ result: string }> }).results[0].result).toBe("rejected");
    expect(await serverKeys(id1)).toEqual(before);
    expect(await serverKeys(id2)).toEqual([]);

    // 같은 기기 저장소에서 계정이 달라도 이력 키가 섞이지 않는다(실제 IndexedDB)
    const u2 = await call<string>(c, "uid");
    expect(await call<string>(a1, "reserveFor", u2, kMine)).toBe("reserved");
    expect(await call<string>(a1, "confirmFor", u2, kMine)).toBe("confirmed");
    expect(await call<string[]>(a1, "shown")).toContain(kMine);
    expect(id2).toBe(u2);
  });

  test("같은 프로필 탭: 실제 IndexedDB 에서 동시 예약은 키마다 정확히 한 탭, 확정 통지·재접속 유지", async () => {
    const uid = id1;
    const keys = Array.from({ length: 12 }, () => syntheticEventKey(randomUUID(), 0));
    const [r1, r2] = await Promise.all([
      Promise.all(keys.map((k) => call<string>(a1, "reserveFor", uid, k))),
      Promise.all(keys.map((k) => call<string>(a2, "reserveFor", uid, k))),
    ]);
    keys.forEach((_k, i) => expect([r1[i], r2[i]].sort()).toEqual(["busy", "reserved"]));
    const winnerTab = (i: number) => (r1[i] === "reserved" ? a1 : a2);
    const loserTab = (i: number) => (r1[i] === "reserved" ? a2 : a1);
    expect(await call<string>(winnerTab(0), "confirmFor", uid, keys[0])).toBe("confirmed");
    expect(await call<string>(loserTab(0), "confirmFor", uid, keys[0])).toBe("duplicate"); // 이미 이 기기에서 표시 확정됨
    await expect.poll(async () => (await call<Array<{ type: string; eventKey: string }>>(loserTab(0), "events")).some((e) => e.type === "shown" && e.eventKey === keys[0]), { timeout: 10_000 }).toBe(true);
    expect(await call<string>(loserTab(0), "reserveFor", uid, keys[0])).toBe("shown");
    // 재접속(새로고침) 뒤에도 유지
    await a2.reload({ waitUntil: "domcontentloaded" });
    await attach(a2);
    expect(await call<string>(a2, "reserveFor", uid, keys[0])).toBe("shown");
    expect((await call<{ persistent: boolean }>(a2, "historyStatus")).persistent).toBe(true);
  });
});
