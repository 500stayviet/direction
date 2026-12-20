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
      summary: { summary: { teamCount: 0, profiles:1, todayVisitors:1, todaySignups:0, propertiesActive:0, workspaces:1 }, errorCount:3 },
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

test.describe("슈퍼관리자 운영·설정·보관함", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
        username: "관리자", title: "슈퍼관리자", role: "super", token: "local",
      }));
    });
    await page.route("**/api/admin/summary*", r => r.fulfill({ json: {
      ok: true, summary: { teamCount: 0 }, errorCount: 7,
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

  test("보관함은 선택 목록만 읽고 영구 기록은 복원을 제공하지 않는다", async ({ page }) => {
    const calls: string[] = [];
    await page.route("**/api/admin/deleted*", route => {
      const url = new URL(route.request().url());
      calls.push(url.pathname.split("/").pop()!);
      const offset = Number(url.searchParams.get("offset"));
      if (url.pathname.endsWith("accounts")) return route.fulfill({ json: {
        ok: true, offset, total: 1, accounts: [{ username: "탈퇴아이디" }],
      } });
      return route.fulfill({ json: { ok: true, offset, total: 21, rows: [
        { kind: "soft", id: "s", user_id: "user", title: "복원 대상 " + offset, restorable: true },
        { kind: "permanent", id: "p", logId: "1", title: "영구삭제됨 (복원 불가)", restorable: false },
      ] } });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: "보관함" }).click();
    await expect(page.getByText("복원 대상 0")).toBeVisible();
    const restore = page.getByRole("button", { name: "복원", exact: true });
    await expect(restore).toHaveCount(1);
    await restore.click();
    await page.getByRole("button", { name: "취소" }).click();
    await page.getByLabel("다음 페이지").click();
    await expect(page.getByText("복원 대상 20")).toBeVisible();
    expect(calls).toEqual(["deleted", "deleted"]);
    await page.getByRole("button", { name: "탈퇴", exact: true }).click();
    await expect(page.getByText("탈퇴아이디")).toBeVisible();
    await expect(restore).toHaveCount(0);
    expect(calls).toEqual(["deleted", "deleted", "deleted-accounts"]);
  });

  test("직원 검색과 활성 변경은 해당 목록만 한 번씩 조회한다", async ({ page }) => {
    const calls: string[] = [];
    let active = false;
    page.on("dialog", dialog => dialog.accept());
    await page.route("**/api/admin/staff**", route => {
      const url = new URL(route.request().url());
      if (route.request().method() === "PATCH") {
        active = route.request().postDataJSON().active;
        return route.fulfill({ json: { ok: true } });
      }
      const offset = Number(url.searchParams.get("offset"));
      const q = url.searchParams.get("q");
      calls.push(q + ":" + offset);
      return route.fulfill({ json: { ok: true, offset, total: q ? 1 : 101, staff: [
        { id: "staff", username: q || "직원" + offset, role: "staff", active },
      ] } });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: "직원", exact: true }).click();
    await page.getByLabel("다음 페이지").click();
    await expect(page.getByText(/@직원20/)).toBeVisible();
    await page.getByLabel("직원 검색").fill("직원101");
    await page.getByLabel("직원 검색").press("Enter");
    await expect(page.getByText(/@직원101/)).toBeVisible();
    await page.getByRole("button", { name: "활성화" }).click();
    await expect(page.getByRole("button", { name: "비활성", exact: true })).toBeVisible();
    expect(calls).toEqual([":0", ":20", "직원101:0", "직원101:0"]);
  });
});

test.describe("이벤트 및 데이터 관리", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
      id: "qa", username: "qa", title: "슈퍼", role: "super", token: "fixture",
    })));
    await page.route("**/api/admin/accounts?*", route => route.fulfill({ json: { ok: true, accounts: [], total: 0 } }));
    await page.route("**/api/admin/summary*", route => route.fulfill({ json: { ok: true, summary: { teamCount: 3 } } }));
  });

  test("이벤트 첫 페이지 다음 캠페인을 준비하고 기간 수정·캠페인 저장 뒤 해당 영역만 갱신한다", async ({ page }) => {
    const calls: string[] = [];
    await page.route("**/api/admin/promo-**", route => {
      const url = new URL(route.request().url());
      calls.push(route.request().method() + " " + url.pathname.split("/")[3]);
      const dates = { startsDate: "2026-12-01", endsDate: "2026-12-31", active: true };
      return route.fulfill({ json: { ok: true, total: 201, offset: 0, activeCount: 200,
        codes: [{ id: "abc", code: "ABC", ...dates }], campaign: dates } });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: "이벤트", exact: true }).click();
    await expect(page.getByLabel("ABC 종료")).toBeVisible();
    await expect.poll(() => calls).toEqual(["GET promo-codes", "GET promo-campaigns"]);
    await expect(page.getByRole("button", { name: "얼리버드 저장" })).toBeHidden();
    await page.getByLabel("ABC 종료").fill("2027-01-01");
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect.poll(() => calls.length).toBe(4);
    await page.getByRole("button", { name: "얼리버드 캠페인" }).click();
    await page.getByRole("button", { name: "얼리버드 저장" }).click();
    await expect.poll(() => calls.length).toBe(6);
    expect(calls).toEqual(["GET promo-codes", "GET promo-campaigns", "PATCH promo-codes",
      "GET promo-codes", "PUT promo-campaigns", "GET promo-campaigns"]);
  });

  for (const scenario of ["조회 중 선택", "실패 후 선택", "선택 직후 실패", "목록보다 먼저 선택"]) {
    test("캠페인 " + scenario + " 시 요청을 공유하고 실패한 경우만 재조회한다", async ({ page }) => {
      const early = scenario === "목록보다 먼저 선택";
      const failure = scenario.includes("실패");
      const codes = Promise.withResolvers<void>();
      const first = Promise.withResolvers<void>();
      let requests = 0;
      await page.route("**/api/admin/promo-codes?*", async route => {
        await codes.promise;
        await route.fulfill({ json: { ok: true, total: 0, offset: 0, activeCount: 0, codes: [] } });
      });
      await page.route("**/api/admin/promo-campaigns", async route => {
        if (++requests === 1) {
          await first.promise;
          if (failure) return route.fulfill({ status: 503, json: { ok: false } });
        }
        await route.fulfill({ json: { ok: true, campaign: {
          startsDate: "2026-12-01", endsDate: "2027-01-02", active: true,
        } } });
      });
      await page.goto("/admin");
      await page.getByRole("button", { name: "이벤트", exact: true }).click();
      const tab = page.getByRole("button", { name: "얼리버드 캠페인" });
      await expect(tab).toBeVisible();
      expect(requests).toBe(0);
      if (!early) {
        codes.resolve();
        await expect.poll(() => requests).toBe(1);
      }
      if (scenario === "실패 후 선택") {
        const failed = page.waitForResponse(r => r.url().endsWith("/promo-campaigns") && r.status() === 503);
        first.resolve();
        await (await failed).finished();
        expect(requests).toBe(1);
      }
      await tab.click();
      if (scenario !== "실패 후 선택") {
        await expect.poll(() => requests).toBe(1);
        await tab.click();
        first.resolve();
      }
      codes.resolve();
      await expect(page.getByLabel("캠페인 종료")).toHaveValue("2027-01-02");
      await expect(page.getByRole("button", { name: "얼리버드 저장" })).toBeEnabled();
      expect(requests).toBe(failure ? 2 : 1);
    });
  }

  test("정리 요청은 취소 0회, 확인·연타 1회, 실패 안내와 성공 후 요약만 갱신", async ({ page }) => {
    let summaries = 0;
    let posts = 0;
    let confirm = false;
    const gate = Promise.withResolvers<void>();
    await page.route("**/api/admin/summary*", route => {
      summaries++;
      return route.fulfill({ json: { ok: true, summary: { teamCount: 3 } } });
    });
    await page.route("**/api/admin/cleanup-e2e-data", async route => {
      if (++posts === 1) {
        await gate.promise;
        return route.fulfill({ status: 500, json: { ok: false, message: "모의 정리 실패" } });
      }
      return route.fulfill({ json: { ok: true, e2eUserCount: 5, personalUserCount: 7 } });
    });
    page.on("dialog", dialog => confirm ? dialog.accept() : dialog.dismiss());
    await page.goto("/admin");
    await page.getByRole("button", { name: "데이터 관리" }).click();
    const clean = page.getByRole("button", { name: "e2e 테스트 정리" });
    expect(posts).toBe(0);
    await clean.click();
    expect(posts).toBe(0);
    confirm = true;
    await clean.evaluate(button => {
      if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a cleanup button");
      button.click();
      button.click();
    });
    await expect.poll(() => posts).toBe(1);
    gate.resolve();
    await expect(page.getByText("모의 정리 실패")).toBeVisible();
    expect(summaries).toBe(1);
    await clean.click();
    await expect.poll(() => summaries).toBe(2);
    expect(posts).toBe(2);
  });

  test("구 응답의 전체 워크스페이스는 팀 수로 쓰지 않고 한 번만 재조회한다", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/admin/summary*", route => {
      calls++;
      return route.fulfill({ json: { ok: true, summary: { workspaces: 999 } } });
    });
    await page.goto("/admin");
    await expect(page.getByText("미확인", { exact: true })).toBeVisible();
    await expect.poll(() => calls).toBe(2);
    await expect(page.getByText("999", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /전체 요약/ }).click();
    await expect(page.getByText("999", { exact: true })).toBeVisible();
    expect(calls).toBe(2);
  });
});
