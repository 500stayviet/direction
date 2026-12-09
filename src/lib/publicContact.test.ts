import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PublicContactConflictError,
  planPublicContactCall,
  savePublicContact,
  loadPublicPhones,
  normalizePublicPhone,
  parsePublicContactUpdate,
  publicPhoneOf,
  PublicContactError,
  toOwnContactView,
} from "./publicContact";
import { publicAgencyFromProfile } from "./publicNetworkMatch";
import { summaryWithoutPhone } from "./propertyInquiry";

const NOW = "2026-01-01T00:00:00.000Z";
const base = { phone: "0212345678", consent: false, consented_phone: null, consented_at: null };
const on = { phone: "0212345678", consent: true, consented_phone: "0212345678", consented_at: NOW };

test("normalizePublicPhone: 숫자 8~11자리만", () => {
  assert.equal(normalizePublicPhone("02-1234-5678"), "0212345678");
  assert.equal(normalizePublicPhone("010 1234 5678"), "01012345678");
  assert.equal(normalizePublicPhone("1234567"), null);
  assert.equal(normalizePublicPhone("010123456789"), null);
  assert.equal(normalizePublicPhone("010-abcd-5678"), null);
  assert.equal(normalizePublicPhone(123), null);
});

test("publicPhoneOf: 동의 + 동의 당시 번호 일치일 때만", () => {
  assert.equal(publicPhoneOf(on), "0212345678");
  assert.equal(publicPhoneOf(base), null);
  assert.equal(publicPhoneOf({ ...on, phone: "0299999999" }), null);
  assert.equal(publicPhoneOf({ ...on, consented_phone: null }), null);
  assert.equal(publicPhoneOf(null), null);
});

test("parsePublicContactUpdate", () => {
  assert.deepEqual(parsePublicContactUpdate({ phone: " 02-1 " }), { ok: true, update: { phone: "02-1" } });
  assert.equal(parsePublicContactUpdate({}).ok, false);
  assert.equal(parsePublicContactUpdate({ consent: "yes" }).ok, false);
  assert.equal(parsePublicContactUpdate({ phone: 1 }).ok, false);
  assert.equal(parsePublicContactUpdate(null).ok, false);
});

test("call: 삭제·동의 OFF 는 확인값 없이 항상 가능", () => {
  assert.deepEqual(planPublicContactCall({ phone: "" }), {
    ok: true,
    call: { op: "delete", phone: null, expectedPhone: null, expectedVersion: null },
  });
  assert.deepEqual(planPublicContactCall({ consent: false, expectedVersion: 3 }), {
    ok: true,
    call: { op: "consent_off", phone: null, expectedPhone: null, expectedVersion: null },
  });
});

test("call: 번호 저장은 정규화하고 버전을 전달한다", () => {
  assert.deepEqual(planPublicContactCall({ phone: "02-1234-5678", expectedVersion: 2 }), {
    ok: true,
    call: { op: "set_phone", phone: "0212345678", expectedPhone: null, expectedVersion: 2 },
  });
  assert.equal(planPublicContactCall({ phone: "12", expectedVersion: 1 }).ok, false);
  // 확인 버전 없이는 번호 저장 불가(0 = 행 없음 은 유효한 확인값)
  assert.equal(planPublicContactCall({ phone: "0212345678" }).ok, false);
  assert.equal(planPublicContactCall({ phone: "0212345678", expectedVersion: 0 }).ok, true);
});

test("call: 동의 ON 은 화면이 확인한 번호가 필수, 번호와 동시 ON 은 거부", () => {
  assert.equal(planPublicContactCall({ consent: true }).ok, false);
  assert.equal(planPublicContactCall({ consent: true, expectedVersion: 1 }).ok, false); // 번호 없음
  assert.equal(planPublicContactCall({ consent: true, expectedPhone: "0212345678" }).ok, false); // 버전 없음
  assert.equal(planPublicContactCall({ phone: "0211112222", consent: true }).ok, false);
  assert.deepEqual(planPublicContactCall({ consent: true, expectedPhone: "0212345678", expectedVersion: 4 }), {
    ok: true,
    call: { op: "consent_on", phone: null, expectedPhone: "0212345678", expectedVersion: 4 },
  });
});

test("parse: 확인 번호·버전 검증", () => {
  assert.equal(parsePublicContactUpdate({ consent: true, expectedPhone: "abc" }).ok, false);
  assert.equal(parsePublicContactUpdate({ consent: true, expectedVersion: -1 }).ok, false);
  assert.equal(parsePublicContactUpdate({ consent: true, expectedVersion: 1.5 }).ok, false);
  const r = parsePublicContactUpdate({ consent: true, expectedPhone: "02-1234-5678", expectedVersion: 2 });
  assert.deepEqual(r, { ok: true, update: { consent: true, expectedPhone: "0212345678", expectedVersion: 2 } });
});

test("번호 없는 행(삭제 후)은 번호·동의 없음이지만 버전은 유지", () => {
  const tomb = { user_id: "u", phone: null, consent: false, consented_phone: null, consented_at: null, updated_at: NOW, version: 7 };
  assert.deepEqual(toOwnContactView(tomb), { phone: "", consent: false, version: 7 });
  assert.equal(publicPhoneOf(tomb), null);
});

test("toOwnContactView: 행 없으면 빈 번호·OFF", () => {
  assert.deepEqual(toOwnContactView(null), { phone: "", consent: false, version: 0 });
  assert.equal(toOwnContactView({ ...on, user_id: "u", updated_at: NOW, version: 5 }).version, 5);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fake(result: { data?: unknown; error?: unknown }, calls: string[] = []): any {
  const q: Record<string, unknown> = {};
  const chain = () => q;
  for (const m of ["select", "in", "eq", "delete", "upsert"]) {
    q[m] = (...a: unknown[]) => {
      calls.push(m + ":" + JSON.stringify(a));
      return q;
    };
  }
  q.single = chain;
  q.then = (res: (v: unknown) => unknown) => res({ data: result.data ?? null, error: result.error ?? null });
  return { from: () => q };
}

test("loadPublicPhones: 최신 동의만 포함, 철회·번호 불일치는 제외", async () => {
  const admin = fake({
    data: [
      { user_id: "a", ...on },
      { user_id: "b", ...base },
      { user_id: "c", ...on, phone: "0299999999" },
    ],
  });
  const m = await loadPublicPhones(admin, ["a", "b", "c", "a"]);
  assert.deepEqual([...m.entries()], [["a", "0212345678"]]);
});

test("loadPublicPhones: 조회 실패는 예외", async () => {
  await assert.rejects(loadPublicPhones(fake({ error: { message: "x" } }), ["a"]), PublicContactError);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeRpc(result: { data?: unknown; error?: unknown }, seen: unknown[] = []): any {
  return {
    rpc: async (name: string, args: unknown) => {
      seen.push([name, args]);
      return { data: result.data ?? null, error: result.error ?? null };
    },
  };
}
const CALL = { op: "consent_on" as const, phone: null, expectedPhone: "0212345678", expectedVersion: 2 };

test("savePublicContact: RPC 인자 전달·삭제는 null", async () => {
  const seen: unknown[] = [];
  const row = { user_id: "u", ...on, updated_at: NOW, version: 3 };
  const saved = await savePublicContact(fakeRpc({ data: row }, seen), "u", CALL);
  assert.equal(saved?.version, 3);
  assert.deepEqual(seen[0], [
    "save_agency_public_contact",
    { p_user_id: "u", p_op: "consent_on", p_phone: null, p_expected_phone: "0212345678", p_expected_version: 2 },
  ]);
  assert.equal(await savePublicContact(fakeRpc({ data: null }), "u", { ...CALL, op: "delete" }), null);
  const tomb = { user_id: "u", phone: null, consent: false, consented_phone: null, version: 4 };
  assert.equal((await savePublicContact(fakeRpc({ data: tomb }), "u", { ...CALL, op: "delete" }))?.version, 4);
});

test("savePublicContact: PC001 은 충돌, 그 외 실패는 일반 오류(성공 아님)", async () => {
  await assert.rejects(
    savePublicContact(fakeRpc({ error: { code: "PC001" } }), "u", CALL),
    PublicContactConflictError
  );
  await assert.rejects(savePublicContact(fakeRpc({ error: { code: "XX" } }), "u", CALL), (e) => {
    assert.ok(e instanceof PublicContactError);
    assert.ok(!(e instanceof PublicContactConflictError));
    return true;
  });
});

test("publicAgencyFromProfile: 전달된 공개 번호만 노출", () => {
  const profile = { shop_name: "가게", phone: "01000000000", ui_prefs: { phone: "01011112222" } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  assert.equal(publicAgencyFromProfile(profile as any).phone, null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  assert.equal(publicAgencyFromProfile(profile as any, "0212345678").phone, "0212345678");
});

test("summaryWithoutPhone: 스냅샷의 전화번호 제거", () => {
  const out = summaryWithoutPhone({ title: "t", agency: { name: "n", phone: "0212345678" } }) as {
    agency: Record<string, unknown>;
  };
  assert.equal(JSON.stringify(out).includes("0212345678"), false);
});

test("031 SQL: 서버 전용 + 동의 번호 결합", () => {
  const sql = readFileSync("supabase/migrations/031_agency_public_contacts.sql", "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all[\s\S]*from anon, authenticated/i);
  assert.match(sql, /consent = false or \(phone is not null and consented_phone is not null and consented_phone = phone\)/i);
  assert.match(sql, /consent\s+boolean[^,]*default false/i);
  assert.match(sql, /version bigint not null default 1/i);
});

test("031 SQL: 원자적 저장 RPC — 잠금·충돌·서버 전용 실행", () => {
  const sql = readFileSync("supabase/migrations/031_agency_public_contacts.sql", "utf8");
  assert.match(sql, /function public\.save_agency_public_contact/i);
  assert.match(sql, /security definer[\s\S]*set search_path = pg_catalog, public/i);
  assert.match(sql, /pg_advisory_xact_lock/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /errcode = 'PC001'/);
  assert.match(sql, /cur\.phone <> p_expected_phone/);
  assert.match(sql, /revoke all on function public\.save_agency_public_contact[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.save_agency_public_contact[\s\S]*to service_role/i);
  // 동의 OFF·삭제 분기는 충돌을 던지지 않고, 이미 비공개·번호 없음이어도 버전을 올린다
  const off = sql.slice(sql.indexOf("p_op = 'delete' or"), sql.indexOf("elsif p_op = 'consent_on'"));
  assert.equal(/PC00[13]/.test(off), false);
  assert.match(off, /version = version \+ 1/);
  assert.match(off, /insert into public\.agency_public_contacts \(user_id, phone\) values \(p_user_id, null\)/);
  // 삭제는 행을 지우지 않고 번호·동의를 비운다(버전 영속)
  assert.equal(/delete from public\.agency_public_contacts/i.test(sql.split("create or replace function")[1] ?? ""), false);
  assert.match(off, /phone = case when p_op = 'delete' then null else phone end/);
  assert.match(sql, /phone text check \(phone is null or phone ~/i);
  // 번호 저장·동의 ON 은 확인 버전 필수(ON 은 확인 번호도), 누락은 PC003
  assert.match(sql, /p_expected_version is null or p_expected_phone is null then\s+raise exception 'invalid_contact' using errcode = 'PC003'/);
  assert.match(sql, /p_expected_version is null or p_phone is null[\s\S]*?PC003/);
  assert.match(sql, /cur\.version <> p_expected_version/);
  // 번호 변경 시 동의 해제
  assert.match(sql, /set phone = p_phone, consent = false, consented_phone = null/i);
  assert.match(sql, /p_expected_version <> \(case when found_row then cur\.version else 0 end\) then/);
});
