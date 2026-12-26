import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { futureYmd, insertSchedule, insertSharedProperty, purgeE2eUser, requireE2eBackendEnv, serviceSupabase } from "./helpers";

// 056: 원본 매물을 고치면 지나지 않은 방문일정의 저장값이 함께 바뀌고 변경 기록이 남는다. 브라우저 없이 DB 만 확인한다.
test("원본 수정은 예정 일정 저장값만 갱신하고, 공유가 끝난 팀원에게는 새 값이 가지 않는다", async () => {
  requireE2eBackendEnv(test);
  const db = serviceSupabase();
  const must = <T>(result: { data: T; error: { message: string } | null }) => {
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  const users: string[] = [];
  let workspaceId: string | undefined;
  try {
    for (let i = 0; i < 2; i++) {
      const { data, error } = await db.auth.admin.createUser({ email: `e2e-v3-${randomUUID()}@example.org`, email_confirm: true });
      if (error) throw error;
      users.push(data.user.id);
    }
    const [owner, mate] = users;
    workspaceId = must(await db.from("workspaces").insert({ created_by: owner, share_code: randomUUID().slice(0, 8).toUpperCase() }).select("id").single())!.id as string;
    must(await db.from("workspace_members").insert(users.map((user_id) => ({ workspace_id: workspaceId, user_id }))));
    const property = await insertSharedProperty({ ownerUserId: owner!, workspaceId, marker: "v3" });
    const link = (extra: Record<string, unknown> = {}) => ({ listedFromId: property.id, address: property.address, deposit: 1000, visitContactPhone: "01055556666", ...extra });
    const make = (ownerUserId: string, patch: Record<string, unknown> = {}) =>
      insertSchedule({ ownerUserId, scheduleKind: "visit", visitDate: futureYmd(5), propertyPatch: link(), payloadPatch: patch });
    const mine = await make(owner!);
    const theirs = await make(mate!);
    const past = await make(owner!, { visitDate: futureYmd(-3) });
    const done = await make(owner!, { visitCompleted: true });
    const read = async (id: string) => must(await db.from("schedules").select("payload").eq("id", id).single())!.payload as { updatedAt: string; properties: Record<string, unknown>[] };
    const change = async (patch: Record<string, unknown>) => {
      const row = must(await db.from("listed_properties").select("payload").eq("id", property.id).single())!;
      must(await db.from("listed_properties").update({ payload: { ...row.payload, ...patch } }).eq("id", property.id));
    };
    const [pastBefore, doneBefore, mineBefore] = [await read(past.id), await read(done.id), await read(mine.id)];

    await change({ deposit: 2000, roomPassword: "9999" });
    for (const id of [mine.id, theirs.id]) {
      const after = await read(id);
      expect(after.properties[0]).toMatchObject({ deposit: 2000, listedFromId: property.id, visitContactPhone: "01055556666", ownerUserId: owner });
    }
    expect((await read(mine.id)).updatedAt).toBe(mineBefore.updatedAt);
    expect(await read(past.id)).toEqual(pastBefore);
    expect(await read(done.id)).toEqual(doneBefore);

    // 옛 값을 든 화면이 일정을 다시 저장해도 원본 값이 남는다
    must(await db.from("schedules").update({ payload: mineBefore }).eq("id", mine.id));
    expect((await read(mine.id)).properties[0]!.deposit).toBe(2000);

    // 공유를 끝낸 뒤의 값은 팀원 일정으로 가지 않는다
    must(await db.from("listed_properties").update({ workspace_shared: false }).eq("id", property.id));
    await change({ deposit: 3000 });
    expect((await read(mine.id)).properties[0]!.deposit).toBe(3000);
    expect((await read(theirs.id)).properties[0]!.deposit).toBe(2000);

    const log = must(await db.from("listed_property_changes").select("changes").eq("property_id", property.id).order("id"))!;
    expect(log).toHaveLength(2);
    expect(log[0]!.changes).toEqual({ deposit: { from: 1000, to: 2000 }, roomPassword: { hidden: true } });
  } finally {
    for (const id of users) await purgeE2eUser(id);
    if (workspaceId) await db.from("workspaces").delete().eq("id", workspaceId);
  }
});
