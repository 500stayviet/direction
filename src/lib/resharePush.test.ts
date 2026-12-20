import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { closeConfirmedShares, shareScope, shareWatermarks, shareWindow, type ShareIdentity } from "./resharePush";
import { shouldDeliverShare } from "./serverResharePush";
import { deepLinkForShareAlert, formatShareAlertBody, formatShareAlertTitle } from "./alertMessaging";
import { normalizeNotificationPath } from "./notificationNavigation";
import type { RemoteUiPrefs } from "./serverUiPrefs";

const e: ShareIdentity = { tab: "properties", id: "p1", ownerId: "o", generation: 0 };
const prefs = {
  alerts: { shareSeeded: { customers:true, properties:true, navi:true },
    knownShare: { customers:["p1"], properties:["p1"], navi:["p1"] } },
  hides: { customers:[], properties:[], schedules:[] },
} as unknown as RemoteUiPrefs;

test("known ID만으로는 제외하지 않고 본인이 확인한 소유자·종류·항목·세대까지만 제외", () => {
  for (const tab of ["customers","properties","navi"] as const) {
    const item = {...e,tab};
    const scope = shareScope(item);
    const read = { ...prefs, alerts:{...prefs.alerts!,...shareWatermarks({[scope]:0})} };
    assert.ok(shouldDeliverShare(item,prefs));
    assert.ok(!shouldDeliverShare(item, read));
    assert.ok(shouldDeliverShare({...item,generation:1},read));
    assert.ok(shouldDeliverShare({...item,ownerId:"other"},read));
    assert.ok(shouldDeliverShare({...item,id:"other"},read));
    assert.ok(!shouldDeliverShare({...item,generation:NaN},read));
    assert.ok(!shouldDeliverShare(item,{...prefs,failed:true}));
    assert.ok(!shouldDeliverShare(item,{...prefs,alerts:null}));
    assert.equal(shareWatermarks({[scope]:2},{[scope]:0}).shareReadThrough?.[scope],2);
  }
  const hidden = { ...prefs, hides:{ ...prefs.hides!,properties:["p1"],propertyGens:{p1:1} } };
  assert.ok(!shouldDeliverShare({...e,generation:1},hidden));
  assert.ok(shouldDeliverShare({...e,generation:2},hidden));
  assert.ok(!shouldDeliverShare(e,{ ...prefs, alerts:{...prefs.alerts!,
    shareSeeded:{...prefs.alerts!.shareSeeded,properties:false}} }));
});

test("첫 발송 기준 59초 교체, 60초 새 구간, 주체별 구분", () => {
  const first = shareWindow(1000);
  const next = shareWindow(60000,first.start);
  assert.deepEqual(first,{start:1000,replace:false});
  assert.deepEqual(next,{start:1000,replace:true});
  assert.deepEqual(shareWindow(60999,next.start),next);
  assert.deepEqual(shareWindow(61000,next.start),{start:61000,replace:false});
  assert.notEqual(shareScope(e), shareScope({...e,tab:"customers"}));
  assert.notEqual(shareScope(e), shareScope({...e,ownerId:"x"}));
});

test("기존 문구·이동 유지, 주소·고객명 없이 목록으로 이동", () => {
  for (const [tab,noun,root] of [["customers","고객","customers"],["properties","매물","properties"],["navi","일정","schedules"]] as const) {
    assert.equal(formatShareAlertTitle(tab),"팀공유 "+noun);
    assert.equal(formatShareAlertBody(tab),"팀원이 "+noun+" 1건을 공유했어요.");
    assert.equal(normalizeNotificationPath(deepLinkForShareAlert(tab,"p1")),"/"+root+"?scrollShare=p1");
  }
});

test("SW 교체·역순 도착·과거 클릭과 이전 세대 확인은 새 알림을 지우지 않는다", async () => {
  const account = "a".repeat(16), scope = "b".repeat(16);
  const tag = "rs2:"+account+":"+scope+":1000";
  const events: Record<string,(event:object)=>void> = {};
  const shown = new Map<string, Notification & { renotify?: boolean }>();
  const opened: string[] = [];
  const self = {
    location:{origin:"https://test.invalid"},
    addEventListener:(type:string,fn:(event:object)=>void)=>{events[type]=fn;},
    registration:{
      scope:"https://test.invalid/",
      getNotifications:async({tag}:{tag:string})=>[...shown.values()].filter(n=>n.tag===tag),
      showNotification:async(title:string,options:Notification)=>{
        shown.set(options.tag,{...options,title,close:()=>shown.delete(options.tag)} as Notification);
      },
    },
    clients:{matchAll:async()=>[], openWindow:async(path:string)=>{opened.push(path);}},
  };
  runInNewContext(readFileSync("public/sw.js","utf8"),{self,clients:self.clients,URL,URLSearchParams,setTimeout,clearTimeout});
  const fire=(name:string,value:object)=>new Promise<void>((resolve,reject)=>{
    events[name]({...value,waitUntil:(p:Promise<void>)=>p.then(resolve,reject)});
  });
  const push=(g:number, key=tag)=>fire("push",{data:{json:()=>({
    account,tag:key,shareGeneration:g,replace:g===2,title:"팀공유 매물",url:"/properties?scrollShare=p1"
  })}});
  await push(1);
  const old=shown.get(tag)!;
  assert.ok(!old.silent);
  await push(2);
  assert.equal(shown.size,1);
  assert.equal(shown.get(tag)?.silent,true);
  assert.equal(shown.get(tag)?.renotify,false);
  await push(1);
  assert.equal(shown.get(tag)?.data.shareGeneration,2);
  await fire("notificationclick",{notification:old});
  assert.ok(opened[0].endsWith("/properties?scrollShare=p1"));
  const later=tag.replace(":1000",":61000");
  await push(3,later);
  assert.equal(shown.size,2);
  assert.ok(!shown.get(later)?.silent);
  const close=(uid:string,g:number)=>closeConfirmedShares([...shown.values()],uid,new Map([[scope,g]]));
  close("c".repeat(16),3);
  close(account,1);
  assert.equal(shown.size,2);
  close(account,2);
  assert.deepEqual([...shown.keys()],[later]);
  const v2 = (g:number) => fire("push",{data:{json:()=>({
    account,tag,v:2,kind:"share",eventId:String(g).repeat(64),shareGeneration:g,replace:g>1,
    title:"팀공유 매물",url:"/properties?scrollShare=p1"
  })}});
  await v2(1);
  await v2(2);
  await v2(1);
  close(account,2);
  assert.equal(shown.get(tag)?.data.eventId,"2".repeat(64));
  assert.equal(shown.get(tag)?.data.shareGeneration,2);
  assert.equal(shown.get(tag)?.silent,true);
  assert.equal(shown.get(tag)?.renotify,false);
});
