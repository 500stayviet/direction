import { test, expect } from "@playwright/test";
import { build } from "esbuild";

const host = "alert-qa-preview.invalid";
for (const production of [false,true]) test(`[모의] ${production?"Production":"Preview"} 허용 응답과 같은 계정·빌드에서만 새 알림 허용`,async ({page})=>{
  const out = await build({
    stdin:{loader:"tsx", resolveDir:process.cwd(), contents:`
      import {createRoot} from "react-dom/client";
      import {AlertPreviewBoundary} from "./src/components/AlertPreviewBoundary";
      import {isAlertD1ActiveInBrowser} from "./src/lib/alertAcknowledgements";
      import {pushEnvReady} from "./src/lib/pwaDetect";
      function State() {
        return <span>{String(isAlertD1ActiveInBrowser())+"/"+String(pushEnvReady())}</span>
      }
      createRoot(document.body).render(<AlertPreviewBoundary><State/></AlertPreviewBoundary>);
    `},bundle:true,write:false,jsx:"automatic",format:"iife",platform:"browser",tsconfig:"tsconfig.json",
    define:{"process.env.NODE_ENV":'"production"', "process.env.NEXT_PUBLIC_ALERT_PREVIEW_HOST":JSON.stringify(production?"":host),
      "process.env.NEXT_PUBLIC_ALERT_PRODUCTION_TEST":JSON.stringify(production?"1":""),
      "process.env.NEXT_PUBLIC_APP_BUILD_ID":'"qa"', "process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY":'"fixture"'},
    plugins:[{name:"test-session",setup(builder){
      builder.onResolve({filter:/^@\/lib\/auth$/},()=>({path:"auth",namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
        let id="A", epoch=1;
        const listeners=new Set();
        export const peekCurrentUser=()=>({id}), getAuthEpoch=()=>epoch, getAccessToken=async()=>id;
        export const subscribeAuthChange=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)};
        window.changeUser=next=>{id=next;epoch++;for(const fn of listeners)fn()};
      `}));
    }}],
  });
  let buildId="qa", enabled=true;
  await page.route("**/*",async route=>{
    const url=route.request().url();
    if(url==="https://"+host+"/") return route.fulfill({contentType:"text/html",body:"<html><body></body></html>"});
    if(url!=="https://"+host+"/api/alerts/preview") return route.abort();
    const ok=enabled && route.request().headers().authorization==="Bearer A";
    await route.fulfill({status:ok?200:404,json:ok?{userId:"A",build:buildId}:{}});
  });
  await page.goto("https://"+host+"/");
  await page.addScriptTag({content:out.outputFiles[0].text});
  const state=page.locator("span");
  // 구버전 구독 경로는 운영의 일반 사용자에게 계속 제공한다.
  const regular=production?"false/true":"false/false";
  await expect(state).toHaveText("true/true");
  await page.evaluate("window.changeUser('B')");
  await expect(state).toHaveText(regular);
  await page.evaluate("window.changeUser('A')");
  await expect(state).toHaveText("true/true");
  buildId="old";
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect(state).toHaveText(regular);
  buildId="qa";
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect(state).toHaveText("true/true");
  enabled=false;
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect(state).toHaveText(regular);
});
