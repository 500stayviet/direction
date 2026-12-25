import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  filterByAgency,
  getLegal,
  getLegalAgencies,
  getNews,
  HOME_UPDATES,
  kstDate,
  LEGAL_PAGE_SIZE,
  publicLegal,
  retainCurrentUpdates,
} from "../src/lib/homeUpdates";
import { dismissHomeModalsIfShown, prepareAppPage } from "./helpers";

// 서비스 워커를 거친 요청은 route 가로채기를 벗어난다
test.use({ serviceWorkers: "block" });

/**
 * 실제 계정·DB 없이 로그인 상태를 만든다.
 * 외부(Supabase 포함) 요청과 서버 API는 모두 차단한다.
 */
async function openMockMemberHome(page: Page) {
  const appPort = process.env.E2E_PORT || "3000";
  const isExternal = (url: URL) =>
    !["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== appPort;
  await page.context().route(
    (url) => isExternal(url) || url.pathname.startsWith("/api/"),
    (route) => route.abort()
  );
  await page.context().route("**/api/home-updates*", (route) =>
    route.fulfill({ json: { ok: true, items: HOME_UPDATES } })
  );
  // 연결하지 않으면 실제 서버로 나가지 않는다
  await page.context().routeWebSocket(isExternal, () => {});
  await prepareAppPage(page);
  await page.addInitScript(() => {
    const encode = (value: object) => btoa(JSON.stringify(value));
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const id = "00000000-0000-4000-8000-000000000001";
    localStorage.setItem(
      "realty_app_auth_v1",
      JSON.stringify({
        access_token: `${encode({ alg: "none" })}.${encode({ sub: id, exp })}.mock`,
        refresh_token: "mock-refresh",
        user: {
          id,
          username: "mockmember",
          shopName: "현장동선",
          name: "모의회원",
          phone: "",
          passwordHint: "",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        savedAt: Date.now(),
      })
    );
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible({
    timeout: 45_000,
  });
  await dismissHomeModalsIfShown(page);
}

/** 첫 화면은 한 페이지까지다. 더 있으면 자동 이어보기가 붙을 수 있다 */
async function expectLegalRows(rows: Locator, total: number) {
  if (total <= LEGAL_PAGE_SIZE) await expect(rows).toHaveCount(total);
  else await expect(rows.nth(LEGAL_PAGE_SIZE - 1)).toBeAttached();
}

/** 서버가 DB 없이 공개하는 법령 */
const published = () => publicLegal(kstDate(new Date()), HOME_UPDATES);

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const selected = (page: Page, name: string) =>
  expect(tab(page, name)).toHaveAttribute("aria-selected", "true");

async function openGuestHome(page: Page) {
  await prepareAppPage(page);
  await page.addInitScript(() => sessionStorage.setItem("realty_home_free_notice_seen", "1"));
  await page.goto("/");
  // 탭을 누르면 10초 대기로 바뀌므로, 누르지 않고 hydration 만 기다린다
  await tab(page, "바로가기").waitFor();
  await page.waitForFunction(() => {
    const node = document.querySelector("#home-tab-shortcuts");
    return !!node && Object.keys(node).some((key) => key.startsWith("__reactProps"));
  });
}

/** 시계를 멈춘 채 홈을 연다. 시간은 runFor 로만 흐른다 */
async function openPausedGuestHome(page: Page) {
  await page.clock.install({ time: new Date("2026-12-14T09:00:00+09:00") });
  await page.clock.pauseAt(new Date("2026-12-14T09:00:01+09:00"));
  await openGuestHome(page);
}

/** ms 직전까지는 from 에 머물고, ms 가 되면 to 로 넘어간다 */
async function advancesAt(page: Page, ms: number, from: string, to: string) {
  await page.clock.runFor(ms - 100);
  await selected(page, from);
  await page.clock.runFor(100);
  await selected(page, to);
}

async function drag(page: Page, dx: number, dy: number) {
  const box = (await page.locator("[data-home-swipe]").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 90;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

for (const width of [320, 390, 430]) {
  test(`홈 ${width}px: 탭 문구·바로가기 행·하단바`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.clock.setFixedTime(new Date("2026-12-14T09:00:00+09:00"));
    await page.context().route("**/api/home-updates*", (route) =>
      route.fulfill({ json: { ok: true, items: HOME_UPDATES } })
    );
    await openGuestHome(page);
    for (const name of ["바로가기", "뉴스", "시행 법령"]) {
      await expect(tab(page, name)).toBeVisible();
    }
    const panel = page.getByRole("tabpanel");
    await expect(panel.getByRole("link")).toHaveCount(3);
    await expect(panel.getByText("일정 리스트")).toHaveCount(0);
    await expect(panel.getByRole("link", { name: /더보기/ })).toHaveCount(0);
    // 홈 헤더의 로고 초안이 깨지지 않고 32px 로 실제 로딩된다
    const logo = page.locator("img[data-home-logo]");
    await expect(logo).toHaveAttribute("src", /home-logo-draft\.webp/);
    await expect(logo).toHaveAttribute("alt", "");
    await expect(logo).toHaveCSS("width", "32px");
    await expect(logo).toHaveCSS("height", "32px");
    await expect
      .poll(() =>
        logo.evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0))
      )
      .toBeGreaterThan(0);
    const white = "rgb(255, 255, 255)";
    const panelWidth = (await panel.boundingBox())!.width;
    for (const link of await panel.getByRole("link").all()) {
      await expect(link).toHaveCSS("box-shadow", "none");
      await expect(link).toHaveCSS("background-color", "rgb(48, 105, 177)");
      // 제목·화살표·아이콘
      for (const part of await link.locator(":scope > span, svg").all()) {
        await expect(part).toHaveCSS("color", white);
      }
      await expect(link.locator("svg")).toBeVisible();
      await expect(link.locator("svg")).toHaveCSS("stroke", white);
      const box = (await link.boundingBox())!;
      expect(box.height).toBe(60);
      // 좌우 여백(px-1)을 뺀 전체 행이 터치 영역
      expect(box.width).toBeGreaterThanOrEqual(panelWidth - 9);
    }
    await expect(page.locator("[data-bottom-tab-bar] a")).toHaveCount(5);
    for (const [name, category] of [
      ["뉴스", "news"],
      ["시행 법령", "legal"],
    ]) {
      await tab(page, name).click();
      await expect(page.getByRole("link", { name: `${name} 더보기` })).toBeVisible();
      const cards = panel.locator(`a[href^="/updates/${category}/"]`);
      await expect(cards.first()).toBeVisible();
      for (const card of await cards.all()) {
        await expect(card).toHaveCSS("box-shadow", "none");
        await expect(card).toHaveCSS("border-top-width", "0px");
        await expect(card).toHaveCSS("border-bottom-width", "1px");
        await expect(card.locator("svg")).toBeVisible();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      ).toBeLessThanOrEqual(0);
    }
  });
}

for (const width of [320, 390, 430]) {
  test(`뉴스 ${width}px: 날짜별 색선·문구와 홈 5건·출처 3건`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    // UTC 로는 아직 13일이지만 한국 날짜는 14일
    await page.clock.setFixedTime(new Date("2026-12-14T00:30:00+09:00"));
    const article = (slug: string, publishedAt: string, source: string) => ({
      category: "news",
      slug,
      title: `${slug} 모의 기사`,
      summary: "요약",
      publishedAt,
      source,
      sourceUrl: `https://example.com/${slug}`,
      checkedAt: "2026-12-14",
    });
    await page.context().route("**/api/home-updates*", (route) =>
      route.fulfill({
        json: {
          ok: true,
          items: [
            article("today", "2026-12-14", "가"),
            article("yesterday", "2026-12-13", "나"),
            article("older-a", "2026-12-12", "다"),
            article("older-b", "2026-12-11", "다"),
            article("older-c", "2026-12-10", "다"),
            article("older-d", "2026-12-09", "다"),
            article("older-e", "2026-12-08", "라"),
          ],
        },
      })
    );
    await openGuestHome(page);
    await tab(page, "뉴스").click();
    const rows = page.getByRole("tabpanel").locator('a[href^="/updates/news/"]');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toHaveAttribute("href", "/updates/news/today");
    await expect(rows.nth(1)).toHaveAttribute("href", "/updates/news/yesterday");
    await expect(rows.filter({ hasText: /older-[a-d]/ })).toHaveCount(3);

    for (const [slug, color] of [
      ["today", "rgb(49, 130, 246)"],
      ["yesterday", "rgb(234, 88, 12)"],
      ["older-a", "rgb(156, 163, 175)"],
    ]) {
      const row = rows.filter({ hasText: `${slug} 모의 기사` });
      const line = row.locator("[data-update-line]");
      await expect(line).toHaveCSS("background-color", color);
      await expect(line).toHaveCSS("width", "4px");
      await expect(line).toHaveCSS("top", "12px");
      await expect(line).toHaveCSS("bottom", "12px");
      await expect(row.locator("p").first()).toHaveCSS("font-weight", "800");
    }
    await expect(rows.getByText("오늘 뉴스", { exact: true })).toHaveCount(1);
    await expect(rows.getByText("오늘 뉴스", { exact: true })).toHaveClass(/text-blue-800/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
  });
}

test("스와이프·세로 움직임·비로그인 보호", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await openGuestHome(page);
  await drag(page, -140, 0);
  await selected(page, "뉴스");
  await expect(page).toHaveURL(/\/$/);
  await drag(page, 0, -120);
  await selected(page, "뉴스");
  await drag(page, 140, 0);
  await selected(page, "바로가기");
  await expect(page.locator("[data-home-swipe]")).toHaveCSS("touch-action", "pan-y");
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.getByRole("tabpanel").getByRole("link", { name: /고객 등록/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "회원가입하고 시작하기" })).toBeVisible();
});

test("7초 자동 전환·직접 선택 후 10초 한 번·재생 제어 숨김", async ({ page }) => {
  await openPausedGuestHome(page);
  await expect(page.getByRole("button", { name: /자동 넘김|재생|일시정지/ })).toHaveCount(0);
  await advancesAt(page, 7_000, "바로가기", "뉴스");
  await advancesAt(page, 7_000, "뉴스", "시행 법령");

  // 직접 선택 뒤 첫 전환만 10초, 그다음은 7초
  await page.clock.runFor(3_000);
  await tab(page, "뉴스").click();
  await advancesAt(page, 10_000, "뉴스", "시행 법령");
  await advancesAt(page, 7_000, "시행 법령", "바로가기");

  // 같은 탭을 다시 눌러도 그때부터 10초
  await page.clock.runFor(5_000);
  await tab(page, "바로가기").click();
  await advancesAt(page, 10_000, "바로가기", "뉴스");
});

test("스와이프 후 10초 한 번, 이후 7초", async ({ page }) => {
  await openPausedGuestHome(page);
  await page.clock.runFor(5_000);
  await drag(page, -140, 0);
  await selected(page, "뉴스");
  await advancesAt(page, 10_000, "뉴스", "시행 법령");
  await advancesAt(page, 7_000, "시행 법령", "바로가기");
});

test("키보드 포커스 중에는 멈추고 벗어나면 10초", async ({ page }) => {
  await openPausedGuestHome(page);
  await tab(page, "바로가기").focus();
  await page.keyboard.press("ArrowRight");
  await selected(page, "뉴스");
  await page.clock.runFor(31_000);
  await selected(page, "뉴스");
  await page.locator(":focus").blur();
  await advancesAt(page, 10_000, "뉴스", "시행 법령");
});

test("모션 감소에서는 자동 넘김이 없다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await openGuestHome(page);
  await expect(page.getByRole("button", { name: /자동 넘김/ })).toHaveCount(0);
  await page.clock.fastForward(61_000);
  await selected(page, "바로가기");
});

test("더보기·원문·뒤로가기와 홈 원래 탭 복귀", async ({ page }) => {
  await openMockMemberHome(page);
  const news = getNews(retainCurrentUpdates(HOME_UPDATES, kstDate(new Date())));
  const inForce = getLegal(kstDate(new Date()), "시행 중", published());
  const upcoming = getLegal(kstDate(new Date()), "시행 예정", published());

  for (const [name, category, count, sourceUrl] of [
    ["뉴스", "news", news.length, news[0]?.sourceUrl],
    ["시행 법령", "legal", inForce.length, inForce[0]?.sourceUrl],
  ] as const) {
    const listUrl = new RegExp(`/updates/${category}$`);
    const items = page.locator(`main a[href^="/updates/${category}/"]`);
    for (const useBrowser of [true, false]) {
      const back = async () => {
        if (useBrowser) await page.goBack();
        else await page.getByRole("button", { name: "뒤로" }).click();
      };
      await tab(page, name).click();
      await page.getByRole("link", { name: `${name} 더보기` }).click();
      await expect(page).toHaveURL(listUrl);
      if (category === "legal") await expectLegalRows(items, count);
      else await expect(items).toHaveCount(count);
      if (sourceUrl) {
        await items.first().click();
        const source = page.getByRole("link", {
          name: category === "legal" ? "법령 원문 보기" : /원문 보기/,
        });
        await expect(source).toHaveAttribute("href", sourceUrl);
        await expect(source).toHaveAttribute("target", "_blank");
        await back();
        await expect(page).toHaveURL(listUrl);
      } else {
        await expect(page.getByText("확인된 소식이 아직 없어요")).toBeVisible();
      }
      await back();
      await expect(page).toHaveURL(/\/$/);
      await selected(page, name);
    }
  }

  await page.goto("/updates/legal");
  await page.getByRole("button", { name: "시행 예정", exact: true }).click();
  if (upcoming.length) {
    await expectLegalRows(page.locator('main a[href^="/updates/legal/"]'), upcoming.length);
  } else {
    await expect(page.getByText("확인된 소식이 아직 없어요")).toBeVisible();
  }
  for (const path of ["/updates/other", "/updates/news/none"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});

for (const width of [320, 360, 390, 430]) {
  test(`홈 인사말 ${width}px: 20개 순환 문구가 가로로 넘치지 않고 390 이상은 한 줄`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: 800 });
    await openMockMemberHome(page);
    const greeting = page.locator("[data-daily-greeting]");
    const seen = new Set<string>();
    let prevText = "";
    for (let day = 0; day < 20; day++) {
      await page.clock.setFixedTime(new Date(Date.UTC(2026, 0, 1 + day, 3)));
      await page.reload();
      await expect(greeting).toBeVisible();
      // hydration 이후 날짜별 문구로 바뀐 것을 확인한다(첫 날은 이전 문구 없음).
      if (prevText) {
        await expect
          .poll(async () => ((await greeting.textContent()) ?? "").replace(/\s+/g, " ").trim())
          .not.toBe(prevText);
      }
      const text = ((await greeting.textContent()) ?? "").replace(/\s+/g, " ").trim();
      prevText = text;
      seen.add(text);
      const metrics = await page.evaluate(() => {
        const el = document.querySelector("[data-daily-greeting]")!;
        const tops = [...el.children].map((c) => Math.round(c.getBoundingClientRect().top));
        const right = Math.max(...[...el.children].map((c) => c.getBoundingClientRect().right));
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          oneLine: new Set(tops).size === 1,
          right,
        };
      });
      expect(metrics.overflow, text).toBeLessThanOrEqual(0);
      // 390px 미만에서는 묶음 경계에서만 줄이 바뀌므로 어느 줄도 화면 밖으로 나가지 않는다
      if (width < 390) expect(metrics.right, text).toBeLessThanOrEqual(width);
      if (width >= 390) expect(metrics.oneLine, text).toBe(true);
    }
    expect(seen.size).toBe(20);
  });
}

test("법령 상세: 본문 링크와 서식 PDF 링크를 구분한다", async ({ page }) => {
  await openMockMemberHome(page);
  const body = page.getByRole("link", { name: "법령 원문 보기" });
  const form = page.getByRole("link", { name: "개정 서식 받기 (PDF)" });

  await page.goto("/updates/legal/residential-brokerage-common-management-fee-form");
  for (const [link, href] of [
    [body, "https://www.law.go.kr/lsInfoP.do?lsiSeq=288753&efYd=20260828"],
    [form, "https://www.law.go.kr/LSW/flDownload.do?flSeq=168170455"],
  ] as const) {
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  await expect(page.getByText("전문은 법령 원문에서 확인하세요.")).toBeVisible();

  // 자동 선별형: 개정 이유 인용과 공식 버전 링크만 보여준다
  const auto = published().find((item) => item.selection === "auto")!;
  await page.goto(`/updates/legal/${auto.slug}`);
  await expect(page.getByText("개정 이유 (원문 인용 · 자동 선별)")).toBeVisible();
  await expect(page.getByText(auto.quote!.slice(0, 30))).toBeVisible();
  await expect(page.getByText("직접 정리한 요약입니다.")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "확인할 사항" })).toHaveCount(0);
  await expect(body).toHaveAttribute("href", auto.sourceUrl);
  await expect(form).toHaveCount(0);

  // 중개 계약과 무관한 보관 자료는 열리지 않는다
  const archived = await page.goto("/updates/legal/foreigner-home-purchase-report-form");
  expect(archived?.status()).toBe(404);
});

for (const width of [320, 390, 430]) {
  test(`법령 더보기 ${width}px: 두 상태와 오른쪽 기관 필터`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openMockMemberHome(page);
    await page.goto("/updates/legal");
    const today = kstDate(new Date());
    const rows = page.locator('main a[href^="/updates/legal/"]');
    const inForceButton = page.getByRole("button", { name: "시행 중", exact: true });
    const upcomingButton = page.getByRole("button", { name: "시행 예정", exact: true });
    const agency = page.getByRole("combobox", { name: "관련 기관" });

    await expect(inForceButton).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "전체", exact: true })).toHaveCount(0);
    await expect(agency.locator("option:checked")).toHaveText("관련 기관 전체");
    const left = (await upcomingButton.boundingBox())!;
    const right = (await agency.boundingBox())!;
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
    expect(Math.abs(right.y - left.y)).toBeLessThan(2);

    await agency.selectOption("국토교통부");
    // 주소가 바뀌기 전에 상태 버튼을 누르면 이전 기관 값으로 이동한다
    await expect(page).toHaveURL(/agency=/);
    for (const [button, status] of [
      [inForceButton, "시행 중"],
      [upcomingButton, "시행 예정"],
    ] as const) {
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      const expected = filterByAgency(getLegal(today, status, published()), "국토교통부");
      await expectLegalRows(rows, expected.length);
      await expect(page.locator("[data-legal-total]")).toHaveText(`${expected.length}건`);
      if (expected[0]) {
        await expect(rows.first()).toContainText(`${expected[0].topic} · 국토교통부`);
      }
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
  });
}

for (const width of [320, 390, 430]) {
  test(`신규 시행 안내와 상태 색 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(new Date("2026-12-14T09:00:00+09:00"));
    await openMockMemberHome(page);
    // 신규 법령이 없으면 원래 문구
    await expect(page.getByText("전화·네비는 원클릭으로.")).toBeVisible();
    await expect(page.locator("[data-new-legal]")).toHaveCount(0);

    const law = (slug: string, title: string, effectiveAt: string, addedAt?: string) => ({
      category: "legal",
      slug,
      title,
      summary: "요약",
      publishedAt: "2025-12-01",
      source: "국가법령정보센터",
      sourceUrl: "https://www.law.go.kr/",
      checkedAt: "2026-12-14",
      lawName: "모의 법령",
      lawNumber: "모의 번호",
      lawId: slug,
      article: "제1조",
      appliesTo: "대상",
      changes: "변경",
      preparation: "준비",
      effectiveAt,
      addedAt,
    });
    // 나중에 등록한 route 가 /api/ 차단보다 우선한다
    await page.context().route("**/api/home-updates*", (route) =>
      route.fulfill({
        json: {
          ok: true,
          items: [
            law("mock-upcoming", "모의 시행 예정 법령 안내 제목이 길어도 한 줄", "2026-12-20", "2026-12-14"),
            law("mock-in-force", "모의 시행 중 법령", "2026-01-01"),
            law("mock-recent", "모의 최근 시행 법령", "2026-12-01"),
            law("mock-today", "모의 오늘 시행 법령", "2026-12-14"),
          ],
        },
      })
    );
    await page.reload();
    await dismissHomeModalsIfShown(page);

    const notice = page.locator("[data-new-legal]");
    await expect(notice).toContainText("모의 시행 예정 법령");
    await expect(notice).toContainText("시행 예정 D-6");
    await expect(notice).toContainText("아래 신규 법령을 참고하세요.");
    await expect(notice).toHaveAttribute("href", "/updates/legal/mock-upcoming");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);

    await tab(page, "시행 법령").click();
    const panel = page.getByRole("tabpanel");
    await expect(panel.getByText("시행 예정", { exact: true })).toHaveClass(/text-orange-700/);
    await expect(panel.locator('a[href$="/mock-today"]').getByText("오늘 시행", { exact: true })).toBeVisible();
    await expect(panel.locator('a[href$="/mock-upcoming"]').getByText("새로 추가", { exact: true })).toBeVisible();
    await expect(panel.locator('a[href$="/mock-upcoming"] [data-update-line]')).toHaveCSS("background-color", "rgb(234, 88, 12)");
    const recent = panel.locator('a[href$="/mock-recent"]');
    await expect(recent.getByText("시행 중", { exact: true })).toHaveClass(/text-\[#1B64DA\]/);
    await expect(recent.getByText("최근 시행", { exact: true })).toBeVisible();
    await expect(recent.locator("[data-update-line]")).toHaveCSS("background-color", "rgb(5, 150, 105)");
    await expect(panel.locator('a[href$="/mock-in-force"] [data-update-line]')).toHaveCSS("background-color", "rgb(156, 163, 175)");
  });
}

test("홈 바로가기: 내부 단계와 브라우저 뒤로가기", async ({ page }) => {
  await openMockMemberHome(page);
  const panel = page.getByRole("tabpanel");
  const direct = page.getByRole("button", { name: "직접 입력", exact: true });
  const expectHome = async () => {
    await expect(page).toHaveURL(/\/$/);
    await selected(page, "바로가기");
  };

  for (const [name, url] of [
    [/고객 등록/, /\/customers\/new\?from=home$/],
    [/매물 등록/, /\/properties\/new\?from=home$/],
  ] as const) {
    await panel.getByRole("link", { name }).click();
    await expect(page).toHaveURL(url);
    // 화면의 취소와 브라우저 뒤로가기 모두 입력 방법 선택으로 먼저 돌아온다
    await direct.click();
    await page.getByTestId("registration-cancel").click();
    await expect(direct).toBeVisible();
    await direct.click();
    await expect(direct).toHaveCount(0);
    await page.goBack();
    await expect(direct).toBeVisible();
    await expect(page).toHaveURL(url);
    await page.goBack();
    await expectHome();
  }

  const schedule = panel.getByRole("link", { name: /일정 만들기/ });
  const other = page.getByRole("button", { name: "6. 기타일정" });
  const back = page.getByRole("button", { name: "뒤로" });
  for (const useBrowser of [true, false]) {
    const goBack = async () => {
      if (useBrowser) await page.goBack();
      else await back.click();
    };
    await schedule.click();
    await expect(page).toHaveURL(/\/schedules\/new\?from=home$/);
    await direct.click();
    await other.click();
    await expect(page.getByLabel("일정명")).toBeVisible();
    await goBack();
    await expect(other).toBeVisible();
    await goBack();
    await expect(direct).toBeVisible();
    await goBack();
    await expectHome();
  }

  // 홈 외 진입의 뒤로가기는 기존대로 일정 목록
  await page.goto("/schedules/new");
  await back.click();
  await expect(page).toHaveURL(/\/schedules$/);
});

for (const [name, path] of [
  ["고객 등록", "/customers/new"],
  ["매물 등록", "/properties/new"],
] as const) {
  test(`홈 바로가기: ${name} 첫 화면의 화면 뒤로가기는 홈`, async ({ page }) => {
    await openMockMemberHome(page);
    await page.getByRole("tabpanel").getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}\\?from=home$`));
    await page.getByRole("button", { name: "뒤로" }).click();
    await expect(page).toHaveURL(/\/$/);
    await selected(page, "바로가기");
  });
}

test("보관한 고시·공고는 목록과 상세에서 열리지 않는다", async ({page}) => {
  await openMockMemberHome(page);
  for (const slug of ["listing-ad-standard-2025", "foreign-land-permit-extension-2026", "foreign-land-permit-original-2025"]) {
    const response = await page.goto(`/updates/legal/${slug}`);
    expect(response?.status()).toBe(404);
  }
});

test("홈 뉴스 및 법령 상세에서 화면·브라우저 뒤로가기로 같은 탭 복귀", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T09:00:00+09:00"));
  await openMockMemberHome(page);
  for (const [name, category] of [["뉴스", "news"], ["시행 법령", "legal"]] as const) {
    for (const browserBack of [true, false]) {
      await tab(page, name).click();
      await page.getByRole("tabpanel").locator(`a[href^="/updates/${category}/"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`/updates/${category}/[^/]+$`));
      if (browserBack) await page.goBack();
      else await page.getByRole("button", {name: "뒤로"}).click();
      await expect(page).toHaveURL(/\/$/);
      await selected(page, name);
    }
  }
  // 별도의 새 홈 기록은 이전 상세 복귀 탭을 전역 저장하지 않는다.
  await page.goto("/about");
  await page.goto("/");
  await selected(page, "바로가기");
});

test("법령 기관과 시행 상태 선택 후 상세 뒤로가기에도 필터를 보존한다", async ({page}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T09:00:00+09:00"));
  await openMockMemberHome(page);
  await page.goto("/updates/legal");
  await page.getByRole("button", {name: "시행 예정", exact: true}).click();
  await expect(page).toHaveURL(/status=/);
  await page.getByRole("combobox", {name: "관련 기관"}).selectOption("국토교통부");
  await expect(page).toHaveURL(/agency=/);
  await expect(page.getByRole("combobox", {name: "관련 기관"})).toHaveValue("국토교통부");
  const row = page.locator('main a[href^="/updates/legal/"]').first();
  await row.click();
  // 상세 도착 전의 "뒤로"는 목록 화면의 버튼이라 홈으로 나간다
  await expect(page).toHaveURL(/\/updates\/legal\/[^/?]+$/);
  await page.getByRole("button", {name: "뒤로"}).click();
  await expect(page.getByRole("button", {name: "시행 예정", exact: true})).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", {name: "관련 기관"})).toHaveValue("국토교통부");
});

const mockLaw = (slug: string, effectiveAt: string, addedAt?: string) => ({
  category: "legal", slug, title: `모의 ${slug}`, summary: "요약", publishedAt: "2025-12-01",
  source: "국가법령정보센터", sourceUrl: "https://www.law.go.kr/", checkedAt: "2026-12-14",
  lawName: "모의 법령", lawNumber: "모의 번호", lawId: slug, article: "제1조", appliesTo: "대상",
  changes: "변경", preparation: "준비", effectiveAt, addedAt,
});

for (const width of [320, 390, 430]) {
  test(`홈 법령은 14일 안의 예정 2건과 최근 시행 3건 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(new Date("2026-12-14T09:00:00+09:00"));
    await openMockMemberHome(page);
    const items = [
      ...["2026-12-15", "2026-12-20", "2026-12-28", "2026-12-29", "2027-01-01"].map((d, i) => mockLaw(`u${i}`, d)),
      ...["2026-12-01", "2026-11-01", "2026-10-01", "2026-09-01"].map((d, i) => mockLaw(`p${i}`, d)),
    ];
    await page.context().route("**/api/home-updates*", (route) => route.fulfill({ json: { ok: true, items } }));
    await page.reload();
    await dismissHomeModalsIfShown(page);
    await tab(page, "시행 법령").click();
    const rows = page.getByRole("tabpanel").locator('li a[href^="/updates/legal/"]');
    await expect(rows).toHaveCount(5);
    expect(await rows.evaluateAll((links) => links.map((a) => a.getAttribute("href")!.split("/").pop())))
      .toEqual(["u1", "u0", "p0", "p1", "p2"]);
  });
}

test("홈 복귀: 직전 목록을 바로 보여주고 다시 확인하며, 실패하면 버린다", async ({ page }) => {
  await openMockMemberHome(page);
  // 고정 날짜 소식은 시간이 지나면 기간 밖으로 밀리므로 오늘 날짜로 바꿔 쓴다.
  const today = new Date().toISOString().slice(0, 10);
  const news = HOME_UPDATES.filter((item) => item.category === "news").map((item) => ({ ...item, publishedAt: today }));
  const all = [...news];
  let mode: "full" | "not-modified" | "hidden" | "fail" = "full";
  let open = () => {};
  let gate = new Promise<void>((resolve) => { open = resolve; });
  const hold = () => { gate = new Promise<void>((resolve) => { open = resolve; }); };
  await page.context().route("**/api/home-updates?view=preview", async (route) => {
    await gate;
    if (mode === "fail") return route.fulfill({ status: 500, json: { ok: false } });
    if (mode === "not-modified") return route.fulfill({ status: 304, headers: { ETag: '"v1"' } });
    const items = mode === "hidden" ? all.slice(1) : all;
    return route.fulfill({ json: { ok: true, items }, headers: { ETag: mode === "hidden" ? '"v2"' : '"v1"' } });
  });
  await page.reload();
  await dismissHomeModalsIfShown(page);
  const panel = page.getByRole("tabpanel");
  const loading = panel.locator("[data-home-updates-loading]");
  const empty = panel.getByText("확인된 소식이 아직 없어요");
  const rows = panel.locator('li a[href^="/updates/news/"]');
  await tab(page, "뉴스").click();
  // 첫 응답 전에는 빈 문구 대신 자리표시
  await expect(loading).toBeVisible();
  await expect(empty).toHaveCount(0);
  open();
  await expect(rows).toHaveCount(5);
  const firstHref = await rows.first().getAttribute("href");

  const roundTrip = async () => {
    await panel.getByRole("link", { name: "뉴스 더보기" }).click();
    await expect(page).toHaveURL(/\/updates\/news$/);
    hold();
    await page.getByRole("button", { name: "뒤로" }).click();
    await expect(page).toHaveURL(/\/$/);
    await selected(page, "뉴스");
  };

  for (const next of ["not-modified", "hidden"] as const) {
    mode = next;
    await roundTrip();
    // 응답 대기 중에도 직전 목록이 그대로 보인다
    await expect(rows).toHaveCount(5);
    await expect(loading).toHaveCount(0);
    await expect(empty).toHaveCount(0);
    open();
    if (next === "hidden") await expect(panel.locator(`a[href="${firstHref}"]`)).toHaveCount(0);
    else await expect(panel.locator(`a[href="${firstHref}"]`)).toHaveCount(1);
  }

  mode = "fail";
  await roundTrip();
  open();
  await expect(empty).toBeVisible();
  mode = "full";
  await roundTrip();
  await expect(loading).toBeVisible();
  await expect(rows).toHaveCount(0);
  open();
  await expect(rows).toHaveCount(5);
});

test("법령 더보기: 화면이 바뀌기 전의 연속 선택도 모두 남고 건수가 맞는다", async ({ page }) => {
  await openMockMemberHome(page);
  await page.goto("/updates/legal");
  const today = kstDate(new Date());
  const count = (status: "시행 중" | "시행 예정", agency: string) =>
    filterByAgency(getLegal(today, status, published()), agency).length;
  const total = page.locator("[data-legal-total]");
  const rows = page.locator('main a[href^="/updates/legal/"]');
  const agency = page.getByRole("combobox", { name: "관련 기관" });
  const upcoming = page.getByRole("button", { name: "시행 예정", exact: true });
  const inForce = page.getByRole("button", { name: "시행 중", exact: true });
  await expect(total).toHaveText(`${count("시행 중", "")}건`);
  // 목록 갱신 요청을 늦춰 화면이 바뀌기 전에 다음 선택을 하게 한다
  await page.route((url) => url.pathname === "/updates/legal", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  const settled = async (status: "시행 중" | "시행 예정", name: string) => {
    await expect(page).toHaveURL((url) =>
      url.searchParams.get("status") === status && (url.searchParams.get("agency") ?? "") === name);
    await expect(total).toHaveText(`${count(status, name)}건`);
    await expectLegalRows(rows, count(status, name));
    await expect(agency).toHaveValue(name);
    await expect(status === "시행 중" ? inForce : upcoming).toHaveAttribute("aria-pressed", "true");
  };
  await agency.selectOption("국토교통부");
  await upcoming.click();
  await settled("시행 예정", "국토교통부");
  await inForce.click();
  await agency.selectOption("");
  await settled("시행 중", "");

  // 결과가 없으면 0건
  const none = getLegalAgencies(published()).find((name) => count("시행 예정", name) === 0)!;
  await agency.selectOption(none);
  await upcoming.click();
  await settled("시행 예정", none);
  await expect(total).toHaveText("0건");
});
