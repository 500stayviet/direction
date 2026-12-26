import { expect, test, type Page, type Route } from "@playwright/test";
import {
  getAppAuth,
  loginViaUi,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

// 채팅 API 는 모두 모의한다(타 업체 데이터를 만들지 않고 지연·요청 수만 관찰)
const ROOMS = ["room-a", "room-b", "room-c", "room-d"];
const roomBody = (id: string) => `${id} 마지막 문의 내용`;
// 방별 고정 시각 — room-a 가 가장 최근, room-d 가 가장 오래된 순서로 항상 같은 정렬을 보장한다
const T0 = Date.now() - 60_000;
const stamp = (id: string) => new Date(T0 - ROOMS.indexOf(id) * 60_000).toISOString();
const thread = (id: string) => ({
  threadId: id,
  role: "initiator",
  initiatorKind: "customer",
  summary: {},
  createdAt: stamp(id),
  lastMessageAt: stamp(id),
  lastMessage: { id: `${id}-m1`, mine: false, body: roomBody(id), createdAt: stamp(id) },
  counterpartName: `상대 ${id}`,
  counterpartPhone: null,
  unreadCount: 0,
});
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

type Calls = { list: number; messages: Record<string, number>; writes: string[] };

/** 목록·방 메시지 응답을 모의하고 요청 수·변경 요청을 기록한다. delay 는 응답 지연(ms) */
async function mockChat(page: Page, delay: { list?: number; messages?: number } = {}): Promise<Calls> {
  const calls: Calls = { list: 0, messages: {}, writes: [] };
  const wait = (ms?: number) => (ms ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
  // 실시간 연결 직후 신호는 목록을 무효화해 방 미리 조회를 중단시킨다(앱의 의도된 규칙) — 요청 수를 재는 시험에서는 연결을 막는다
  await page.routeWebSocket(/\/realtime\//, () => {});
  await page.route(/\/api\/property-inquiries(\?[^/]*)?$/, async (route) => {
    if (route.request().method() !== "GET") {
      calls.writes.push(`${route.request().method()} ${route.request().url()}`);
      return json(route, { ok: true }); // 쓰기는 서버로 보내지 않고 모의 처리
    }
    calls.list += 1;
    await wait(delay.list);
    return json(route, { ok: true, threads: ROOMS.map(thread), nextCursor: null });
  });
  await page.route(/\/api\/property-inquiries\/[^/?]+\/messages(\?.*)?$/, async (route) => {
    const req = route.request();
    const id = decodeURIComponent(/property-inquiries\/([^/?]+)\//.exec(req.url())![1]);
    if (req.method() !== "GET") {
      calls.writes.push(`${req.method()} ${req.url()}`);
      return json(route, { ok: true });
    }
    calls.messages[id] = (calls.messages[id] ?? 0) + 1;
    await wait(delay.messages);
    return json(route, {
      ok: true,
      thread: thread(id),
      messages: [{ id: `${id}-m1`, mine: false, body: roomBody(id), createdAt: stamp(id) }],
      hasMore: false,
      olderCursor: null,
      newestCursor: `${id}-c1`,
      firstUnreadId: null,
    });
  });
  await page.route(/\/api\/property-inquiries\/[^/?]+\/(read|hide)(\?.*)?$/, (route) => {
    calls.writes.push(`${route.request().method()} ${route.request().url()}`);
    return json(route, { ok: true, marked: 0, unreadCount: 0, hidden: false, replayed: false });
  });
  return calls;
}

/** 목록의 방 링크를 찾아 키보드 Enter 로 연다 */
async function openRoom(page: Page, id: string) {
  const link = page.getByLabel(`상대 ${id} 대화 열기`);
  await link.focus();
  await page.keyboard.press("Enter");
}
/** 실제 방 화면의 메시지 안에서만 본문을 찾는다(목록 미리보기와 구분) */
const roomMsg = (page: Page, id: string) => page.locator("[data-msg-id]").filter({ hasText: roomBody(id) }).first();

async function withUser(page: Page, fn: (calls: Calls) => Promise<void>, delay: { list?: number; messages?: number } = {}) {
  const user = uniqueUser("chatpre");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    // 로그인 실패에도 정리할 수 있도록 가입 직후 고유 username 으로 생성 ID 를 확보한다
    const { data: profile } = await serviceSupabase()
      .from("profiles")
      .select("id")
      .eq("username", user.username)
      .maybeSingle();
    userId = profile?.id as string | undefined;
    const calls = await mockChat(page, delay);
    await loginViaUi(page, user);
    userId = userId ?? (await getAppAuth(page))?.user?.id;
    await fn(calls);
  } finally {
    await purgeE2eUser(userId);
  }
}

test("로그인 홈에서 목록 1회와 최근 방 3개만 GET 으로 미리 준비하고 읽음·전송은 하지 않는다", async ({ page }) => {
  await withUser(page, async (calls) => {
    await expect.poll(() => calls.list, { timeout: 15_000 }).toBe(1);
    await expect
      .poll(() => Object.keys(calls.messages).sort(), { timeout: 15_000 })
      .toEqual(["room-a", "room-b", "room-c"]); // 4번째 방은 준비하지 않는다
    expect(calls.writes).toEqual([]); // 읽음·숨김·전송 없음
    // 같은 세션에서 홈으로 돌아와도 다시 조회하지 않는다
    await page.locator('a[href="/chat"]').first().click();
    await expect(page.getByTestId("chat-list")).toBeVisible();
    await page.goBack();
    await page.waitForTimeout(1500);
    expect(calls.list).toBeLessThanOrEqual(2); // 목록 진입은 신선 캐시를 재사용(15초 안)
    expect(calls.writes).toEqual([]);
  });
});

test("미리 준비한 목록은 지연 응답 없이 바로 보이고 방 재입장은 기존 내용을 즉시 보여 준다", async ({ page }) => {
  await withUser(page, async (calls) => {
    await expect.poll(() => Object.keys(calls.messages).length, { timeout: 15_000 }).toBe(3);
    await page.locator('a[href="/chat"]').first().click();
    // 목록: 로딩 문구 없이 즉시 표시
    await expect(page.getByText("상대 room-a").first()).toBeVisible({ timeout: 1500 });
    await expect(page.getByText("채팅 목록을 불러오는 중입니다.")).toHaveCount(0);
    await openRoom(page, "room-a");
    await expect(roomMsg(page, "room-a")).toBeVisible({ timeout: 1500 });
    await expect(page.getByText("대화 내용을 불러오는 중입니다.")).toHaveCount(0);
    expect(calls.writes.filter((w) => w.includes("/messages"))).toEqual([]); // 방 입장도 전송 없음
  });
});

test("지연 응답에서도 재입장 시 이전 내용이 즉시 보이고 첫 진입은 안내 문구를 보여 준다", async ({ page }) => {
  await withUser(
    page,
    async (calls) => {
      await expect.poll(() => Object.keys(calls.messages).length, { timeout: 20_000 }).toBe(3);
      await page.locator('a[href="/chat"]').first().click();
      // 준비하지 않은 4번째 방의 첫 진입 — 응답이 오기 전까지 안내 문구
      await openRoom(page, "room-d");
      await expect(page.getByText("대화 내용을 불러오는 중입니다.")).toBeVisible({ timeout: 1500 });
      // 매칭 요약이 아직 없으면 첫 자리 안에 작은 안내가 실제로 보인다(sr-only 아님)
      const pending = page.getByTestId("inquiry-match-pending-label");
      await expect(pending).toBeVisible({ timeout: 1500 });
      await expect(pending).toHaveText("매칭 정보를 불러오는 중입니다.");
      const box = await pending.boundingBox();
      expect(box && box.width > 40 && box.height >= 10).toBeTruthy();
      await expect(roomMsg(page, "room-d")).toBeVisible({ timeout: 6000 });
      // 나갔다 다시 들어오면 지연 응답을 기다리지 않고 기존 내용이 바로 보인다
      await page.goBack();
      await openRoom(page, "room-d");
      await expect(roomMsg(page, "room-d")).toBeVisible({ timeout: 1000 });
      await expect(page.getByText("대화 내용을 불러오는 중입니다.")).toHaveCount(0);
    },
    { messages: 2500 }
  );
});

test("채팅 목록 직접 진입의 첫 대기 문구", async ({ page }) => {
  await withUser(
    page,
    async () => {
      await page.goto("/chat", { waitUntil: "domcontentloaded" }); // 새로 불러와 메모리 캐시 없음
      await expect(page.getByText("채팅 목록을 불러오는 중입니다.").or(page.getByText("채팅을 불러오는 중입니다."))).toBeVisible({
        timeout: 2000,
      });
      await expect(page.getByText("상대 room-a").first()).toBeVisible({ timeout: 8000 });
    },
    { list: 2500 }
  );
});

test.describe("320px · 430px 화면", () => {
  for (const width of [320, 430]) {
    test(`${width}px 방 재입장에서 가로 넘침이 없다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await withUser(page, async (calls) => {
        await expect.poll(() => Object.keys(calls.messages).length, { timeout: 15_000 }).toBe(3);
        await page.locator('a[href="/chat"]').first().click();
        await openRoom(page, "room-a");
        await expect(roomMsg(page, "room-a")).toBeVisible({ timeout: 2000 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    });
  }
});
