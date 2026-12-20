import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  applyAppBadge,
  computeBadgeCount,
  isTeamSeeded,
  parseOsTag,
  pushAccountKey,
  selectNotificationsToClose,
  advanceBadgeSession,
  createBadgeWriter,
  getSharedBadgeWriter,
  isConfirmedSignedOut,
  markSignedOutHandled,
  resetBadgeLifecycleForTests,
  shouldClearForConfirmedSignedOut,
} from "./notificationBadgeSync";
import { pushAccountKey as serverAccountKey } from "./webPushSend";
import {
  applyAlertStateFromRemote,
  ensureTeamAlertsUser,
  getSeenEvents,
  markMatchSeen,
  markShareSeen,
  type AlertState,
} from "./teamAlerts";
import {
  applyExternalSnapshot,
  ensureExternalAlertsUser,
  isExternalAlertsReady,
  markExternalServerReady,
  subscribeExternalAlerts,
} from "./externalMatchAlerts";

const state = (over: Partial<AlertState> = {}): AlertState => ({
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
  ...over,
});
const ACC = "0123456789abcdef";

describe("알림 태그·계정 키", () => {
  it("서버 태그와 페이지 태그(web: 접두)를 같은 형식으로 해석하고 모르는 형식은 버린다", () => {
    assert.deepEqual(parseOsTag("match:c1::p1"), { kind: "match", tag: "match:c1::p1" });
    assert.deepEqual(parseOsTag("web:newMatch:c1::p1"), { kind: "newMatch", tag: "newMatch:c1::p1" });
    assert.deepEqual(parseOsTag("share:navi:x1"), { kind: "share", tag: "share:navi:x1" });
    for (const bad of ["alert", "", "share:other:1", "match:c1", "chat:t1", null, undefined]) assert.equal(parseOsTag(bad as string), null);
  });

  it("서버·클라이언트 계정 키가 같고 원본 userId 를 담지 않는다", async () => {
    const uid = "11111111-2222-3333-4444-555555555555";
    const client = await pushAccountKey(uid);
    assert.equal(client, serverAccountKey(uid));
    assert.match(client ?? "", /^[0-9a-f]{16}$/);
    assert.ok(!uid.includes(client ?? "x"));
  });

});

describe("실제 확인 사건만 OS 알림을 닫는다", () => {
  const ev = (tag: string, at: number, uid = "u1") => ({ uid, tag, at });
  const notif = (tag: string, timestamp: number, account: string | null = ACC) => ({ tag, account, timestamp });
  const pick = (notifications: ReturnType<typeof notif>[], events: ReturnType<typeof ev>[], uid: string | null = "u1", account: string | null = ACC) =>
    selectNotificationsToClose({ notifications, account, uid, events }).map((x) => x.tag);

  it("확인 사건과 같은 태그이고 그 전에 표시된 알림만 닫는다(일부 확인 시 나머지 유지)", () => {
    assert.deepEqual(pick([notif("match:c1::p1", 100), notif("match:c2::p2", 100)], [ev("match:c1::p1", 200)]), ["match:c1::p1"]);
  });

  it("확인 뒤 도착한 같은 태그의 후속 알림은 보존한다", () => {
    assert.deepEqual(pick([notif("share:customers:a", 300)], [ev("share:customers:a", 200)]), []);
    // 같은 태그로 확인 전 알림 + 확인 뒤 교체 알림이 섞여도 시각으로 구분
    assert.deepEqual(pick([notif("share:customers:a", 150), notif("share:customers:a", 250)], [ev("share:customers:a", 200)]), ["share:customers:a"]);
  });

  it("확인 사건이 없으면(목록 소멸·초기 미로드·공유 철회) 아무것도 닫지 않는다", () => {
    assert.deepEqual(pick([notif("match:c1::p1", 100), notif("share:navi:z", 100)], []), []);
  });

  it("페이지 알림 접두(web:)도 같은 태그로 본다", () => {
    assert.deepEqual(pick([notif("web:match:c1::p1", 100)], [ev("match:c1::p1", 200)]), ["web:match:c1::p1"]);
  });

  it("다른 계정 사건·레거시(계정 없음)·형식 불명·시각 불명·계정 키 불량은 닫지 않는다", () => {
    const events = [ev("match:c1::p1", 200), ev("match:c2::p2", 200, "u2")];
    assert.deepEqual(pick([notif("match:c1::p1", 100, "ffffffffffffffff"), notif("match:c1::p1", 100, null)], events), []);
    assert.deepEqual(pick([notif("match:c2::p2", 100)], events), []); // 다른 계정의 확인 사건
    assert.deepEqual(pick([notif("chat:t1", 100)], [ev("chat:t1", 200)]), []);
    assert.deepEqual(selectNotificationsToClose({ notifications: [{ tag: "match:c1::p1", account: ACC }], account: ACC, uid: "u1", events }), []);
    assert.deepEqual(pick([notif("match:c1::p1", 100)], events, "u1", "bad"), []);
    assert.deepEqual(pick([notif("match:c1::p1", 100)], events, null), []);
  });

  describe("teamAlerts 의 확인 사건 발생", () => {
    const base = (over: Partial<AlertState>) => state(over);
    const setup = (over: Partial<AlertState>) => {
      ensureTeamAlertsUser(null);
      ensureTeamAlertsUser("u1");
      applyAlertStateFromRemote(base(over));
    };
    const tags = () => getSeenEvents().map((e) => e.tag);

    it("markShareSeen / markMatchSeen 만 사건을 만든다", () => {
      setup({ unseenShare: { customers: ["a"], properties: [], navi: [] }, unseenMatchCustomer: ["c1::p1"] });
      assert.deepEqual(tags(), []);
      markShareSeen("customers", "a");
      markMatchSeen("c1", "p1", "customer", false);
      assert.deepEqual(tags(), ["share:customers:a", "match:c1::p1"]);
      assert.ok(getSeenEvents().every((e) => e.uid === "u1" && e.at > 0));
    });

    it("공유 철회·매칭 소멸로 목록에서 사라지는 것(원격 반영)은 사건이 아니다", () => {
      setup({ unseenShare: { customers: ["a"], properties: [], navi: [] } });
      applyAlertStateFromRemote(base({})); // 사라짐
      assert.deepEqual(tags(), []);
    });

    it("이미 미확인이 아닌 항목을 다시 확인해도 사건이 없다", () => {
      setup({});
      markShareSeen("customers", "none");
      markMatchSeen("c1", "p1", "customer", false);
      assert.deepEqual(tags(), []);
    });

    it("같은 태그가 고객·매물 양쪽에 미확인이면 한쪽 확인만으로는 사건을 만들지 않는다", () => {
      setup({ unseenMatchCustomer: ["c1::p1"], unseenMatchProperty: ["c1::p1"], unseenNewMatchCustomer: ["c2::p2"], unseenNewMatchProperty: ["c2::p2"] });
      markMatchSeen("c1", "p1", "customer", false);
      markMatchSeen("c2", "p2", "customer", true);
      assert.deepEqual(tags(), []);
      markMatchSeen("c1", "p1", "property", false);
      markMatchSeen("c2", "p2", "property", true);
      assert.deepEqual(tags(), ["match:c1::p1", "newMatch:c2::p2"]);
    });

    it("계정 전환 시 이전 계정의 사건은 사라진다", () => {
      setup({ unseenShare: { customers: ["a"], properties: [], navi: [] } });
      markShareSeen("customers", "a");
      assert.equal(getSeenEvents().length, 1);
      ensureTeamAlertsUser("u2");
      assert.equal(getSeenEvents().length, 0);
      ensureTeamAlertsUser(null);
    });
  });
});

describe("외부 매칭 준비 상태(검증 성공 기준)", () => {
  it("저장된 기준만으로는 준비가 아니고, 서버 검증 성공 뒤에야 준비 — 내용이 같아도 구독자에게 전달", () => {
    ensureExternalAlertsUser(null);
    ensureExternalAlertsUser("ux1");
    assert.equal(isExternalAlertsReady("ux1"), false);
    let notified = 0;
    const off = subscribeExternalAlerts(() => (notified += 1));
    markExternalServerReady("ux1");
    assert.equal(isExternalAlertsReady("ux1"), false); // 서버 설정 준비만으로는 아직 아님
    const before = notified;
    assert.equal(applyExternalSnapshot("ux1", [], () => false, 1), true);
    assert.equal(isExternalAlertsReady("ux1"), true);
    assert.ok(notified > before, "첫 성공 검증은 내용이 같아도 알린다");
    const mid = notified;
    applyExternalSnapshot("ux1", [], () => false, 2); // 이미 검증됨 + 동일 내용 — 불필요한 알림 없음
    assert.equal(notified, mid);
    assert.equal(isExternalAlertsReady("ux2"), false); // 다른 계정
    off();
    ensureExternalAlertsUser(null);
  });

  it("계정이 바뀌면 준비 상태가 초기화된다", () => {
    ensureExternalAlertsUser("ux1");
    markExternalServerReady("ux1");
    applyExternalSnapshot("ux1", [], () => false, 1);
    assert.equal(isExternalAlertsReady("ux1"), true);
    ensureExternalAlertsUser("ux2");
    assert.equal(isExternalAlertsReady("ux1"), false);
    assert.equal(isExternalAlertsReady("ux2"), false);
    ensureExternalAlertsUser(null);
  });
});

describe("배지 쓰기 직렬화", () => {
  it("먼저 시작한 느린 호출이 늦게 끝나도 최신 값이 마지막에 반영된다", async () => {
    const applied: string[] = [];
    let release: (() => void) | null = null;
    const nav = {
      setAppBadge: async (c?: number) => {
        if (c === 5) await new Promise<void>((r) => (release = r)); // 첫 호출은 지연
        applied.push(`set:${c}`);
      },
      clearAppBadge: async () => void applied.push("clear"),
    };
    const w = createBadgeWriter(nav);
    w.request(5);
    w.request(3);
    w.request(0); // 최신 값만 남는다
    await new Promise((r) => setTimeout(r, 5));
    (release as (() => void) | null)?.();
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(applied, ["set:5", "clear"]); // 3 은 건너뛰고, 마지막은 항상 최신(0)
  });

  it("dispose 이후·null 요청은 쓰지 않는다", async () => {
    const calls: string[] = [];
    const w = createBadgeWriter({ setAppBadge: async (c?: number) => void calls.push(`set:${c}`), clearAppBadge: async () => void calls.push("clear") });
    w.request(null);
    w.dispose();
    w.request(2);
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(calls, []);
  });
});

describe("홈 화면 배지 집계", () => {
  const base = {
    team: state({
      unseenMatchCustomer: ["c1::p1"],
      unseenNewMatchProperty: ["c2::p2"],
      unseenShare: { customers: ["a"], properties: ["b"], navi: ["z"] },
    }),
    externalReady: true,
    externalTotal: 3,
    unreadTotal: 4,
  };

  it("내부 매칭 + 팀 공유 + 외부 매칭 + 채팅 미읽음을 모두 합친다", () => {
    assert.equal(computeBadgeCount(base), 2 + 3 + 3 + 4);
  });

  it("확정 0 이면 0, 하나라도 미확정이면 null(배지를 바꾸지 않는다)", () => {
    assert.equal(computeBadgeCount({ team: state(), externalReady: true, externalTotal: 0, unreadTotal: 0 }), 0);
    assert.equal(computeBadgeCount({ ...base, unreadTotal: null }), null);
    assert.equal(computeBadgeCount({ ...base, externalReady: false }), null);
    assert.equal(computeBadgeCount({ ...base, team: state({ matchSeeded: false }) }), null);
    assert.equal(isTeamSeeded(state({ shareSeeded: { customers: true, properties: false, navi: true } })), false);
  });

  it("setAppBadge / clearAppBadge 호출, 미지원·실패·미확정은 조용히 건너뜀", async () => {
    const calls: string[] = [];
    const api = {
      setAppBadge: async (c?: number) => void calls.push(`set:${c}`),
      clearAppBadge: async () => void calls.push("clear"),
    };
    assert.equal(await applyAppBadge(api, 5), true);
    assert.equal(await applyAppBadge(api, 0), true);
    assert.equal(await applyAppBadge(api, null), false);
    assert.deepEqual(calls, ["set:5", "clear"]);
    assert.equal(await applyAppBadge({}, 3), false);
    assert.equal(await applyAppBadge(undefined, 3), false);
    assert.equal(await applyAppBadge({ setAppBadge: async () => { throw new Error("x"); } }, 2), false);
  });
});

describe("연결 계약", () => {
  const host = readFileSync("src/components/AlertUxHost.tsx", "utf8");
  const comp = readFileSync("src/components/NativeNotificationBadgeSync.tsx", "utf8");
  it("AuthGate 재마운트 밖(AppShell)에 한 번만 마운트하고, 서버 조회 없이 기존 스냅샷·getNotifications 만 쓴다", () => {
    const shell = readFileSync("src/components/AppShell.tsx", "utf8");
    assert.doesNotMatch(host, /NativeNotificationBadgeSync/);
    const at = shell.indexOf("<NativeNotificationBadgeSync />");
    assert.ok(at > 0 && at < shell.indexOf("<AuthGate>"), "AuthGate 의 keyed 자식 트리 바깥이어야 한다");
    assert.equal(shell.split("<NativeNotificationBadgeSync />").length - 1, 1);
    assert.match(comp, /getNotifications\(\)/);
    assert.match(comp, /pushAccountKey\(cur\.userId\)/);
    assert.doesNotMatch(comp, /fetch\(|setInterval|setTimeout/); // 추가 폴링 없음
    assert.doesNotMatch(comp, /markMatchSeen\(|markShareSeen\(|dismiss/); // 앱 읽음 처리 없음
  });
  it("현재 계정 팀 상태·검증된 외부 준비·직렬화 쓰기·언마운트 차단을 사용한다", () => {
    assert.match(comp, /getTeamAlertsOwner/);
    assert.match(comp, /teamOwner === cur\.userId/);
    assert.match(comp, /isExternalAlertsReady\(userId\)/);
    assert.doesNotMatch(comp, /baselineDone/);
    assert.match(comp, /getSharedBadgeWriter\(/);
    assert.doesNotMatch(comp, /writer\.dispose\(\)/); // 재마운트·StrictMode 에도 writer 유지
    assert.match(comp, /advanceBadgeSession\(session\)\.clearPrevious/);
    assert.match(comp, /mounted\.current = false/);
    assert.match(comp, /writer\.request\(0\)/); // 계정·세대 전환 시 이전 값 정리
    // 인증 확정 상태는 기존 인증 확인이 남긴 값만 구독한다 — 배지 쪽 추가 인증 요청 없음
    assert.match(comp, /subscribeAuthResolution/);
    assert.match(comp, /cur\.resolution === "signedOut"/);
    assert.doesNotMatch(comp, /getCurrentUser|getSessionUserId/);
    assert.match(comp, /\(peekCurrentUser\(\)\?\.id \?\? null\) !== cur\.userId/); // undefined/null 불일치로 항상 stale 이 되던 비교 수정
    const auth = readFileSync("src/lib/auth.ts", "utf8");
    assert.match(auth, /export function getAuthResolution/);
    assert.match(auth, /isConfirmedSignedOut\(\{\s+hasSession: false,\s+timedOut: sessionTimedOut,/);
    assert.match(auth, /responseError: Boolean\(sessionError\)/);
    const web = readFileSync("src/components/WebNotificationSync.tsx", "utf8");
    assert.match(web, /getTeamAlertsOwner\(\) !== userId/);
    assert.match(web, /ownerRef\.current !== userId/);
  });
  it("서버 푸시는 수신 계정 해시 키만 싣는다", () => {
    const src = readFileSync("src/lib/webPushSend.ts", "utf8");
    assert.match(src, /account: pushAccountKey\(input\.userId\)/);
    const disp = readFileSync("src/lib/serverAlertDispatch.ts", "utf8");
    assert.match(disp, /side: candidate\.side,\s+userId,/); // 매칭 푸시
    assert.match(disp, /label: candidate\.label,\s+userId,/); // 공유 푸시
  });
});

describe("배지 생명주기(AuthGate 재마운트·로그아웃·계정 전환·부팅)", () => {
  const mk = () => {
    const applied: string[] = [];
    const nav = {
      setAppBadge: async (c?: number) => {
        await new Promise((r) => setTimeout(r, 1));
        applied.push(`set:${c}`);
      },
      clearAppBadge: async () => {
        await new Promise((r) => setTimeout(r, 1));
        applied.push("clear");
      },
    };
    return { applied, nav };
  };
  const settle = () => new Promise((r) => setTimeout(r, 20));

  it("재마운트(StrictMode 포함)에도 같은 writer 를 쓰고 로그아웃 0 요청이 누락되지 않는다", async () => {
    resetBadgeLifecycleForTests();
    const { applied, nav } = mk();
    const w1 = getSharedBadgeWriter(nav);
    assert.equal(advanceBadgeSession("u1:1").clearPrevious, false); // 부팅 — 인증 미확정/첫 세션은 지우지 않음
    w1.request(4);
    const w2 = getSharedBadgeWriter(nav); // 재마운트 후 다시 가져와도 동일 인스턴스
    assert.equal(w1, w2);
    assert.equal(advanceBadgeSession("").clearPrevious, true); // 로그아웃
    w2.request(0);
    // 두 비동기 작업의 완료를 기다린다. 실행 부하에 따라 첫 타이머만 20ms를 넘길 수 있다.
    const deadline = Date.now() + 1_000;
    while (!applied.includes("clear") && Date.now() < deadline) await settle();
    assert.deepEqual(applied, ["set:4", "clear"]);
    assert.equal(shouldClearForConfirmedSignedOut(), false); // 로그아웃 전환에서 이미 정리함
  });

  it("계정 A→B 직접 전환은 A 의 배지를 먼저 지우고 B 값이 이어서 반영된다", async () => {
    resetBadgeLifecycleForTests();
    const { applied, nav } = mk();
    const w = getSharedBadgeWriter(nav);
    advanceBadgeSession("a:1");
    w.request(7);
    if (advanceBadgeSession("b:2").clearPrevious) w.request(0);
    w.request(2); // B 의 확정 값 — 중간 0 은 최신 값에 덮여도 마지막은 항상 B
    await settle();
    assert.equal(applied[applied.length - 1], "set:2");
    assert.ok(!applied.includes("set:7") || applied.indexOf("set:7") < applied.indexOf("set:2"));
  });

  it("같은 계정의 인증 세대 변경도 이전 값을 정리 대상으로 본다", () => {
    resetBadgeLifecycleForTests();
    advanceBadgeSession("a:1");
    assert.equal(advanceBadgeSession("a:1").clearPrevious, false);
    assert.equal(advanceBadgeSession("a:2").clearPrevious, true);
  });

  it("부팅 비로그인은 확정된 경우에만 한 번 정리하고, 미확정이면 0 으로 오인하지 않는다", async () => {
    resetBadgeLifecycleForTests();
    const { applied, nav } = mk();
    const w = getSharedBadgeWriter(nav);
    assert.equal(advanceBadgeSession("").clearPrevious, false); // 부팅 — 아직 확정 아님
    assert.equal(shouldClearForConfirmedSignedOut(), true); // 확정 확인 대상
    // 확인이 끝나지 않았거나 취소됨 → markSignedOutHandled 호출 없음 → 0 요청도 없음, 다시 시도 가능
    assert.equal(shouldClearForConfirmedSignedOut(), true);
    assert.deepEqual(applied, []);
    // 비로그인 확정
    w.request(0);
    markSignedOutHandled();
    assert.equal(shouldClearForConfirmedSignedOut(), false); // 한 번만
    await settle();
    assert.deepEqual(applied, ["clear"]);
    // 로그인하면 다시 정리 가능한 상태로 돌아간다
    advanceBadgeSession("u:1");
    advanceBadgeSession("");
    assert.equal(shouldClearForConfirmedSignedOut(), false); // 로그아웃 전환이 이미 정리함
  });

  it("이전 호출이 진행 중일 때 재마운트된 컴포넌트의 새 요청도 이전 호출 뒤에 최신 값으로 반영된다", async () => {
    resetBadgeLifecycleForTests();
    const applied: string[] = [];
    let release: (() => void) | null = null;
    const nav = {
      setAppBadge: async (c?: number) => {
        if (c === 9) await new Promise<void>((r) => (release = r));
        applied.push(`set:${c}`);
      },
      clearAppBadge: async () => void applied.push("clear"),
    };
    getSharedBadgeWriter(nav).request(9); // 이전 마운트의 진행 중 호출
    await new Promise((r) => setTimeout(r, 2));
    getSharedBadgeWriter(nav).request(0); // 재마운트 후의 새 요청
    (release as (() => void) | null)?.();
    await settle();
    assert.deepEqual(applied, ["set:9", "clear"]);
  });
});

describe("인증 확정 상태와 배지 정리", () => {
  it("정상 완료된 세션 없음만 확정 비로그인 — 타임아웃·오류·늦은 응답·세션 있음은 아니다", () => {
    const base = { hasSession: false, timedOut: false, threw: false, epochChanged: false };
    assert.equal(isConfirmedSignedOut(base), true);
    assert.equal(isConfirmedSignedOut({ ...base, timedOut: true }), false);
    assert.equal(isConfirmedSignedOut({ ...base, threw: true }), false);
    assert.equal(isConfirmedSignedOut({ ...base, responseError: true }), false); // 반환된 error 객체
    assert.equal(isConfirmedSignedOut({ ...base, epochChanged: true }), false);
    assert.equal(isConfirmedSignedOut({ ...base, hasSession: true }), false);
  });

  // 컴포넌트가 하는 결정을 같은 모듈 함수로 재현한다: 확정 비로그인 + 아직 정리 안 함 → clear 1회
  const boot = (resolution: "signedIn" | "signedOut" | "unknown", writer: { request: (n: number) => void }) => {
    if (resolution === "signedOut" && shouldClearForConfirmedSignedOut()) {
      writer.request(0);
      markSignedOutHandled();
    }
  };
  const mk = () => {
    const calls: string[] = [];
    return { calls, nav: { setAppBadge: async (c?: number) => void calls.push(`set:${c}`), clearAppBadge: async () => void calls.push("clear") } };
  };
  const settle = () => new Promise((r) => setTimeout(r, 10));

  it("초기 확정 비로그인은 clear 1회(재평가·재마운트에도 중복 없음)", async () => {
    resetBadgeLifecycleForTests();
    const { calls, nav } = mk();
    const w = getSharedBadgeWriter(nav);
    advanceBadgeSession("");
    boot("signedOut", w);
    boot("signedOut", w);
    getSharedBadgeWriter(nav);
    boot("signedOut", w);
    await settle();
    assert.deepEqual(calls, ["clear"]);
  });

  it("타임아웃·오류·진행 중(unknown)은 clear 0회, 이후 확정되면 그때 1회", async () => {
    resetBadgeLifecycleForTests();
    const { calls, nav } = mk();
    const w = getSharedBadgeWriter(nav);
    advanceBadgeSession("");
    boot("unknown", w);
    boot("unknown", w);
    await settle();
    assert.deepEqual(calls, []);
    boot("signedOut", w);
    await settle();
    assert.deepEqual(calls, ["clear"]);
  });

  it("늦은 인증 복원(로그인)은 정리하지 않고 정상 집계로 돌아간다", async () => {
    resetBadgeLifecycleForTests();
    const { calls, nav } = mk();
    const w = getSharedBadgeWriter(nav);
    advanceBadgeSession("");
    boot("unknown", w);
    assert.equal(advanceBadgeSession("u1:1").clearPrevious, false); // 늦게 복원 — 이전 세션 없음
    w.request(3);
    boot("signedIn", w);
    await settle();
    assert.deepEqual(calls, ["set:3"]);
  });

  it("로그아웃은 clear 1회(이후 확정 비로그인이 와도 중복 없음), 다시 로그인 후 로그아웃도 정상", async () => {
    resetBadgeLifecycleForTests();
    const { calls, nav } = mk();
    const w = getSharedBadgeWriter(nav);
    advanceBadgeSession("u1:1");
    w.request(2);
    if (advanceBadgeSession("").clearPrevious) w.request(0);
    boot("signedOut", w); // 로그아웃 뒤 확정 — 이미 정리됨
    await settle();
    assert.deepEqual(calls, ["set:2", "clear"]);
    advanceBadgeSession("u2:2");
    w.request(5);
    if (advanceBadgeSession("u3:3").clearPrevious) w.request(0); // 직접 계정 전환
    w.request(1);
    await settle();
    assert.equal(calls[calls.length - 1], "set:1");
  });
});

describe("실제 auth.getCurrentUser 의 인증 확정 상태(모의 Supabase 응답)", () => {
  type Res = { data: { session: unknown }; error: unknown };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /** window/localStorage 와 Supabase 세션 조회를 모의해 실제 auth 모듈의 함수를 호출한다 */
  async function setup() {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevWindow = g.window;
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
    const prevLocal = g.localStorage;
    const prevSession = g.sessionStorage;
    g.localStorage = storage;
    g.sessionStorage = storage;
    g.window = {
      setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
      clearTimeout,
      localStorage: storage,
      location: { protocol: "http:" },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2ln";
    const auth = await import("./auth");
    const { createClient, resetBrowserClient } = await import("./supabase/client");
    resetBrowserClient();
    const client = createClient();
    let behavior: () => Promise<Res> = async () => ({ data: { session: null }, error: null });
    (client.auth as unknown as { getSession: () => Promise<Res> }).getSession = () => behavior();
    type Profile = { data: unknown; error: unknown };
    let profile: () => Promise<Profile> = async () => ({
      data: { id: "uA", username: "a", shop_name: "가게", display_name: "A", phone: "", password_hint: "", created_at: "2026-01-01T00:00:00Z" },
      error: null,
    });
    (client as unknown as { from: unknown }).from = () => ({ select: () => ({ eq: () => ({ maybeSingle: () => profile() }) }) });
    return {
      auth,
      setProfile: (fn: () => Promise<Profile>) => (profile = fn),
      setBehavior: (fn: () => Promise<Res>) => (behavior = fn),
      done: () => {
        resetBrowserClient();
        for (const [k, v] of [["window", prevWindow], ["localStorage", prevLocal], ["sessionStorage", prevSession]] as const) {
          if (v === undefined) delete g[k];
          else g[k] = v;
        }
      },
    };
  }

  it("정상 session:null/error:null 만 signedOut, 반환된 error·예외는 unknown", async () => {
    const t = await setup();
    try {
      t.setBehavior(async () => ({ data: { session: null }, error: null }));
      assert.equal(await t.auth.getCurrentUser(), null);
      assert.equal(t.auth.getAuthResolution(), "signedOut");

      t.setBehavior(async () => ({ data: { session: null }, error: { message: "network" } }));
      assert.equal(await t.auth.getCurrentUser(), null);
      assert.equal(t.auth.getAuthResolution(), "unknown"); // 반환된 error 객체는 확정 아님(이전 확정도 해제)

      t.setBehavior(async () => ({ data: { session: null }, error: null }));
      await t.auth.getCurrentUser();
      assert.equal(t.auth.getAuthResolution(), "signedOut");
      t.setBehavior(async () => {
        throw new Error("boom");
      });
      assert.equal(await t.auth.getCurrentUser(), null);
      assert.equal(t.auth.getAuthResolution(), "unknown"); // 예외도 미확정
    } finally {
      t.done();
    }
  });

  it("타임아웃(2초 안에 응답 없음)은 unknown, 이후 늦게 도착한 응답은 상태를 바꾸지 않는다", async () => {
    const t = await setup();
    try {
      t.setBehavior(() => new Promise<Res>((r) => setTimeout(() => r({ data: { session: null }, error: null }), 2300)));
      assert.equal(await t.auth.getCurrentUser(), null);
      assert.equal(t.auth.getAuthResolution(), "unknown");
      await sleep(500); // 늦은 정상 응답 도착
      assert.equal(t.auth.getAuthResolution(), "unknown");
    } finally {
      t.done();
    }
  });

  it("먼저 시작한 느린 조회의 늦은 응답은 나중 조회가 만든 확정 상태를 바꾸지 않는다", async () => {
    const t = await setup();
    try {
      let n = 0;
      t.setBehavior(() => {
        n += 1;
        return n === 1
          ? new Promise<Res>((r) => setTimeout(() => r({ data: { session: null }, error: { message: "late error" } }), 150))
          : Promise.resolve({ data: { session: null }, error: null });
      });
      const first = t.auth.getCurrentUser();
      const second = t.auth.getCurrentUser();
      await second;
      assert.equal(t.auth.getAuthResolution(), "signedOut");
      await first; // 늦은(오류) 응답
      assert.equal(t.auth.getAuthResolution(), "signedOut"); // 변하지 않는다
    } finally {
      t.done();
    }
  });

  it("조회 도중 인증 세대가 바뀌면(로그인 등) 늦은 비로그인 응답은 확정으로 기록하지 않는다", async () => {
    const t = await setup();
    try {
      t.setBehavior(() => new Promise<Res>((r) => setTimeout(() => r({ data: { session: null }, error: null }), 100)));
      const pending = t.auth.getCurrentUser();
      // 인증 세대 변경 — 실제 auth 의 세션 정리 경로(로그아웃·계정 전환과 같은 notifyAuthChange)
      const epochBefore = t.auth.getAuthEpoch();
      t.auth.clearAuthRuntimeCache();
      assert.ok(t.auth.getAuthEpoch() > epochBefore);
      await pending; // 시작 세대와 다른 늦은 정상 응답
      assert.equal(t.auth.getAuthResolution(), "unknown"); // 확정으로 기록하지 않는다
    } finally {
      t.done();
    }
  });

  const SESSION = { user: { id: "uA", email: "a@x.com", user_metadata: {} }, access_token: "t", refresh_token: "r" };

  it("정상 세션 복원(프로필 성공)은 반영되고 signedIn 이 구독 경로로 전달된다", async () => {
    const t = await setup();
    try {
      t.setBehavior(async () => ({ data: { session: SESSION }, error: null }));
      let notified = 0;
      const off = t.auth.subscribeAuthResolution(() => (notified += 1));
      const user = await t.auth.getCurrentUser();
      off();
      assert.equal(user?.id, "uA");
      assert.equal(t.auth.getAuthResolution(), "signedIn");
      assert.ok(notified >= 1);
    } finally {
      t.done();
    }
  });

  it("프로필 조회 실패 fallback(세션 메타데이터)도 현재 세대일 때 반영된다", async () => {
    const t = await setup();
    try {
      t.setBehavior(async () => ({ data: { session: SESSION }, error: null }));
      t.setProfile(async () => ({ data: null, error: { message: "x" } }));
      const user = await t.auth.getCurrentUser();
      assert.equal(user?.id, "uA");
      assert.equal(t.auth.getAuthResolution(), "signedIn");
    } finally {
      t.done();
    }
  });

  it("세션 응답이 늦게 도착한 성공(세대 변경 뒤)은 현재 상태에 반영되지 않는다", async () => {
    const t = await setup();
    try {
      t.setBehavior(() => new Promise<Res>((r) => setTimeout(() => r({ data: { session: SESSION }, error: null }), 80)));
      const pending = t.auth.getCurrentUser();
      t.auth.clearAuthRuntimeCache(); // 로그아웃/계정 전환 — 인증 세대 변경
      await pending;
      assert.equal(t.auth.peekCurrentUser(), null);
      assert.notEqual(t.auth.getAuthResolution(), "signedIn");
    } finally {
      t.done();
    }
  });

  it("프로필 응답이 늦게 도착한 성공(세대 변경 뒤)과 fallback 은 반영되지 않는다", async () => {
    for (const profileFails of [false, true]) {
      const t = await setup();
      try {
        t.setBehavior(async () => ({ data: { session: SESSION }, error: null }));
        t.setProfile(
          () =>
            new Promise((r) =>
              setTimeout(
                () =>
                  r(
                    profileFails
                      ? { data: null, error: { message: "x" } }
                      : { data: { id: "uA", username: "a", shop_name: "가게", display_name: "A", phone: "", password_hint: "", created_at: "2026-01-01T00:00:00Z" }, error: null }
                  ),
                80
              )
            )
        );
        const pending = t.auth.getCurrentUser();
        await sleep(20);
        t.auth.clearAuthRuntimeCache();
        await pending;
        assert.equal(t.auth.peekCurrentUser(), null, `profileFails=${profileFails}`);
        assert.notEqual(t.auth.getAuthResolution(), "signedIn");
      } finally {
        t.done();
      }
    }
  });

  it("나중에 시작된 조회가 있으면 먼저 시작된 느린 성공 응답은 반영되지 않는다", async () => {
    const t = await setup();
    try {
      let n = 0;
      t.setBehavior(() => {
        n += 1;
        return n === 1
          ? new Promise<Res>((r) => setTimeout(() => r({ data: { session: SESSION }, error: null }), 100))
          : Promise.resolve({ data: { session: null }, error: null });
      });
      const first = t.auth.getCurrentUser();
      const second = t.auth.getCurrentUser();
      assert.equal(await second, null);
      assert.equal(t.auth.getAuthResolution(), "signedOut");
      await first;
      assert.equal(t.auth.peekCurrentUser(), null); // 늦은 성공이 덮지 않는다
      assert.equal(t.auth.getAuthResolution(), "signedOut");
    } finally {
      t.done();
    }
  });

  it("저장된 세션을 쓰는 동기 흐름은 먼저 시작된 비동기 조회를 늦은 응답으로 만든다", async () => {
    const t = await setup();
    try {
      const { saveAppAuth } = await import("./supabase/appAuth");
      t.setBehavior(() => new Promise<Res>((r) => setTimeout(() => r({ data: { session: null }, error: null }), 80)));
      const pending = t.auth.getCurrentUser(); // 저장 세션 없음 → 네트워크 조회 시작
      saveAppAuth(
        { access_token: "t2", refresh_token: "r2" },
        { id: "uB", username: "b", shopName: "가게", name: "B", phone: "", passwordHint: "", createdAt: "2026-01-01T00:00:00Z" } as never
      );
      assert.equal((await t.auth.getCurrentUser())?.id, "uB"); // 저장 세션 흐름
      await pending; // 늦은 비로그인 응답
      assert.equal(t.auth.peekCurrentUser()?.id, "uB");
      assert.equal(t.auth.getAuthResolution(), "signedIn");
    } finally {
      t.done();
    }
  });

  it("auth.ts 의 모든 비동기 결과 반영 지점에 세대 가드가 있다", () => {
    const src = readFileSync("src/lib/auth.ts", "utf8");
    const body = src.slice(src.indexOf("const epochAtStart = authEpoch"), src.indexOf("export async function isLoggedIn"));
    assert.ok((body.match(/isLateResponse\(\)/g) ?? []).length >= 5); // 성공·프로필·fallback·null·catch
    assert.match(src, /authCallSeq \+= 1; \/\/ 저장 세션이 최신 사실/);
  });
});
