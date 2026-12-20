import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  INQUIRY_MESSAGE_MAX,
  loadIndependent,
  counterpartId,
  firstMessageConfirmed,
  firstUnreadMessage,
  formatCursor,
  isParticipant,
  isThreadId,
  toMessageView,
  keysetFilter,
  loadParticipantThread,
  mapInquiryRpcError,
  parseCursor,
  parseInquiryCreateBody,
  parseLimit,
  parseMessageBody,
  parseSendBody,
  toThreadView,
  type ThreadRow,
  loadCounterparts,
  summaryWithoutPhone,
  READ_IDS_MAX,
  loadUnreadCounts,
  loadUnreadCounterpartNames,
  unreadMatchLinkOf,
  normalizeReadResult,
  normalizeUnreadResult,
  parseReadBody,
  RETENTION_DAYS,
  formatListCursor,
  isExpiredAt,
  isInquiryCleanupEnabled,
  listThreadsPage,
  normalizeCleanupResult,
  normalizeHideResult,
  loadReadStatuses,
  parseReadStatusBody,
  parseHideBody,
  normalizeListResult,
  parseListCursor,
  retentionCutoffIso,
  runInquiryCleanup,
} from "@/lib/propertyInquiry";

const PID_P = `nm_p_${"a".repeat(32)}`;
const PID_C = `nm_c_${"b".repeat(32)}`;
const THREAD = "123e4567-e89b-12d3-a456-426614174000";

const MSG_ID = "223e4567-e89b-12d3-a456-426614174111";
const REQ = "req-12345678";

// u-cust: 고객 소유자(최초 문의자), u-prop: 매물 소유자
const row: ThreadRow = {
  id: THREAD,
  customer_owner_id: "u-cust",
  property_owner_id: "u-prop",
  initiator_kind: "customer",
  initiator_id: "u-cust",
  target_summary: { publicId: PID_P },
  last_message_id: MSG_ID,
  last_message_sender_id: "u-prop",
  last_message_body: "내일 가능해요",
  last_message_at: "2026-02-01T00:00:00.123456+00:00",
  created_at: "2026-02-01T00:00:00Z",
};

describe("메시지 본문", () => {
  it("텍스트만, 공백 정리 후 1~1000자", () => {
    assert.deepEqual(parseMessageBody("  금액 협의가 될까요?  "), { ok: true, body: "금액 협의가 될까요?" });
    assert.equal(parseMessageBody("   ").ok, false);
    assert.equal(parseMessageBody("").ok, false);
    assert.equal(parseMessageBody(123).ok, false);
    assert.equal(parseMessageBody({ a: 1 }).ok, false);
    assert.equal(parseMessageBody("가".repeat(INQUIRY_MESSAGE_MAX)).ok, true);
    assert.equal(parseMessageBody("가".repeat(INQUIRY_MESSAGE_MAX + 1)).ok, false);
  });
});

describe("문의 생성 요청 검증", () => {
  it("내 고객 기준 + 외부 매물 공개 ID", () => {
    const r = parseInquiryCreateBody({
      customerId: "c1",
      targetPublicId: PID_P,
      message: "안녕하세요",
      clientRequestId: REQ,
    });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.input.baseKind, "customer");
      assert.equal(r.input.message, "안녕하세요");
      assert.equal(r.input.clientRequestId, REQ);
      assert.equal(r.input.filter, null);
    }
  });

  it("내 매물 기준 + 외부 고객 공개 ID", () => {
    const r = parseInquiryCreateBody({ propertyId: "p1", targetPublicId: PID_C });
    assert.equal(r.ok, true);
  });

  it("기준 ID가 없거나 둘 다 있으면 거부한다", () => {
    assert.equal(parseInquiryCreateBody({ targetPublicId: PID_P }).ok, false);
    assert.equal(parseInquiryCreateBody({ customerId: "c", propertyId: "p", targetPublicId: PID_P }).ok, false);
    assert.equal(parseInquiryCreateBody(null).ok, false);
  });

  it("기준 종류와 맞지 않거나 형식이 틀린 대상 ID는 거부한다", () => {
    assert.equal(parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_C }).ok, false);
    assert.equal(parseInquiryCreateBody({ propertyId: "p1", targetPublicId: PID_P }).ok, false);
    assert.equal(parseInquiryCreateBody({ customerId: "c1", targetPublicId: "p-original-id" }).ok, false);
  });

  it("상대 계정 ID 같은 값은 받지 않고 무시한다", () => {
    const r = parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_P, ownerId: "attacker" });
    assert.equal(r.ok, true);
    if (r.ok) assert.ok(!("ownerId" in r.input));
  });

  it("최초 메시지에는 요청 식별자가 필요하다", () => {
    assert.equal(parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_P, message: "hi" }).ok, false);
    assert.equal(
      parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_P, message: "hi", clientRequestId: "x" }).ok,
      false
    );
    // 메시지 없이 생성만 하는 요청은 식별자 불필요
    assert.equal(parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_P }).ok, true);
  });

  it("빈 메시지·잘못된 금액 범위는 거부한다", () => {
    assert.equal(parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_P, message: "  " }).ok, false);
    assert.equal(
      parseInquiryCreateBody({ customerId: "c1", targetPublicId: PID_P, filter: { depositMin: "-5" } }).ok,
      false
    );
    const ok = parseInquiryCreateBody({
      customerId: "c1",
      targetPublicId: PID_P,
      filter: { depositMin: 0, depositMax: "13000" },
    });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.deepEqual(ok.input.filter, { deposit: { min: 0, max: 13000 } });
  });
});

describe("대화방 접근", () => {
  const admin = (data: unknown, error: unknown = null) =>
    ({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error }) }) }),
      }),
    }) as never;

  it("고객 소유자·매물 소유자 두 명만 접근한다(방향 무관)", async () => {
    assert.equal(isParticipant(row, "u-cust"), true);
    assert.equal(isParticipant(row, "u-prop"), true);
    assert.equal(isParticipant(row, "u-other"), false);
    const now = new Date("2026-02-10T00:00:00Z"); // 보관 기간 안(마지막 대화 2026-02-01)
    assert.ok(await loadParticipantThread(admin(row), THREAD, "u-cust", now));
    assert.ok(await loadParticipantThread(admin(row), THREAD, "u-prop", now));
    assert.equal(await loadParticipantThread(admin(row), THREAD, "u-other", now), null);
    assert.equal(counterpartId(row, "u-cust"), "u-prop");
    assert.equal(counterpartId(row, "u-prop"), "u-cust");
  });

  it("없는 대화·형식이 틀린 ID는 null, 조회 오류는 예외", async () => {
    assert.equal(await loadParticipantThread(admin(null), THREAD, "u-cust"), null);
    assert.equal(await loadParticipantThread(admin(row), "not-a-uuid", "u-cust"), null);
    assert.equal(isThreadId("not-a-uuid"), false);
    await assert.rejects(() => loadParticipantThread(admin(null, { message: "x" }), THREAD, "u-cust"));
  });

  it("뷰는 최초 방향·공개 요약·마지막 메시지를 담고 원본 ID와 계정 ID는 없다", () => {
    const v = toThreadView(row, "u-cust");
    assert.equal(v.role, "initiator");
    assert.equal(v.initiatorKind, "customer");
    assert.deepEqual(v.lastMessage, {
      id: MSG_ID,
      mine: false,
      body: "내일 가능해요",
      createdAt: "2026-02-01T00:00:00.123456+00:00",
    });
    const other = toThreadView(row, "u-prop");
    assert.equal(other.role, "recipient");
    assert.equal(other.lastMessage?.mine, true);
    assert.equal(toThreadView({ ...row, last_message_id: null }, "u-cust").lastMessage, null);
    const json = JSON.stringify(v);
    for (const forbidden of ["u-cust", "u-prop", "customer_id", "property_id"]) {
      assert.ok(!json.includes(forbidden), `노출됨: ${forbidden}`);
    }
  });
});

describe("메시지 전송 본문", () => {
  it("텍스트와 요청 식별자가 모두 필요하다", () => {
    assert.deepEqual(parseSendBody({ body: " 안녕 ", clientRequestId: REQ }), {
      ok: true,
      body: "안녕",
      clientRequestId: REQ,
    });
    assert.equal(parseSendBody({ body: "안녕" }).ok, false);
    assert.equal(parseSendBody({ body: "안녕", clientRequestId: "short" }).ok, false);
    assert.equal(parseSendBody({ body: "", clientRequestId: REQ }).ok, false);
    assert.equal(parseSendBody(null).ok, false);
  });
});

describe("커서", () => {
  const at = "2026-02-01T12:30:45.123456+00:00";

  it("마이크로초 시각을 그대로 주고받는다", () => {
    const c = formatCursor(at, MSG_ID);
    assert.deepEqual(parseCursor(c), { at, id: MSG_ID });
    assert.deepEqual(parseCursor(formatCursor("2026-02-01T12:30:45Z", MSG_ID)), {
      at: "2026-02-01T12:30:45Z",
      id: MSG_ID,
    });
  });

  it("형식이 틀리거나 주입 시도는 거부한다", () => {
    for (const bad of [
      "",
      "garbage",
      `${at}|not-a-uuid`,
      `${at},id.eq.1|${MSG_ID}`,
      `2026-02-01|${MSG_ID}`,
      `${at}) or (1=1|${MSG_ID}`,
    ]) {
      assert.equal(parseCursor(bad), null, bad);
    }
    assert.equal(parseCursor(null), null);
  });

  it("키셋 조건은 같은 시각도 ID 로 이어 붙인다", () => {
    const c = { at, id: MSG_ID };
    assert.equal(
      keysetFilter("created_at", "id", c, "lt"),
      `created_at.lt.${at},and(created_at.eq.${at},id.lt.${MSG_ID})`
    );
    assert.equal(
      keysetFilter("created_at", "id", c, "gt"),
      `created_at.gt.${at},and(created_at.eq.${at},id.gt.${MSG_ID})`
    );
  });

  it("limit 은 범위를 지킨다", () => {
    assert.equal(parseLimit(null, 30, 50), 30);
    assert.equal(parseLimit("10", 30, 50), 10);
    assert.equal(parseLimit("999", 30, 50), 50);
    assert.equal(parseLimit("0", 30, 50), 30);
    assert.equal(parseLimit("abc", 30, 50), 30);
    assert.equal(parseLimit("1.5", 30, 50), 30);
  });
});

describe("DB 오류 → 응답", () => {
  it("속도 제한은 429 와 재시도 초를 돌려준다", () => {
    const r = mapInquiryRpcError({ code: "PI002", hint: "17" });
    assert.equal(r.status, 429);
    assert.equal(r.retryAfterSeconds, 17);
    assert.ok(r.message.includes("17초"));
    assert.equal(mapInquiryRpcError({ code: "PI002" }).retryAfterSeconds, 30);
    assert.equal(mapInquiryRpcError({ code: "PI002", hint: "0" }).retryAfterSeconds, 30);
  });

  it("문의 불가·입력 오류·대화 없음·알 수 없는 오류를 구별한다", () => {
    assert.equal(mapInquiryRpcError({ code: "PI001" }).status, 409);
    assert.equal(mapInquiryRpcError({ code: "PI003" }).status, 400);
    assert.equal(mapInquiryRpcError({ code: "PI004" }).status, 404);
    assert.equal(mapInquiryRpcError({ code: "XX000", message: "secret internals" }).status, 500);
    const unknown = mapInquiryRpcError({ code: "XX000", message: "secret internals" });
    assert.ok(!unknown.message.includes("secret"));
    assert.equal(mapInquiryRpcError(null).status, 500);
  });
});

describe("030 SQL 정적 점검(적용 전 기준)", () => {
  const sql = readFileSync("supabase/migrations/030_network_property_inquiries.sql", "utf8");
  const code = sql
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("--"))
    .join("\n");

  it("방향 독립 고유 키와 요청 식별자 unique 가 있다", () => {
    assert.match(code, /unique \(customer_owner_id, property_owner_id, customer_id, property_id\)/);
    assert.match(code, /unique \(thread_id, sender_id, client_request_id\)/);
  });

  it("링크 테이블은 일반 역할 권한이 없고 정책도 없다", () => {
    assert.match(code, /revoke all on table public\.property_inquiry_thread_links from anon, authenticated/);
    assert.ok(!/grant[^;]*property_inquiry_thread_links to authenticated/.test(code));
    assert.ok(!/create policy[^;]*property_inquiry_thread_links/.test(code));
  });

  it("두 RPC 는 security definer·고정 search_path·service_role 전용 실행이다", () => {
    assert.equal((code.match(/security definer/g) ?? []).length, 2);
    assert.equal((code.match(/set search_path = pg_catalog, public/g) ?? []).length, 2);
    assert.match(code, /revoke all on function public\.send_property_inquiry_message[^;]*from public, anon, authenticated/);
    assert.match(code, /revoke all on function public\.create_property_inquiry[^;]*from public, anon, authenticated/);
    assert.match(code, /grant execute on function public\.send_property_inquiry_message[^;]*to service_role/);
    assert.match(code, /grant execute on function public\.create_property_inquiry[^;]*to service_role/);
    assert.ok(!/grant execute[^;]*to authenticated/.test(code));
  });

  it("속도 제한(계정 20·방별 발신자 10)과 단조 시각, 행 잠금이 있다", () => {
    assert.match(code, /v_count >= 20/);
    assert.match(code, /v_count >= 10/);
    assert.match(code, /last_message_at \+ interval '1 microsecond'/);
    assert.match(code, /pg_advisory_xact_lock/);
    assert.match(code, /for share/);
    assert.match(code, /for update/);
  });

  it("세 테이블 모두 일반 역할에 어떤 직접 권한도 주지 않는다(계정 ID 보호, RLS 는 유지)", () => {
    for (const t of ["threads", "thread_links", "messages"]) {
      assert.match(code, new RegExp(`revoke all on table public\.property_inquiry_${t} from anon, authenticated`));
    }
    assert.ok(!/grant[^;]*to authenticated/.test(code.replace(/grant execute[^;]*;/g, "")));
    assert.ok(!/grant[^;]*to anon/.test(code));
    for (const t of ["threads", "thread_links", "messages"]) {
      assert.match(code, new RegExp(`alter table public\.property_inquiry_${t} enable row level security`));
    }
    assert.match(code, /create policy "property_inquiry_threads_select_participant"/);
    assert.match(code, /create policy "property_inquiry_messages_select_participant"/);
  });

  it("create RPC 는 판정 시점 상태(payload 포함)와 잠근 현재 행을 비교한다", () => {
    assert.match(code, /p_base_state jsonb,\s*p_target_state jsonb/);
    assert.match(code, /'payload', v_c\.payload/);
    assert.match(code, /'payload', v_p\.payload/);
    for (const col of ["network_shared", "workspace_shared", "workspace_id", "deleted_at"]) {
      assert.match(code, new RegExp(`'${col}'`));
    }
    assert.match(code, /v_cur_c is distinct from p_base_state/);
    assert.match(code, /v_cur_p is distinct from p_target_state/);
    // 비교는 행 잠금(for share) 이후에 일어난다
    assert.ok(code.indexOf("for share") < code.indexOf("v_cur_c := jsonb_build_object"));
  });

  it("최초 메시지 누락 시 롤백한다", () => {
    assert.match(code, /first_message_missing/);
  });

  it("기존 마이그레이션 객체를 건드리지 않는다", () => {
    assert.ok(!/alter table public\.(customers|listed_properties|profiles)/.test(code));
    assert.ok(!/create or replace function public\.(guard_|restore_|complete_)/.test(code));
  });
});

describe("최초 메시지 확인", () => {
  it("요청이 없으면 항상 통과한다", () => {
    assert.equal(firstMessageConfirmed(null, null), true);
    assert.equal(firstMessageConfirmed(null, { id: "x", body: "y" }), true);
  });

  it("요청했는데 돌려받은 메시지가 없거나 다르면 실패다", () => {
    assert.equal(firstMessageConfirmed("안녕하세요", null), false);
    assert.equal(firstMessageConfirmed("안녕하세요", undefined), false);
    assert.equal(firstMessageConfirmed("안녕하세요", { id: "", body: "안녕하세요" }), false);
    assert.equal(firstMessageConfirmed("안녕하세요", { id: "m1", body: "다른 내용" }), false);
    assert.equal(firstMessageConfirmed("안녕하세요", { id: "m1", body: "안녕하세요" }), true);
  });
});

describe("상대 업체 공개 번호(8-3 보완)", () => {
  function counterAdmin(
    contacts: Record<string, unknown>[],
    failContacts = false,
    profilePhones: Record<string, string> = {}
  ) {
    return {
      // public_agency_phones(): 동의 ON + 동의 번호 = 현재 프로필 번호만(DB 한 문장 스냅샷)
      async rpc(_name: string, args: { p_user_ids: string[] }) {
        if (failContacts) return { data: null, error: new Error("x") };
        return {
          data: contacts
            .filter(
              (c) =>
                args.p_user_ids.includes(String(c.user_id)) &&
                c.consent === true &&
                (profilePhones[String(c.user_id)] ?? "0212345678") === c.consented_phone
            )
            .map((c) => ({ user_id: c.user_id, phone: c.consented_phone })),
          error: null,
        };
      },
      from(table: string) {
        const q = {
          ids: [] as string[],
          select() { return q; },
          in(_c: string, ids: string[]) { q.ids = ids; return q; },
          then(resolve: (v: unknown) => unknown) {
            if (table === "profiles") {
              return resolve({
                data: q.ids.map((id) => ({ id, shop_name: `상호-${id}`, phone: profilePhones[id] ?? "0212345678" })),
                error: null,
              });
            }
            if (failContacts) return resolve({ data: null, error: new Error("x") });
            return resolve({ data: contacts.filter((c) => q.ids.includes(String(c.user_id))), error: null });
          },
        };
        return q;
      },
    } as never;
  }
  const row = (user_id: string, over: Record<string, unknown> = {}) => ({
    user_id, consent: true, consented_phone: "0212345678", ...over,
  });

  it("동의 ON 은 최신 번호, OFF·번호 변경 후 미동의는 null", async () => {
    const m = await loadCounterparts(
      counterAdmin([
        row("a"),
        row("b", { consent: false, consented_phone: null }),
        row("c"), // 동의 뒤 프로필 번호가 바뀜
      ], false, { c: "0299999999" }),
      ["a", "b", "c", "d"]
    );
    assert.equal(m.get("a")?.phone, "0212345678");
    assert.equal(m.get("a")?.name, "상호-a");
    assert.equal(m.get("b")?.phone, null);
    assert.equal(m.get("c")?.phone, null);
    assert.equal(m.get("d")?.phone, null);
  });

  it("동의 철회 후 다시 조회하면 번호가 사라진다", async () => {
    const on = await loadCounterparts(counterAdmin([row("a")]), ["a"]);
    const off = await loadCounterparts(counterAdmin([row("a", { consent: false, consented_phone: null })]), ["a"]);
    assert.equal(on.get("a")?.phone, "0212345678");
    assert.equal(off.get("a")?.phone, null);
  });

  it("조회 실패는 번호 없음으로 숨기지 않고 오류로 전달한다", async () => {
    await assert.rejects(loadCounterparts(counterAdmin([], true), ["a"]));
  });

  it("스냅샷에 남은 번호는 읽을 때·저장할 때 모두 제거된다", () => {
    const summary = { title: "t", agency: { name: "n", phone: "0212345678" } };
    assert.equal(JSON.stringify(summaryWithoutPhone(summary)).includes("0212345678"), false);
    const view = toThreadView(
      { id: "t1", initiator_id: "u1", initiator_kind: "customer", target_summary: summary } as never,
      "u1"
    );
    assert.equal(JSON.stringify(view.summary).includes("0212345678"), false);
  });
});

const M1 = "323e4567-e89b-12d3-a456-426614174001";
const M2 = "323e4567-e89b-12d3-a456-426614174002";

describe("읽음 저장 요청 검증(8-9 서버)", () => {
  it("UUID 메시지 ID 1~100개만 받고 중복은 합친다", () => {
    const ok = parseReadBody({ messageIds: [M1, M2, M1.toUpperCase()] });
    assert.deepEqual(ok.ok && ok.messageIds, [M1, M2]);
    for (const bad of [null, {}, { messageIds: [] }, { messageIds: "x" }, { messageIds: [M1, 5] }, { messageIds: ["not-uuid"] }]) {
      assert.equal(parseReadBody(bad).ok, false, JSON.stringify(bad));
    }
    const many = Array.from({ length: READ_IDS_MAX + 1 }, (_, i) => `323e4567-e89b-12d3-a456-4266141${String(i).padStart(5, "0")}`);
    assert.equal(parseReadBody({ messageIds: many }).ok, false);
    assert.equal(parseReadBody({ messageIds: many.slice(0, READ_IDS_MAX) }).ok, true);
  });

  it("본문에 방·계정 ID 를 실어도 무시한다(메시지 ID 만 사용)", () => {
    const r = parseReadBody({ messageIds: [M1], userId: "u-other", threadId: THREAD });
    assert.deepEqual(r, { ok: true, messageIds: [M1] });
  });
});

const tid = (i: number) => `623e4567-e89b-12d3-a456-${String(i).padStart(12, "0")}`;

describe("미읽음 집계 정리(8-9 서버 보완)", () => {
  it("빈 결과와 정상 결과를 받아들인다", () => {
    assert.deepEqual(normalizeUnreadResult({ total: 0, threads: [] }), { total: 0, threads: [] });
    const r = normalizeUnreadResult({
      total: 123,
      threads: [
        { thread_id: THREAD, unread_count: 3 },
        { thread_id: tid(5), unread_count: 120 },
      ],
    });
    assert.equal(r.total, 123);
    assert.deepEqual(r.threads, [
      { threadId: THREAD, unreadCount: 3 },
      { threadId: tid(5), unreadCount: 120 },
    ]);
  });

  it("1000개를 넘는 방도 누락 없이 합계와 방별 건수가 맞는다", () => {
    const threads = Array.from({ length: 1500 }, (_, i) => ({ thread_id: tid(i + 1), unread_count: (i % 3) + 1 }));
    const total = threads.reduce((n, t) => n + t.unread_count, 0);
    const r = normalizeUnreadResult({ total, threads });
    assert.equal(r.threads.length, 1500);
    assert.equal(r.total, total);
    // 일부만 온 응답(합계와 불일치)은 성공으로 보지 않는다 — 행 제한으로 잘린 경우를 잡는다
    assert.throws(() => normalizeUnreadResult({ total, threads: threads.slice(0, 1000) }));
  });

  it("null·공란·중복 방·음수·비정수·안전 정수 범위 밖·문자열 건수는 오류다", () => {
    const ok = { thread_id: THREAD, unread_count: 1 };
    const bad: unknown[] = [
      null,
      undefined,
      [],
      "x",
      {},
      { total: 1 },
      { total: null, threads: [] },
      { total: -1, threads: [] },
      { total: 1.5, threads: [] },
      { total: "1", threads: [ok] },
      { total: Number.MAX_SAFE_INTEGER + 1, threads: [] },
      { total: 1, threads: [{ thread_id: null, unread_count: 1 }] },
      { total: 1, threads: [{ thread_id: "", unread_count: 1 }] },
      { total: 1, threads: [{ thread_id: "x", unread_count: 1 }] },
      { total: 1, threads: [null] },
      { total: 1, threads: [{ thread_id: THREAD, unread_count: null }] },
      { total: 1, threads: [{ thread_id: THREAD, unread_count: "1" }] },
      { total: 0, threads: [{ thread_id: THREAD, unread_count: 0 }] },
      { total: -1, threads: [{ thread_id: THREAD, unread_count: -1 }] },
      { total: 1, threads: [{ thread_id: THREAD, unread_count: 1.2 }] },
      { total: 2, threads: [ok, { thread_id: THREAD.toUpperCase(), unread_count: 1 }] }, // 중복 방
      { total: 5, threads: [ok] }, // 합계 불일치
      { total: Number.MAX_SAFE_INTEGER, threads: [{ thread_id: THREAD, unread_count: Number.MAX_SAFE_INTEGER }, { thread_id: tid(2), unread_count: 1 }] },
    ];
    for (const b of bad) assert.throws(() => normalizeUnreadResult(b), JSON.stringify(b));
  });

  it("읽음 응답도 같은 기준으로 검증한다", () => {
    assert.deepEqual(normalizeReadResult({ marked: 2, unread_count: 1 }, 3), { marked: 2, unreadCount: 1 });
    assert.deepEqual(normalizeReadResult({ marked: 0, unread_count: 0 }, 1), { marked: 0, unreadCount: 0 });
    for (const b of [null, [], {}, { marked: -1, unread_count: 0 }, { marked: 1.5, unread_count: 0 }, { marked: "1", unread_count: 0 }, { marked: 1, unread_count: null }, { marked: 4, unread_count: 0 }, { marked: 1, unread_count: Number.MAX_SAFE_INTEGER + 1 }]) {
      assert.throws(() => normalizeReadResult(b, 3), JSON.stringify(b));
    }
  });

  it("RPC 를 한 번만 호출하고(전체·한정), 빈 목록은 호출하지 않으며, 실패·이상 응답·요청 밖 방은 오류다", async () => {
    const calls: { fn: string; args: unknown }[] = [];
    let mode: "ok" | "fail" | "strange" | "other" = "ok";
    const admin = {
      rpc: async (fn: string, args: unknown) => {
        calls.push({ fn, args });
        if (mode === "fail") return { data: null, error: { message: "x" } };
        if (mode === "strange") return { data: [{ thread_id: THREAD, unread_count: 2 }], error: null }; // 옛 행 형식
        if (mode === "other") return { data: { total: 1, threads: [{ thread_id: tid(9), unread_count: 1 }] }, error: null };
        return { data: { total: 2, threads: [{ thread_id: THREAD, unread_count: 2 }] }, error: null };
      },
    };
    const all = await loadUnreadCounts(admin as never, "u-me");
    assert.deepEqual(all, { total: 2, threads: [{ threadId: THREAD, unreadCount: 2 }] });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { fn: "property_inquiry_unread_counts", args: { p_user: "u-me", p_thread_ids: null } });
    await loadUnreadCounts(admin as never, "u-me", [THREAD]);
    assert.deepEqual((calls[1].args as { p_thread_ids: string[] }).p_thread_ids, [THREAD]);
    assert.deepEqual(await loadUnreadCounts(admin as never, "u-me", []), { total: 0, threads: [] });
    assert.equal(calls.length, 2);
    mode = "other";
    await assert.rejects(() => loadUnreadCounts(admin as never, "u-me", [THREAD]));
    mode = "strange";
    await assert.rejects(() => loadUnreadCounts(admin as never, "u-me"));
    mode = "fail";
    await assert.rejects(() => loadUnreadCounts(admin as never, "u-me"));
  });
});

describe("048 미읽음 마지막 위치 — API 호환(ALERT-MULTI 2단계)", () => {
  const AT = "2026-12-17T01:02:03.123456Z";
  const MSG = "33333333-3333-4333-8333-333333333333";

  it("구 서버 응답(위치 필드 없음)은 그대로 받고 위치만 생략한다", () => {
    assert.deepEqual(normalizeUnreadResult({ total: 2, threads: [{ thread_id: THREAD, unread_count: 2 }] }), {
      total: 2,
      threads: [{ threadId: THREAD, unreadCount: 2 }],
    });
  });

  it("위치가 있으면 시각은 마이크로초 문자열 그대로, 메시지 ID 는 소문자로 돌려준다", () => {
    const r = normalizeUnreadResult({
      total: 1,
      threads: [{ thread_id: THREAD, unread_count: 1, last_unread_at: AT, last_unread_message_id: MSG.toUpperCase() }],
    });
    assert.deepEqual(r.threads[0].lastUnread, { at: AT, messageId: MSG });
  });

  it("형식이 다른 위치(밀리초 시각·Date·UUID 아님)는 집계는 유지하고 위치만 버린다 — 누락·실패한 위치로 배너를 선점하지 않는다", () => {
    for (const [at, id] of [
      ["2026-12-17T01:02:03.123Z", MSG],
      ["2026-12-17T01:02:03Z", MSG],
      [new Date().toISOString(), MSG],
      [AT, "not-uuid"],
      [AT, null],
      [null, MSG],
      [1766000000000, MSG],
    ] as const) {
      const r = normalizeUnreadResult({ total: 3, threads: [{ thread_id: THREAD, unread_count: 3, last_unread_at: at, last_unread_message_id: id }] });
      assert.equal(r.total, 3);
      assert.equal(r.threads[0].unreadCount, 3);
      assert.equal(r.threads[0].lastUnread, undefined);
    }
  });

  it("개수가 같아도 위치가 다른 두 응답은 서로 다른 위치로 구분된다(읽음 1건 + 새 수신 1건)", () => {
    const before = normalizeUnreadResult({ total: 1, threads: [{ thread_id: THREAD, unread_count: 1, last_unread_at: AT, last_unread_message_id: MSG }] });
    const after = normalizeUnreadResult({
      total: 1,
      threads: [{ thread_id: THREAD, unread_count: 1, last_unread_at: "2026-12-17T01:02:03.123457Z", last_unread_message_id: "44444444-4444-4444-8444-444444444444" }],
    });
    assert.equal(before.threads[0].unreadCount, after.threads[0].unreadCount);
    assert.notDeepEqual(before.threads[0].lastUnread, after.threads[0].lastUnread);
  });

  it("048 은 기존 집계 계약(참여자·읽음·숨김·수명, service_role 전용)을 유지하고 위치를 선택 필드로만 추가한다", () => {
    const sql = readFileSync("supabase/migrations/048_inquiry_unread_banner_cursor.sql", "utf8");
    const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    assert.match(code, /'last_unread_at'/);
    assert.match(code, /'last_unread_message_id'/);
    assert.match(code, /'total'/);
    assert.match(code, /grant execute on function public\.property_inquiry_unread_counts\(uuid, uuid\[\]\) to service_role/);
    assert.ok(!/grant[^;]*to (anon|authenticated)/.test(code.replace(/grant execute[^;]*service_role;/g, "")));
  });
});

describe("049 배너 선점 — 저장 분리·권한 정적 검증(ALERT-MULTI 2단계)", () => {
  const sql = readFileSync("supabase/migrations/049_in_app_banner_claims.sql", "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

  it("공유 세대 0(038·040 이전 공유 행)도 저장·선점할 수 있고 음수만 거절한다", () => {
    assert.match(code, /generation bigint not null check \(generation >= 0\)/);
    assert.match(code, /p_generation is null or p_generation < 0/);
    assert.ok(!/generation >= 1|p_generation < 1/.test(code));
  });

  it("공유는 (사용자, 종류, 소유자, 항목)당 한 행, 채팅은 (사용자, 방)당 한 행이고 더 최신일 때만 갱신한다", () => {
    assert.match(code, /primary key \(user_id, kind, owner_id, item_id\)/);
    assert.match(code, /primary key \(user_id, thread_id\)/);
    assert.match(code, /where c\.generation < excluded\.generation/);
    assert.match(code, /where \(excluded\.last_at, excluded\.last_message_id\) > \(c\.last_at, c\.last_message_id\)/);
  });

  it("일반 ui_prefs 저장·읽음 테이블과 분리되어 구 설정 저장이 새 기록을 덮어쓸 수 없고, 일반 역할 접근이 없다", () => {
    assert.ok(!/ui_prefs|property_inquiry_message_reads\s*\(/.test(code));
    const prefs = readFileSync("src/lib/userUiPrefs.ts", "utf8");
    assert.ok(!/in_app_(share|chat)_banner_claims|banner-claim|claim_(share|chat)_banner/.test(prefs), "ui_prefs 저장 경로는 선점 기록을 읽거나 쓰지 않는다");
    assert.match(code, /revoke all on table public\.in_app_share_banner_claims from anon, authenticated/);
    assert.match(code, /revoke all on table public\.in_app_chat_banner_claims from anon, authenticated/);
    assert.match(code, /alter table public\.in_app_share_banner_claims enable row level security/);
    assert.ok(!/grant[^;]*to (anon|authenticated)/.test(code));
  });

  it("라우트는 withApiErrorLog·요청 크기 제한·서버 인증을 쓰고 본문·이름·전화를 받거나 돌려주지 않는다", () => {
    const route = readFileSync("src/app/api/alerts/banner-claim/route.ts", "utf8");
    assert.match(route, /withApiErrorLog\(/);
    assert.match(route, /readBodyLimited\(/);
    assert.match(route, /getAuthUserFromToken\(getBearerToken\(request\)\)/);
    assert.match(route, /p_user: auth\.user\.id/);
    assert.ok(!/phone|\.body\b|name:/i.test(route.replace(/request\.body/g, "")));
  });
});

describe("032 읽음 상태 SQL·라우트 정적 검증", () => {
  const sql = readFileSync("supabase/migrations/032_property_inquiry_read_state.sql", "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const read = readFileSync("src/app/api/property-inquiries/[threadId]/read/route.ts", "utf8");
  const unread = readFileSync("src/app/api/property-inquiries/unread/route.ts", "utf8");
  const list = readFileSync("src/app/api/property-inquiries/route.ts", "utf8");

  it("(계정, 메시지) 단위 멱등 저장이고 방 소속·참여자·본인 발신을 DB 에서 확인한다", () => {
    assert.match(code, /primary key \(user_id, message_id\)/);
    assert.match(code, /on conflict \(user_id, message_id\) do nothing/);
    assert.match(code, /errcode = 'PI004'/);
    assert.match(code, /message_not_in_thread/);
    assert.match(code, /m\.sender_id <> p_actor/);
    assert.match(code, /cardinality\(p_message_ids\) not between 1 and 100/);
    // 읽음 요청 외의 메시지(과거 페이지·새 메시지)를 읽음으로 만드는 일괄 처리가 없다
    assert.ok(!/insert into public\.property_inquiry_message_reads[\s\S]{0,200}select[\s\S]{0,200}where m\.thread_id = p_thread_id\s*(and m\.sender_id|on conflict)/.test(code));
  });

  it("미읽음은 받은 메시지 중 내 읽음 기록이 없는 것이고 참여한 방으로 한정된다", () => {
    assert.match(code, /m\.sender_id <> p_user/);
    assert.match(code, /not exists \(\s*select 1 from public\.property_inquiry_message_reads r/);
    assert.match(code, /p_user in \(t\.customer_owner_id, t\.property_owner_id\)/);
    assert.match(code, /group by m\.thread_id/);
    // 행 집합이 아니라 단일 jsonb(total + threads)를 반환해 PostgREST max_rows 에 잘리지 않는다
    assert.match(code, /returns jsonb\s+language sql\s+stable/);
    assert.match(code, /'total', coalesce\(sum\(unread_count\), 0\)::bigint/);
    assert.match(code, /jsonb_agg\(/);
    assert.ok(!/returns table/i.test(code));
    assert.ok(!/limit\s+\d+/i.test(code), "집계에 페이지 제한이 없다");
  });

  it("새 테이블·함수는 일반 역할에 권한을 주지 않고 함수는 security definer + 고정 search_path", () => {
    assert.match(code, /revoke all on table public\.property_inquiry_message_reads from anon, authenticated/);
    assert.match(code, /alter table public\.property_inquiry_message_reads enable row level security/);
    assert.ok(!/grant[^;]*to authenticated/.test(code.replace(/grant execute[^;]*;/g, "")));
    assert.ok(!/grant[^;]*to (anon|authenticated)/.test(code));
    assert.equal((code.match(/security definer/g) ?? []).length, 2);
    assert.equal((code.match(/set search_path = pg_catalog, public/g) ?? []).length, 2);
    assert.match(code, /grant execute on function public\.mark_property_inquiry_read\(uuid, uuid, uuid\[\]\) to service_role/);
    assert.match(code, /grant execute on function public\.property_inquiry_unread_counts\(uuid, uuid\[\]\) to service_role/);
  });

  it("030·031 객체를 바꾸지 않는다", () => {
    assert.ok(!/alter table public\.property_inquiry_(threads|messages|thread_links)/.test(code));
    assert.ok(!/create or replace function public\.(send_property_inquiry_message|create_property_inquiry)/.test(code));
    assert.ok(!/agency_public_contacts|drop (table|function|index|column)/i.test(code));
  });

  it("라우트는 withApiErrorLog·서버 인증을 쓰고 응답에 계정 ID·본문을 담지 않는다", () => {
    for (const src of [read, unread]) {
      assert.match(src, /withApiErrorLog\(/);
      assert.match(src, /await alertAuth\(request, "chat"\)/);
      assert.match(src, /if \(auth instanceof Response\) return auth/);
      const gate = readFileSync("src/lib/serverAlertPreview.ts", "utf8");
      assert.match(gate, /getAuthUserFromToken\(getBearerToken\(request\)\)/);
      assert.match(gate, /scope && !scope\.has\(auth\.user\.id\)/);
      assert.match(src, /status: 401/);
      // 8-23-3: 미읽음 응답에는 선택적 상대 업체명(counterpartShopName)만 허용 — 계정 ID·본문 필드는 여전히 금지
      assert.ok(!/sender_id|owner_id|\.body\b|counterpartId|counterpart_id|counterpartName\b/.test(src));
    }
    assert.match(unread, /counterpartShopName/);
    assert.match(read, /loadParticipantThread/);
    assert.match(read, /p_actor: auth\.user\.id/);
    assert.match(unread, /loadUnreadCounts\(auth\.admin, auth\.user\.id\)/);
    assert.match(read, /normalizeReadResult\(data, parsed\.messageIds\.length\)/);
    assert.match(list, /unreadCount: unread\.get\(r\.id\.toLowerCase\(\)\)\?\.unreadCount \?\? 0/);
  });
});

// ---------------------------------------------------------------------------
// 8-10 서버 — 거래 종료·30일 보관
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const T1 = "723e4567-e89b-12d3-a456-426614174001";
const T2 = "723e4567-e89b-12d3-a456-426614174002";

describe("051 채팅 알림 조회", () => {
  const keys = Array.from({ length: 251 }, (_, i) =>
    `chat:${T1}@2026-12-19T02:03:04.123456Z|12345678-abcd-4321-abcd-${String(i).padStart(12, "0")}`);
  const mock = (second: string[], version = "same") => ({
    async rpc(name: string, args: { p_user: string; p_offset: number }) {
      assert.equal(name, "inquiry_notification_page");
      assert.equal(args.p_user, "viewer");
      assert.ok([0, 250].includes(args.p_offset));
      return { data: { total: 251, version: args.p_offset ? version : "same",
        keys: args.p_offset ? second : keys.slice(0, 250) } };
    },
  }) as never;

  it("250건 경계에서 정밀 시각·메시지 집합·첫 위치와 마지막 위치를 보존한다", async () => {
    const admin = mock(keys.slice(250));
    const data = await loadUnreadCounts(admin, "viewer", [T1], true);
    assert.equal(data.total, 251);
    assert.equal(data.threads[0].unreadCount, 251);
    assert.deepEqual(data.threads[0].notificationKeys, keys);
    assert.equal(data.threads[0].lastUnread?.messageId, keys[250].split("|")[1]);
    assert.deepEqual(await firstUnreadMessage(admin, T1, "viewer", "", undefined, true),
      { at: "2026-12-19T02:03:04.123456Z", id: keys[0].split("|")[1] });
  });
  it("부분 응답, 같은 건수의 교체, 중복 또는 요청 외 방은 거절한다", async () => {
    for (const admin of [mock([]), mock(keys.slice(250), "changed"), mock([keys[0]]), mock([keys[250].replace(T1, T2)])]) {
      await assert.rejects(loadUnreadCounts(admin, "viewer", [T1], true));
    }
  });
  it("수동 확인은 영수증을 쓰지 않고 실제 열람 전용 함수에서만 기존 RPC 호출", () => {
    const sql = readFileSync("supabase/migrations/051_inquiry_notification_ack.sql", "utf8");
    assert.equal(sql.match(/\$\$/g)?.length, 10);
    const [manual, read] = sql.split("create function public.mark_inquiry_read_and_ack");
    assert.doesNotMatch(manual, /mark_property_inquiry_read|insert into public.property_inquiry_message_reads|claim_chat_banner/);
    assert.match(read, /public.mark_property_inquiry_read\(p_actor, p_thread_id, p_message_ids\)/);
    assert.match(read, /where viewed and message_id = any\(p_message_ids\)/);
    assert.match(manual, /where not viewed and ack_seq is null/);
    assert.match(manual, /m.sender_id <> p_user/);
    assert.match(manual, /h.boundary_at, h.boundary_message_id/);
    const rollback = readFileSync("supabase/rollback/051_inquiry_notification_ack.sql", "utf8");
    for (const [, name] of sql.matchAll(/create function public\.(\w+)/g)) {
      assert.ok(sql.includes("revoke all on function public." + name));
      assert.ok(sql.includes("grant execute on function public." + name));
      assert.ok(rollback.includes("drop function if exists public." + name));
    }
  });
});

describe("보관 기준(30일)", () => {
  const now = new Date("2026-06-30T00:00:00.000Z");
  it("정확히 30일 전은 유지, 1ms 라도 더 오래되면 만료", () => {
    assert.equal(RETENTION_DAYS, 30);
    const edge = new Date(now.getTime() - 30 * DAY).toISOString();
    assert.equal(isExpiredAt(edge, now), false);
    assert.equal(isExpiredAt(new Date(now.getTime() - 30 * DAY - 1).toISOString(), now), true);
    assert.equal(isExpiredAt(new Date(now.getTime() - 29 * DAY).toISOString(), now), false);
    assert.equal(retentionCutoffIso(now), edge);
  });

  it("이상한 시각은 보여주지 않는다(만료로 취급)", () => {
    for (const bad of [null, undefined, "", "not-a-date", 5]) assert.equal(isExpiredAt(bad, now), true);
  });

  it("만료된 방은 참여자여도 열 수 없다(조회·전송·읽음 공통 진입)", async () => {
    const admin = (data: unknown) =>
      ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error: null }) }) }) }) }) as never;
    const old = { ...row, last_message_at: new Date(now.getTime() - 31 * DAY).toISOString() };
    const fresh = { ...row, last_message_at: new Date(now.getTime() - 29 * DAY).toISOString() };
    assert.equal(await loadParticipantThread(admin(old), THREAD, "u-cust", now), null);
    assert.ok(await loadParticipantThread(admin(fresh), THREAD, "u-cust", now));
  });
});

describe("거래 종료 오류·뷰", () => {
  it("PI005 는 409 로 매핑되고 종료 안내 문구를 쓴다", () => {
    const m = mapInquiryRpcError({ code: "PI005" });
    assert.equal(m.status, 409);
    assert.match(m.message, /종료/);
  });

  it("뷰는 closed 를 담고 기본은 진행 중이다", () => {
    assert.equal(toThreadView(row, "u-cust").closed, false);
    assert.equal(toThreadView(row, "u-cust", true).closed, true);
  });
});

describe("목록 정렬·커서(진행 중 먼저)", () => {
  it("커서는 구역(a/c)과 시각·ID 를 담고, 예전 형식은 진행 중 구역으로 읽는다", () => {
    const at = "2026-02-01T00:00:00.123456+00:00";
    assert.deepEqual(parseListCursor(formatListCursor(false, at, T1)), { closed: false, at, id: T1 });
    assert.deepEqual(parseListCursor(formatListCursor(true, at, T1)), { closed: true, at, id: T1 });
    assert.deepEqual(parseListCursor(`${at}|${T1}`), { closed: false, at, id: T1 });
    for (const bad of ["", "x", "c|bad", "z|" + at + "|" + T1, null, 5]) assert.equal(parseListCursor(bad), null, String(bad));
  });

  const listRow = (id: string, closed: boolean, at = "2026-02-01T00:00:00+00:00") => ({
    id,
    customer_owner_id: "u-cust",
    property_owner_id: "u-prop",
    initiator_kind: "customer",
    initiator_id: "u-cust",
    target_summary: {},
    last_message_id: null,
    last_message_sender_id: null,
    last_message_body: null,
    last_message_at: at,
    created_at: at,
    closed,
  });

  it("목록 결과를 검증하고 이상하면 예외다", () => {
    const ok = normalizeListResult({ threads: [listRow(T1, false), listRow(T2, true)], has_more: true });
    assert.equal(ok.hasMore, true);
    assert.deepEqual(ok.threads.map((t) => t.closed), [false, true]);
    assert.deepEqual(normalizeListResult({ threads: [], has_more: false }), { threads: [], hasMore: false });
    for (const bad of [
      null,
      {},
      { threads: [], has_more: "no" },
      { threads: [listRow(T1, false), listRow(T1, false)], has_more: false },
      { threads: [{ ...listRow(T1, false), closed: "x" }], has_more: false },
      { threads: [{ ...listRow(T1, false), id: "not-uuid" }], has_more: false },
      { threads: [null], has_more: false },
    ]) {
      assert.throws(() => normalizeListResult(bad), JSON.stringify(bad));
    }
  });

  it("RPC 에 계정·한도·커서를 넘기고 실패는 예외다", async () => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    let fail = false;
    const admin = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return fail ? { data: null, error: { message: "x" } } : { data: { threads: [], has_more: false }, error: null };
      },
    } as never;
    await listThreadsPage(admin, "u-me", 30, null);
    assert.deepEqual(calls[0].args, { p_user: "u-me", p_limit: 30, p_after_closed: null, p_after_at: null, p_after_id: null });
    await listThreadsPage(admin, "u-me", 2, { closed: true, at: "2026-02-01T00:00:00+00:00", id: T1 });
    assert.equal(calls[1].args.p_after_closed, true);
    fail = true;
    await assert.rejects(() => listThreadsPage(admin, "u-me", 30, null));
  });
});

describe("정기 정리", () => {
  const rpcFrom = (results: unknown[]) => {
    const calls: unknown[] = [];
    return {
      calls,
      admin: {
        rpc: async (fn: string, args: unknown) => {
          calls.push({ fn, args });
          const r = results.shift();
          return r instanceof Error ? { data: null, error: { message: r.message } } : { data: r, error: null };
        },
      } as never,
    };
  };
  const res = (t: number, m: number, batch = 1000, skipped = false) => ({
    skipped,
    threads_deleted: t,
    messages_deleted: m,
    batch,
  });

  it("건수만 검증해 돌려주고 이상한 결과는 예외다", () => {
    assert.deepEqual(normalizeCleanupResult(res(3, 5)), { skipped: false, threadsDeleted: 3, messagesDeleted: 5, batch: 1000 });
    for (const bad of [null, {}, { ...res(1, 1), skipped: "x" }, res(-1, 0), res(1.5, 0), { ...res(0, 0), batch: 0 }, { ...res(0, 0), threads_deleted: "1" }]) {
      assert.throws(() => normalizeCleanupResult(bad), JSON.stringify(bad));
    }
  });

  it("배치가 가득 찬 동안 반복하고 가득 차지 않으면 끝난다(재실행 안전)", async () => {
    const { admin, calls } = rpcFrom([res(1000, 200), res(40, 1000), res(0, 7)]);
    const r = await runInquiryCleanup(admin, { batch: 1000 });
    assert.deepEqual([r.threadsDeleted, r.messagesDeleted, r.rounds, r.more], [1040, 1207, 3, false]);
    assert.equal(calls.length, 3);
    const again = rpcFrom([res(0, 0)]);
    const r2 = await runInquiryCleanup(again.admin);
    assert.deepEqual([r2.threadsDeleted, r2.messagesDeleted, r2.rounds], [0, 0, 1]);
  });

  it("라운드 상한에 걸리면 more=true 로 다음 실행에 넘기고, 건너뜀·실패를 구분한다", async () => {
    const full = rpcFrom([res(1000, 0), res(1000, 0)]);
    const r = await runInquiryCleanup(full.admin, { maxRounds: 2 });
    assert.deepEqual([r.rounds, r.more], [2, true]);
    const skipped = rpcFrom([res(0, 0, 1000, true)]);
    const s = await runInquiryCleanup(skipped.admin);
    assert.deepEqual([s.skipped, s.more, s.rounds], [true, false, 1]);
    await assert.rejects(() => runInquiryCleanup(rpcFrom([new Error("db down")]).admin));
  });
});

describe("033 SQL·라우트·워크플로 정적 검증", () => {
  const sql = readFileSync("supabase/migrations/033_property_inquiry_lifecycle.sql", "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const cron = readFileSync("src/app/api/cron/inquiry-cleanup/route.ts", "utf8");
  const flow = readFileSync(".github/workflows/cron-inquiry-cleanup.yml", "utf8");
  const list = readFileSync("src/app/api/property-inquiries/route.ts", "utf8");
  const messages = readFileSync("src/app/api/property-inquiries/[threadId]/messages/route.ts", "utf8");

  it("종료 판정은 원본 고객·매물의 삭제·계약완료·없음이고 공유 해제·날짜는 보지 않는다", () => {
    const fn = code.slice(code.indexOf("function public.property_inquiry_is_closed"), code.indexOf("property_inquiry_thread_closed"));
    assert.match(fn, /deleted_at is null/);
    assert.match(fn, /contractCompleted/);
    assert.ok(!/network_shared|move_in|rental|date/i.test(fn));
  });

  it("전송은 원본 행을 공유 잠금한 뒤 종료를 판정해 PI005 로 거부하고 만료 방은 PI004", () => {
    const send = code.slice(code.indexOf("function public.send_property_inquiry_message"), code.indexOf("function public.create_property_inquiry"));
    assert.match(send, /for share/);
    assert.match(send, /errcode = 'PI005'/);
    assert.match(send, /last_message_at < public\.property_inquiry_retention_cutoff\(\)/);
    assert.ok(send.indexOf("for share") < send.indexOf("PI005"));
    // 중복 재전송 확인은 종료 판정보다 앞이다(이미 성공한 전송은 그대로 돌려준다)
    assert.ok(send.indexOf("v_existing") < send.indexOf("PI005"));
    assert.ok(!/network_shared/.test(send), "공유 해제만으로 막지 않는다");
  });

  it("만료 기준은 경계 포함 30일 미만 유지(<) 이고 조회·집계·읽음에 모두 적용된다", () => {
    assert.match(code, /now\(\) - interval '30 days'/);
    assert.match(code, /m\.created_at >= public\.property_inquiry_retention_cutoff\(\)/);
    assert.match(code, /created_at >= v_cutoff/);
    assert.match(code, /v_thread\.last_message_at < v_cutoff/);
    assert.match(code, /t\.last_message_at >= public\.property_inquiry_retention_cutoff\(\)/);
  });

  it("목록은 진행 중이 먼저이고 단일 jsonb 로 반환한다", () => {
    assert.match(code, /order by m\.closed, m\.last_message_at desc, m\.id desc/);
    assert.match(code, /m\.closed > p_after_closed/);
    assert.match(code, /function public\.list_property_inquiries[\s\S]*?returns jsonb/);
  });

  it("정리는 제한 배치·동시 실행 방지·skip locked 이고 건수만 반환한다", () => {
    assert.match(code, /least\(greatest\(coalesce\(p_batch, 1000\), 1\), 5000\)/);
    assert.match(code, /pg_try_advisory_xact_lock/);
    assert.equal((code.match(/for update skip locked/g) ?? []).length, 2);
    assert.match(code, /'threads_deleted'/);
    assert.ok(!/last_message_body'?\s*,\s*v_/.test(code.slice(code.indexOf("cleanup_property_inquiries"))));
  });

  it("만료된 기존 방은 새 문의에서 삭제 후 새로 만든다(되살리지 않음)", () => {
    const create = code.slice(code.indexOf("function public.create_property_inquiry"), code.indexOf("function public.cleanup_property_inquiries"));
    assert.match(create, /delete from public\.property_inquiry_threads where id = v_thread_id/);
  });

  it("새 함수는 일반 역할에 권한을 주지 않고 테이블 권한·030~032 파일은 바꾸지 않는다", () => {
    assert.ok(!/grant[^;]*to (anon|authenticated)/.test(code));
    assert.ok(!/alter table|create table|drop /i.test(code));
    for (const f of ["list_property_inquiries", "cleanup_property_inquiries", "property_inquiry_is_closed", "property_inquiry_thread_closed"]) {
      assert.match(code, new RegExp(`grant execute on function public\\.${f}\\(`));
    }
    for (const n of ["030_network_property_inquiries", "031_agency_public_contacts", "032_property_inquiry_read_state"]) {
      assert.ok(!sql.includes(`alter table public.${n}`));
    }
  });

  it("cron 은 기존 CRON_SECRET 인증을 쓰고 푸시 설정과 무관하며 건수만 기록한다", () => {
    assert.match(cron, /Bearer \$\{secret\}/);
    assert.match(cron, /withApiErrorLog\(/);
    assert.ok(!/isWebPushConfigured|VAPID/.test(cron));
    assert.ok(!/body|sender|owner/.test(cron.replace(/\/\*[\s\S]*?\*\//g, "")));
    assert.match(flow, /schedule:/);
    assert.match(flow, /secrets\.APP_URL/);
    assert.match(flow, /secrets\.CRON_SECRET/);
    assert.match(flow, /\/api\/cron\/inquiry-cleanup/);
  });

  it("목록·메시지 라우트는 종료 여부를 담고 만료 메시지를 거른다", () => {
    assert.match(list, /toThreadView\(r, me, r\.closed\)/);
    assert.match(messages, /loadThreadClosed\(auth\.admin, thread\.id\)/);
    assert.match(messages, /const cutoff = retentionCutoffIso\(\)/);
    assert.equal((messages.match(/\.gte\("created_at", cutoff\)/g) ?? []).length, 2);
  });
});

describe("8-10 서버 보완 — 동시성·운영 안전", () => {
  const sql = readFileSync("supabase/migrations/033_property_inquiry_lifecycle.sql", "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const cron = readFileSync("src/app/api/cron/inquiry-cleanup/route.ts", "utf8");
  const flow = readFileSync(".github/workflows/cron-inquiry-cleanup.yml", "utf8");
  const createFn = code.slice(code.indexOf("function public.create_property_inquiry"), code.indexOf("function public.cleanup_property_inquiries"));
  const markFn = code.slice(code.indexOf("function public.mark_property_inquiry_read"), code.indexOf("function public.property_inquiry_unread_counts"));

  it("새 문의: 기존 방 행을 잠근 뒤 없으면 새 방, 만료면 교체, 아니면 재사용한다(사라진 방 ID 반환 없음)", () => {
    const lock = createFn.indexOf("for update");
    assert.ok(lock > 0);
    // 링크 조회 → 방 행 잠금 → (없음|만료|재사용) → 새 방 생성 순서
    assert.ok(createFn.indexOf("from public.property_inquiry_thread_links") < lock);
    assert.ok(lock < createFn.indexOf("insert into public.property_inquiry_threads"));
    assert.match(createFn, /if not found then\s+v_thread_id := null;/);
    assert.match(createFn, /elsif v_last < public\.property_inquiry_retention_cutoff\(\) then\s+delete from public\.property_inquiry_threads where id = v_thread_id;\s+v_thread_id := null;/);
    // 링크 조회만으로 만료를 따로 확인하던 비잠금 exists 판정은 없다
    assert.ok(!/exists \(\s*select 1 from public\.property_inquiry_threads\s+where id = v_thread_id/.test(createFn));
  });

  it("읽음 저장: 방 행·메시지 행을 공유 잠금해 정리와 충돌하지 않고, 사라진/외부 ID 는 건너뛴다", () => {
    assert.match(markFn, /where id = p_thread_id\s+for share;/);
    assert.match(markFn, /for share\s+\) locked/);
    assert.ok(markFn.indexOf("p_thread_id\n  for share") < markFn.indexOf("insert into public.property_inquiry_message_reads"));
    assert.ok(!/message_not_in_thread/.test(markFn), "ID 하나 때문에 요청 전체가 실패하지 않는다");
    assert.match(markFn, /'skipped', cardinality\(v_ids\) - v_found/);
    assert.match(markFn, /m\.created_at >= v_cutoff/);
  });

  it("읽음 결과의 skipped 는 요청 수 범위 안이어야 한다", () => {
    assert.deepEqual(normalizeReadResult({ marked: 1, unread_count: 2, skipped: 2 }, 3), { marked: 1, unreadCount: 2 });
    assert.deepEqual(normalizeReadResult({ marked: 1, unread_count: 2 }, 3), { marked: 1, unreadCount: 2 });
    for (const bad of [{ skipped: -1 }, { skipped: 4 }, { skipped: 1.5 }, { skipped: "1" }, { skipped: 3 }]) {
      assert.throws(() => normalizeReadResult({ marked: 1, unread_count: 0, ...bad }, 3), JSON.stringify(bad));
    }
  });

  it("정리는 진행 중인 읽음·전송과 같은 행을 skip locked 로 건너뛴다", () => {
    const cleanup = code.slice(code.indexOf("function public.cleanup_property_inquiries"));
    assert.equal((cleanup.match(/for update skip locked/g) ?? []).length, 2);
    assert.match(code, /send_property_inquiry_message[\s\S]*?for update;/); // 전송은 방 행 for update
  });

  it("자동 정리는 기본 OFF — INQUIRY_CLEANUP_ENABLED=true 가 명시될 때만 켜진다", () => {
    for (const v of [undefined, null, "", "false", "1", "yes", "TRUE", "enabled", " false "]) {
      assert.equal(isInquiryCleanupEnabled(v), false, String(v));
    }
    assert.equal(isInquiryCleanupEnabled("true"), true);
    assert.equal(isInquiryCleanupEnabled(" true "), true);
  });

  it("cron 은 인증 뒤 스위치를 확인하고 꺼져 있으면 DB 에 접근하지 않는다", () => {
    const auth = cron.indexOf("authorizeCron(request)");
    const flag = cron.indexOf("isInquiryCleanupEnabled(process.env.INQUIRY_CLEANUP_ENABLED)");
    const admin = cron.indexOf("createAdminClient()");
    assert.ok(auth > 0 && auth < flag && flag < admin, "인증 → 스위치 → DB");
    assert.match(cron, /disabled: true/);
    assert.match(flow, /INQUIRY_CLEANUP_ENABLED/);
    assert.match(flow, /기본 OFF/);
  });
});

describe("8-10 서버 최종 보완 — 잠금 순서·적용 전제", () => {
  const sql = readFileSync("supabase/migrations/033_property_inquiry_lifecycle.sql", "utf8");
  const NL = String.fromCharCode(10);
  const code = sql.split(NL).filter((l) => !l.trim().startsWith("--")).join(NL);
  const fn = (name: string, next: string) => code.slice(code.indexOf(`function public.${name}`), code.indexOf(`function public.${next}`));
  const send = fn("send_property_inquiry_message", "create_property_inquiry");
  const create = fn("create_property_inquiry", "cleanup_property_inquiries");

  it("send: 계정 잠금 → 방 행 for update → 원본 for share 순서이고 속도 제한·중복·종료 판정이 보존된다", () => {
    const acct = send.indexOf("pg_advisory_xact_lock");
    const thread = send.indexOf("for update;");
    const orig = send.indexOf("for share;");
    assert.ok(acct > 0 && acct < thread && thread < orig, "계정 → 방 → 원본");
    assert.ok(send.indexOf("v_existing") < send.indexOf("PI005"), "중복 확인이 종료 판정 앞");
    assert.match(send, /v_count >= 20/);
    assert.match(send, /v_count >= 10/);
    assert.match(send, /errcode = 'PI002'/);
    assert.match(send, /last_message_at \+ interval '1 microsecond'/);
  });

  it("create: 쌍 잠금 → 계정 잠금 → 원본 for share → 기존 방 for update 순서(방 행을 쥔 채 계정 잠금을 기다리지 않는다)", () => {
    const pair = create.indexOf("property_inquiry_pair:");
    const acct = create.indexOf("property_inquiry_rate:");
    const share = create.indexOf("for share");
    const thread = create.indexOf("for update");
    assert.ok(pair > 0 && pair < acct && acct < share && share < thread, "쌍 → 계정 → 원본 → 방");
    // 계정 잠금 키는 send 와 같아야 같은 계정의 전송과 직렬화된다
    assert.match(create, /'property_inquiry_rate:' \|\| p_actor::text/);
    assert.match(send, /'property_inquiry_rate:' \|\| p_actor::text/);
    // 최초 메시지는 같은 트랜잭션에서 send 를 호출한다(원자성 유지)
    assert.match(create, /v_msg := public\.send_property_inquiry_message\(/);
  });

  it("정리는 기다리지 않는 잠금(skip locked)만 쓰고 읽음은 방→메시지 순서의 공유 잠금만 쓴다", () => {
    const cleanup = code.slice(code.indexOf("function public.cleanup_property_inquiries"), code.indexOf("revoke all on function public.property_inquiry_retention_cutoff"));
    assert.ok(!/pg_advisory_xact_lock\(/.test(cleanup), "정리는 계정·쌍 잠금을 기다리지 않는다(try lock 만)");
    assert.match(cleanup, /pg_try_advisory_xact_lock/);
    assert.equal((cleanup.match(/skip locked/g) ?? []).length, 2);
    const mark = fn("mark_property_inquiry_read", "property_inquiry_unread_counts");
    assert.ok(mark.indexOf("for share;") < mark.search(/for share\s*\) locked/), "방 행 → 메시지 행");
    assert.ok(!/pg_advisory_xact_lock/.test(mark));
  });

  it("적용 전제(cron OFF 는 정기 삭제만 멈춤)와 잠금 순서 계약이 파일에 명시된다", () => {
    assert.match(sql, /033 자체를 적용하지 않는다/);
    assert.match(sql, /잠금 획득 순서\(교착 방지 계약\)/);
    assert.match(sql, /교착 회귀\(잠금 순서/);
  });
});

describe("내 목록에서 숨기기(8-12)", () => {
  const sql = readFileSync("supabase/migrations/034_property_inquiry_hide.sql", "utf8");
  const route = readFileSync("src/app/api/property-inquiries/[threadId]/hide/route.ts", "utf8");
  const code = sql.replace(/^--.*$/gm, "");
  const fn = (name: string) => {
    const start = code.indexOf(`function public.${name}(`);
    const next = code.indexOf("create or replace function", start + 10);
    return code.slice(start, next < 0 ? undefined : next);
  };

  const RID = "hide-req-0001";

  it("parseHideBody: lastMessageId 필드(빈 방이면 명시적 null)와 요청 식별자가 필수이고 누락을 null 로 보지 않는다", () => {
    assert.deepEqual(parseHideBody({ lastMessageId: null, clientRequestId: RID }), { ok: true, lastMessageId: null, clientRequestId: RID });
    assert.deepEqual(parseHideBody({ lastMessageId: MSG_ID.toUpperCase(), clientRequestId: RID }), { ok: true, lastMessageId: MSG_ID, clientRequestId: RID });
    for (const bad of [undefined, null, {}, [], "a", { clientRequestId: RID }, { lastMessageId: undefined, clientRequestId: RID }]) {
      assert.equal(parseHideBody(bad).ok, false);
    }
    assert.equal(parseHideBody({ lastMessageId: "x", clientRequestId: RID }).ok, false);
    assert.equal(parseHideBody({ lastMessageId: 5, clientRequestId: RID }).ok, false);
    assert.equal(parseHideBody({ lastMessageId: null }).ok, false);
    assert.equal(parseHideBody({ lastMessageId: null, clientRequestId: "short" }).ok, false);
  });

  it("normalizeHideResult: 형식이 이상하면 성공으로 보지 않는다", () => {
    assert.deepEqual(normalizeHideResult({ hidden: true, unread_count: 0, replayed: false }), { hidden: true, unreadCount: 0, replayed: false });
    assert.deepEqual(normalizeHideResult({ hidden: false, unread_count: 2, replayed: true }), { hidden: false, unreadCount: 2, replayed: true });
    for (const bad of [null, [], {}, { hidden: true, unread_count: 0 }, { hidden: "true", unread_count: 0, replayed: false }, { hidden: true, unread_count: -1, replayed: false }, { hidden: true, unread_count: 1.5, replayed: false }]) {
      assert.throws(() => normalizeHideResult(bad));
    }
  });

  it("빈 방의 null 은 '본 메시지 없음' 경계이며 처리 시점의 최신 메시지로 대체하지 않는다", () => {
    const hide = fn("hide_property_inquiry");
    assert.match(hide, /v_at := '-infinity'/);
    assert.ok(!/order by m\.created_at desc/.test(hide), "최신 메시지 fallback 없음");
    assert.ok(!/p_seen_message_id uuid default/.test(hide), "스냅샷 인자는 기본값 없이 필수");
    assert.match(hide, /p_request_id text\s*\)/);
  });

  it("같은 요청 식별자 재전송은 상태를 바꾸지 않고(최근 20개 기억) 새 식별자만 숨긴다", () => {
    const hide = fn("hide_property_inquiry");
    assert.match(hide, /p_request_id = any \(v_h\.request_ids\)/);
    assert.ok(hide.indexOf("v_replayed := true") < hide.indexOf("insert into public.property_inquiry_thread_hides"));
    assert.match(hide, /request_ids = \(h\.request_ids \|\| p_request_id\)\[greatest\(1, cardinality\(h\.request_ids\) \+ 1 - 19\):\]/);
    assert.match(code, /request_ids text\[\] not null default '\{\}'/);
    assert.match(hide, /'replayed', v_replayed/);
  });

  it("숨기기는 방 행을 for update 로 잠가 send 와 직렬화하고 경계는 앞으로만 이동한다", () => {
    const hide = fn("hide_property_inquiry");
    assert.match(hide, /from public\.property_inquiry_threads\s+where id = p_thread_id\s+for update/);
    assert.ok(hide.indexOf("for update") < hide.indexOf("insert into public.property_inquiry_thread_hides"));
    assert.match(hide, /\(excluded\.boundary_at, excluded\.boundary_message_id\) > \(h\.boundary_at, h\.boundary_message_id\)/);
    assert.match(hide, /p_seen_message_id/);
    assert.match(hide, /from public\.property_inquiry_thread_hides\s+where thread_id = p_thread_id and user_id = p_actor\s+for update/);
    assert.match(hide, /errcode = 'PI004'/);
    assert.match(hide, /errcode = 'PI003'/);
    assert.ok(!/delete from/.test(hide), "방·메시지·읽음 기록을 삭제하지 않는다");
    assert.ok(!/property_inquiry_message_reads\s*\(/.test(hide) && !/insert into public\.property_inquiry_message_reads/.test(hide));
    assert.ok(!/pg_advisory_xact_lock/.test(hide), "숨기기는 계정·쌍 잠금을 새로 잡지 않는다(잠금 순서 유지)");
  });

  it("목록은 숨김 제외를 페이지 처리 전에, 미읽음 집계·읽음 응답은 경계 뒤 메시지만 센다", () => {
    const list = fn("list_property_inquiries");
    assert.ok(list.indexOf("thread_hides") < list.indexOf("row_number()"), "mine(제외) → ranked(페이지)");
    assert.match(list, /m\.sender_id <> p_user/);
    assert.match(list, /\(m\.created_at, m\.id\) > \(h\.boundary_at, h\.boundary_message_id\)/);
    assert.match(list, /h\.hidden is false/);
    for (const name of ["property_inquiry_unread_counts", "mark_property_inquiry_read"]) {
      assert.match(fn(name), /\(m\.created_at, m\.id\) > \(h\.boundary_at, h\.boundary_message_id\)/);
    }
  });

  it("본인의 정상 신규 문의만 숨김을 풀고(경계 유지) 최초 메시지 전에 같은 트랜잭션에서 처리한다", () => {
    const create = fn("create_property_inquiry");
    assert.match(create, /update public\.property_inquiry_thread_hides\s+set hidden = false\s+where thread_id = v_thread_id and user_id = p_actor/);
    assert.ok(create.indexOf("set hidden = false") < create.indexOf("v_msg := public.send_property_inquiry_message("));
    // 033 의 잠금 순서(쌍 → 계정 → 원본 → 방) 유지
    assert.ok(create.indexOf("property_inquiry_pair:") < create.indexOf("property_inquiry_rate:"));
    assert.ok(create.indexOf("property_inquiry_rate:") < create.indexOf("for share"));
    assert.ok(create.indexOf("for share") < create.indexOf("for update"));
    // send 는 이 파일이 바꾸지 않는다 — 본인 전송만으로는 다시 표시하지 않는다
    assert.ok(!/replace function public\.send_property_inquiry_message/.test(code));
  });

  it("새 테이블은 방 삭제·계정 삭제 시 cascade 되고 일반 역할 권한이 없다", () => {
    assert.match(code, /thread_id uuid not null references public\.property_inquiry_threads \(id\) on delete cascade/);
    assert.match(code, /user_id uuid not null references auth\.users \(id\) on delete cascade/);
    assert.match(code, /alter table public\.property_inquiry_thread_hides enable row level security/);
    assert.ok(!/grant[^;]*to (anon|authenticated)/.test(code));
    assert.match(code, /grant execute on function public\.hide_property_inquiry\(uuid, uuid, uuid, text\) to service_role/);
    assert.ok(!/replace function public\.cleanup_property_inquiries/.test(code), "033 정리는 변경하지 않는다");
  });

  it("hide 라우트는 로그인·참여자 확인·로그 래퍼를 쓰고 PI 오류를 매핑한다", () => {
    assert.match(route, /await alertAuth\(request, "chat"\)/);
    assert.match(route, /loadParticipantThread/);
    assert.match(route, /withApiErrorLog\(__POST_handler, trialLogOptions\)/);
    assert.match(route, /mapInquiryRpcError/);
    assert.match(route, /p_seen_message_id: parsed\.lastMessageId/);
    assert.match(route, /p_request_id: parsed\.clientRequestId/);
    assert.ok(!/request\.text\(\)/.test(route), "본문 없는 요청을 빈 경계로 해석하지 않는다");
  });
});

describe("상대방 읽음 표시 데이터(8-13)", () => {
  const route = readFileSync("src/app/api/property-inquiries/[threadId]/read-status/route.ts", "utf8");
  const M1 = "323e4567-e89b-12d3-a456-426614174001";
  const M2 = "323e4567-e89b-12d3-a456-426614174002";
  const M3 = "323e4567-e89b-12d3-a456-426614174003";
  const th = { id: THREAD, customer_owner_id: "u-cust", property_owner_id: "u-prop" };

  type Q = { table: string; eq: Record<string, unknown>; gte: Record<string, unknown>; in: Record<string, unknown[]> };
  function fakeAdmin(data: Record<string, { id?: string; sender_id?: string; message_id?: string }[] | null>, failTable?: string) {
    const queries: Q[] = [];
    const admin = {
      from(table: string) {
        const q: Q = { table, eq: {}, gte: {}, in: {} };
        queries.push(q);
        const b: Record<string, unknown> = {
          select: () => b,
          eq: (k: string, v: unknown) => ((q.eq[k] = v), b),
          gte: (k: string, v: unknown) => ((q.gte[k] = v), b),
          in: (k: string, v: unknown[]) => ((q.in[k] = v), b),
          then: (res: (v: unknown) => unknown) =>
            res(table === failTable ? { data: null, error: { message: "x" } } : { data: data[table] ?? [], error: null }),
        };
        return b;
      },
    };
    return { admin: admin as never, queries };
  }

  it("parseReadStatusBody: 1~100개 UUID, 중복 제거, 소문자화. 빈 값·초과·잘못된 값은 거부", () => {
    assert.deepEqual(parseReadStatusBody({ messageIds: [M1.toUpperCase(), M1, M2] }), { ok: true, messageIds: [M1, M2] });
    for (const bad of [undefined, null, {}, { messageIds: [] }, { messageIds: ["x"] }, { messageIds: "a" }, { messageIds: [1] }]) {
      assert.equal(parseReadStatusBody(bad).ok, false);
    }
    const many = Array.from({ length: READ_IDS_MAX + 1 }, (_, i) => `323e4567-e89b-12d3-a456-${String(i).padStart(12, "0")}`);
    assert.equal(parseReadStatusBody({ messageIds: many }).ok, false);
    assert.equal(parseReadStatusBody({ messageIds: many.slice(0, READ_IDS_MAX) }).ok, true);
  });

  it("미확인/확인 — 상대(u-prop)의 읽음 기록이 있는 내 발신 메시지만 true", async () => {
    const { admin, queries } = fakeAdmin({
      property_inquiry_messages: [{ id: M1, sender_id: "u-cust" }, { id: M2, sender_id: "u-cust" }],
      property_inquiry_message_reads: [{ message_id: M2 }],
    });
    const r = await loadReadStatuses(admin, th, "u-cust", [M1, M2]);
    assert.deepEqual(r, [{ messageId: M1, read: false }, { messageId: M2, read: true }]);
    // 내 발신·이 방·보관 기준으로 한정하고, 읽음은 상대 계정·같은 방으로 한정한다
    assert.equal(queries[0].eq.sender_id, "u-cust");
    assert.equal(queries[0].eq.thread_id, THREAD);
    assert.ok(typeof queries[0].gte.created_at === "string");
    assert.equal(queries[1].table, "property_inquiry_message_reads");
    assert.equal(queries[1].eq.user_id, "u-prop");
    assert.equal(queries[1].eq.thread_id, THREAD);
  });

  it("상대 입장(u-prop 요청)에서는 상대가 u-cust 로 바뀌어 계정별로 독립이다", async () => {
    const { admin, queries } = fakeAdmin({
      property_inquiry_messages: [{ id: M1, sender_id: "u-prop" }],
      property_inquiry_message_reads: [],
    });
    assert.deepEqual(await loadReadStatuses(admin, th, "u-prop", [M1]), [{ messageId: M1, read: false }]);
    assert.equal(queries[1].eq.user_id, "u-cust");
  });

  it("내 발신이 아닌·다른 방·만료된 ID 는 응답에서 빠지고 읽음 조회도 하지 않는다", async () => {
    const { admin, queries } = fakeAdmin({
      property_inquiry_messages: [{ id: M1, sender_id: "u-prop" }], // 상대 발신이 섞여 와도 거른다
    });
    assert.deepEqual(await loadReadStatuses(admin, th, "u-cust", [M1, M3]), []);
    assert.equal(queries.length, 1);
    // 응답에 요청하지 않은 ID 가 섞여도 요청 ID 만 돌려준다
    const f2 = fakeAdmin({
      property_inquiry_messages: [{ id: M1, sender_id: "u-cust" }, { id: M2, sender_id: "u-cust" }],
      property_inquiry_message_reads: [{ message_id: M2 }],
    });
    assert.deepEqual(await loadReadStatuses(f2.admin, th, "u-cust", [M1]), [{ messageId: M1, read: false }]);
  });

  it("참여자가 아니거나 ID 가 없으면 DB 를 보지 않고 빈 결과", async () => {
    const { admin, queries } = fakeAdmin({});
    assert.deepEqual(await loadReadStatuses(admin, th, "u-other", [M1]), []);
    assert.deepEqual(await loadReadStatuses(admin, th, "u-cust", []), []);
    assert.equal(queries.length, 0);
  });

  it("조회 실패는 예외 — 미확인이나 빈 성공으로 대체하지 않는다", async () => {
    await assert.rejects(() => loadReadStatuses(fakeAdmin({}, "property_inquiry_messages").admin, th, "u-cust", [M1]));
    const f = fakeAdmin({ property_inquiry_messages: [{ id: M1, sender_id: "u-cust" }] }, "property_inquiry_message_reads");
    await assert.rejects(() => loadReadStatuses(f.admin, th, "u-cust", [M1]));
  });

  it("보관 기간 기준 시각을 쓰고(만료 메시지 제외) 응답에는 boolean 과 메시지 ID 만 담는다", async () => {
    const now = new Date("2026-03-01T00:00:00Z");
    const { admin, queries } = fakeAdmin({ property_inquiry_messages: [] });
    await loadReadStatuses(admin, th, "u-cust", [M1], now);
    assert.equal(queries[0].gte.created_at, retentionCutoffIso(now));
    const { admin: a2 } = fakeAdmin({
      property_inquiry_messages: [{ id: M1, sender_id: "u-cust" }],
      property_inquiry_message_reads: [{ message_id: M1 }],
    });
    const [only] = await loadReadStatuses(a2, th, "u-cust", [M1]);
    assert.deepEqual(Object.keys(only).sort(), ["messageId", "read"]);
  });

  it("라우트: 로그인·참여자 확인·읽기 전용·no-store·withApiErrorLog, 쓰기·숨김 테이블 접근 없음", () => {
    assert.match(route, /getAuthUserFromToken/);
    assert.match(route, /loadParticipantThread/);
    assert.match(route, /withApiErrorLog\(__POST_handler\)/);
    assert.match(route, /no-store/);
    assert.ok(!/\.rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(route));
    assert.ok(!/thread_hides|read_at|sender_id|body/.test(route.replace(/\/\*[\s\S]*?\*\//g, "")), "숨김·읽음 시각·본문 미사용");
    const lib = readFileSync("src/lib/propertyInquiry.ts", "utf8");
    const fn = lib.slice(lib.indexOf("export async function loadReadStatuses"), lib.indexOf("// 내 목록에서 숨기기(8-12)"));
    assert.ok(!/thread_hides|read_at|\.insert\(|\.update\(|\.delete\(|\.upsert\(|\.rpc\(/.test(fn));
  });
});

describe("toMessageView — 발신 요청 ID 공개 범위(8-15)", () => {
  const row = { id: "m1", body: "hi", created_at: "2026-12-09T00:00:00.000001+00:00" };

  it("내 메시지에만 clientRequestId 를 싣는다", () => {
    const v = toMessageView({ ...row, sender_id: "me", client_request_id: "req-12345678" }, "me");
    assert.equal(v.mine, true);
    assert.equal((v as { clientRequestId?: string }).clientRequestId, "req-12345678");
  });

  it("상대 메시지에는 요청 식별자도 발신 계정 ID 도 싣지 않는다", () => {
    const v = toMessageView({ ...row, sender_id: "other-user", client_request_id: "req-87654321" }, "me");
    assert.equal(v.mine, false);
    const json = JSON.stringify(v);
    assert.equal(json.includes("req-87654321"), false);
    assert.equal(json.includes("other-user"), false);
    assert.equal("clientRequestId" in v, false);
  });

  it("식별자가 없거나 비어 있으면 필드를 생략한다(기존 응답 형태 유지)", () => {
    const a = toMessageView({ ...row, sender_id: "me" }, "me");
    const b = toMessageView({ ...row, sender_id: "me", client_request_id: "" }, "me");
    assert.deepEqual(Object.keys(a).sort(), ["body", "createdAt", "id", "mine"]);
    assert.equal("clientRequestId" in b, false);
  });
});

describe("독립 조회 병렬화(8-20-3)", () => {
  const delay = <T,>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms));

  it("모든 조회를 같은 틱에 시작하고 결과를 순서대로 결합한다", async () => {
    const started: string[] = [];
    const load = (name: string, ms: number) => async () => {
      started.push(name);
      return delay(ms, name);
    };
    const p = loadIndependent(load("names", 20), load("closed", 5), load("rows", 10));
    assert.deepEqual(started, ["names", "closed", "rows"]); // 첫 await 이전에 모두 시작(순차 실행이면 1개)
    assert.deepEqual(await p, ["names", "closed", "rows"]);
  });

  it("지연된 조회가 겹쳐 실행되어 전체 시간이 합이 아닌 최댓값에 가깝다", async () => {
    const t0 = Date.now();
    await loadIndependent(() => delay(60, 1), () => delay(60, 2), () => delay(60, 3));
    assert.ok(Date.now() - t0 < 150);
  });

  it("하나라도 실패하면 거부되어 기존 오류 응답으로 이어지고 빈 값 성공으로 대체하지 않는다", async () => {
    await assert.rejects(
      loadIndependent(
        () => delay(5, "ok"),
        async () => {
          throw new Error("unread failed");
        }
      ),
      /unread failed/
    );
  });

  it("첫 미읽음은 방·보관기한·내 읽음·상대 발신을 제한한 한 건만 요청한다", async () => {
    let query = new URLSearchParams();
    const cutoff = "2026-12-01T00:00:00.000Z";
    const admin = createClient("https://example.invalid", "mock", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: async (input) => {
        query = new URL(String(input)).searchParams;
        return Response.json([{ id: "first", created_at: cutoff }]);
      } },
    });
    assert.deepEqual(await firstUnreadMessage(admin, "room", "viewer", cutoff), { id: "first", at: cutoff });
    assert.equal(query.get("thread_id"), "eq.room");
    assert.equal(query.get("sender_id"), "neq.viewer");
    assert.equal(query.get("seen.user_id"), "eq.viewer");
    assert.equal(query.get("seen"), "is.null");
    assert.equal(query.get("created_at"), "gte." + cutoff);
    assert.equal(query.get("order"), "created_at.asc,id.asc");
    assert.equal(query.get("limit"), "1");
    await firstUnreadMessage(admin, "room", "viewer", cutoff, { boundary_at: cutoff, boundary_message_id: "previous" });
    assert.equal(query.get("or"), `(created_at.gt.${cutoff},and(created_at.eq.${cutoff},id.gt.previous))`);
  });

  it("라우트: 선행 확인 뒤에만 병렬 조회하고, 계약(DTO·오류 응답·withApiErrorLog·cutoff)은 유지한다", () => {
    const list = readFileSync("src/app/api/property-inquiries/route.ts", "utf8");
    const msgs = readFileSync("src/app/api/property-inquiries/[threadId]/messages/route.ts", "utf8");
    // 목록: listThreadsPage 완료 후 상대 정보·미읽음 병렬
    assert.ok(list.indexOf("await listThreadsPage(") < list.indexOf("loadIndependent("));
    assert.match(list, /loadIndependent\(\s*\(\) =>\s*loadCounterparts\([\s\S]*?\(\) => loadUnreadCounts\(auth\.admin, me,/);
    assert.match(list, /unreadCount: unread\.get\(r\.id\.toLowerCase\(\)\)\?\.unreadCount \?\? 0/);
    assert.match(list, /문의 목록을 불러오지 못했습니다/);
    assert.match(list, /withApiErrorLog\(__GET_handler, trialLogOptions\)/);
    // 방: 인증·참여 확인(404) 이후에만 병렬 조회
    const guard = msgs.indexOf("return NextResponse.json(NOT_FOUND, { status: 404 })");
    assert.ok(msgs.indexOf('await alertAuth(request, "chat")') >= 0 && msgs.indexOf('await alertAuth(request, "chat")') < guard);
    assert.ok(guard < msgs.indexOf("await loadIndependent("));
    assert.match(msgs, /loadIndependent\(\s*\(\) => loadCounterparts[\s\S]*?\(\) => loadThreadClosed\(auth\.admin, thread\.id\),\s*\(\) => fetchMessageRows\(thread\.id\)/);
    assert.match(msgs, /const cutoff = retentionCutoffIso\(\)/);
    assert.match(msgs, /\.gte\("created_at", cutoff\)/);
    assert.match(msgs, /before \|\| after \? Promise.resolve\(null\) : firstUnreadMessage\(auth.admin, thread.id, auth.user.id, cutoff, thread.hides/);
    assert.match(msgs, /\.limit\(limit \+ 1\)/);
    assert.match(msgs, /keysetFilter\("created_at", "id", after, "gt"\)/);
    assert.match(msgs, /keysetFilter\("created_at", "id", before, "lt"\)/);
    assert.match(msgs, /메시지를 불러오지 못했습니다/);
    assert.match(msgs, /withApiErrorLog\(__GET_handler, trialLogOptions\)/);
    // 순차 await 가 남지 않았다
    assert.doesNotMatch(msgs, /await loadCounterparts\(/);
    assert.doesNotMatch(list, /await loadUnreadCounts\(/); // (POST 의 단일 상대 조회는 선행 의존이라 범위 밖)
  });
});

// ---------------------------------------------------------------------------
// 8-23-3 — 미읽음 방별 상대 업체명(앱 안 채팅 알림 제목용)
// ---------------------------------------------------------------------------
describe("미읽음 방별 상대 업체명(8-23-3)", () => {
  const ME = "u-me";
  function adminFor(opts: { threads: { id: string; customer_owner_id: string; property_owner_id: string }[]; profiles: { id: string; shop_name?: unknown }[]; fail?: "threads" | "profiles" }) {
    const calls: Record<string, number> = {};
    const admin = {
      from(table: string) {
        calls[table] = (calls[table] ?? 0) + 1;
        let ids: string[] = [];
        const b: Record<string, unknown> = {
          select: () => b,
          in: (_c: string, v: string[]) => ((ids = v), b),
          or: () => b,
          then: (res: (v: unknown) => unknown) => {
            if (opts.fail === (table === "profiles" ? "profiles" : "threads")) return res({ data: null, error: { message: "x" } });
            if (table === "property_inquiry_threads") return res({ data: opts.threads.filter((t) => ids.includes(t.id)), error: null });
            return res({ data: opts.profiles.filter((p) => ids.includes(p.id)), error: null });
          },
        };
        return b;
      },
    };
    return { admin: admin as never, calls };
  }
  const T = (n: number) => `a23e4567-e89b-12d3-a456-42661417400${n}`;
  const threads = [
    { id: T(1), customer_owner_id: ME, property_owner_id: "u-a" },
    { id: T(2), customer_owner_id: "u-b", property_owner_id: ME },
    { id: T(3), customer_owner_id: "u-x", property_owner_id: "u-y" }, // 내가 참여하지 않은 방
  ];

  it("내가 참여한 방의 상대 상호만 일괄 조회로 돌려주고 기본 상호는 생략한다", async () => {
    const { admin, calls } = adminFor({
      threads,
      profiles: [
        { id: "u-a", shop_name: "행복부동산" },
        { id: "u-b", shop_name: "현장동선" },
        { id: "u-x", shop_name: "남의가게" },
      ],
    });
    const names = await loadUnreadCounterpartNames(admin, ME, [T(1), T(2), T(3)]);
    assert.deepEqual([...names.entries()], [[T(1), "행복부동산"]]);
    assert.equal(calls.profiles, 1); // 방 수와 무관하게 한 번
    assert.equal(calls.property_inquiry_threads, 1);
  });

  it("방이 없으면 조회하지 않고, 보강 조회가 실패하면 이름만 생략한다(예외 없음)", async () => {
    const none = adminFor({ threads, profiles: [] });
    assert.equal((await loadUnreadCounterpartNames(none.admin, ME, [])).size, 0);
    assert.equal(none.calls.property_inquiry_threads, undefined);
    for (const fail of ["threads", "profiles"] as const) {
      const f = adminFor({ threads, profiles: [{ id: "u-a", shop_name: "행복부동산" }], fail });
      assert.equal((await loadUnreadCounterpartNames(f.admin, ME, [T(1)])).size, 0);
    }
  });
});

describe("매칭 미읽음 방 연결의 참여자 보호", () => {
  it("각 참여자의 기준 ID와 상대의 공개 ID만, 무관한 계정에는 null", () => {
    const row = { customer_owner_id: "customer-owner", property_owner_id: "property-owner", customer_id: "raw-customer", property_id: "raw-property" };
    const secret = "fixture-secret-not-production";
    const customer = unreadMatchLinkOf(row, "customer-owner", secret);
    const property = unreadMatchLinkOf(row, "property-owner", secret);
    assert.ok(customer && property);
    assert.equal(customer.baseId, "raw-customer");
    assert.equal(property.baseId, "raw-property");
    assert.match(customer.targetPublicId, /^nm_p_[A-Za-z0-9_-]{32}$/);
    assert.match(property.targetPublicId, /^nm_c_[A-Za-z0-9_-]{32}$/);
    assert.ok(!JSON.stringify(customer).includes("raw-property"));
    assert.ok(!JSON.stringify(property).includes("raw-customer"));
    assert.equal(unreadMatchLinkOf(row, "other", secret), null);
  });
});

describe("PLAN R1: 채팅 양쪽 협업 카드 서버 보강", () => {
  const ME = "u-me";
  const OTHER = "u-other";
  const TH = (n: number) => `b23e4567-e89b-12d3-a456-42661417400${n}`;
  type Row = Record<string, unknown>;
  const thread = (n: number, customerOwner: string, propertyOwner: string) => ({
    id: TH(n), customer_owner_id: customerOwner, property_owner_id: propertyOwner, initiator_kind: "customer" as const, initiator_id: ME,
    target_summary: { agency: { name: "스냅샷상호", phone: "01000000000" }, deposit: 99999 }, last_message_id: "m1", last_message_sender_id: ME,
    last_message_body: "hi", last_message_at: new Date().toISOString(), created_at: new Date().toISOString(),
  });
  const baseData = (): Record<string, Row[]> => ({
    property_inquiry_thread_links: [
      { thread_id: TH(1), customer_owner_id: ME, property_owner_id: OTHER, customer_id: "c-mine", property_id: "p-other" },
      { thread_id: TH(2), customer_owner_id: OTHER, property_owner_id: ME, customer_id: "c-other", property_id: "p-mine" },
    ],
    customers: [
      { id: "c-mine", user_id: ME, workspace_id: null, workspace_shared: false, network_shared: false, deleted_at: null,
        payload: { name: "김비공개", phone: "01012345678", memo: "내부메모", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 60 } },
      { id: "c-other", user_id: OTHER, workspace_id: null, workspace_shared: false, network_shared: true, deleted_at: null,
        payload: { name: "상대고객실명", phone: "01099990000", memo: "상대메모", dealType: "전세", roomType: "투룸", deposit: 30000, preferredDongs: ["강남구|역삼동"] } },
    ],
    listed_properties: [
      { id: "p-other", user_id: OTHER, workspace_id: null, workspace_shared: false, network_shared: true, deleted_at: null,
        payload: { address: "서울특별시 강남구 역삼동 123-4", ownerName: "임대인실명", ownerPhone: "01088887777", memo: "상대메모", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 60 } },
      { id: "p-mine", user_id: ME, workspace_id: null, workspace_shared: false, network_shared: false, deleted_at: null,
        payload: { address: "서울특별시 송파구 잠실동 55-1", dealType: "전세", roomType: "투룸", deposit: 30000 } },
    ],
    profiles: [{ id: ME, shop_name: "나의상호" }, { id: OTHER, shop_name: "상대상호" }],
    workspace_members: [],
  });
  function fakeAdmin(data: Record<string, Row[]>, failTable?: string) {
    const calls: Record<string, number> = {};
    const admin = {
      from(table: string) {
        calls[table] = (calls[table] ?? 0) + 1;
        let pred: (r: Row) => boolean = () => true;
        const rows = () => (data[table] ?? []).filter(pred);
        const b: Record<string, unknown> = {
          select: () => b,
          in: (c: string, v: string[]) => { const p = pred; pred = (r) => p(r) && v.includes(r[c] as string); return b; },
          eq: (c: string, v: unknown) => { const p = pred; pred = (r) => p(r) && r[c] === v; return b; },
          maybeSingle: async () => (failTable === table ? { data: null, error: { message: "x" } } : { data: rows()[0] ?? null, error: null }),
          then: (res: (v: unknown) => unknown) => res(failTable === table ? { data: null, error: { message: "x" } } : { data: rows(), error: null }),
        };
        return b;
      },
    };
    return { admin: admin as never, calls };
  }

  it("양쪽 카드를 일괄 조회로 만들고 내 비공유 기록도 본인에게 공개 형식으로, 비공개 값·번호·원본 ID는 없다", async () => {
    const { loadThreadMatchData } = await import("./serverInquiryOwnCard");
    const { admin, calls } = fakeAdmin(baseData());
    const out = await loadThreadMatchData(admin, [thread(1, ME, OTHER), thread(2, OTHER, ME)], ME);
    // 두 방이어도 링크·고객·매물·상호 조회는 각각 1회(방별 쿼리 금지)
    assert.deepEqual([calls.property_inquiry_thread_links, calls.customers, calls.listed_properties, calls.profiles], [1, 1, 1, 1]);
    const a = out.get(TH(1))!;
    assert.equal(a.matchCards.mine?.kind, "customer");
    assert.equal(a.matchCards.other?.kind, "property");
    assert.equal(a.matchCards.mine?.item.agency.name, "나의상호");
    assert.equal(a.matchCards.other?.item.agency.name, "상대상호");
    assert.equal(a.ownRecord?.primary, "김비공개"); // 내 고객명은 본인에게만
    const b = out.get(TH(2))!;
    assert.equal(b.matchCards.mine?.kind, "property"); // 방향이 반대여도 내 것이 mine
    assert.equal(b.matchCards.other?.kind, "customer");
    const json = JSON.stringify([...out.values()].map((v) => v.matchCards));
    for (const secret of ["01012345678", "01099990000", "01088887777", "01000000000", "상대고객실명", "임대인실명", "상대메모", "내부메모", "123-4", "스냅샷상호", "p-other", "c-other", "c-mine", "p-mine"]) {
      assert.ok(!json.includes(secret), `응답에 ${secret} 이(가) 있으면 안 된다`);
    }
    for (const v of out.values()) for (const s of [v.matchCards.mine, v.matchCards.other]) {
      assert.equal(s?.item.publicId, "");
      assert.equal(s?.item.agency.phone, null); // 카드의 업체 전화는 제거
    }
  });

  it("목록 투영은 표시·검색 조건만 남기고 상세 전용 값은 기본값으로 줄이며 철회(null)는 그대로 둔다", async () => {
    const { loadThreadMatchData, listMatchData } = await import("./serverInquiryOwnCard");
    const { admin } = fakeAdmin(baseData());
    const full = (await loadThreadMatchData(admin, [thread(1, ME, OTHER), thread(2, OTHER, ME)], ME));
    for (const v of full.values()) {
      const list = listMatchData(v);
      assert.deepEqual(list.ownRecord, v.ownRecord);
      for (const k of ["mine", "other"] as const) {
        const f = v.matchCards[k];
        const s = list.matchCards[k];
        assert.equal(s?.kind, f?.kind);
        assert.equal(s?.item.dealType, f?.item.dealType);
        assert.equal(s?.item.areaBand, f?.item.areaBand);
        assert.equal(s?.item.roomType, f?.item.roomType);
        assert.equal(s?.item.agency.name, "");
        assert.equal(s?.item.agency.phone, null);
        assert.equal(s?.item.publicId, "");
        assert.equal(s?.item.moveInLabel, null);
        assert.equal(s?.item.registeredDate, null);
        assert.equal(s?.item.roomCount, null);
        if (s?.kind === "property" && f?.kind === "property") {
          const sp = s.item as { options: string[]; maintenanceIncludes: string[]; maintenanceFee: number | null; parking: unknown; region: unknown; deposit: unknown };
          const fp = f.item as typeof sp;
          assert.deepEqual([sp.options, sp.maintenanceIncludes, sp.maintenanceFee, sp.parking], [[], [], null, null]);
          assert.equal(sp.region, fp.region);
          assert.equal(sp.deposit, fp.deposit);
        }
        if (s?.kind === "customer" && f?.kind === "customer") {
          const sc = s.item as { preferredRegions: string[]; wantsParking: unknown; hasPet: unknown; deposit: unknown };
          const fc = f.item as typeof sc;
          assert.deepEqual(sc.preferredRegions, fc.preferredRegions);
          assert.deepEqual(sc.deposit, fc.deposit);
          assert.deepEqual([sc.wantsParking, sc.hasPet], [null, null]);
        }
      }
    }
    const gone = listMatchData({ ownRecord: null, matchCards: { mine: null, other: null } });
    assert.deepEqual(gone.matchCards, { mine: null, other: null });
  });

  it("상대의 공개 해제·삭제·완료·소유자 불일치는 카드에서 빠지고 스냅샷으로 복원하지 않는다", async () => {
    const { loadThreadMatchData } = await import("./serverInquiryOwnCard");
    const cases: [string, (d: Record<string, Row[]>) => void][] = [
      ["공개 해제", (d) => { (d.listed_properties[0] as Row).network_shared = false; }],
      ["삭제", (d) => { (d.listed_properties[0] as Row).deleted_at = "2026-12-01T00:00:00Z"; }],
      ["완료", (d) => { ((d.listed_properties[0] as Row).payload as Row).contractCompleted = true; }],
      ["소유자 변경", (d) => { (d.listed_properties[0] as Row).user_id = "u-stranger"; }],
      ["행 없음", (d) => { d.listed_properties.splice(0, 1); }],
    ];
    for (const [name, mutate] of cases) {
      const data = baseData();
      mutate(data);
      const { admin } = fakeAdmin(data);
      const got = (await loadThreadMatchData(admin, [thread(1, ME, OTHER)], ME)).get(TH(1))!;
      assert.equal(got.matchCards.other, null, name);
      assert.equal(got.matchCards.mine?.kind, "customer", name); // 내 정보는 유지
      assert.ok(!JSON.stringify(got).includes("스냅샷"), name);
    }
  });

  it("같은 팀 공유 중복은 외부 카드가 아니고, 내 기록 삭제는 내 카드를 비운다", async () => {
    const { loadThreadMatchData } = await import("./serverInquiryOwnCard");
    const team = baseData();
    team.workspace_members = [{ user_id: ME, workspace_id: "ws1" }];
    Object.assign(team.listed_properties[0], { workspace_id: "ws1", workspace_shared: true });
    const t = (await loadThreadMatchData(fakeAdmin(team).admin, [thread(1, ME, OTHER)], ME)).get(TH(1))!;
    assert.equal(t.matchCards.other, null);
    const gone = baseData();
    (gone.customers[0] as Row).deleted_at = "2026-12-01T00:00:00Z";
    const g = (await loadThreadMatchData(fakeAdmin(gone).admin, [thread(1, ME, OTHER)], ME)).get(TH(1))!;
    assert.equal(g.matchCards.mine, null);
    assert.equal(g.ownRecord, null);
    assert.equal(g.matchCards.other?.kind, "property");
  });

  it("링크 소유자가 방과 다르거나 링크가 없거나 참여자가 아니면 어느 쪽도 내보내지 않는다", async () => {
    const { loadThreadMatchData } = await import("./serverInquiryOwnCard");
    const bad = baseData();
    (bad.property_inquiry_thread_links[0] as Row).property_owner_id = "u-x";
    const { admin } = fakeAdmin(bad);
    const out = await loadThreadMatchData(admin, [thread(1, ME, OTHER), thread(3, "u-a", "u-b")], ME);
    assert.deepEqual(out.get(TH(1)), { ownRecord: null, matchCards: { mine: null, other: null } });
    assert.equal(out.has(TH(3)), false); // 참여하지 않은 방은 다루지 않는다
    const none = baseData();
    none.property_inquiry_thread_links = [];
    const o2 = await loadThreadMatchData(fakeAdmin(none).admin, [thread(1, ME, OTHER)], ME);
    assert.deepEqual(o2.get(TH(1))?.matchCards, { mine: null, other: null });
  });

  it("두 업체가 같은 id 를 써도 소유자+ID 복합 키로 저장·조회해 서로 섞이지 않는다", async () => {
    const { loadThreadMatchData } = await import("./serverInquiryOwnCard");
    const data = baseData();
    // 내 고객 c-mine 과 같은 id 를 다른 업체(제3자)도 가진 경우, 상대 매물 p-other 와 같은 id 를 제3자도 가진 경우
    data.customers.unshift({ id: "c-mine", user_id: "u-third", workspace_id: null, workspace_shared: false, network_shared: true, deleted_at: null,
      payload: { name: "제3자고객", dealType: "월세", roomType: "원룸", deposit: 101, monthlyRent: 1 } });
    data.listed_properties.unshift({ id: "p-other", user_id: "u-third", workspace_id: null, workspace_shared: false, network_shared: true, deleted_at: null,
      payload: { address: "서울특별시 서초구 서초동 1-1", dealType: "월세", roomType: "원룸", deposit: 101, monthlyRent: 1 } });
    // 상대 업체와 제3자가 같은 property_id 에 deposit 100 / 101 을 가진 합성 재현
    (data.listed_properties[1] as Row).payload = { ...((data.listed_properties[1] as Row).payload as Row), deposit: 100 };
    const got = (await loadThreadMatchData(fakeAdmin(data).admin, [thread(1, ME, OTHER)], ME)).get(TH(1))!;
    assert.equal((got.matchCards.other?.item as { deposit?: number }).deposit, 100);
    assert.equal(got.ownRecord?.primary, "김비공개"); // 제3자 고객 행이 내 고객을 덮지 않는다
    // 양쪽 모두 누락이어도 다른 소유자의 같은 id 로 대체하지 않는다
    const missing = baseData();
    missing.customers = [{ id: "c-mine", user_id: "u-third", workspace_id: null, workspace_shared: false, network_shared: true, deleted_at: null, payload: { name: "제3자고객" } }];
    missing.listed_properties = [{ id: "p-other", user_id: "u-third", workspace_id: null, workspace_shared: false, network_shared: true, deleted_at: null, payload: {} }];
    const none = (await loadThreadMatchData(fakeAdmin(missing).admin, [thread(1, ME, OTHER)], ME)).get(TH(1))!;
    assert.deepEqual(none.matchCards, { mine: null, other: null });
    assert.equal(none.ownRecord, null);
  });

  it("목록·상세 응답은 생성 시점 스냅샷(target_summary)을 내보내지 않는다", async () => {
    const { toThreadView } = await import("./propertyInquiry");
    const view = toThreadView(thread(1, ME, OTHER) as never, ME);
    assert.equal(view.summary, null);
    assert.ok(!JSON.stringify(view).includes("스냅샷상호"));
  });

  it("조회 오류는 예외로 올려 호출부가 보강만 생략하게 한다(빈 성공으로 숨기지 않는다)", async () => {
    const { loadThreadMatchData } = await import("./serverInquiryOwnCard");
    for (const table of ["property_inquiry_thread_links", "customers", "listed_properties", "profiles", "workspace_members"]) {
      await assert.rejects(loadThreadMatchData(fakeAdmin(baseData(), table).admin, [thread(1, ME, OTHER)], ME), table);
    }
  });

  it("준비용 카드는 검증된 기준·대상 상태에서 만들며 번호·공개 ID가 없다", async () => {
    const { matchCardsFromTarget } = await import("./serverInquiryOwnCard");
    const state = (payload: Row) => ({ payload, network_shared: true, workspace_shared: false, workspace_id: null, deleted_at: null });
    const cards = matchCardsFromTarget({
      ownerId: OTHER, baseKind: "customer", baseId: "c-mine", targetId: "p-other", summary: {} as never,
      baseState: state({ name: "김비공개", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 60 }),
      targetState: state({ address: "서울특별시 강남구 역삼동 123-4", ownerPhone: "01088887777", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 60 }),
    }, "나의상호", "상대상호");
    assert.equal(cards.mine?.kind, "customer");
    assert.equal(cards.other?.kind, "property");
    assert.equal(cards.other?.item.agency.name, "상대상호");
    assert.ok(!JSON.stringify(cards).match(/01088887777|123-4|p-other|c-mine|김비공개/));
  });

  it("라우트 계약: 보강은 일괄·실패 허용, 전송·delta·준비 읽기 전용 경로는 무겁게 만들지 않는다", () => {
    const list = readFileSync("src/app/api/property-inquiries/route.ts", "utf8");
    const msgs = readFileSync("src/app/api/property-inquiries/[threadId]/messages/route.ts", "utf8");
    const prepare = readFileSync("src/app/api/property-inquiries/prepare/route.ts", "utf8");
    assert.match(list, /loadThreadMatchData\(auth\.admin, rows, me\)\.catch\(\(\) => null\)/);
    // 상호·미읽음·카드 보강은 서로 독립 — 하나의 loadIndependent 로 병렬 조회
    assert.match(list, /\[names, unreadCounts, match\] = await loadIndependent/);
    assert.match(msgs, /loadThreadMatchData\(auth\.admin, \[thread\], auth\.user\.id\)[\s\S]*?\.catch\(\(\) => null\)/);
    // delta 분기와 POST 전송은 보강을 호출하지 않는다
    const delta = msgs.slice(msgs.indexOf('sp.get("delta") === "1"'), msgs.indexOf("const [names, closed, rows, match, first]"));
    assert.ok(delta.includes("fetchMessageRows(thread.id)"));
    assert.doesNotMatch(delta, /firstUnreadMessage/);
    assert.doesNotMatch(delta, /loadThreadMatchData/);
    assert.doesNotMatch(msgs.slice(msgs.indexOf("async function __POST_handler")), /loadThreadMatchData/);
    assert.match(prepare, /matchCardsFromTarget\(/);
    assert.doesNotMatch(prepare, /\.rpc\(|\.insert\(|\.upsert\(/);
    assert.match(list, /withApiErrorLog\(__GET_handler, trialLogOptions\)/);
    // 스냅샷(target_summary·summary)을 카드 판정에 쓰지 않는다
    const lib = readFileSync("src/lib/serverInquiryOwnCard.ts", "utf8");
    assert.doesNotMatch(lib.slice(lib.indexOf("export async function loadThreadMatchData")), /target_summary|\.summary/);
  });
});

describe("PLAN 24: 본인 문의 카드 및 최초 메시지", () => {
  it("본인 ID만 반환하며 비참여자와 양쪽 동일 소유자는 제외", async () => {
    const { ownLinkForViewer } = await import("./serverInquiryOwnCard");
    const link = { thread_id: THREAD, customer_owner_id: "u-cust", property_owner_id: "u-prop", customer_id: "c-secret", property_id: "p-secret" };
    assert.deepEqual(ownLinkForViewer(link, "u-cust"), { kind: "customer", id: "c-secret" });
    assert.deepEqual(ownLinkForViewer(link, "u-prop"), { kind: "property", id: "p-secret" });
    assert.equal(ownLinkForViewer(link, "outsider"), null);
    assert.equal(ownLinkForViewer({...link, property_owner_id: "u-cust"}, "u-cust"), null);
  });
  it("카드는 정해진 필드만 반환하고 전화번호·메모를 포함하지 않는다", async () => {
    const { ownInquiryCardOf } = await import("./inquiryOwnCard");
    const c = ownInquiryCardOf("customer", "c1", { name:"김고객", dealType:"월세", roomType:"아파트", phone:"01012345678", memo:"private memo" });
    assert.ok(c);
    assert.equal(c.primary, "김고객");
    assert.deepEqual(Object.keys(c).sort(), ["amount","dealType","id","kind","primary","secondary","typeText"]);
    assert.doesNotMatch(JSON.stringify(c), /01012345678|private memo/);
  });
  it("허용된 채팅 복귀만 사용하고 다른 계정·세대의 입력은 복구하지 않는다", async () => {
    const { safeChatReturn, rememberChatReturn, takeChatReturn } = await import("./inquiryOwnCard");
    const path = `/chat/new?kind=customer&base=c1&target=${PID_P}`;
    assert.equal(safeChatReturn(path), path);
    assert.equal(safeChatReturn(`/chat/${THREAD}`), `/chat/${THREAD}`);
    assert.equal(safeChatReturn(path + "&kind=property"), null);
    assert.equal(safeChatReturn(path.replace(PID_P, PID_C)), null);
    assert.equal(safeChatReturn("//example.com"), null);
    rememberChatReturn("u1", 1, path, "draft", 25);
    assert.equal(takeChatReturn("u2", 1, path), null);
    rememberChatReturn("u1", 1, path, "draft", 25);
    assert.equal(takeChatReturn("u1", 2, path), null);
    rememberChatReturn("u1", 1, path, "draft", 25);
    assert.equal(takeChatReturn("u1", 1, path)?.draft, "draft");
    assert.equal(takeChatReturn("u1", 1, path), null);
  });
  it("준비 API는 읽기 전용이며 생성 POST는 메시지·요청 ID를 요구한다", () => {
    const prepare = readFileSync(new URL("../app/api/property-inquiries/prepare/route.ts", import.meta.url), "utf8");
    const create = readFileSync(new URL("../app/api/property-inquiries/route.ts", import.meta.url), "utf8");
    const matches = readFileSync(new URL("../components/NetworkMatchSection.tsx", import.meta.url), "utf8");
    assert.match(prepare, /resolveInquiryTarget/);
    assert.doesNotMatch(prepare, /\.rpc\(|\.insert\(|\.update\(|\.upsert\(|createInquiry/);
    assert.match(create, /!input\.message\s*\|\|\s*!input\.clientRequestId/);
    assert.match(matches, /prepareInquiry\(/);
    assert.doesNotMatch(matches, /createInquiry\(/);
  });
});

describe("[J] 채팅 매칭 상세·재진입", () => {
  const agency = { name: "한결공인중개사", phone: null };
  type Side = import("./inquiryMatchCards").InquiryMatchSide;
  type Property = import("./publicNetworkMatch").PublicNetworkProperty;
  type Customer = import("./publicNetworkMatch").PublicNetworkCustomer;
  const prop = (over: Partial<Property> = {}): Property => ({
    publicId: "", roomType: "투룸", buildingKind: null, dealType: "전세", deposit: 32000, monthlyRent: null, region: "서울 강남구 역삼동",
    areaBand: null, roomCount: 2, bathroomCount: 1, maintenanceFee: 7, maintenanceIncludes: ["수도"], options: [], parking: "유", elevator: true, petAllowed: null,
    moveInLabel: "협의 가능", agency, registeredDate: "2026-12-10", ...over,
  });
  const cust = (over: Partial<Customer> = {}): Customer => ({
    publicId: "", roomType: "투룸", buildingKind: null, dealType: "전세", deposit: { from: 30000, to: 35000 }, monthlyRent: { from: null, to: null },
    areaBand: null, roomCount: 2, bathroomCount: 1, moveInLabel: "1월", preferredRegions: ["서울 강남구 역삼동"],
    wantsParking: null, wantsElevator: null, hasPet: null, agency, registeredDate: "2026-12-10", ...over,
  });
  const side = (owner: "mine" | "other", kind: "customer" | "property", item: Side["item"]): Side => ({ owner, kind, item });
  const own = (kind: "customer" | "property") => ({ kind, id: "x1", dealType: "전세", typeText: "투룸", primary: "김하늘", secondary: "예시빌라 302호", amount: "3억" });
  const memStore = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
  };

  it("상세 값 순서: 매물 금액→관리비→방→입주, 고객 보증금→선호지역→방→입주(월세는 금액 라벨 유지)", async () => {
    const { matchDetailRows } = await import("./inquiryMatchCards");
    assert.deepEqual(matchDetailRows(side("other", "property", prop())).map((r) => r.label), ["금액", "관리비", "방 · 화장실", "입주 가능"]);
    assert.deepEqual(matchDetailRows(side("mine", "customer", cust())).map((r) => r.label), ["보증금", "선호지역", "방 · 화장실", "입주희망"]);
    assert.equal(matchDetailRows(side("mine", "customer", cust({ dealType: "월세" })))[0].label, "금액");
    // 금액 행도 다른 행처럼 label/value만 가진다(강조 속성 없음)
    for (const r of [...matchDetailRows(side("other", "property", prop())), ...matchDetailRows(side("mine", "customer", cust()))]) {
      assert.deepEqual(Object.keys(r).sort(), ["label", "value"]);
    }
    // 값이 없는 행(관리비 미입력·입주 미입력)은 만들지 않는다
    const sparse = matchDetailRows(side("other", "property", prop({ maintenanceFee: null, moveInLabel: null })));
    assert.deepEqual(sparse.map((r) => r.label), ["금액", "방 · 화장실"]);
  });

  it("채팅에서 고객 희망 평수와 매물 등록 평수를 소수점까지 표시하고 원본 정보는 숨긴다", async () => {
    const { matchSideOf, listMatchSide } = await import("./serverInquiryOwnCard");
    const { matchFacts } = await import("./inquiryMatchCards");
    for (const owner of ["mine", "other"] as const) {
      for (const kind of ["customer", "property"] as const) {
        const card = matchSideOf(owner, kind, {
          id: "area-test", user_id: "owner", workspace_id: null, workspace_shared: false,
          network_shared: true, deleted_at: null,
          payload: { roomType: "투룸", dealType: "전세", usableArea: 13.5, address: "서울 강동구 성내동 123-4" },
        }, "중개사무소");
        for (const projection of [card, listMatchSide(card)]) {
          assert.ok(projection);
          assert.equal(matchFacts(projection)[0], kind === "customer" ? "희망 13.5평" : "13.5평");
          assert.doesNotMatch(JSON.stringify(projection), /usableArea|123-4/);
        }
      }
    }
  });

  it("주차비: 내·상대 주차 유 전월세 상세에만 관리비 다음 행, 값 누락은 무료로 추정하지 않는다", async () => {
    const { matchDetailRows } = await import("./inquiryMatchCards");
    const { formatParkingFeeText } = await import("./format");
    const base = { parkingType: "유", dealType: "월세", roomType: "투룸", maintenanceFee: 7, maintenanceIncludes: ["수도"] };
    assert.equal(formatParkingFeeText({ ...base, parkingFeeType: "별도", parkingFee: 5 }), "월 5만원");
    assert.equal(formatParkingFeeText({ ...base, parkingFeeType: "별도", parkingFee: 0 }), "별도 주차비 없음");
    assert.equal(formatParkingFeeText({ ...base, parkingFeeType: "포함" }), "별도 주차비 없음");
    assert.equal(formatParkingFeeText({ ...base, maintenanceIncludes: ["주차"], parkingFee: 5 }), "관리비 포함");
    assert.equal(formatParkingFeeText({ ...base, parkingFeeType: "별도" }), "주차비 미입력");
    assert.equal(formatParkingFeeText({ ...base, parkingFee: "5만" }), "주차비 미입력");
    assert.equal(formatParkingFeeText({ ...base, parkingFee: Number.NaN }), "주차비 미입력");
    assert.equal(formatParkingFeeText({ ...base, parkingFee: -3 }), "주차비 미입력");
    assert.equal(formatParkingFeeText({ ...base, parkingType: "무", parkingFee: 5 }), null);
    assert.equal(formatParkingFeeText({ ...base, dealType: "매매", parkingFee: 5 }), null);
    assert.equal(formatParkingFeeText({ ...base, roomType: "토지", parkingFee: 5 }), null);
    assert.equal(formatParkingFeeText({ ...base, parkingFeeType: "별도", parkingFee: 10000 }), "월 1억원");
    assert.equal(formatParkingFeeText({ ...base, parkingFeeType: "별도", parkingFee: 2.5 }), "주차비 미입력");
    const { matchSideOf, listMatchSide } = await import("./serverInquiryOwnCard");
    const row = (payload: Record<string, unknown>) => ({
      id: "p1", user_id: "u1", workspace_id: null, workspace_shared: true, network_shared: true, deleted_at: null,
      payload: { roomType: "투룸", dealType: "월세", deposit: 1000, monthlyRent: 50, address: "서울 강남구 역삼동 1", maintenanceFee: 7, maintenanceIncludes: ["수도"], parkingType: "유", parkingFeeType: "별도", parkingFee: 5, ...payload },
    }) as unknown as Parameters<typeof matchSideOf>[2];
    for (const owner of ["mine", "other"] as const) {
      const s = matchSideOf(owner, "property", row({}), "예시부동산");
      assert.equal(s.parkingFeeText, "월 5만원");
      assert.deepEqual(matchDetailRows(s).map((r) => r.label).slice(0, 3), ["금액", "관리비", "주차비"]);
      assert.equal(matchDetailRows(s).find((r) => r.label === "주차비")?.value, "월 5만원");
      // 주차 불가 매물에는 문구도 행도 없다
      const none = matchSideOf(owner, "property", row({ parkingType: "무" }), "예시부동산");
      assert.equal(none.parkingFeeText, undefined);
      assert.equal(matchDetailRows(none).some((r) => r.label === "주차비"), false);
      // 목록 투영은 주차비를 싣지 않는다
      assert.equal("parkingFeeText" in (listMatchSide(s) ?? {}), false);
    }
    assert.equal(matchDetailRows({ ...side("mine", "customer", cust()), parkingFeeText: "월 5만원" }).some((r) => r.label === "주차비"), false);
  });

  it("내·상대 카드 모두 대출·보증보험·주차·엘베를 같은 기준으로 보여 주고 3개로 자르지 않는다", async () => {
    const { matchTags } = await import("./inquiryMatchCards");
    const p = prop({ loan: "유", insurance: "무", parking: "무", elevator: false, options: ["에어컨"] });
    for (const owner of ["mine", "other"] as const) {
      const tags = matchTags(side(owner, "property", p));
      assert.deepEqual(tags.map((t) => [t.label, t.text, t.tone]), [
        ["대출", "대출 가능", "yes"], ["보증보험", "보증보험 불가", "no"], ["주차", "주차 불가", "no"], ["엘베", "엘베 없음", "no"], ["옵션", "에어컨", "yes"],
      ]);
      const c = cust({ wantsLoan: "유", wantsInsurance: "무", wantsParking: "무", wantsElevator: null });
      assert.deepEqual(matchTags(side(owner, "customer", c)).map((t) => [t.label, t.tone]), [
        ["대출", "yes"], ["보증보험", "any"], ["주차", "any"], ["엘베", "neutral"],
      ]);
    }
    // 상세: 긍정은 항목명만 보이고 상태는 sr-only, 불가·없음은 보인다
    assert.deepEqual(matchTags(side("other", "property", p)).map((t) => [t.visible, t.hidden]), [
      ["대출", "가능"], ["보증보험 불가", ""], ["주차 불가", ""], ["엘베 없음", ""], ["에어컨", ""],
    ]);
    // 매매는 보증보험·주차 비대상, 토지는 엘베도 없음, 필드가 없는 예전 값은 대출·보증보험을 숨긴다
    assert.deepEqual(matchTags(side("other", "property", prop({ dealType: "매매", loan: "무", insurance: "유" }))).map((t) => t.label), ["대출", "엘베"]);
    assert.deepEqual(matchTags(side("other", "property", prop({ roomType: "토지" }))).map((t) => t.label), []);
    assert.deepEqual(matchTags(side("other", "property", prop())).map((t) => t.label), ["주차", "엘베"]);
    const src = readFileSync("src/components/InquiryMatchCards.tsx", "utf8");
    assert.doesNotMatch(src, /tags\.slice\(0, 3\)|옵션 유/);
  });

  it("목록 투영은 대출·보증보험도 비운다", async () => {
    const { matchSideOf, listMatchSide } = await import("./serverInquiryOwnCard");
    const row = (payload: Record<string, unknown>) => ({
      id: "p9", user_id: "u1", workspace_id: null, workspace_shared: true, network_shared: true, deleted_at: null, payload,
    }) as unknown as Parameters<typeof matchSideOf>[2];
    const full = matchSideOf("other", "property", row({ roomType: "투룸", dealType: "전세", deposit: 3000, loanAvailable: "유", insuranceType: "HUG" }), "업체");
    assert.deepEqual([(full.item as Property).loan, (full.item as Property).insurance], ["유", "유"]);
    const slim = listMatchSide(full)?.item as Property;
    assert.deepEqual([slim.loan, slim.insurance], [null, null]);
    assert.doesNotMatch(JSON.stringify(full), /HUG/);
    const customerFull = matchSideOf("mine", "customer", row({ roomType: "투룸", dealType: "전세", deposit: 3000, loanNeeded: "유", loanType: "디딤돌", insuranceNeeded: "무" }), "업체");
    assert.deepEqual([(customerFull.item as Customer).wantsLoan, (customerFull.item as Customer).wantsInsurance], ["유", "무"]);
    assert.doesNotMatch(JSON.stringify(customerFull), /디딤돌/);
    const slimCustomer = listMatchSide(customerFull)?.item as Customer;
    assert.deepEqual([slimCustomer.wantsLoan, slimCustomer.wantsInsurance], [null, null]);
  });

  it("상세 값에는 협업공유·내 상호·연락처·지도 항목이 없다", async () => {
    const { matchDetailRows } = await import("./inquiryMatchCards");
    const text = JSON.stringify(matchDetailRows(side("other", "property", prop())));
    assert.doesNotMatch(text, /협업공유|공동|지도|0\d{1,2}-?\d{3,4}-?\d{4}/);
    const src = readFileSync("src/components/InquiryMatchCards.tsx", "utf8");
    assert.doesNotMatch(src, /협업공유|등록 업체|tel:|네비|지도/);
  });

  it("내 기록 상세는 최신 카드의 mine 과 같은 종류일 때만 쓴다", async () => {
    const { usableOwnRecord } = await import("./inquiryMatchCards");
    const cards = { mine: side("mine", "property", prop()), other: side("other", "customer", cust()) };
    assert.equal(usableOwnRecord(cards, own("property"))?.kind, "property");
    assert.equal(usableOwnRecord(cards, own("customer")), null); // 종류 불일치
    assert.equal(usableOwnRecord({ mine: null, other: side("other", "customer", cust()) }, own("property")), null); // mine 없음
    assert.equal(usableOwnRecord(undefined, own("property")), null);
    assert.equal(usableOwnRecord(cards, null), null);
  });

  it("접힘은 사용자·방별 불리언만 저장하고 기본은 펼침, 저장소 오류는 기본값", async () => {
    const { readMatchFold, writeMatchFold } = await import("./inquiryMatchCards");
    const s = memStore();
    assert.equal(readMatchFold(s, "u1", "t1"), false);
    writeMatchFold(s, "u1", "t1", true);
    assert.equal(readMatchFold(s, "u1", "t1"), true);
    assert.equal(readMatchFold(s, "u2", "t1"), false); // 다른 사용자
    assert.equal(readMatchFold(s, "u1", "t2"), false); // 다른 방
    assert.deepEqual([...s.m.values()], ["1"]); // 값은 접힘 표시뿐 — 카드·개인정보 없음
    writeMatchFold(s, "u1", "t1", false);
    assert.equal(s.m.size, 0);
    assert.equal(readMatchFold(s, null, "t1"), false);
    const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    assert.equal(readMatchFold(broken, "u1", "t1"), false);
    assert.doesNotThrow(() => writeMatchFold(broken, "u1", "t1", true));
  });

  it("목록 요약은 공개 조건만 사용하고 철회된 쪽을 제외한다", async () => {
    const { matchSummary } = await import("./inquiryMatchCards");
    const mine = side("mine", "property", prop());
    const other = side("other", "customer", cust());
    const lines = matchSummary({ mine, other });
    assert.deepEqual(lines?.map(l => l.owner), ["mine", "other"]);
    assert.doesNotMatch(JSON.stringify(lines), /김하늘|302호|한결|phone/);
    assert.equal(matchSummary({ mine, other: null })?.length, 1);
    assert.equal(matchSummary({ mine: null, other: null }), null);
    assert.equal(matchSummary(undefined), null);
  });

  it("화면 계약: 방·새 문의 화면이 내 기록·재진입 값을 전달하고 최신 전에는 요약만 쓴다", () => {
    const view = readFileSync("src/components/InquiryMatchCards.tsx", "utf8");
    assert.match(view, /phase === "failed"\) return null/); // 최신 실패 시 이전 정보 금지
    assert.match(view, /isListCacheFresh\(/); // 무효화(fetchedAt 0)·시간 초과 목록의 낡은 요약은 쓰지 않는다
    assert.match(view, /MATCH_SUMMARY_TTL_MS/); // 목록·방 요약 모두 최대 5분
    assert.match(view, /newestMatchSummary\(/); // 목록과 방 중 최신 요약만
    assert.match(view, /peekMatchSummaryAt\(/);
    assert.match(view, /phase === "failed" \? undefined/); // 실패 시 목록·방 요약 모두 제거
    assert.match(view, /aria-disabled="true"/); // 요약은 비활성
    assert.match(view, /writeMatchFold\(/);
    const room = readFileSync("src/app/chat/[threadId]/page.tsx", "utf8");
    assert.match(room, /<InquiryMatchCardsView key=\{epoch\}/);
    assert.match(room, /ownRecord=\{thread\?\.ownRecord\}/);
    assert.match(room, /cards=\{thread && latestEff \? thread\.matchCards : undefined\}/);
    const fresh = readFileSync("src/app/chat/new/page.tsx", "utf8");
    assert.match(fresh, /ownRecord=\{prepared\.ownRecord\}/);
  });
});
