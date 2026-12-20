import {test, expect, chromium} from "@playwright/test";
import {build} from "esbuild";
import {isLoopbackHostname} from "../src/lib/alertAcknowledgements";

test("D5 • 표시가 완료될 때까지 다른 창에서 알림 목록을 읽지 않는다",async ({baseURL})=>{
  test.skip(!baseURL || !isLoopbackHostname(new URL(baseURL).hostname));
  const browser = await chromium.launch({channel:"chromium",args:[
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
  ]});
  try {
    const context = await browser.newContext({baseURL});
    await context.grantPermissions(["notifications"],{origin:baseURL!});
    const page = await context.newPage();
    await page.route("**/notification-probe",route=>route.fulfill({contentType:"text/html",body:"<title>QA</title>"}));
    await page.goto("/notification-probe");
    const bundle = await build({
      stdin:{contents:'import {withNotificationCenter} from "./src/lib/notificationBadgeSync";window.readCenter=withNotificationCenter;',
        resolveDir:process.cwd()}, bundle:true,write:false,format:"iife",tsconfig:"tsconfig.json",
    });
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.evaluate(async()=>{
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    const sw=context.serviceWorkers()[0];
    // Acquire the real page lock. A real worker push must queue on the same lock.
    await page.evaluate(async()=>{
      type Probe = Window & {readCenter:(run:()=>Promise<void>)=>Promise<void>; release:()=>void};
      const w=window as unknown as Probe;
      await new Promise<void>(entered=>{
        void w.readCenter(()=>new Promise<void>(release=>{w.release=release;entered();}));
      });
    });
    const tag="dir:v2:"+"a".repeat(16)+":"+"b".repeat(64);
    const push=sw.evaluate(async tag=>{
      const identity={tag,v:2,kind:"share",eventId:"b".repeat(64),account:"a".repeat(16)};
      let done=Promise.resolve();
      self.dispatchEvent(Object.assign(new Event("push"),{
        data:{json:()=>({...identity,title:"QA",body:"test"})},
        waitUntil:(p:Promise<void>)=>{done=p;},
      }));
      await done;
    },tag);
    try {
      await expect.poll(()=>page.evaluate(async()=>{
        const {pending}=await navigator.locks.query();
        return pending?.some(l=>l.name==="direction:os-notifications");
      })).toBe(true);
    } finally {
      await page.evaluate(()=> (window as unknown as {release:()=>void}).release());
      await push;
    }
    const count=await page.evaluate(async tag=>{
      const reg=await navigator.serviceWorker.ready;
      const list=await reg.getNotifications({tag});
      for(const item of list)item.close();
      return list.length;
    },tag);
    expect(count).toBe(1);
  } finally { await browser.close(); }
});
