import test from "node:test";
import assert from "node:assert/strict";
import { adminTeamPage } from "./adminPagination";

test("기본 요약은 검색 전 팀 목록과 같다. 0·1·2·3인, 121번째 이후와 1↔2 전환", async () => {
  const groups = Array.from({ length: 1005 }, (_, i) => ({
    id: String(i), name: "팀 " + i, created_at: "", members: [{ count: i % 4 }],
  }));
  const calls: number[] = [];
  const admin = {
    from(table: string) {
      assert.equal(table, "workspaces");
      return {
        select() { return this; },
        order() { return this; },
        async range(start: number, end: number) {
          calls.push(start);
          return { data: groups.slice(start, end + 1), count: groups.length, error: null };
        },
      };
    },
  } as unknown as Parameters<typeof adminTeamPage>[0];
  const overview = () => adminTeamPage(admin, { offset: 0, limit: 0 });
  const summary = await overview();
  assert.deepEqual(calls, [0, 1000]);
  assert.equal(summary.total, 502);
  assert.deepEqual(summary.rows, []);
  const last = await adminTeamPage(admin, { offset: 500, limit: 20 });
  assert.equal(last.total, summary.total);
  assert.deepEqual(last.rows.map(row => row.id), ["1002", "1003"]);
  const filtered = await adminTeamPage(admin, { offset: 0, limit: 20 }, "회원", new Map([["1002", "회원 회원"]]));
  assert.equal(filtered.total, 1);
  assert.equal((await overview()).total, 502);
  groups[1001].members[0].count = 2;
  assert.equal((await overview()).total, 503);
  groups[1001].members[0].count = 1;
  assert.equal((await overview()).total, 502);
});
