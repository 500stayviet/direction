import { expect, test, type Page } from "@playwright/test";
import {
  getAppAuth,
  insertSchedule,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

// 기능 스위치가 꺼진(NEXT_PUBLIC_AI_ASSISTANT_UI=0) 개발 서버에서는 건너뛴다.
test.skip(process.env.NEXT_PUBLIC_AI_ASSISTANT_UI === "0", "AI 비서 UI 스위치가 꺼져 있습니다.");

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

async function open(page: Page, user: ReturnType<typeof uniqueUser>) {
  await signupViaUi(page, user);
  await loginViaUi(page, user);
  await prepareAppPage(page);
  await page.goto("/customers");
  await expect(page.getByRole("button", { name: "AI 비서", exact: true })).toBeVisible({ timeout: 30_000 });
  // 개발 서버의 첫 렌더링이 끝나 위치와 이벤트가 자리잡을 때까지 기다린다
  await page.waitForTimeout(1500);
  return (await getAppAuth(page))?.user.id ?? null;
}

/**
 * 가짜 소리 안내: 읽을 글을 window.__spoken 에 모은다.
 * manual 이면 window.__endSpeech() 를 불러야 읽기가 끝난다(아니면 곧바로 끝남).
 */
async function installFakeSpeech(page: Page, manual: boolean) {
  await page.addInitScript((isManual: boolean) => {
    const w = window as unknown as Record<string, unknown>;
    const spoken: string[] = [];
    let current: { onend: (() => void) | null } | null = null;
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    w.SpeechSynthesisUtterance = FakeUtterance;
    w.__spoken = spoken;
    w.__endSpeech = () => {
      const u = current;
      current = null;
      u?.onend?.();
    };
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak(u: FakeUtterance) {
          spoken.push(u.text);
          current = u;
          if (!isManual) window.setTimeout(() => (w.__endSpeech as () => void)(), 30);
        },
        cancel() {
          current = null;
        },
        getVoices: () => [],
      },
    });
  }, manual);
}

test("AI 비서 버튼: 하단바와 겹치지 않고, 끌면 따라오며 가장자리에 붙고, 새로 열어도 위치를 기억한다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    userId = await open(page, user);
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });
    const bar = page.locator("[data-bottom-tab-bar]");
    const first = (await btn.boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(first.y + first.height).toBeLessThanOrEqual(barBox.y);
    // 처음 자리는 하단바 바로 위 가운데
    expect(Math.abs(first.x + first.width / 2 - 195)).toBeLessThanOrEqual(2);
    expect(barBox.y - (first.y + first.height)).toBeLessThanOrEqual(24);

    // 가운데 쪽으로 끌었다가 놓으면 그 자리에 머문다(가장자리 4분의 1 밖)
    const cx = first.x + first.width / 2;
    const cy = first.y + first.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 60, cy - 120, { steps: 8 });
    await page.mouse.move(195, 330, { steps: 8 });
    const moving = (await btn.boundingBox())!;
    expect(Math.abs(moving.x + moving.width / 2 - 195)).toBeLessThanOrEqual(2);
    expect(Math.abs(moving.y + moving.height / 2 - 330)).toBeLessThanOrEqual(2);
    await page.mouse.up();
    await page.waitForTimeout(500);
    const stay = (await btn.boundingBox())!;
    expect(stay.x).toBeGreaterThan(40);
    expect(stay.x + stay.width).toBeLessThan(350);
    // 끌고 놓았을 뿐이므로 대화창은 열리지 않는다
    await expect(page.getByRole("dialog", { name: "AI 비서 대화" })).not.toHaveAttribute("data-open", "1");

    // 하단바 아래로 끌어도 하단바 위에서 멈춘다
    await page.mouse.move(stay.x + stay.width / 2, stay.y + stay.height / 2);
    await page.mouse.down();
    await page.mouse.move(195, 770, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const low = (await btn.boundingBox())!;
    expect(low.y + low.height).toBeLessThanOrEqual(barBox.y + 1);

    // 왼쪽 끝 4분의 1 안에서 놓으면 왼쪽 가장자리에 붙는다
    await page.mouse.move(low.x + low.width / 2, low.y + low.height / 2);
    await page.mouse.down();
    await page.mouse.move(110, 300, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const left = (await btn.boundingBox())!;
    expect(left.x).toBeLessThanOrEqual(9);

    // 다시 열어도 같은 자리
    await page.reload();
    await expect(btn).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);
    const again = (await btn.boundingBox())!;
    expect(Math.abs(again.x - left.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(again.y - left.y)).toBeLessThanOrEqual(2);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 버튼: 누르면 버튼 자리에서 대화창이 커지고 닫아도 버튼이 남는다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    userId = await open(page, user);
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });
    const dialog = page.getByRole("dialog", { name: "AI 비서 대화" });
    await expect(dialog).not.toHaveAttribute("data-open", "1");
    await btn.click();
    await expect(dialog).toHaveAttribute("data-open", "1");
    await expect(dialog.getByText("안녕하세요! 오늘은 뭘 도와드릴까요?")).toBeVisible();
    // 열려 있는 동안 버튼은 숨는다
    await expect(btn).toBeHidden();
    const panel = (await dialog.boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(390);
    const bar = (await page.locator("[data-bottom-tab-bar]").boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(bar.y);

    await page.getByRole("button", { name: "AI 비서 닫기", exact: true }).click();
    await expect(dialog).not.toHaveAttribute("data-open", "1");
    await expect(btn).toBeVisible();

    await btn.click();
    await expect(dialog).toHaveAttribute("data-open", "1");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toHaveAttribute("data-open", "1");
    await expect(btn).toBeVisible();

    // 아래에 입력줄이 있는 화면(표시가 붙은 요소가 있을 때)에서는 버튼이 숨고, 사라지면 돌아온다
    await page.evaluate(() => {
      const el = document.createElement("div");
      el.id = "zz-away";
      el.setAttribute("data-ai-assistant-hide", "");
      document.body.appendChild(el);
    });
    await expect(btn).toBeHidden();
    await page.evaluate(() => document.getElementById("zz-away")?.remove());
    await expect(btn).toBeVisible();
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 안내 말풍선: 5분 사용 뒤 10초 멈추면 뜨고, 만지면 사라지며, 위가 모자라면 아래에 뜬다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    userId = await open(page, user);
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });

    // 새로고침 때 앱이 쓰던 값을 저장하므로, 문서가 열리기 전에 시험값을 넣는다
    await page.addInitScript(() => {
      window.localStorage.setItem("ai-assistant:hint", JSON.stringify({ sinceMs: 5 * 60 * 1000, index: 0 }));
    });
    await page.reload();
    await expect(btn).toBeVisible({ timeout: 30_000 });
    const bubble = page.getByRole("status").filter({ hasText: "제가 가리면 옆으로 밀어 주세요" });
    await expect(bubble).toBeVisible({ timeout: 25_000 });
    await expect(page.locator(".aiasst-pill")).toHaveAttribute("data-hint", "1");
    // 점 세 개 → 글자가 나온 뒤에는 이름표가 보인다
    await expect(bubble.locator(".aiasst-who")).toBeVisible({ timeout: 10_000 });
    const bubbleBox = (await bubble.boundingBox())!;
    const btnBox = (await btn.boundingBox())!;
    expect(bubbleBox.y + bubbleBox.height).toBeLessThanOrEqual(btnBox.y + 1);
    expect(bubbleBox.x).toBeGreaterThanOrEqual(0);
    expect(bubbleBox.x + bubbleBox.width).toBeLessThanOrEqual(390);

    // 화면을 만지면 사라진다
    await page.mouse.click(30, 300);
    await expect(bubble).toHaveCount(0);

    // 위쪽 끝에 두면 말풍선은 아래에 뜬다. 다음 문구로 넘어간다.
    await page.addInitScript(() => {
      window.localStorage.setItem("ai-assistant:pos", JSON.stringify({ xr: 1, yr: 0 }));
      window.localStorage.setItem("ai-assistant:hint", JSON.stringify({ sinceMs: 5 * 60 * 1000, index: 1 }));
    });
    await page.reload();
    const second = page.getByRole("status").filter({ hasText: "저를 옮기실 수 있어요" });
    await expect(second).toBeVisible({ timeout: 25_000 });
    await expect(second.locator(".aiasst-who")).toBeVisible({ timeout: 10_000 });
    const topBtn = (await btn.boundingBox())!;
    const below = (await second.boundingBox())!;
    expect(below.y).toBeGreaterThanOrEqual(topBtn.y + topBtn.height - 1);
    expect(below.y + below.height).toBeLessThanOrEqual(780);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 대화: 이동·사용법·거절을 규칙으로 처리하고, 닫거나 이동해도 대화가 남으며 새 대화·이전 대화를 쓸 수 있다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    await installFakeSpeech(page, false);
    // 음성 인식을 못 쓰는 기기: 처음부터 글자 입력창이 중심이고 마이크 버튼은 없다
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      delete w.SpeechRecognition;
      delete w.webkitSpeechRecognition;
    });
    userId = await open(page, user);
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });
    const dialog = page.getByRole("dialog", { name: "AI 비서 대화" });
    const input = dialog.getByRole("textbox", { name: "메시지 입력" });
    const send = dialog.getByRole("button", { name: "보내기", exact: true });

    await btn.click();
    await expect(dialog.getByText("안녕하세요! 오늘은 뭘 도와드릴까요?")).toBeVisible();
    await expect(send).toBeDisabled();

    // 업무 밖 요청은 거절하고 화면은 그대로
    await input.fill("고객 삭제해줘");
    await send.click();
    await expect(dialog.getByText("그건 제가 도와드릴 수 없어요")).toBeVisible();
    await expect(page).toHaveURL(/\/customers$/);

    // 사용법
    await input.fill("사용법 알려줘");
    await input.press("Enter");
    // 인사 다음에 한 번(들어올 때마다 달라지는 5개), 사용법을 물으면 전체 예시가 한 번 더 나온다
    await expect(dialog.getByText("이렇게 말씀해 보세요.")).toHaveCount(2);
    await expect(dialog.getByText("“고객 등록해줘”").first()).toBeVisible();
    await expect(dialog.getByText("“새 알림 알려줘”").first()).toBeVisible();

    // 두 곳을 한꺼번에 말하면 되묻는다
    await input.fill("고객이랑 매물 목록 보여줘");
    await input.press("Enter");
    await expect(dialog.getByText("어느 쪽을 열까요?")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "고객 목록", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "매물 목록", exact: true })).toBeVisible();

    // 이동: 해당 화면으로 가고 대화창은 닫힌다
    await input.fill("매물 등록 페이지로 이동해줘");
    await input.press("Enter");
    await expect(page).toHaveURL(/\/properties\/new/, { timeout: 30_000 });
    await expect(dialog).not.toHaveAttribute("data-open", "1");

    // 10분 안에 다시 열면 같은 대화가 이어지고, 이동했다는 말풍선이 남아 있다
    await page.waitForTimeout(700);
    await page.goto("/schedules");
    await expect(btn).toBeVisible({ timeout: 30_000 });
    await btn.click();
    await expect(dialog.getByText("고객 삭제해줘")).toBeVisible();
    await expect(dialog.getByText("매물 등록 화면으로 이동했어요.")).toBeVisible();

    // 새 대화: 이전 말은 사라지고 "또 어떤 작업이 필요하세요?"로 시작한다
    await dialog.getByRole("button", { name: "새 대화" }).click();
    await expect(dialog.getByText("또 어떤 작업이 필요하세요?")).toBeVisible();
    await expect(dialog.getByText("고객 삭제해줘")).toHaveCount(0);

    // 이전 대화: 목록에서 다시 불러오고, 지울 수 있다
    await dialog.getByRole("button", { name: "이전 대화" }).click();
    await expect(dialog.getByText("대화는 이 기기에만 7일 동안 보관돼요.")).toBeVisible();
    await dialog.getByRole("button", { name: /고객 삭제해줘/ }).click();
    await expect(dialog.getByText("매물 등록 화면으로 이동했어요.")).toBeVisible();
    await dialog.getByRole("button", { name: "이전 대화" }).click();
    await dialog.getByRole("button", { name: "전체 삭제" }).click();
    await expect(dialog.getByText("보관된 대화가 없어요.")).toBeVisible();
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 마이크: 열면 바로 듣고, 말하면 처리하고, 멈추면 글자 입력창이 나온다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    await installFakeSpeech(page, false);
    // 가짜 음성 인식: start() 되면 window.__rec 에 잡히고, window.__say(글) 로 한 문장을 말한 것으로 만든다
    await page.addInitScript(() => {
      class Fake {
        lang = "";
        continuous = false;
        interimResults = false;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          (window as unknown as { __rec: Fake }).__rec = this;
        }
        stop() {
          this.onend?.();
        }
        abort() {}
      }
      const w = window as unknown as Record<string, unknown>;
      w.SpeechRecognition = Fake;
      w.webkitSpeechRecognition = Fake;
      w.__say = (text: string) => {
        const rec = (window as unknown as { __rec: Fake }).__rec;
        rec.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
        rec.onend?.();
      };
    });
    userId = await open(page, user);
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });
    const dialog = page.getByRole("dialog", { name: "AI 비서 대화" });

    await btn.click();
    // 열자마자 듣는 중: 큰 마이크가 중심이고 입력창은 없다
    await expect(dialog.getByRole("button", { name: "마이크 끄기", exact: true })).toBeVisible();
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "메시지 입력" })).toHaveCount(0);
    // 듣는 동안 입력창은 마이크 크기로 줄고, 마이크가 넓어진다
    const small = (await dialog.getByRole("button", { name: "글자로 입력", exact: true }).boundingBox())!;
    const wide = (await dialog.getByRole("button", { name: "마이크 끄기", exact: true }).boundingBox())!;
    expect(small.width).toBeLessThanOrEqual(48);
    expect(wide.width).toBeGreaterThan(small.width * 2);
    expect(wide.x).toBeGreaterThan(small.x);

    // 마이크를 멈추면 글자 입력창이 커지고, 작은 마이크로 다시 켤 수 있다
    await dialog.getByRole("button", { name: "마이크 끄기", exact: true }).click();
    const input = dialog.getByRole("textbox", { name: "메시지 입력" });
    await expect(input).toBeVisible();
    const box = (await input.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await dialog.getByRole("button", { name: "마이크 켜기", exact: true }).click();
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();

    // 말하면 규칙으로 처리해 해당 화면으로 간다
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("고객이랑 매물 목록 보여줘"));
    await expect(dialog.getByText("어느 쪽을 열까요?")).toBeVisible();
    // 되묻기를 읽는 동안 마이크는 잠시 꺼지므로, 다시 듣기 시작한 뒤에 말한다
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("매물 등록해줘"));
    await expect(page).toHaveURL(/\/properties\/new/, { timeout: 30_000 });
    await expect(dialog).not.toHaveAttribute("data-open", "1");
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 소리 안내: 인사를 읽은 뒤 마이크가 켜지고, 되묻기는 읽되 예시는 읽지 않으며, 소리를 끄면 바로 듣는다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    await installFakeSpeech(page, true);
    await page.addInitScript(() => {
      class Fake {
        lang = "";
        continuous = false;
        interimResults = false;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          (window as unknown as { __rec: Fake; __starts: number }).__rec = this;
          (window as unknown as { __starts: number }).__starts = ((window as unknown as { __starts?: number }).__starts ?? 0) + 1;
        }
        stop() {
          this.onend?.();
        }
        abort() {}
      }
      const w = window as unknown as Record<string, unknown>;
      w.SpeechRecognition = Fake;
      w.webkitSpeechRecognition = Fake;
      w.__say = (text: string) => {
        const rec = (window as unknown as { __rec: Fake }).__rec;
        rec.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
        rec.onend?.();
      };
    });
    userId = await open(page, user);
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });
    const dialog = page.getByRole("dialog", { name: "AI 비서 대화" });
    const spoken = () => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
    const starts = () => page.evaluate(() => (window as unknown as { __starts?: number }).__starts ?? 0);

    // 열면 인사를 읽는 동안에는 마이크가 아직 켜지지 않는다
    await btn.click();
    await expect(dialog.getByText("안내 중이에요")).toBeVisible();
    expect(await spoken()).toEqual(["안녕하세요! 오늘은 뭘 도와드릴까요?"]);
    expect(await starts()).toBe(0);

    // 인사가 끝나면 마이크가 켜진다
    await page.evaluate(() => (window as unknown as { __endSpeech: () => void }).__endSpeech());
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();
    expect(await starts()).toBe(1);

    // 말이 없어 브라우저가 끝내도 정해 둔 시간(15초) 전에는 꺼지지 않고 다시 듣는다
    await page.evaluate(() => (window as unknown as { __rec: { onend: () => void } }).__rec.onend());
    await expect.poll(starts).toBe(2);
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();
    await expect(dialog.getByText("말씀이 없으시네요.")).toHaveCount(0);

    // 되묻기는 소리로 읽고(읽는 동안 마이크는 잠시 꺼짐), 예시 목록은 읽지 않는다
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("고객이랑 매물 목록 보여줘"));
    await expect(dialog.getByText("어느 쪽을 열까요?")).toBeVisible();
    await expect(dialog.getByText("안내 중이에요")).toBeVisible();
    expect(await spoken()).toEqual(["안녕하세요! 오늘은 뭘 도와드릴까요?", "어느 쪽을 열까요?"]);
    await page.evaluate(() => (window as unknown as { __endSpeech: () => void }).__endSpeech());
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();
    // 말을 마친 뒤 조각을 모으는 동안 마이크가 한 번 더 켜지고(3), 답을 읽은 뒤 다시 켜진다(4)
    expect(await starts()).toBe(4);

    // 닫고 다시 열어 소리를 끄면, 인사는 읽지 않고 바로 듣는다
    await dialog.getByRole("button", { name: "소리 끄기", exact: true }).click();
    await expect(dialog.getByRole("button", { name: "소리 켜기", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "AI 비서 닫기", exact: true }).click();
    await page.waitForTimeout(700);
    const before = (await spoken()).length;
    await btn.click();
    await expect(dialog.getByText("듣고 있어요")).toBeVisible();
    expect((await spoken()).length).toBe(before);

    // 소리 끄기 선택은 기기에 남는다
    expect(await page.evaluate(() => window.localStorage.getItem("ai-assistant:sound"))).toBe("0");
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 일정 조회: 내일 일정을 카드로 보여 주고, 요약은 시각·종류·이름만, 읽어 달라고 할 때만 주소·전화번호까지 읽는다", async ({ page }) => {
  const user = uniqueUser("aiasst");
  let userId: string | null = null;
  try {
    await page.setViewportSize({ width: 390, height: 780 });
    await installFakeSpeech(page, false);
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      delete w.SpeechRecognition;
      delete w.webkitSpeechRecognition;
    });
    userId = await open(page, user);
    const seoulTomorrow = new Date(Date.now() + 9 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
    await insertSchedule({ ownerUserId: userId!, guestName: "김철수", visitDate: seoulTomorrow, visitTime: "10:00" });
    await page.reload();
    const btn = page.getByRole("button", { name: "AI 비서", exact: true });
    await expect(btn).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    const dialog = page.getByRole("dialog", { name: "AI 비서 대화" });
    const input = dialog.getByRole("textbox", { name: "메시지 입력" });
    const spoken = () => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

    await btn.click();
    await expect(input).toBeVisible();

    // 날짜가 없는 날은 없다고 말한다
    await input.fill("오늘 일정 어떻게 돼?");
    await input.press("Enter");
    await expect(dialog.getByText("오늘은 일정이 없어요.")).toBeVisible();

    // 내일 일정: 카드에 시각·종류·이름이 보이고, 소리는 시각·종류·이름까지만 요약(주소·전화번호는 읽지 않음)
    await input.fill("내일 일정 알려줘");
    await input.press("Enter");
    await expect(dialog.getByText("내일 일정은 1건이에요.")).toBeVisible();
    const card = dialog.locator(".aiasst-br .aiasst-card");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("10:00");
    await expect(card).toContainText("방문");
    await expect(card).toContainText("김철수");
    await expect.poll(async () => (await spoken()).some((s) => s.includes("내일 일정은 1건이에요."))).toBe(true);
    expect((await spoken()).some((s) => s.includes("오전 10시 방문 김철수"))).toBe(true);
    expect((await spoken()).join(" ")).not.toMatch(/전화번호|성내동/);

    // 읽어 달라고 할 때만 거래 종류·금액·주소·전화번호까지 읽는다
    await input.fill("내일 일정 읽어줘");
    await input.press("Enter");
    await expect.poll(async () => (await spoken()).some((s) => s.includes("오전 10시, 방문, 김철수"))).toBe(true);
    const all = (await spoken()).join(" ");
    expect(all).toMatch(/성내동/); // 이 시험 일정에는 전화번호가 없어 주소만 읽는다

    // 조회만 했으므로 화면은 그대로
    await expect(page).toHaveURL(/\/customers$/);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});
