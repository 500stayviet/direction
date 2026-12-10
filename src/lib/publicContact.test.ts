import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PublicContactConflictError,
  PublicContactNoPhoneError,
  planPublicContactCall,
  savePublicContact,
  loadPublicPhones,
  loadOwnPublicContact,
  normalizePublicPhone,
  parsePublicContactUpdate,
  publicPhoneOf,
  PublicContactError,
  toOwnContactView,
} from "./publicContact";
import { publicAgencyFromProfile } from "./publicNetworkMatch";
import { summaryWithoutPhone } from "./propertyInquiry";

const NOW = "2026-01-01T00:00:00.000Z";
const PHONE = "0212345678";
const off = { consent: false, consented_phone: null, consented_at: null };
const on = { consent: true, consented_phone: PHONE, consented_at: NOW };

test("normalizePublicPhone: 숫자 8~11자리만", () => {
  assert.equal(normalizePublicPhone("02-1234-5678"), "0212345678");
  assert.equal(normalizePublicPhone("010 1234 5678"), "01012345678");
  assert.equal(normalizePublicPhone("1234567"), null);
  assert.equal(normalizePublicPhone("010123456789"), null);
  assert.equal(normalizePublicPhone("010-abcd-5678"), null);
  assert.equal(normalizePublicPhone(123), null);
});

test("publicPhoneOf: 동의 + 동의 당시 번호가 현재 프로필 번호와 같을 때만", () => {
  assert.equal(publicPhoneOf(on, PHONE), PHONE);
  assert.equal(publicPhoneOf(on, "02-1234-5678"), PHONE); // 서식만 다른 번호는 같은 번호
  assert.equal(publicPhoneOf(off, PHONE), null); // 미동의·철회
  assert.equal(publicPhoneOf(on, "0299999999"), null); // 번호 변경 후 재동의 없음
  assert.equal(publicPhoneOf(on, ""), null); // 번호 삭제
  assert.equal(publicPhoneOf(on, null), null);
  assert.equal(publicPhoneOf(on, "123"), null); // 유효하지 않은 번호
  assert.equal(publicPhoneOf({ ...on, consented_phone: null }, PHONE), null);
  assert.equal(publicPhoneOf(null, PHONE), null); // 행 없음 = 기존 계정 자동 공개 금지
});

test("parse: 별도 번호 저장은 받지 않고 동의 값만 받는다", () => {
  assert.equal(parsePublicContactUpdate({ phone: "0212345678", consent: true }).ok, false);
  assert.equal(parsePublicContactUpdate({ phone: "" }).ok, false);
  assert.equal(parsePublicContactUpdate({}).ok, false);
  assert.equal(parsePublicContactUpdate({ consent: "yes" }).ok, false);
  assert.equal(parsePublicContactUpdate(null).ok, false);
  assert.deepEqual(parsePublicContactUpdate({ consent: false }), { ok: true, update: { consent: false } });
});

test("parse: 확인 번호·버전 검증", () => {
  assert.equal(parsePublicContactUpdate({ consent: true, expectedPhone: "abc" }).ok, false);
  assert.equal(parsePublicContactUpdate({ consent: true, expectedVersion: -1 }).ok, false);
  assert.equal(parsePublicContactUpdate({ consent: true, expectedVersion: 1.5 }).ok, false);
  const r = parsePublicContactUpdate({ consent: true, expectedPhone: "02-1234-5678", expectedVersion: 2 });
  assert.deepEqual(r, { ok: true, update: { consent: true, expectedPhone: PHONE, expectedVersion: 2 } });
});

test("call: 동의 OFF 는 확인값 없이 항상 가능", () => {
  assert.deepEqual(planPublicContactCall({ consent: false, expectedVersion: 3 }), {
    ok: true,
    call: { op: "consent_off", expectedPhone: null, expectedVersion: null },
  });
});

test("call: 동의 ON 은 화면이 확인한 번호·버전이 필수(0 = 행 없음 은 유효)", () => {
  assert.equal(planPublicContactCall({ consent: true }).ok, false);
  assert.equal(planPublicContactCall({ consent: true, expectedVersion: 1 }).ok, false); // 번호 없음
  assert.equal(planPublicContactCall({ consent: true, expectedPhone: PHONE }).ok, false); // 버전 없음
  assert.equal(planPublicContactCall({ consent: true, expectedPhone: PHONE, expectedVersion: 0 }).ok, true);
  assert.deepEqual(planPublicContactCall({ consent: true, expectedPhone: PHONE, expectedVersion: 4 }), {
    ok: true,
    call: { op: "consent_on", expectedPhone: PHONE, expectedVersion: 4 },
  });
});

test("toOwnContactView: 등록 번호와 현재 공개 상태·버전", () => {
  assert.deepEqual(toOwnContactView({ row: null, profilePhone: "02-1234-5678" }), {
    phone: PHONE,
    consent: false, // 행이 없는 기존 계정은 자동 공개하지 않는다
    version: 0,
  });
  const row = { user_id: "u", ...on, updated_at: NOW, version: 5 };
  assert.deepEqual(toOwnContactView({ row, profilePhone: PHONE }), { phone: PHONE, consent: true, version: 5 });
  // 번호가 바뀌었는데 행이 아직 남아 있어도 공개 상태로 보이지 않는다
  assert.equal(toOwnContactView({ row, profilePhone: "0299999999" }).consent, false);
  assert.deepEqual(toOwnContactView({ row, profilePhone: null }), { phone: "", consent: false, version: 5 });
});

type Tables = Record<string, { data?: unknown; error?: unknown }>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fake(tables: Tables, calls: string[] = []): any {
  return {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "in", "eq"]) {
        q[m] = (...a: unknown[]) => {
          calls.push(`${table}.${m}:${JSON.stringify(a)}`);
          return q;
        };
      }
      const result = tables[table] ?? { data: [] };
      q.maybeSingle = async () => ({
        data: Array.isArray(result.data) ? (result.data[0] ?? null) : (result.data ?? null),
        error: result.error ?? null,
      });
      q.then = (res: (v: unknown) => unknown) => res({ data: result.data ?? null, error: result.error ?? null });
      return q;
    },
  };
}

test("loadPublicPhones: DB 한 문장(public_agency_phones)이 판단한 번호만 담고 두 테이블을 따로 읽지 않는다", async () => {
  const seen: unknown[] = [];
  const calls: string[] = [];
  const admin = {
    ...fake({}, calls),
    rpc: async (name: string, args: unknown) => {
      seen.push([name, args]);
      return {
        data: [
          { user_id: "a", phone: "0212345678" },
          { user_id: "x", phone: "12" }, // 유효하지 않은 값은 한 번 더 걸러낸다
          { user_id: "y", phone: "02 1234 5678" }, // NBSP 포함은 무효
        ],
        error: null,
      };
    },
  };
  const m = await loadPublicPhones(admin as never, ["a", "b", "c", "a"]);
  assert.deepEqual([...m.entries()], [["a", PHONE]]);
  assert.deepEqual(seen, [["public_agency_phones", { p_user_ids: ["a", "b", "c"] }]]);
  assert.deepEqual(calls, []); // profile_public_contacts / profiles / agency_public_contacts 직접 조회 없음
});

test("loadPublicPhones: 100명 단위로 나눠 조회하고 실패·비정상 응답은 예외", async () => {
  const ids = Array.from({ length: 205 }, (_, i) => `u${i}`);
  const sizes: number[] = [];
  const ok = {
    rpc: async (_n: string, a: { p_user_ids: string[] }) => {
      sizes.push(a.p_user_ids.length);
      return { data: [], error: null };
    },
  };
  assert.equal((await loadPublicPhones(ok as never, ids)).size, 0);
  assert.deepEqual(sizes, [100, 100, 5]);
  await assert.rejects(loadPublicPhones(fakeRpc({ error: { message: "x" } }), ["a"]), PublicContactError);
  await assert.rejects(loadPublicPhones(fakeRpc({ data: null }), ["a"]), PublicContactError); // 비정상 응답을 번호 없음으로 숨기지 않는다
});

test("loadOwnPublicContact: 본인 동의 행과 프로필 번호, 실패는 예외", async () => {
  const own = await loadOwnPublicContact(
    fake({
      profile_public_contacts: { data: { user_id: "u", ...on, updated_at: NOW, version: 2 } },
      profiles: { data: { phone: "02-1234-5678" } },
    }),
    "u"
  );
  assert.equal(own.row?.version, 2);
  assert.equal(own.profilePhone, "02-1234-5678");
  const none = await loadOwnPublicContact(fake({ profile_public_contacts: { data: null }, profiles: { data: { phone: "" } } }), "u");
  assert.equal(none.row, null);
  await assert.rejects(
    loadOwnPublicContact(fake({ profile_public_contacts: { error: { message: "x" } }, profiles: { data: null } }), "u"),
    PublicContactError
  );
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
const CALL = { op: "consent_on" as const, expectedPhone: PHONE, expectedVersion: 2 };

test("savePublicContact: RPC 인자는 번호를 보내지 않고 확인값만 전달한다", async () => {
  const seen: unknown[] = [];
  const row = { user_id: "u", ...on, updated_at: NOW, version: 3 };
  const saved = await savePublicContact(fakeRpc({ data: row }, seen), "u", CALL);
  assert.equal(saved?.version, 3);
  assert.deepEqual(seen[0], [
    "save_profile_public_contact",
    { p_user_id: "u", p_op: "consent_on", p_expected_phone: PHONE, p_expected_version: 2 },
  ]);
  assert.equal(await savePublicContact(fakeRpc({ data: null }), "u", { ...CALL, op: "consent_off" }), null);
});

test("savePublicContact: PC001 충돌·PC002 번호 없음·그 외 실패는 성공이 아니다", async () => {
  await assert.rejects(savePublicContact(fakeRpc({ error: { code: "PC001" } }), "u", CALL), PublicContactConflictError);
  await assert.rejects(savePublicContact(fakeRpc({ error: { code: "PC002" } }), "u", CALL), PublicContactNoPhoneError);
  await assert.rejects(savePublicContact(fakeRpc({ error: { code: "XX" } }), "u", CALL), (e) => {
    assert.ok(e instanceof PublicContactError);
    assert.ok(!(e instanceof PublicContactConflictError) && !(e instanceof PublicContactNoPhoneError));
    return true;
  });
});

test("publicAgencyFromProfile: 전달된 공개 번호만 노출(프로필 번호·ui_prefs 로 대체하지 않는다)", () => {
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

const sql35 = () => readFileSync("supabase/migrations/035_profile_public_contact.sql", "utf8");

test("035 SQL: 서버 전용 테이블·동의 번호 결합·백필 없음", () => {
  const sql = sql35();
  assert.match(sql, /create table if not exists public\.profile_public_contacts/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.profile_public_contacts from anon, authenticated/i);
  assert.match(sql, /check \(consent = false or consented_phone is not null\)/i);
  assert.match(sql, /consent boolean not null default false/i);
  assert.match(sql, /references auth\.users \(id\) on delete cascade/i);
  // 기존 계정 자동 공개 금지: 031 데이터 복사·삭제 없음, 동의 행 백필 insert 없음
  const code = sql.replace(/--[^\n]*/g, "");
  assert.ok(!/agency_public_contacts/i.test(code));
  assert.ok(!/insert into public\.profile_public_contacts[\s\S]{0,80}select/i.test(code));
  assert.ok(!/(drop table|truncate)/i.test(code));
  assert.ok(!/alter table(?! public\.profile_public_contacts enable row level security)/i.test(code));
});

test("035 SQL: profiles.phone 변경·삭제 시 트리거가 동의를 해제하고 버전을 올린다", () => {
  const sql = sql35();
  assert.match(sql, /after update of phone on public\.profiles/i);
  assert.match(sql, /profile_phone_digits\(old\.phone\) is distinct from public\.profile_phone_digits\(new\.phone\)/);
  const trg = sql.slice(sql.indexOf("function public.invalidate_profile_public_contact"), sql.indexOf("drop trigger if exists"));
  assert.match(trg, /consent = false, consented_phone = null, consented_at = null/);
  assert.match(trg, /version = version \+ 1/);
  assert.match(trg, /security definer[\s\S]*set search_path = pg_catalog, public/i);
  // 교착 방지: 트리거는 별도 advisory lock 을 잡지 않는다(profiles → 동의 행 순서)
  assert.ok(!/pg_advisory/i.test(sql.replace(/--[^\n]*/g, "")));
});

test("035 SQL: 원자적 동의 RPC — 현재 프로필 번호 사용·충돌·서버 전용 실행", () => {
  const sql = sql35();
  assert.match(sql, /function public\.save_profile_public_contact/i);
  assert.match(sql, /security definer[\s\S]*set search_path = pg_catalog, public/i);
  assert.match(sql, /from public\.profiles where id = p_user_id for update/i);
  assert.match(sql, /from public\.profile_public_contacts where user_id = p_user_id for update/i);
  assert.match(sql, /errcode = 'PC001'/);
  assert.match(sql, /errcode = 'PC002'/);
  assert.match(sql, /digits <> p_expected_phone/);
  assert.match(sql, /p_expected_version <> \(case when found_row then cur\.version else 0 end\)/);
  // 동의 번호는 호출자 값이 아니라 DB 의 현재 번호
  assert.match(sql, /consented_phone = digits/);
  assert.ok(!/consented_phone = p_expected_phone/.test(sql));
  assert.match(sql, /revoke all on function public\.save_profile_public_contact[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.save_profile_public_contact[\s\S]*to service_role/i);
  // OFF 분기는 충돌을 던지지 않고 항상 버전을 올린다
  const offBranch = sql.slice(sql.indexOf("p_op = 'consent_off'"), sql.indexOf("elsif p_op = 'consent_on'"));
  assert.equal(/PC00[123]/.test(offBranch), false);
  assert.match(offBranch, /version = version \+ 1/);
});

test("035 SQL: 공개 조회는 한 문장 스냅샷으로 동의·현재 번호를 조인하고 서버 전용이다", () => {
  const sql = sql35();
  const fn = sql.slice(sql.indexOf("function public.public_agency_phones"), sql.indexOf("revoke all on function public.public_agency_phones"));
  assert.match(fn, /language sql\s+stable\s+security definer/i);
  assert.match(fn, /join public\.profiles p on p\.id = c\.user_id/);
  assert.match(fn, /c\.consent = true/);
  assert.match(fn, /public\.profile_phone_digits\(p\.phone\) = c\.consented_phone/);
  assert.ok(!/returns table \([^)]*(name|shop|display|username)/i.test(fn)); // 번호 외 정보 없음
  assert.match(sql, /revoke all on function public\.public_agency_phones\(uuid\[\]\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.public_agency_phones\(uuid\[\]\) to service_role/);
});

test("가입·화면·약관: 별도 번호 입력 없이 등록 번호 하나만 쓰고 동의는 명시 선택", () => {
  const register = readFileSync("src/app/api/auth/register/route.ts", "utf8");
  assert.match(register, /body\.publicContactConsent === true/);
  assert.match(register, /save_profile_public_contact/);
  assert.match(register, /p_expected_version: 0/);
  const signup = readFileSync("src/app/signup/input/page.tsx", "utf8");
  const consentStep = readFileSync("src/app/signup/page.tsx", "utf8");
  assert.match(consentStep, /useState\(false\)/); // 기본 OFF
  assert.match(consentStep, /\(선택\) 협업 상대에게 전화번호 공개/);
  assert.ok(!/writeSignupDraft/.test(signup));
  assert.match(signup, /canProceedSignupConsent\(consent\)/);
  // 공개 동의는 1단계에서 한 번만 — 입력 단계에는 중복 체크가 없고, 최종 번호가 유효할 때만 true 를 보낸다
  assert.ok(!/\(선택\) 협업 상대에게 전화번호 공개/.test(signup));
  assert.ok(!/publicContactConsent|setPublicContactConsent/.test(signup.replace(/publicContactConsent: wantsPublicContact/, "")));
  assert.match(signup, /consent\?\.contactIntent === true && normalizePublicPhone\(phone\) !== null/);
  const edit = readFileSync("src/app/account/edit/page.tsx", "utf8");
  assert.ok(!/업무용 전화번호|savePublicContactPhone|번호 저장|번호 삭제/.test(edit));
  assert.match(edit, /협력업체에 내 전화번호 공개/);
  const terms = readFileSync("src/app/terms/page.tsx", "utf8");
  assert.match(terms, /명시적으로 동의한[\s\S]*경우에만/);
  const route = readFileSync("src/app/api/account/public-contact/route.ts", "utf8");
  assert.match(route, /withApiErrorLog/);
});

test("8-21-4 보완: SQL 번호 정규화는 TS 와 같은 기준(숫자·하이픈·공백만, 8~11자리)", () => {
  const sql = sql35();
  assert.ok(sql.includes(String.raw`p_phone ~ '[^0-9 \t\n\v\f\r-]' then null`));
  assert.ok(!sql.replace(/--[^\n]*/g, "").includes("[:space:]")); // 로케일 의존 클래스 대신 문자를 명시
  assert.match(sql, /\^\[0-9\]\{8,11\}\$/);
  // TS 쪽 기준: 허용 외 문자가 있으면 무효
  assert.equal(normalizePublicPhone("02-1234-5678 ext1"), null);
  assert.equal(normalizePublicPhone("(02)12345678"), null);
  assert.equal(normalizePublicPhone("02 1234 5678"), "0212345678");
  assert.equal(normalizePublicPhone("\t02-1234-5678\n"), "0212345678"); // ASCII 공백류는 앞뒤에서도 허용
  assert.equal(normalizePublicPhone("02\u00a01234\u00a05678"), null); // NBSP 등 유니코드 공백은 SQL 과 같이 무효
  assert.equal(normalizePublicPhone("\u3000021234567"), null);
});

test("8-21-4 보완: 가입 입력은 최종 번호가 유효할 때만 공개 동의를 보내고 동의 저장 실패를 알린다", () => {
  const signup = readFileSync("src/app/signup/input/page.tsx", "utf8");
  assert.match(signup, /publicContactConsent: wantsPublicContact/);
  assert.match(signup, /normalizePublicPhone\(phone\) !== null/);
  assert.match(signup, /wantsPublicContact && !result\.publicContactSaved/);
  const auth = readFileSync("src/lib/auth.ts", "utf8");
  assert.match(auth, /publicContactSaved: body\.publicContactConsent === true/);
  const login = readFileSync("src/app/login/page.tsx", "utf8");
  assert.match(login, /searchParams\.get\("contact"\) === "off"/);
  assert.match(login, /전화번호 공개 동의는 저장되지 않아 비공개 상태예요/);
});

test("8-22-2: 가입·내정보수정·약관 안내가 실제 동작(명시 동의·즉시 전화·중단 가능)과 일치한다", () => {
  const signup = readFileSync("src/app/signup/page.tsx", "utf8");
  assert.match(signup, /매칭마다 다시 묻지 않아요/);
  assert.match(signup, /동의하지 않아도 가입·채팅 등 다른 기능은 그대로 쓸 수 있고/);
  assert.match(signup, /번호를 입력하지 않으면 공개되지 않아요/);
  assert.match(signup, /회수하는 것은 보장할 수 없어요/);
  assert.match(signup, /useState\(false\)/); // 자동 체크·묵시 동의 금지
  assert.ok(!/checked=\{true\}|defaultChecked/.test(signup));
  const edit = readFileSync("src/app/account/edit/page.tsx", "utf8");
  assert.match(edit, /매칭마다 다시 묻지 않아요/);
  assert.match(edit, /중단해도 채팅은 계속 쓸 수 있고/);
  assert.match(edit, /회수할 수는 없어요/);
  const terms = readFileSync("src/app/terms/page.tsx", "utf8");
  const sec = terms.slice(terms.indexOf("8. 제3자 제공·처리"));
  for (const phrase of ["협업 상대 업체(전화번호 공개)", "동의한 경우에 한해", "전화번호 하나", "실제 외부 협업 매칭 결과", "문의 채팅 상대 업체", "협업 연락(전화 연결)", "언제든 중단", "전화 연결만 제한", "회수하는 것은 보장할 수 없습니다"]) {
    assert.ok(sec.includes(phrase), phrase);
  }
  // 동의 없는 공개·기본 공개로 바뀌지 않았다: 서버 계약과 035 은 그대로
  const sql = readFileSync("supabase/migrations/035_profile_public_contact.sql", "utf8");
  assert.match(sql, /c\.consent = true/);
  assert.match(sql, /consent boolean not null default false/);
  assert.ok(!readFileSync("src/lib/publicContact.ts", "utf8").includes("default true"));
});
