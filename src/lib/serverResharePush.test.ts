import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatchReshares, prepareReshareCutover } from "./serverResharePush";
import { shareScope, type ShareDisplay } from "./resharePush";

type Row = Record<string, unknown>;

// 외부 서비스나 환경 변수 없이 unique(user_id, pair_key, kind)를 모의한다.
function fixture() {
  const alerts = {
    shareSeeded: { navi: true },
    knownShare: { navi: ["s"] },
    shareReadThrough: {} as Record<string, number>,
  };
  const schedule = { id:"s", user_id:"owner", workspace_id:"team", workspace_shared:true,
    deleted_at:null, workspace_share_generation:0 };
  const tables: Record<string, Row[]> = {
    workspace_members: [{ user_id:"viewer", workspace_id:"team" }],
    profiles: [{ id:"viewer", ui_prefs:{ alerts } }],
    push_subscriptions: ["first","second"].map(endpoint => ({ user_id:"viewer", endpoint, auth:"fake", p256dh:"fake" })),
    schedules: [schedule], customers: [], listed_properties: [],
    alert_push_log: [{ id:"legacy", user_id:"viewer", kind:"share", pair_key:"share:navi:s" }],
  };
  let seq = 0;
  function from(table: string) {
    let op = "select", writes: Row[] = [], single = false;
    const filters: ((row: Row) => boolean)[] = [];
    function run() {
      const rows = tables[table];
      let data = rows.filter(r => filters.every(f => f(r)));
      if (op === "delete") tables[table] = rows.filter(r => !data.includes(r));
      if (op === "insert" || op === "upsert") {
        data = [];
        for (const row of writes) {
          const prior = rows.find(r => r.user_id === row.user_id && r.kind === row.kind && r.pair_key === row.pair_key);
          if (prior && op === "insert") return { data:null, error:{ code:"23505" } };
          if (prior) Object.assign(prior,row);
          else {
            const next = { ...row, id:String(++seq) };
            rows.push(next);
            data.push(next);
          }
        }
      }
      return { data:single ? data[0] ?? null : data, count:data.length, error:null };
    }
    const q = {
      eq(k: string, v: unknown) { filters.push(r=>r[k]===v); return q; },
      neq(k: string, v: unknown) { filters.push(r=>r[k]!==v); return q; },
      is(k: string, v: unknown) { return q.eq(k,v); },
      lt(k: string, v: string) { filters.push(r=>String(r[k])<v); return q; },
      in(k: string, vs: unknown[]) { filters.push(r=>vs.includes(r[k])); return q; },
      select:()=>q, range:()=>q, order:()=>q, throwOnError:()=>q,
      maybeSingle() { single=true; return q; },
      single() { single=true; return q; },
      insert(batch: Row | Row[]) { op="insert"; writes=Array.isArray(batch)?batch:[batch]; return q; },
      upsert(batch: Row[]) { op="upsert"; writes=batch; return q; },
      delete() { op="delete"; return q; },
      then(resolve: (result: unknown)=>void) { resolve(run()); },
    };
    return q;
  }
  return { admin:{ from } as unknown as Parameters<typeof dispatchReshares>[0], alerts, schedule, tables };
}

test("일정 구 키 보존, 즉시·정기 경합, 실패 구독만 재시도, 확인 세대 제외", async () => {
  const {admin, alerts, schedule, tables} = fixture();
  const sends: [string, ShareDisplay][] = [];
  let fail = false, now = 1000;
  const run = (immediate=false) => dispatchReshares(admin,"viewer",
    immediate ? {tab:"navi",entityId:"s",ownerId:"owner"} : undefined,
    async ({display,subscription})=>{
      if (fail && subscription.endpoint==="second") throw Error("temporary");
      sends.push([subscription.endpoint,display!]);
      return true;
    },()=>now);
  await prepareReshareCutover(admin,"viewer");
  await run();
  assert.equal(sends.length,0);
  schedule.workspace_share_generation = 1;
  await Promise.all([run(true),run()]);
  assert.deepEqual(sends.map(s=>s[0]),["first","second"]);
  now += 59000;
  schedule.workspace_share_generation = 2;
  fail = true;
  await run();
  assert.equal(sends.length,3);
  fail = false;
  await run(true);
  assert.deepEqual(sends.slice(2).map(s=>s[0]),["first","second"]);
  assert.equal(sends[0][1].tag,sends[3][1].tag);
  assert.equal(sends[3][1].replace,true);
  now += 1000;
  schedule.workspace_share_generation = 3;
  await run();
  assert.notEqual(sends[0][1].tag,sends[4][1].tag);
  assert.equal(sends[4][1].replace,false);
  alerts.shareReadThrough[shareScope({tab:"navi",ownerId:"owner",id:"s"})] = 4;
  schedule.workspace_share_generation = 4;
  await run();
  assert.equal(sends.length,6);
  assert.ok(tables.alert_push_log.some(r=>r.id==="legacy"));
  assert.ok(!tables.alert_push_log.some(r=>String(r.pair_key).endsWith(":lock")));
});
