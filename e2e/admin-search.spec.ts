import { expect, test } from "@playwright/test";

test("매물 전체 검색, 적용 검색어 유지, 오류 재시도, 지연 응답, 상세 복귀", async ({ page }) => {
  await page.addInitScript(()=>sessionStorage.setItem("realty_admin_session_v2", JSON.stringify({
    username:"fixture", title:"직원", token:"fixture", role:"staff",
  })));
  let fail = true;
  const calls: string[] = [];
  await page.route("**/api/admin/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/").pop();
    const ok = (data: object) => route.fulfill({json:{ok:true,...data}});
    if (path==="accounts") return ok({ accounts:[], total:0 });
    if (path==="summary") return ok({ summary:{ teamCount: 0, propertiesActive:1001} });
    if (path==="prop-1001") return ok({item:{kind:"properties",id:path,title:"확인용 매물",fields:[]}});
    if (path!=="properties") return route.abort();
    const q = url.searchParams.get("q");
    const start = Number(url.searchParams.get("offset"));
    calls.push(q + "/" + start);
    if (q==="지연") await new Promise(resolve=>setTimeout(resolve,450));
    if (q==="오류" && fail) {
      fail=false;
      return route.fulfill({status:500,json:{ok:false}});
    }
    const ids = Array.from({length:1001},(_,i)=>i+1).filter(i=>!q || q==="주소" || q==="오류" || q==="지연" || q===String(i));
    return ok({total:ids.length,properties:ids.slice(start,start+20).map(i=>({
      id:"prop-"+i, userId:"owner", address:"주소 "+i, roomType:"아파트", dealType:"월세", money:"보증금 500", username:"등록자",
    }))});
  });
  await page.goto("/admin");
  const button = (name:string)=>page.getByRole("button",{name,exact:true});
  await button("매물").click();
  const input = page.getByRole("textbox",{name:"매물 검색"});
  const search = async(q:string)=>{ await input.fill(q); await input.press("Enter"); };
  await expect(page.getByText("전체 1,001건")).toBeVisible();
  await search("주소");
  await expect.poll(()=>calls.length).toBe(2);
  await input.fill("미적용");
  await button("2페이지").click();
  await expect(page.getByText("주소 21",{exact:true})).toBeVisible();
  expect(calls).toEqual(["/0","주소/0","주소/20"]);
  await search("오류");
  await expect(page.getByRole("region",{name:"매물 목록"}).getByRole("alert")).toContainText("불러오지 못했어요");
  await expect(page.getByText("전체 0건")).toHaveCount(0);
  await button("다시 시도").click();
  await expect(page.getByText("주소 1",{exact:true})).toBeVisible();
  await search("없음");
  await expect(page.getByText("검색 결과가 없습니다.")).toBeVisible();
  await search("지연");
  await expect.poll(()=>calls.includes("지연/0")).toBe(true);
  await search("1001");
  await page.getByText("주소 1001",{exact:true}).click();
  await expect(page.getByText("확인용 매물")).toBeVisible();
  await button("닫기").last().click();
  await page.waitForTimeout(500);
  await expect(page.getByText("전체 1건")).toBeVisible();
  await expect(input).toHaveValue("1001");
  await button("검색 초기화").click();
  await expect(page.getByText("전체 1,001건")).toBeVisible();
  expect(calls.slice(3)).toEqual(["오류/0","오류/0","없음/0","지연/0","1001/0","/0"]);
});
