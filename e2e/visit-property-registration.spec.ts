import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";
import { resolve } from "node:path";

// 저장 단계 전이라 실제 사용자에게 숨긴 시트를 독립 브라우저 안에서만 연다.
test.use({ isMobile:true, hasTouch:true, viewport:{width:360,height:800} });
test("방문 매물 등록 선택은 확정한 행에만 남고 시트 취소·삭제로 전파되지 않는다", async ({page},info)=>{
  page.setDefaultTimeout(6000);
  page.on("pageerror",error=>{throw error;});
  const root=process.cwd();
  const cssFile=resolve(root,"src/app/globals.css");
  const css=await postcss([tailwindcss({base:root})]).process(await readFile(cssFile,"utf8"),{from:cssFile});
  const bundle=await build({
    stdin:{loader:"tsx",resolveDir:root,contents:`
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import {VisitPropertyPicker} from "./src/components/VisitPropertyPicker";
      import {newVisitSlot} from "./src/lib/visitScheduleProperties";
      import {visitRegistrationIds} from "./src/lib/visitPropertyRegistration";
      function Preview(){
        const [rows,setRows]=useState(()=>["A","B","C"].map((id,index)=>({...newVisitSlot(),id,
          address:"서울 강동구 천호동 301-7",roomNo:"301호",hasPartnerAgency:index===1,
          ...(index===2?{visitExternalId:"public"}:{})})));
        const [edit,setEdit]=useState("");
        const [ids,setIds]=useState([]);
        const change=(next,choice)=>{
          setRows(next);setIds(visitRegistrationIds(ids,next,choice));setEdit("");
        };
        return <>
          <output>{ids.join(",")}</output>
          {rows.map(p=><button key={p.id} onClick={()=>setEdit(p.id)}>{p.id}</button>)}
          <button onClick={()=>change([...rows].reverse())}>순서 변경</button>
          <button onClick={()=>change(rows.filter(p=>p.id!=="A"))}>A 삭제</button>
          {edit&&<VisitPropertyPicker mode="direct" selected={rows} editId={edit==="off"?"A":edit}
            startTime="14:00" properties={[]} userId="me" registrationIds={edit==="off"?undefined:ids}
            onClose={()=>setEdit("")} onConfirm={change}/>}
          <button onClick={()=>setEdit("off")}>기본 화면</button>
        </>;
      }
      createRoot(document.getElementById("root")).render(<Preview/>);
    `},
    define:{"process.env.NODE_ENV":'"production"', "process.env":"{}"},
    bundle:true,write:false,outdir:"out",jsx:"automatic",platform:"browser",
    plugins:[{name:"isolated-visit",setup(b){
      b.onResolve({filter:/^@\/(hooks\/(useEntityList|useNetworkMatches|useMatchAmountFilter|useMatchPrefs)|lib\/(auth|networkMatchClient|storage)|components\/(PropertyLoadPicker|AppLoading))$/},
        args=>({path:args.path,namespace:"mock"}));
      b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
        export const AppLoading=()=>null, networkPairKey=()=>"", getAuthEpoch=()=>1,
         usePropertiesList=()=>{throw Error("unexpected list read in direct input")}, getSessionUserId=()=>null,
         subscribeAuthChange=()=>()=>{}, fetchNetworkAlertPairs=async()=>({ok:false}), fetchScheduleNetworkProperties=async()=>({ok:false}), verifyNetworkCard=async()=>"error", getAccessToken=async()=>null, peekCurrentUser=()=>null,
         readVisitRegistrationListings=async()=>{
           window.readCount=(window.readCount||0)+1;
           if(window.readCount===1)return null;
           return ["me","team"].map((ownerUserId,i)=>({
             id:String(i), ownerUserId, address:"서울 강동구 천호동 301-7",roomNo:"301호",
             dealType:i?"전세":"월세", tenantPhone:"PRIVATE"
           }));
         },
         useMatchAmountFilter=()=>({filter:null}),
         useMatchExcludes=()=>({excluded:new Set()}),useNetworkMatches=()=>({matches:[]}),
         listedToScheduleProperty=()=>{throw Error("unexpected load")};
      `}));
    }}]
  });
  const requests:string[]=[];
  await page.route("**/*",route=>{
    if(route.request().isNavigationRequest())return route.fulfill({contentType:"text/html",body:'<meta name="viewport" content="width=device-width"><div id="root"></div>'});
    requests.push(route.request().method());return route.abort();
  });
  await page.goto("http://127.0.0.1/preview");
  await page.addStyleTag({content:css.css});
  // CSS 모듈은 별도 파일로 나오므로 스타일과 스크립트를 각각 넣는다.
  for(const file of bundle.outputFiles.filter(f=>f.path.endsWith(".css")))await page.addStyleTag({content:file.text});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js"))!.text});
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const choice=page.getByRole("switch",{name:"내 매물 목록에도 저장"});
  const close=()=>button("닫기").last().click();
  await button("기본 화면").click();
  await expect(page.getByRole("heading",{name:"방문 매물 수정"})).toBeVisible();
  await expect(choice).toHaveCount(0);
  await close();
  await button("C").click();
  await expect(choice).toHaveCount(0);
  await close();
  await button("A").click();
  await expect(choice).not.toBeChecked();
  await choice.check();
  const preview=page.getByRole("region",{name:"내 매물 등록 전 확인"});
  await expect(preview).toContainText("기존 매물을 모두 확인하지 못했어요.");
  await expect(preview).not.toContainText("후보가 없어요");
  await button("다시 확인").click();
  await expect(preview).toContainText("추가 정보");
  await expect(preview).toContainText("내 매물 · 서울 강동구 천호동 301-7 301호 · 월세");
  await expect(preview).toContainText("팀원 매물 · 서울 강동구 천호동 301-7 301호 · 전세");
  await expect(preview).not.toContainText("PRIVATE");
  for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:800});
    await preview.evaluate(el=>el.scrollIntoView({block:"end"}));
    expect(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath("review-"+width+".png")});
  }
  await page.getByLabel("호실",{exact:true}).fill("302호");
  await expect(preview).toContainText("일치하는 매물 후보가 없어요.");
  await choice.uncheck();
  await expect(preview).toHaveCount(0);
  await close();
  await expect(page.locator("output")).toBeEmpty();
  await button("A").click();
  await expect(choice).not.toBeChecked();
  await choice.check();
  await button("변경 완료").click();
  await button("순서 변경").click();
  await button("B").click();
  await expect(choice).not.toBeChecked();
  await close();
  await button("A").click();
  await expect(choice).toBeChecked();
  await close();
  await button("A 삭제").click();
  await expect(page.locator("output")).toBeEmpty();
  await button("B").click();
  await choice.check();
  await expect(preview).toContainText("상호");
  await page.getByLabel("호실",{exact:true}).fill("");
  await button("변경 완료").click();
  await expect(page.locator("output")).toHaveText("B");
  expect(await page.evaluate(()=>Reflect.get(window,"readCount"))).toBe(5);
  expect(requests).toEqual([]);
});
