// 규칙은 src/lib/notificationNavigation.ts 와 같다 — 함께 수정한다.
const NAV_ID = /^[A-Za-z0-9_-]{1,128}$/;
const NAV_VALUE = /^[A-Za-z0-9_.:-]{1,128}$/;
const NAV_QUERY = ["scrollMatch", "match", "scrollShare", "extAlert", "extTarget"];
const NAV_LISTS = ["customers", "properties", "schedules", "navi", "chat"];
const NAV_DETAILS = ["customers", "properties", "chat"];
const STATUS_TIMEOUT_MS = 1200;

function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** 같은 서비스의 안전한 내부 경로만 돌려준다(이전 절대 링크는 같은 origin 일 때만). */
// 같은 항목의 지연 도착이 최신 세대를 덮지 않게 알림센터 조회와 표시를 직렬화한다.
let shareDisplayQueue = Promise.resolve();

function isReshare(tag, data) {
  const parsed = /^rs2:([a-f0-9]{16}):[a-f0-9]{16}:\d+$/.exec(tag);
  return parsed && data && data.account === parsed[1] &&
    Number.isSafeInteger(data.shareGeneration) && data.shareGeneration >= 0;
}

function showPush(payload, options) {
  if (!isReshare(payload.tag, payload)) return self.registration.showNotification(payload.title, options);
  const task = shareDisplayQueue.then(async () => {
    let generation = payload.shareGeneration;
    let quiet = payload.replace === true;
    try {
      const list = await self.registration.getNotifications({ tag: payload.tag });
      for (const n of list) {
        if (n.tag !== payload.tag || !isReshare(n.tag, n.data)) continue;
        // push 이벤트는 항상 표시한다. 늦게 온 구 세대는 현재 문구와 이동 경로로 조용히 대체한다.
        quiet = true;
        if (n.data.shareGeneration >= generation) {
          generation = n.data.shareGeneration;
          options.data.url = normalizePath(n.data.url);
        }
      }
    } catch { /* 조회 미지원이면 발송 시 결정한 교체 정책 사용 */ }
    options.data.shareGeneration = generation;
    if (quiet) {
      options.silent = true;
      options.renotify = false;
    }
    return self.registration.showNotification(payload.title, options);
  });
  shareDisplayQueue = task.catch(() => {});
  return task;
}

function normalizePath(raw) {
  if (typeof raw !== "string") return "/";
  const input = raw.trim();
  if (!input || input.length > 1024 || /[\u0000-\u001f\u007f\u005c]/.test(input)) return "/";
  let rest = input;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input)) {
    let u;
    try {
      u = new URL(input);
    } catch {
      return "/";
    }
    if (u.origin !== self.location.origin || u.username || u.password) return "/";
    rest = u.pathname + u.search;
  } else if (!input.startsWith("/") || input.startsWith("//")) {
    return "/";
  }
  const hash = rest.indexOf("#");
  if (hash >= 0) rest = rest.slice(0, hash);
  const q = rest.indexOf("?");
  let pathPart = q >= 0 ? rest.slice(0, q) : rest;
  const query = q >= 0 ? rest.slice(q + 1) : "";
  if (pathPart.length > 1 && pathPart.endsWith("/")) pathPart = pathPart.slice(0, -1);
  const parts = pathPart === "/" ? [] : pathPart.slice(1).split("/");
  if (parts.some((s) => s === "" || s === "." || s === "..")) return "/";
  let path;
  if (parts.length === 0) path = "/";
  else if (parts.length === 1 && NAV_LISTS.includes(parts[0])) path = parts[0] === "navi" ? "/schedules" : "/" + parts[0];
  else if (parts.length === 2 && NAV_DETAILS.includes(parts[0]) && NAV_ID.test(safeDecode(parts[1]) || "")) {
    path = "/" + parts[0] + "/" + encodeURIComponent(safeDecode(parts[1]));
  } else return "/";
  const out = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(query)) {
    if (NAV_QUERY.includes(k) && !out.has(k) && NAV_VALUE.test(v)) out.set(k, v);
  }
  const qs = out.toString();
  return qs ? path + "?" + qs : path;
}

self.addEventListener("push", (event) => {
  let payload = {
    title: "현장동선",
    body: "새 알림이 있습니다.",
    url: "/",
    tag: "alert",
  };
  try {
    if (event.data) {
      payload = { ...payload, ...event.data.json() };
    }
  } catch {
    /* ignore */
  }

  event.waitUntil(
    showPush(payload, {
      body: payload.body,
      icon: "/icon-192.png?v=20260823d",
      badge: "/notification-badge-96.png?v=20260823f", // 투명 단색 — 상태 표시줄 마스킹용
      tag: payload.tag,
      // 상대 경로로 정규화해 저장 — 이전 절대 링크도 같은 서비스일 때만 경로로 바뀐다
      // account: 수신 계정의 해시 키(16자 hex)만 허용 — 앱이 확인 완료한 알림을 같은 계정에서만 정리하는 데 쓴다
      data: {
        url: normalizePath(payload.url),
        ...(typeof payload.account === "string" && /^[0-9a-f]{16}$/.test(payload.account) ? { account: payload.account } : {}),
      },
    })
  );
});

/** 같은 scope 의 창에 안전한 상태(설치 앱 여부·로그인 여부)만 묻는다. 응답이 없으면 null. */
function askStatus(client) {
  return new Promise((resolve) => {
    let done = false;
    const channel = new MessageChannel();
    const finish = (v) => {
      if (done) return;
      done = true;
      channel.port1.close();
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), STATUS_TIMEOUT_MS);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      const d = e.data || {};
      finish({ standalone: d.standalone === true, loggedIn: d.loggedIn === true });
    };
    try {
      client.postMessage({ type: "NOTIFICATION_STATUS" }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

/** 로그인된 설치 앱 > 로그인된 일반 창 > 로그인 안 된 설치 앱 > 그 외 */
function rank(s) {
  if (s.loggedIn) return s.standalone ? 3 : 2;
  return s.standalone ? 1 : 0;
}

/** 관리자 창은 알림을 받을 창 후보에서도 뺀다 */
function isAdminUrl(url) {
  try {
    const p = new URL(url).pathname;
    return p === "/admin" || p.startsWith("/admin/");
  } catch {
    return true;
  }
}

async function openFallback(path) {
  if (self.clients.openWindow) {
    try {
      return await self.clients.openWindow(path);
    } catch {
      /* 일부 환경은 거부 — 아래 사용자 제스처 없는 경우와 같다 */
    }
  }
  return undefined;
}

// 어떤 창이 앞으로 나오는지는 OS 가 정하므로 보장하지 않는다. 설치 앱·로그인 창을 우선 시도할 뿐이다.
async function routeClick(path) {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const scope = self.registration.scope;
  const mine = all.filter((c) => c.url.startsWith(scope) && !isAdminUrl(c.url));
  const answered = (
    await Promise.all(mine.map(async (client) => ({ client, status: await askStatus(client) })))
  ).filter((x) => x.status);
  if (answered.length === 0) return openFallback(path); // 응답 없는/닫힌 앱
  answered.sort((a, b) => rank(b.status) - rank(a.status));
  const target = answered[0].client;
  try {
    // 앱이 열려 있으면 홈으로 초기화하지 않고 앱 안 router 로 이동시킨다
    target.postMessage({ type: "NOTIFICATION_NAVIGATE", path });
    if ("focus" in target) await target.focus();
    return undefined;
  } catch {
    return openFallback(path);
  }
}

self.addEventListener("notificationclick", (event) => {
  // 교체 태그를 직접 닫으면 지연된 클릭이 새 세대를 닫을 수 있다. 실제 확인 때만 정리한다.
  if (!isReshare(event.notification.tag, event.notification.data)) event.notification.close();
  const path = normalizePath(event.notification.data && event.notification.data.url);
  event.waitUntil(routeClick(path));
});
