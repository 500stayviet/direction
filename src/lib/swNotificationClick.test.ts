import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import { inflateSync } from "node:zlib";

const SRC = readFileSync("public/sw.js", "utf8");
const ORIGIN = "https://app.example.com";

type Status = { standalone: boolean; loggedIn: boolean } | "silent" | "throw";
type FakeClient = {
  url: string;
  status: Status;
  focused: number;
  messages: unknown[];
  focus: () => Promise<void>;
  postMessage: (msg: { type: string; path?: string }, ports?: MessagePort[]) => void;
};

function makeClient(url: string, status: Status): FakeClient {
  const c: FakeClient = {
    url,
    status,
    focused: 0,
    messages: [],
    focus: async () => {
      c.focused += 1;
    },
    postMessage(msg, ports) {
      if (msg.type === "NOTIFICATION_STATUS") {
        if (c.status === "throw") throw new Error("detached");
        if (c.status !== "silent") ports?.[0]?.postMessage(c.status);
        return;
      }
      c.messages.push(msg);
    },
  };
  return c;
}

/** sw.js 를 격리된 vm 에서 실행하고 notificationclick/push 를 직접 발생시킨다 */
function loadSw(clients: FakeClient[], opts: { openWindowFails?: boolean } = {}) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const opened: string[] = [];
  const shown: { title: string; options: { data: { url: string } } }[] = [];
  const self = {
    location: { origin: ORIGIN },
    registration: {
      scope: `${ORIGIN}/`,
      showNotification: async (title: string, options: { data: { url: string } }) => {
        shown.push({ title, options });
      },
    },
    clients: {
      matchAll: async () => clients,
      openWindow: async (u: string) => {
        if (opts.openWindowFails) throw new Error("denied");
        opened.push(u);
      },
    },
    addEventListener: (t: string, fn: (e: unknown) => void) => {
      handlers[t] = fn;
    },
  };
  const ctx = vm.createContext({
    self,
    URL,
    URLSearchParams,
    MessageChannel,
    Promise,
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    decodeURIComponent,
  });
  vm.runInContext(SRC, ctx);
  async function click(url: unknown) {
    let wait: Promise<unknown> = Promise.resolve();
    handlers.notificationclick({
      notification: { close() {}, data: { url } },
      waitUntil: (p: Promise<unknown>) => {
        wait = p;
      },
    });
    await wait;
  }
  async function push(payload: unknown) {
    let wait: Promise<unknown> = Promise.resolve();
    handlers.push({
      data: { json: () => payload },
      waitUntil: (p: Promise<unknown>) => {
        wait = p;
      },
    });
    await wait;
  }
  return { click, push, opened, shown };
}

const LOGGED_APP = { standalone: true, loggedIn: true } as const;
const LOGGED_TAB = { standalone: false, loggedIn: true } as const;
const GUEST_APP = { standalone: true, loggedIn: false } as const;

describe("sw.js notificationclick", () => {
  it("로그인된 설치 앱을 일반 브라우저 탭보다 우선해 앱 안 이동 메시지와 focus 를 보낸다", async () => {
    const tab = makeClient(`${ORIGIN}/customers`, LOGGED_TAB);
    const app = makeClient(`${ORIGIN}/`, LOGGED_APP);
    const sw = loadSw([tab, app]);
    await sw.click("/customers/c1?scrollMatch=1&match=p1");
    assert.deepEqual(JSON.parse(JSON.stringify(app.messages)), [{ type: "NOTIFICATION_NAVIGATE", path: "/customers/c1?scrollMatch=1&match=p1" }]);
    assert.equal(app.focused, 1);
    assert.equal(tab.messages.length, 0);
    assert.equal(sw.opened.length, 0);
  });

  it("로그인된 일반 탭이 로그인 안 된 설치 앱보다 우선한다", async () => {
    const tab = makeClient(`${ORIGIN}/schedules`, LOGGED_TAB);
    const guestApp = makeClient(`${ORIGIN}/`, GUEST_APP);
    const sw = loadSw([guestApp, tab]);
    await sw.click("/schedules?scrollShare=s1");
    assert.equal(tab.messages.length, 1);
    assert.equal((tab.messages[0] as { path: string }).path, "/schedules?scrollShare=s1");
    // 옛 /navi 알림도 /schedules 로 정규화
    const legacyTab = makeClient(`${ORIGIN}/schedules`, LOGGED_TAB);
    const legacySw = loadSw([legacyTab]);
    await legacySw.click("/navi?scrollShare=s1");
    assert.equal((legacyTab.messages[0] as { path: string }).path, "/schedules?scrollShare=s1");
    const unsafeSw = loadSw([]);
    await unsafeSw.click("/navi/s1");
    assert.deepEqual(unsafeSw.opened, ["/"]);
    assert.equal(guestApp.messages.length, 0);
  });

  it("로그인 안 된 창만 있으면 그 창에 같은 경로를 보내 로그인 화면·목적지 보관으로 이어지게 한다", async () => {
    const guest = makeClient(`${ORIGIN}/`, GUEST_APP);
    const sw = loadSw([guest]);
    await sw.click("/chat/t1");
    assert.deepEqual(JSON.parse(JSON.stringify(guest.messages)), [{ type: "NOTIFICATION_NAVIGATE", path: "/chat/t1" }]);
  });

  it("관리자 창은 후보에서 제외한다(관리자 창만 있으면 같은 내부 경로로 새 창)", async () => {
    const admin = makeClient(`${ORIGIN}/admin/users`, LOGGED_APP);
    const adminRoot = makeClient(`${ORIGIN}/admin`, LOGGED_APP);
    const sw = loadSw([admin, adminRoot]);
    await sw.click("/customers/c1");
    assert.equal(admin.messages.length, 0);
    assert.equal(adminRoot.messages.length, 0);
    assert.equal(admin.focused + adminRoot.focused, 0);
    assert.deepEqual(sw.opened, ["/customers/c1"]);
    // 관리자 창이 있어도 일반 창이 있으면 그쪽으로
    const app = makeClient(`${ORIGIN}/`, LOGGED_TAB);
    const sw2 = loadSw([admin, app]);
    await sw2.click("/customers/c1");
    assert.equal(app.messages.length, 1);
    assert.equal(admin.messages.length, 0);
  });

  it("다른 scope 의 창은 후보가 아니다", async () => {
    const other = makeClient("https://other.example.com/", LOGGED_APP);
    const sw = loadSw([other]);
    await sw.click("/");
    assert.equal(other.messages.length, 0);
    assert.deepEqual(sw.opened, ["/"]);
  });

  it("앱이 닫혀 있으면 같은 내부 경로로 새 창을 연다", async () => {
    const sw = loadSw([]);
    await sw.click("/properties/p1?extAlert=1&extTarget=nm_c_a");
    assert.deepEqual(sw.opened, ["/properties/p1?extAlert=1&extTarget=nm_c_a"]);
  });

  it("상태 응답이 없거나 불가한 창만 있으면(응답 불가) 새 창으로 대체한다", async () => {
    const silent = makeClient(`${ORIGIN}/`, "silent");
    const broken = makeClient(`${ORIGIN}/schedules`, "throw");
    const sw = loadSw([silent, broken]);
    await sw.click("/schedules");
    assert.equal(silent.messages.length + broken.messages.length, 0);
    assert.deepEqual(sw.opened, ["/schedules"]);
  });

  it("응답하는 창이 하나라도 있으면 응답 없는 창은 무시하고 그 창을 쓴다", async () => {
    const silent = makeClient(`${ORIGIN}/`, "silent");
    const ok = makeClient(`${ORIGIN}/customers`, LOGGED_TAB);
    const sw = loadSw([silent, ok]);
    await sw.click("/customers");
    assert.equal(ok.messages.length, 1);
    assert.equal(sw.opened.length, 0);
  });

  it("안전하지 않은 목적지는 홈으로 바꾸고 인증 정보는 메시지에 싣지 않는다", async () => {
    const app = makeClient(`${ORIGIN}/`, LOGGED_APP);
    const sw = loadSw([app]);
    await sw.click("https://evil.example.com/customers/c1");
    await sw.click("/admin/users");
    await sw.click("/customers/c1?token=secret&match=p1");
    assert.deepEqual(
      app.messages.map((m) => (m as { path: string }).path),
      ["/", "/", "/customers/c1?match=p1"]
    );
    assert.deepEqual(Object.keys(app.messages[0] as object).sort(), ["path", "type"]);
  });

  it("openWindow 가 거부돼도 오류 없이 끝난다", async () => {
    const sw = loadSw([], { openWindowFails: true });
    await sw.click("/customers/c1");
    assert.equal(sw.opened.length, 0);
  });

  it("push 수신 시 이전 같은 서비스 절대 링크는 상대 경로로 저장하고 다른 origin 은 홈으로 바꾼다", async () => {
    const sw = loadSw([]);
    await sw.push({ title: "t", body: "b", url: `${ORIGIN}/customers/c1?scrollMatch=1&match=p1`, tag: "x" });
    await sw.push({ title: "t", body: "b", url: "https://evil.example.com/customers/c1", tag: "y" });
    assert.equal(sw.shown[0].options.data.url, "/customers/c1?scrollMatch=1&match=p1");
    assert.equal(sw.shown[1].options.data.url, "/");
  });

  it("push 알림은 컬러 앱 아이콘(icon)과 전용 투명 배지(badge)를 분리하고 링크·tag 는 유지한다", async () => {
    const sw = loadSw([]);
    await sw.push({ title: "t", body: "b", url: "/chat/t1", tag: "match:1" });
    const o = sw.shown[0].options as { icon: string; badge: string; tag: string; data: { url: string } };
    assert.match(o.icon, /^\/icon-192\.png/);
    assert.match(o.badge, /^\/notification-badge-96\.png\?v=20260823f$/);
    assert.notEqual(o.icon.split("?")[0], o.badge.split("?")[0]);
    assert.equal(o.tag, "match:1");
    assert.equal(o.data.url, "/chat/t1");
  });

  it("push 의 account 는 16자 hex 해시일 때만 data 에 보관하고, 아니면 버린다(링크·tag 회귀 없음)", async () => {
    const sw = loadSw([]);
    await sw.push({ title: "t", body: "b", url: "/customers", tag: "x", account: "0123456789abcdef" });
    await sw.push({ title: "t", body: "b", url: "/customers", tag: "y", account: "user-uuid-raw" });
    await sw.push({ title: "t", body: "b", url: "/customers", tag: "z" });
    const d = (i: number) => sw.shown[i].options.data as { url: string; account?: string };
    assert.equal(d(0).account, "0123456789abcdef");
    assert.equal(d(1).account, undefined);
    assert.equal(d(2).account, undefined);
    assert.equal(d(0).url, "/customers");
  });

  it("페이지 Notification 도 같은 배지를 넘기고 icon 은 그대로 둔다", () => {
    const src = readFileSync("src/lib/webNotifications.ts", "utf8");
    assert.match(src, /icon: "\/icon-192\.png\?v=20260823d"/);
    assert.match(src, /badge: "\/notification-badge-96\.png\?v=20260823f"/);
  });

  it("notification-badge-96.png — 96×96 RGBA, 투명 배경, 흰색 단색 글자 마스크, 2×2 글자 배치", () => {
    const { w, h, px } = decodePng(readFileSync("public/notification-badge-96.png"));
    assert.deepEqual([w, h], [96, 96]);
    let transparent = 0;
    let opaque = 0;
    for (let i = 0; i < w * h; i += 1) {
      const a = px[i * 4 + 3];
      if (a === 0) transparent += 1;
      if (a > 200) opaque += 1;
      if (a > 0) assert.deepEqual([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]], [255, 255, 255]); // 모양은 알파로만
    }
    for (const i of [0, w - 1, (h - 1) * w, h * w - 1]) assert.equal(px[i * 4 + 3], 0); // 네 모서리 투명(흰 네모 없음)
    assert.ok(transparent / (w * h) > 0.4, "투명 영역이 충분해야 한다");
    assert.ok(opaque / (w * h) > 0.12, "글자 획이 충분히 굵어야 한다");
    // 2×2 글자(현장/동선) — 네 사분면 모두에 글자 픽셀이 있고 중앙 십자 여백이 있다
    const quad = [0, 0, 0, 0];
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (px[(y * w + x) * 4 + 3] > 200) quad[(y >= 48 ? 2 : 0) + (x >= 48 ? 1 : 0)] += 1;
    for (const q of quad) assert.ok(q > 150, `사분면 글자 픽셀 ${q}`);
    // 24px 축소(Android 상태 표시줄) — 4x4 평균 알파가 높은 칸이 충분히 남아 글자가 뭉개지지 않는다
    let solid = 0;
    let partial = 0;
    for (let cy = 0; cy < 24; cy += 1) {
      for (let cx = 0; cx < 24; cx += 1) {
        let sum = 0;
        for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) sum += px[((cy * 4 + y) * w + cx * 4 + x) * 4 + 3];
        if (sum / 16 > 200) solid += 1;
        else if (sum / 16 > 60) partial += 1;
      }
    }
    assert.ok(solid + partial >= 90, `24px 에서 글자 칸 ${solid + partial}`);
  });

  it("notification-badge.svg 는 글자 마스크 이미지만 담고 배경·색 도형·폰트를 쓰지 않는다", () => {
    const svg = readFileSync("public/notification-badge.svg", "utf8");
    assert.match(svg, /<image [^>]*data:image\/png;base64,/);
    assert.doesNotMatch(svg, /<(rect|circle|path|text)|fill=|stroke=|font/);
  });
});

/** 8비트 RGBA 비인터레이스 PNG 디코더(테스트용) */
function decodePng(buf: Buffer): { w: number; h: number; px: Uint8Array } {
  let off = 8;
  let w = 0;
  let h = 0;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      assert.equal(data[8], 8);
      assert.equal(data[9], 6); // RGBA
      assert.equal(data[12], 0); // 비인터레이스
    } else if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = w * bpp;
  const px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y += 1) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      let add = 0;
      if (f === 1) add = a;
      else if (f === 2) add = b;
      else if (f === 3) add = (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + x] = (v + add) & 255;
    }
  }
  return { w, h, px };
}
