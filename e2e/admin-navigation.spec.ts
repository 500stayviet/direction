import { expect, test } from "@playwright/test";

test("관리자 로그인·복귀는 각각 요약과 계정만 한 번, 배지는 첫 주기부터", async ({ page }) => {
  const calls: string[] = [];
  await page.clock.install();
  const session = { id:"one", username:"test", title:"슈퍼관리자", displayName:"가상", role:"super" };
  await page.route("**/api/admin/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").pop()!;
    calls.push(name);
    const data: Record<string, object> = {
      login: { session, token:"test" },
      summary: { summary: { profiles:1, todayVisitors:1, todaySignups:0, propertiesActive:0, workspaces:1 }, errorCount:3 },
      accounts: { accounts: [{ id:"one", username:"one", name:"테스트회원", phone:"01000000000" }], total:1 },
      "error-logs": { count:4 },
    };
    return route.fulfill({ json:{ ok:true,...data[name] } });
  });
  await page.goto("/admin");
  await page.getByPlaceholder("아이디를 입력하세요").fill("test");
  await page.getByPlaceholder("비밀번호를 입력하세요").fill("local-only");
  await page.getByRole("button",{name:"로그인",exact:true}).click();
  await expect(page.getByText("테스트회원",{exact:true})).toBeVisible();
  await expect(page.getByLabel("새 오류").filter({visible:true})).toHaveText("3");
  expect(calls.slice().sort()).toEqual(["accounts","login","summary"]);
  calls.length = 0;
  await page.reload();
  await expect(page.getByText("테스트회원",{exact:true})).toBeVisible();
  await expect(page.getByLabel("새 오류").filter({visible:true})).toHaveText("3");
  expect(calls.slice().sort()).toEqual(["accounts","summary"]);
  await page.clock.fastForward(60_000);
  await expect(page.getByLabel("새 오류").filter({visible:true})).toHaveText("4");
  expect(calls.filter(c=>c==="error-logs")).toHaveLength(1);
  for (const width of [320,360,390,430,1440]) {
    await page.setViewportSize({width,height:width===360?480:850});
    await expect(page.getByText("테",{exact:true})).toBeVisible({visible:width!==320});
    await expect(page.getByText("010-••••-0000")).toBeVisible({visible:width===1440});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button",{name:"로그아웃"}).click();
  await expect(page.getByText("테스트회원")).toHaveCount(0);
});

test.describe("슈퍼관리자 운영·파서", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
        username: "관리자", title: "슈퍼관리자", role: "super", token: "local",
      }));
    });
    await page.route("**/api/admin/summary*", r => r.fulfill({ json: {
      ok: true, summary: {}, errorCount: 7,
    } }));
    await page.route("**/api/admin/accounts?*", r => r.fulfill({ json: {
      ok: true, accounts: [], total: 0,
    } }));
  });

  test("오류 검색과 상세는 5xx 배지를 바꾸지 않고 이탈한 뒤 새 5xx만 센다", async ({ page }) => {
    await page.clock.install();
    const calls: URLSearchParams[] = [];
    await page.route("**/api/admin/error-logs?*", route => {
      const params = new URL(route.request().url()).searchParams;
      calls.push(params);
      const row = { id: "log", createdAt: "2026-12-01T00:00:00Z", method: "GET",
        status: params.get("status") === "4xx" ? 404 : 500, path: "/example", message: "메시지" };
      const body = params.has("id") ? { detail: { id: "log", reportText: "선택한 본문" } }
        : params.has("count") ? { count: 2 } : { rows: [row], total: 1, errorCount: 7 };
      return route.fulfill({ json: { ok: true, ...body } });
    });
    await page.goto("/admin");
    const badge = page.getByLabel("새 오류").filter({ visible: true });
    await expect(badge).toHaveText("7");
    await page.getByRole("button", { name: /^오류/ }).click();
    await expect(page.getByText("500", { exact: true })).toBeVisible();
    expect(calls).toHaveLength(1);
    await page.getByRole("button", { name: "400대" }).click();
    await expect(page.getByText("404", { exact: true })).toBeVisible();
    await expect(badge).toHaveText("7");
    await page.getByRole("button", { name: "상세", exact: true }).click();
    await expect(page.getByText("선택한 본문")).toBeVisible();
    expect(calls.filter(p => p.has("id"))).toHaveLength(1);
    await page.getByRole("button", { name: "계정", exact: true }).click();
    await expect(badge).toHaveCount(0);
    await page.clock.fastForward(60000);
    await expect(badge).toHaveText("2");
    const counts = calls.filter(p => p.has("count"));
    expect(counts).toHaveLength(1);
    expect(counts[0].get("status")).toBe("5xx");
    expect(counts[0].get("since")).toBeTruthy();
  });

  test("파서는 선택한 목록만 요청하고 조회와 페이지 이동에서 조치를 실행하지 않는다", async ({ page }) => {
    const calls: string[] = [];
    await page.route("**/api/admin/*samples**", route => {
      const url = new URL(route.request().url());
      calls.push(route.request().method() + " " + url.pathname.split("/").pop() + " " +
        url.searchParams.get("status") + " " + url.searchParams.get("offset"));
      return route.fulfill({ json: { ok: true, stats: { total: 2302 }, total: 22, samples: [{
        id: "1", rawText: "테스트 원문", scheduleId: "테스트 일정", createdAt: "2026-12-01",
        missingFields: [], parsed: { visit: {}, customer: {} }, status: "new",
      }] } });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: "파서", exact: true }).click();
    await expect(page.getByText("테스트 원문")).toBeVisible();
    await page.getByLabel("목록 상태").selectOption("new");
    await expect(page.getByText("테스트 원문")).toBeVisible();
    await page.getByLabel("다음 페이지").click();
    await expect(page.getByText("테스트 원문")).toBeVisible();
    await page.getByRole("button", { name: "파서 · 네비 수집" }).click();
    await expect(page.getByText("테스트 일정")).toBeVisible();
    expect(calls).toEqual(["GET intake-samples all 0", "GET intake-samples new 0",
      "GET intake-samples new 20", "GET navi-meeting-samples all 0"]);
  });

  test("감사 기록은 적용한 검색과 기간만 CSV에 전달하고 실패한 목록을 재시도한다", async ({ page }) => {
    const calls: URL[] = [];
    await page.route("**/api/admin/audit-logs**", route => {
      const url = new URL(route.request().url());
      calls.push(url);
      if (calls.length === 1) return route.fulfill({ status: 500, json: { ok: false } });
      if (url.pathname.endsWith("export")) return route.fulfill({ body: "csv" });
      return route.fulfill({ json: { ok: true, rows: [{
        id: "1", actorName: "테스트 작업자", action: "admin_lookup", createdAt: "2026-12-01",
      }], total: 2302 } });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: "감사 기록" }).click();
    await page.getByText("다시 시도").click();
    await expect(page.getByText("전체 2,302건")).toBeVisible();
    await page.getByLabel("감사 기록 검색").fill("lookup");
    const download = page.getByText("CSV 다운로드", { exact: true });
    await expect(download).toBeDisabled();
    await page.getByRole("button", { name: "조회", exact: true }).click();
    await page.getByLabel("다음 페이지").click();
    expect(calls.every(u => !u.pathname.endsWith("export"))).toBe(true);
    await download.click();
    await expect.poll(() => calls.length).toBe(5);
    const csv = calls[4];
    expect(csv.pathname).toBe("/api/admin/audit-logs/export");
    expect(csv.searchParams.has("offset")).toBe(false);
    expect(csv.searchParams.get("q")).toBe("lookup");
    for (const field of ["q", "from", "to"]) {
      expect(csv.searchParams.get(field)).toBe(calls[3].searchParams.get(field));
    }
  });
});
