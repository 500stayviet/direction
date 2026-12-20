import { expect, test } from "@playwright/test";

test("직원에게는 운영·설정·배지 요청이 없고 만료 시 목록이 사라진다", async ({ page }) => {
  const calls: string[]=[];
  await page.setViewportSize({width:320,height:650});
  await page.addInitScript(()=>sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
    username:"staff", title:"직원", token:"staff", role:"staff",
  })));
  await page.route("**/api/admin/**", route=>{
    const key=new URL(route.request().url()).pathname.split("/").pop()!;
    calls.push(key);
    if(key==="properties") return route.fulfill({status:401,json:{ok:false}});
    return route.fulfill({json:{ok:true,summary:{ teamCount: 0, profiles:1},accounts:[{
      id:"a",name:"직원용".repeat(15),username:"long".repeat(25),phone:"01000001111"
    }],total:1}});
  });
  await page.goto("/admin");
  await expect(page.getByText("직원용".repeat(15))).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("button",{name:"메뉴",exact:true}).click();
  for(const name of ["오류","감사 기록","데이터 관리","파서","이벤트","직원"]) {
    await expect(page.getByRole("button",{name,exact:true})).toHaveCount(0);
  }
  expect(calls.slice().sort()).toEqual(["accounts","summary"]);
  await page.getByRole("navigation",{name:"관리자 전체 메뉴"}).getByRole("button",{name:"매물",exact:true}).click();
  await expect(page.getByText(/세션이 만료/)).toBeVisible();
  await expect(page.getByText("직원용".repeat(15))).toHaveCount(0);
  expect(await page.evaluate(()=>sessionStorage.getItem("realty_admin_session_v2"))).toBeNull();
});

test("일반 직원은 삭제·탈퇴 목록을 볼 수 있고 복원·복구 버튼은 없다", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
    username: "직원", title: "직원", role: "staff", token: "staff",
  })));
  await page.route("**/api/admin/**", route => route.fulfill({ json: {
    ok: true, summary: { teamCount: 0 }, total: 1, offset: 0,
    ...(route.request().url().includes("/deleted?") ?
      { rows: [{ id: "1", user_id: "x", title: "삭제 항목", kind: "soft", restorable: true }] } :
      { accounts: [{ id: "1", username: "탈퇴계정" }] }),
  } }));
  await page.goto("/admin");
  await page.getByRole("button", { name: "보관함" }).click();
  await expect(page.getByText("삭제 항목")).toBeVisible();
  await expect(page.getByRole("button", { name: "복원", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "탈퇴", exact: true }).click();
  await expect(page.getByText("탈퇴계정")).toBeVisible();
  await expect(page.getByRole("button", { name: "복구", exact: true })).toHaveCount(0);
});
