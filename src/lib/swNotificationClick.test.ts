import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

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
    const tab = makeClient(`${ORIGIN}/navi`, LOGGED_TAB);
    const guestApp = makeClient(`${ORIGIN}/`, GUEST_APP);
    const sw = loadSw([guestApp, tab]);
    await sw.click("/navi?scrollShare=s1");
    assert.equal(tab.messages.length, 1);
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
    const broken = makeClient(`${ORIGIN}/navi`, "throw");
    const sw = loadSw([silent, broken]);
    await sw.click("/navi");
    assert.equal(silent.messages.length + broken.messages.length, 0);
    assert.deepEqual(sw.opened, ["/navi"]);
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
});
