import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  INQUIRY_MESSAGE_MAX,
  counterpartId,
  firstMessageConfirmed,
  formatCursor,
  isParticipant,
  isThreadId,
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
    assert.ok(await loadParticipantThread(admin(row), THREAD, "u-cust"));
    assert.ok(await loadParticipantThread(admin(row), THREAD, "u-prop"));
    assert.equal(await loadParticipantThread(admin(row), THREAD, "u-other"), null);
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
  function counterAdmin(contacts: Record<string, unknown>[], failContacts = false) {
    return {
      from(table: string) {
        const q = {
          ids: [] as string[],
          select() { return q; },
          in(_c: string, ids: string[]) { q.ids = ids; return q; },
          then(resolve: (v: unknown) => unknown) {
            if (table === "profiles") {
              return resolve({ data: q.ids.map((id) => ({ id, shop_name: `상호-${id}` })), error: null });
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
    user_id, phone: "0212345678", consent: true, consented_phone: "0212345678", ...over,
  });

  it("동의 ON 은 최신 번호, OFF·번호 변경 후 미동의는 null", async () => {
    const m = await loadCounterparts(
      counterAdmin([
        row("a"),
        row("b", { consent: false, consented_phone: null }),
        row("c", { phone: "0299999999" }),
      ]),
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
