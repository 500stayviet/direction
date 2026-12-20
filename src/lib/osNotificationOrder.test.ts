import { test } from "node:test";
import assert from "node:assert/strict";
import { attachOsSync, pushAccountKey } from "./notificationBadgeSync";
import { browserIdentity } from "./pushEventIdentity";
import type { AckSync } from "./alertAcknowledgements";

for (const order of ["정리 먼저", "표시 메시지 먼저"]) {
  test("OS 확인 기록과 알림 표시 순서 무관 · " + order, async t => {
    const uid = "owner";
    const key = "share:properties:owner:g1:item";
    const account = (await pushAccountKey(uid))!;
    const target = await browserIdentity(uid, account, "share", key);
    const next = await browserIdentity(uid, account, "share", key.replace("g1","g2"));
    const other = await browserIdentity("other",(await pushAccountKey("other"))!,"share",key);
    const shown = new Set([next, other]);
    let confirmed = false;
    let refresh!: () => void;
    let end!: () => void;
    const cleanup = () => new Promise<void>(resolve => { end = resolve; refresh(); });
    const worker = Object.assign(new EventTarget(), {
      getRegistration: async () => ({
        getNotifications: async () => Array.from(shown, data => ({
          data, tag:data.tag, close: () => shown.delete(data),
        })),
      }),
    });
    const cleanups: (()=>void)[] = [];
    t.after(() => { for (const cleanup of cleanups.reverse()) cleanup(); });
    const replace = (key: string, value: unknown) => {
      const old = Object.getOwnPropertyDescriptor(globalThis,key);
      Object.defineProperty(globalThis, key, {value,configurable:true});
      cleanups.push(() => { if (old) Object.defineProperty(globalThis,key,old); else Reflect.deleteProperty(globalThis,key); });
    };
    replace("location", new URL("http://localhost/properties"));
    replace("window",new EventTarget());
    replace("navigator",{serviceWorker:worker});
    // Click lookup follows reconciliation. Use it as a completion signal, without timers.
    replace("indexedDB",{open(){end(); throw new Error("no click storage");}});
    let resynced!: () => void;
    const ready = new Promise<void>(resolve => { resynced = resolve; });
    const sync = {
      isReady: () => true,
      ackedKeys: (kind: string, pending: boolean) => {
        assert.equal(pending,false);
        return kind === "share" && confirmed ? [key] : [];
      },
      onChange: (cb: () => void) => { refresh=cb; return () => {}; },
      resync: async () => { resynced(); },
    } as unknown as AckSync;
    cleanups.push(attachOsSync(uid,sync,()=>true,()=>[]));
    if (order === "정리 먼저") {
      confirmed = true;
      await cleanup();
    }
    shown.add(target);
    const completed = new Promise<void>(resolve => {end=resolve;});
    worker.dispatchEvent(new MessageEvent("message",{
      origin:location.origin, data:{ type:"PUSH_SHOWN",identity:target },
    }));
    await Promise.all([ready,completed]);
    if (!confirmed) {
      assert.ok(shown.has(target));
      confirmed=true;
      await cleanup();
    }
    assert.deepEqual([...shown],[next,other]);
    await cleanup();
    assert.deepEqual([...shown],[next,other]);
  });
}
