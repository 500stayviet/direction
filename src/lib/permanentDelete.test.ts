import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

const sql = readFileSync(
  new URL("../../supabase/migrations/039_permanent_entity_delete.sql", import.meta.url),
  "utf8"
);

describe("039 영구 삭제 마이그레이션 불변식", () => {
  it("삭제 로그는 PII/payload 컬럼 없이 RLS 로 잠긴다", () => {
    const table = sql.slice(
      sql.indexOf("create table if not exists public.permanent_entity_delete_logs"),
      sql.indexOf("create index if not exists permanent_entity_delete_logs_deleted_at_idx")
    );
    assert.ok(!/payload|name|phone|address|memo/i.test(table));
    assert.ok(!/references/i.test(table), "계정 삭제로 로그가 연쇄 제거되면 안 됨");
    assert.match(sql, /enable row level security/);
    assert.match(sql, /revoke all on public\.permanent_entity_delete_logs from anon, authenticated/);
  });

  it("직접 DELETE 정책을 제거하고 RPC 는 로그인 사용자에게만 허용", () => {
    for (const t of ["customers", "listed_properties", "schedules"]) {
      assert.match(sql, new RegExp(`drop policy if exists "${t}_delete_own"`));
    }
    assert.match(sql, /revoke all on function public\.permanent_delete_entity\(text, text, text\[\]\) from public, anon/);
    assert.match(sql, /grant execute on function public\.permanent_delete_entity\(text, text, text\[\]\) to authenticated/);
  });

  it("소유자 확인·공유 차단·연결 일정 공유 차단·로그 기록을 포함", () => {
    assert.match(sql, /user_id = v_uid/);
    assert.match(sql, /entity is shared/);
    assert.match(sql, /linked schedule is shared/);
    assert.match(sql, /insert into public\.permanent_entity_delete_logs/);
    assert.match(sql, /linked schedules changed/);
    assert.match(sql, /p_expected_linked_ids is null/);
  });

  it("삭제된 키의 재삽입을 트리거로 막는다", () => {
    for (const t of ["customers", "listed_properties", "schedules"]) {
      assert.match(sql, new RegExp(`create trigger ${t}_block_deleted_reinsert`));
    }
    assert.match(sql, /entity was permanently deleted/);
  });
});
