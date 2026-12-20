import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
    username: "staff", title: "직원", token: "staff", role: "staff",
  })));
});

const account = {
  id: "one", username: "first", name: "테스트회원", phone: "01000001111", status: "active",
  counts: {
    customersActive: 201, customersDeleted: 1, propertiesActive: 3, propertiesDeleted: 0,
    schedulesActive: 0, schedulesDeleted: 0,
  },
};

test("계정 선택은 상세만 조회하고 보유 자료는 선택한 유형과 범위에서만 조회한다", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/admin/**", route => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice("/api/admin/".length);
    if (path !== "summary") calls.push(path + url.search);
    const kind = url.searchParams.get("type");
    const scope = url.searchParams.get("scope");
    const data: Record<string, object> = {
      summary: { summary: { teamCount: 0 } },
      accounts: { accounts: [account], total: 1 },
      "accounts/one": { account },
      "accounts/one/entities": {
        rows: [{ id: "item", title: kind + "-" + scope }], total: 1,
      },
    };
    return route.fulfill({ json: { ok: true, ...data[path] } });
  });
  await page.goto("/admin");
  await page.getByText(account.name, { exact: true }).click();
  await expect(page.getByText("조회할 자료를 선택해 주세요.")).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[1]).toBe("accounts/one");
  await page.getByRole("button", { name: "고객 201", exact: true }).click();
  await expect(page.getByText("customers-active")).toBeVisible();
  await page.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByText("customers-deleted")).toBeVisible();
  await page.getByRole("button", { name: "매물 3", exact: true }).click();
  await expect(page.getByText("properties-deleted")).toBeVisible();
  expect(calls).toHaveLength(5);
  expect(calls.slice(2).every(p => p.startsWith("accounts/one/entities?"))).toBe(true);
});

test("팀 검색과 페이지 이동은 각 한 번, 상세 선택 후 멤버 조치 시 목록을 다시 조회한다", async ({ page }) => {
  const calls: string[] = [];
  let removed = false;
  const team = { id: "t", name: "테스트팀", memberCount: 2 };
  await page.route("**/api/admin/**", route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice("/api/admin/".length);
    const offset = Number(url.searchParams.get("offset"));
    if (path.startsWith("teams")) calls.push(req.method() + " " + path + url.search);
    if (req.method() === "POST") {
      expect(req.postDataJSON()).toEqual({ action: "remove-member", userId: "b" });
      removed = true;
    }
    const data: Record<string, object> = {
      summary: { summary: { teamCount: 0 } },
      accounts: { accounts: [], total: 0 },
      teams: { teams: [offset ? team : { ...team, name: "첫팀" }], total: removed ? 20 : 21 },
      "teams/t": { team: { ...team, members: [
        { userId: "a", username: "alpha", role: "owner" },
        { userId: "b", username: "beta", role: "member" },
      ] } },
    };
    return route.fulfill({ json: { ok: true, ...data[path] } });
  });
  await page.goto("/admin");
  await page.getByRole("button", { name: "팀", exact: true }).click();
  await expect(page.getByText("첫팀")).toBeVisible();
  const input = page.getByLabel("팀 검색", { exact: true });
  await input.fill("010");
  await input.press("Enter");
  await expect(page.getByText("팀 검색 결과")).toBeVisible();
  await page.getByRole("button", { name: "다음 페이지" }).click();
  await page.getByText(team.name, { exact: true }).click();
  await expect(page.getByText("@beta · member")).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "나가기", exact: true }).last().click();
  await expect(page.getByText("전체 20건")).toBeVisible();
  await expect(input).toHaveValue("010");
  expect(calls).toEqual([
    "GET teams?q=&limit=20&offset=0", "GET teams?q=010&limit=20&offset=0",
    "GET teams?q=010&limit=20&offset=20", "GET teams/t", "POST teams/t",
    "GET teams?q=010&limit=20&offset=0",
  ]);
});
