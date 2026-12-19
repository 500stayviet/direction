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
