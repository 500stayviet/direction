import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_READ_VIEW,
  INQUIRY_GUIDE_TEXT,
  INQUIRY_PLACEHOLDER,
  INQUIRY_RETENTION_TEXT,
  inquiryGuide,
  retentionNoticeEnabled,
  canDispatchSend,
  canStartSend,
  hasFailedOutbox,
  outboxAdd,
  outboxDropConfirmed,
  outboxFail,
  outboxRemove,
  outboxSending,
  mergeMessages as mergeMessagesFn,
  cooldownSeconds as cooldownSecondsFn,
  validSendResult as validSendResultFn,
  type OutboxItem,
  PHONE_UNDISCLOSED_TEXT,
  REPLY_REMINDER_MS,
  REPLY_REMINDER_TEXT,
  REPLY_REMINDER_TEXT_NO_PHONE,
  latestMessageOf,
  replyReminderText,
  applyReadCheck,
  markReadCheckFailed,
  offsetFromDateHeader,
  phoneStatus,
  readCheckIds,
  readDotState,
  readDotClassName,
  READ_DOT_SIZE_PX,
  READ_DOT_LABEL,
  replyReminderDueAt,
  shouldShowReplyReminder,
  validReadStatuses,
  dropHiddenSince,
  hideAttemptFor,
  hideSnapshotOf,
  removeAfterHide,
  INQUIRY_CLOSED_TEXT,
  INQUIRY_GUIDE_TEXT,
  INQUIRY_PLACEHOLDER,
  INQUIRY_RETENTION_TEXT,
  canSendIn,
  dropExpiredMessages,
  dropExpiredThreads,
  firstClosedThreadId,
  inquiryGuide,
  isExpiredIso,
  retentionNoticeEnabled,
  sortThreadsForList,
  compareMessageKey,
  validMessagePage,
  validSendResult,
  cooldownSeconds,
  draftAfterSend,
  mergeMessages,
  moreResponseIsCurrent,
  appendMessages,
  inquiryFilterBody,
  isNearBottom,
  isChatSendEnter,
  mergeThreadPages,
  phoneToDial,
  prependMessages,
  requestIdForSend,
  scrollTopAfterPrepend,
  threadSummary,
  threadTargetLabel,
  incomingAfter,
  validateDraft,
  type InquiryMessage,
  type InquiryThread,
} from "@/lib/inquiryClient";

const msg = (id: string, mine = false): InquiryMessage => ({ id, mine, body: id, createdAt: "2026-01-01T00:00:00Z" });
const thr = (id: string): InquiryThread => ({
  threadId: id,
  role: "initiator",
  initiatorKind: "customer",
  summary: null,
  createdAt: "",
  lastMessageAt: "",
  lastMessage: null,
  counterpartName: id,
  counterpartPhone: null,
});

describe("inquiryClient", () => {
  it("진입 구분선은 실제 받은 메시지만 가능하고 새 건수는 과거 추가·내 발신을 제외", () => {
    const messages = [msg("a"), msg("b", true), msg("c"), msg("d")];
    const page = { thread: thr("t"), messages, hasMore: false, newestCursor: "d", hasNewer: true };
    assert.equal(validMessagePage({ ...page, firstUnreadId: "a" }, "t", "latest"), true);
    for (const bad of ["b", "other", null]) {
      assert.equal(validMessagePage({ ...page, firstUnreadId: bad }, "t", "latest"), false);
    }
    assert.equal(incomingAfter(messages, "a"), 2);
    assert.equal(incomingAfter(messages, "d"), 0);
    assert.equal(incomingAfter(messages, null), 0);
  });
  it("Enter 전송, Shift+Enter 줄바꿈, 한글 IME 조합 및 보조키는 전송하지 않는다", () => {
    assert.equal(isChatSendEnter({ key: "Enter" }), true);
    for (const event of [
      { key: "Enter", shiftKey: true }, { key: "Enter", isComposing: true },
      { key: "Enter", keyCode: 229 }, { key: "Enter", ctrlKey: true },
      { key: "Enter", altKey: true }, { key: "Enter", metaKey: true }, { key: "a" },
    ]) assert.equal(isChatSendEnter(event), false);
  });
  it("입력은 공백 금지·1000자 제한", () => {
    assert.equal(validateDraft("   ").ok, false);
    assert.equal(validateDraft("a".repeat(1001)).ok, false);
    const ok = validateDraft("  안녕  ");
    assert.ok(ok.ok && ok.body === "안녕");
    assert.equal(validateDraft("a".repeat(1000)).ok, true);
  });

  it("실패 재시도는 같은 본문이면 같은 요청 ID, 본문이 바뀌면 새 ID", () => {
    const first = requestIdForSend(null, "hi", () => "id-1");
    assert.equal(first.id, "id-1");
    assert.equal(requestIdForSend(first, "hi", () => "id-2").id, "id-1");
    assert.equal(requestIdForSend(first, "hello", () => "id-2").id, "id-2");
  });

  it("메시지 병합은 ID 중복 없이 서버 순서를 유지한다", () => {
    const a = [msg("1"), msg("2")];
    assert.deepEqual(appendMessages(a, [msg("2"), msg("3")]).map((m) => m.id), ["1", "2", "3"]);
    assert.equal(appendMessages(a, [msg("1")]), a);
    assert.deepEqual(prependMessages(a, [msg("0"), msg("1")]).map((m) => m.id), ["0", "1", "2"]);
  });

  it("전화 버튼은 최신 조회 성공 + 유효한 번호일 때만", () => {
    const t = { counterpartPhone: "01012345678" };
    assert.equal(phoneToDial(t, true), "01012345678");
    assert.equal(phoneToDial(t, false), null);
    assert.equal(phoneToDial({ counterpartPhone: null }, true), null);
    assert.equal(phoneToDial({ counterpartPhone: "x" }, true), null);
    assert.equal(phoneToDial(null, true), null);
  });

  it("목록 갱신은 새 첫 페이지를 앞에 두고 더 읽은 항목을 유지한다", () => {
    const prev = [thr("a"), thr("b"), thr("c"), thr("d")];
    const m = mergeThreadPages(prev, [thr("n"), thr("a"), thr("b")], "cur-fresh", "cur-prev");
    assert.deepEqual(m.threads.map((t) => t.threadId), ["n", "a", "b", "c", "d"]);
    assert.equal(m.nextCursor, "cur-prev");
    const only = mergeThreadPages([thr("a")], [thr("a")], "cur-fresh", null);
    assert.deepEqual(only.threads.map((t) => t.threadId), ["a"]);
    assert.equal(only.nextCursor, "cur-fresh");
  });

  it("스크롤 판정과 과거 메시지 추가 후 위치 유지", () => {
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 }), true);
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 100, clientHeight: 400 }), false);
    assert.equal(scrollTopAfterPrepend(50, 1000, 1400), 450);
  });

  it("금액 범위는 공란과 0을 구분해 보낸다", () => {
    assert.equal(inquiryFilterBody(null), undefined);
    assert.deepEqual(inquiryFilterBody({ deposit: { min: 0, max: 500 } }), { depositMin: 0, depositMax: 500 });
    assert.deepEqual(inquiryFilterBody({ monthlyRent: { max: 70 } }), { rentMax: 70 });
  });

  it("요약 형태가 다르면 null, 대상 라벨은 방향별", () => {
    assert.equal(threadSummary({ initiatorKind: "customer", summary: { x: 1 } }), null);
    assert.equal(threadTargetLabel({ initiatorKind: "customer", role: "initiator" }), "상대 매물");
    assert.equal(threadTargetLabel({ initiatorKind: "property", role: "recipient" }), "내 고객");
  });

  it("병합은 서버 시각(마이크로초)+ID 순으로 정렬하고 중복을 없앤다", () => {
    const m = (id: string, at: string): InquiryMessage => ({ id, mine: false, body: id, createdAt: at });
    // 같은 밀리초 안에서 마이크로초가 다른 두 메시지 — Date 로 바꾸면 순서가 뒤집힌다
    const a = m("b", "2026-01-01T00:00:00.123456+00:00");
    const b = m("a", "2026-01-01T00:00:00.123789+00:00");
    assert.ok(compareMessageKey(a, b) < 0);
    assert.deepEqual(mergeMessages([b], [a, b]).map((x) => x.id), ["b", "a"]);
    // 같은 시각이면 ID 순
    const c = m("c", "2026-01-01T00:00:00Z");
    const d = m("d", "2026-01-01T00:00:00.000000Z");
    assert.deepEqual(mergeMessages([d], [c]).map((x) => x.id), ["c", "d"]);
    // 과거 페이지는 앞으로, 전송 응답은 사이에 들어가도 순서를 지킨다
    const old = m("z", "2025-12-31T23:59:59Z");
    assert.deepEqual(mergeMessages([c], [old]).map((x) => x.id), ["z", "c"]);
  });

  it("전송 중 새로 쓴 초안은 성공 뒤에도 남긴다", () => {
    assert.equal(draftAfterSend("안녕", "안녕"), "");
    assert.equal(draftAfterSend("안녕 그리고 추가", "안녕"), "안녕 그리고 추가");
  });

  it("429 대기 초는 서버 값을 따르되 1~300초로 제한한다", () => {
    assert.equal(cooldownSeconds(12), 12);
    assert.equal(cooldownSeconds(2.2), 3);
    assert.equal(cooldownSeconds(undefined), 30);
    assert.equal(cooldownSeconds(9999), 300);
  });

  it("더 보기 응답은 커서가 그대로일 때만 반영한다", () => {
    assert.equal(moreResponseIsCurrent("c1", "c1"), true);
    assert.equal(moreResponseIsCurrent("c1", "c2"), false);
    assert.equal(moreResponseIsCurrent("c1", null), false);
  });

  it("목록 갱신 뒤에도 더 읽은 항목과 그 커서를 유지하고, 위치를 못 찾으면 더 읽기를 다시 시작한다", () => {
    const prev = [thr("a"), thr("b"), thr("c")];
    const lost = mergeThreadPages(prev, [thr("x"), thr("y")], "fresh", "old");
    assert.deepEqual(lost.threads.map((t) => t.threadId), ["x", "y"]);
    assert.equal(lost.nextCursor, "fresh");
  });

  it("메시지 페이지는 방 ID·hasMore·커서가 맞을 때만 유효", () => {
    const base = (over: Record<string, unknown> = {}) =>
      ({
        thread: thr("t1"),
        messages: [msg("m1")],
        hasMore: false,
        olderCursor: null,
        newestCursor: "c|1",
        ...over,
      }) as unknown as Parameters<typeof validMessagePage>[0];
    assert.equal(validMessagePage(base(), "t1", "latest"), true);
    assert.equal(validMessagePage(base(), "other", "latest"), false); // 다른 방
    assert.equal(validMessagePage(base({ hasMore: undefined }), "t1", "latest"), false);
    assert.equal(validMessagePage(base({ hasMore: true }), "t1", "latest"), false); // olderCursor 누락
    assert.equal(validMessagePage(base({ hasMore: true, olderCursor: "o|1" }), "t1", "before"), true);
    assert.equal(validMessagePage(base({ newestCursor: null }), "t1", "after"), false); // 커서 누락
    assert.equal(validMessagePage(base({ messages: [], newestCursor: null }), "t1", "latest"), true);
    assert.equal(validMessagePage(base({ hasMore: true }), "t1", "after"), true); // after 는 olderCursor 불필요
    assert.equal(validMessagePage(base({ messages: [{ id: "" }] }), "t1", "latest"), false);
  });

  it("전송 응답은 본문·mine·필수값이 맞아야 성공", () => {
    const ok = { duplicate: false, message: { id: "m", mine: true, body: "hi", createdAt: "2026-01-01T00:00:00Z" } };
    assert.equal(validSendResult(ok, "hi"), true);
    assert.equal(validSendResult({ ...ok, duplicate: undefined }, "hi"), false);
    assert.equal(validSendResult(ok, "other"), false); // 본문 불일치
    assert.equal(validSendResult({ ...ok, message: { ...ok.message, mine: false } }, "hi"), false);
    assert.equal(validSendResult({ duplicate: true, message: { id: "", mine: true, body: "hi", createdAt: "x" } }, "hi"), false);
    assert.equal(validSendResult({ duplicate: false }, "hi"), false);
  });
});

describe("미읽음 필드 검증(8-9 UI)", () => {
  const page = (unreadCount: unknown) =>
    ({
      thread: { ...thr("t1"), unreadCount },
      messages: [],
      hasMore: false,
      newestCursor: null,
    }) as unknown as Parameters<typeof validMessagePage>[0];

  it("unreadCount 는 없거나 0 이상 안전 정수여야 한다", () => {
    assert.equal(validMessagePage(page(undefined), "t1", "latest"), true);
    assert.equal(validMessagePage(page(0), "t1", "latest"), true);
    assert.equal(validMessagePage(page(7), "t1", "latest"), true);
    for (const bad of [-1, 1.5, "3", null, Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(validMessagePage(page(bad), "t1", "latest"), false, String(bad));
    }
  });
});

describe("거래 종료·보관 UI(8-10)", () => {
  const now = new Date("2026-06-30T00:00:00.000Z");
  const DAY = 24 * 60 * 60 * 1000;
  const ago = (days: number, extraMs = 0) => new Date(now.getTime() - days * DAY - extraMs).toISOString();
  const T = (id: string, lastMessageAt: string, closed?: boolean): InquiryThread => ({
    ...thr(id),
    lastMessageAt,
    ...(closed === undefined ? {} : { closed }),
  });

  it("안내·입력 예시 문구와 30일 보관 문구는 스위치가 켜질 때만 붙는다(기본 OFF)", () => {
    assert.equal(INQUIRY_GUIDE_TEXT, "간단한 거래 문의는 채팅으로, 자세한 협의는 전화로 진행해 주세요.");
    assert.equal(INQUIRY_RETENTION_TEXT, "대화 내용은 원칙적으로 작성일로부터 30일 후 삭제됩니다.");
    assert.equal(INQUIRY_PLACEHOLDER, "문의 내용을 입력하세요.");
    assert.equal(inquiryGuide(false), INQUIRY_GUIDE_TEXT);
    assert.equal(inquiryGuide(true), `${INQUIRY_GUIDE_TEXT} ${INQUIRY_RETENTION_TEXT}`);
    for (const v of [undefined, null, "", "false", "1", "TRUE"]) assert.equal(retentionNoticeEnabled(v), false, String(v));
    assert.equal(retentionNoticeEnabled("true"), true);
    assert.equal(retentionNoticeEnabled(), false, "환경 설정이 없으면 OFF");
  });

  it("정확히 30일은 유지하고 그보다 오래되면 만료로 본다", () => {
    assert.equal(isExpiredIso(ago(30), now), false);
    assert.equal(isExpiredIso(ago(30, 1), now), true);
    assert.equal(isExpiredIso("not-a-date", now), true);
  });

  it("열린 방의 메시지 캐시에서 만료분을 빼고 변화가 없으면 같은 배열을 돌려준다", () => {
    const fresh = { ...msg("a"), createdAt: ago(1) };
    const old = { ...msg("b"), createdAt: ago(31) };
    const edge = { ...msg("c"), createdAt: ago(30) };
    assert.deepEqual(dropExpiredMessages([old, edge, fresh], now).map((m) => m.id), ["c", "a"]);
    const same = [edge, fresh];
    assert.equal(dropExpiredMessages(same, now), same);
  });

  it("목록 캐시에서 만료된 방을 뺀다", () => {
    const list = [T("a", ago(1)), T("b", ago(31)), T("c", ago(30))];
    assert.deepEqual(dropExpiredThreads(list, now).map((t) => t.threadId), ["a", "c"]);
    const same = [T("a", ago(1))];
    assert.equal(dropExpiredThreads(same, now), same);
  });

  it("진행 중 방이 위, 종료 방이 아래이며 구역 안은 최근 순이다(페이지가 섞여도 유지)", () => {
    const list = [
      T("c-old", ago(5), true),
      T("a-old", ago(4), false),
      T("c-new", ago(1), true),
      T("a-new", ago(2)), // closed 없음 = 진행 중
    ];
    const sorted = sortThreadsForList(list);
    assert.deepEqual(sorted.map((t) => t.threadId), ["a-new", "a-old", "c-new", "c-old"]);
    assert.equal(firstClosedThreadId(sorted), "c-new");
    assert.equal(firstClosedThreadId(sorted.filter((t) => t.closed !== true)), null);
    assert.equal(firstClosedThreadId(sorted.filter((t) => t.closed === true)), null, "진행 중 구역이 없으면 구분선 없음");
    // 같은 시각이면 ID 로 안정 정렬
    const same = sortThreadsForList([T("a", ago(1)), T("b", ago(1))]);
    assert.deepEqual(same.map((t) => t.threadId), ["b", "a"]);
  });

  it("종료된 방은 전송할 수 없고 복구(closed=false)되면 다시 보낼 수 있다", () => {
    assert.equal(canSendIn(null), false);
    assert.equal(canSendIn({ closed: true }), false);
    assert.equal(canSendIn({ closed: false }), true);
    assert.equal(canSendIn({}), true);
    assert.match(INQUIRY_CLOSED_TEXT, /종료/);
  });

  it("closed 는 있으면 불리언이어야 한다", () => {
    const page = (closed: unknown) =>
      ({ thread: { ...thr("t1"), closed }, messages: [], hasMore: false, newestCursor: null }) as unknown as Parameters<typeof validMessagePage>[0];
    assert.equal(validMessagePage(page(undefined), "t1", "latest"), true);
    assert.equal(validMessagePage(page(true), "t1", "latest"), true);
    for (const bad of ["true", 1, null]) assert.equal(validMessagePage(page(bad), "t1", "latest"), false, String(bad));
  });
});

describe("목록 갱신 병합(8-10 UI 최종)", () => {
  const T2 = (id: string, closed?: boolean): InquiryThread => ({ ...thr(id), ...(closed === undefined ? {} : { closed }) });
  const ids = (r: { threads: InquiryThread[] }) => r.threads.map((t) => t.threadId);

  it("전체 결과를 받았으면(freshNextCursor=null) 읽어 둔 예전 뒤쪽 방을 되살리지 않는다", () => {
    const prev = [T2("a"), T2("b"), T2("c"), T2("d")];
    const r = mergeThreadPages(prev, [T2("a"), T2("b")], null, "cursor-d");
    assert.deepEqual(ids(r), ["a", "b"]);
    assert.equal(r.nextCursor, null);
  });

  it("빈 목록(전부 만료·삭제)도 캐시를 비우고 커서를 없앤다", () => {
    const r = mergeThreadPages([T2("a"), T2("b")], [], null, "cursor-b");
    assert.deepEqual(ids(r), []);
    assert.equal(r.nextCursor, null);
  });

  it("더 불러올 게 남은 경우에는 기존처럼 뒤쪽을 유지하고 이전 커서를 쓴다", () => {
    const prev = [T2("a"), T2("b"), T2("c"), T2("d")];
    const r = mergeThreadPages(prev, [T2("a"), T2("b")], "cursor-b", "cursor-d");
    assert.deepEqual(ids(r), ["a", "b", "c", "d"]);
    assert.equal(r.nextCursor, "cursor-d");
  });

  it("종료로 바뀐 방이 있으면 구역 이동이므로 낡은 뒤쪽·커서를 버리고 새 커서로 다시 시작한다", () => {
    const prev = [T2("a", false), T2("b", false), T2("c", false), T2("d", false)];
    const r = mergeThreadPages(prev, [T2("a", false), T2("b", true)], "cursor-fresh", "cursor-d");
    assert.deepEqual(ids(r), ["a", "b"]);
    assert.equal(r.nextCursor, "cursor-fresh");
  });

  it("복구(종료→진행 중)도 같다", () => {
    const prev = [T2("a", false), T2("x", true), T2("y", true)];
    const r = mergeThreadPages(prev, [T2("a", false), T2("x", false)], "cursor-fresh", "cursor-y");
    assert.deepEqual(ids(r), ["a", "x"]);
    assert.equal(r.nextCursor, "cursor-fresh");
  });

  it("뒤쪽에 있던 방이 새 첫 페이지로 올라왔다면(정렬 이동) 낡은 커서를 재사용하지 않는다", () => {
    const prev = [T2("a"), T2("b"), T2("c"), T2("d")];
    const r = mergeThreadPages(prev, [T2("a"), T2("b"), T2("d")], "cursor-fresh", "cursor-d");
    assert.deepEqual(ids(r), ["a", "b", "d"]);
    assert.equal(r.nextCursor, "cursor-fresh");
  });

  it("구역 변화가 없고 만료만 있으면 병합 뒤 만료 방은 캐시 정리로 빠진다", () => {
    const now = new Date("2026-06-30T00:00:00.000Z");
    const old = { ...T2("c"), lastMessageAt: new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000).toISOString() };
    const fresh = { ...T2("b"), lastMessageAt: new Date(now.getTime() - 1000).toISOString() };
    const a = { ...T2("a"), lastMessageAt: new Date(now.getTime() - 500).toISOString() };
    const r = mergeThreadPages([a, fresh, old], [a, fresh], "cursor-b", "cursor-c");
    assert.deepEqual(ids(r), ["a", "b", "c"], "병합 자체는 뒤쪽을 유지하고");
    assert.deepEqual(ids({ threads: dropExpiredThreads(r.threads, now) }), ["a", "b"], "캐시 정리가 만료 방을 뺀다");
  });
});

describe("내 목록에서 숨기기(8-12 UI)", () => {
  const th = (id: string, lastId: string | null): InquiryThread => ({
    threadId: id,
    role: "initiator",
    initiatorKind: "customer",
    summary: null,
    createdAt: "2026-02-01T00:00:00Z",
    lastMessageAt: "2026-02-01T00:00:00Z",
    lastMessage: lastId ? { id: lastId, mine: false, body: "x", createdAt: "2026-02-01T00:00:00Z" } : null,
    counterpartName: "A",
    counterpartPhone: null,
  });

  it("스냅샷 경계 — 마지막 메시지 ID, 빈 방은 명시적 null", () => {
    assert.equal(hideSnapshotOf(th("t1", "m1")), "m1");
    assert.equal(hideSnapshotOf(th("t1", null)), null);
  });

  it("같은 방·같은 경계의 재시도는 같은 요청 ID, 경계·방이 다르면 새 ID", () => {
    let n = 0;
    const make = () => `id${++n}`;
    const a = hideAttemptFor(null, "t1", "m1", make);
    assert.deepEqual(a, { threadId: "t1", lastMessageId: "m1", id: "id1" });
    assert.equal(hideAttemptFor(a, "t1", "m1", make), a);
    assert.equal(hideAttemptFor(a, "t1", "m2", make).id, "id2");
    assert.equal(hideAttemptFor(a, "t2", "m1", make).id, "id3");
    const empty = hideAttemptFor(null, "t1", null, make);
    assert.equal(hideAttemptFor(empty, "t1", null, make), empty);
    assert.notEqual(hideAttemptFor(empty, "t1", "m1", make).id, empty.id);
  });

  it("hidden=true 일 때만 목록에서 뺀다(replayed 여부와 무관하게 현재 상태 기준)", () => {
    assert.equal(removeAfterHide({ hidden: true }), true);
    assert.equal(removeAfterHide({ hidden: false }), false);
  });

  it("숨김 성공 전에 시작한 조회 응답은 그 방을 되살리지 못하고, 이후 시작한 조회는 그대로 쓴다", () => {
    const list = [th("t1", "m1"), th("t2", "m2")];
    const hidden = new Map([["t1", 3]]);
    assert.deepEqual(dropHiddenSince(list, hidden, 2).map((t) => t.threadId), ["t2"]);
    // 숨김 뒤 시작한 조회(새 메시지·재문의로 돌아온 방 포함)는 서버 결과를 따른다
    assert.equal(dropHiddenSince(list, hidden, 3), list);
    assert.equal(dropHiddenSince(list, new Map(), 0), list);
  });
});

describe("상대 읽음 점·30분 안내(8-13 UI)", () => {
  const msg = (id: string, mine: boolean, createdAt = "2026-02-01T00:00:00.000Z") => ({ id, mine, body: "x", createdAt });

  it("응답 검증 — 요청한 ID 만, 중복·잘못된 형식은 거부", () => {
    assert.equal(validReadStatuses([{ messageId: "A", read: true }], ["a"]), true);
    assert.equal(validReadStatuses([], ["a"]), true);
    assert.equal(validReadStatuses([{ messageId: "b", read: true }], ["a"]), false);
    assert.equal(validReadStatuses([{ messageId: "a", read: true }, { messageId: "a", read: false }], ["a"]), false);
    assert.equal(validReadStatuses([{ messageId: "a", read: "yes" }], ["a"]), false);
    assert.equal(validReadStatuses(null, ["a"]), false);
  });

  it("점 상태 — 조회 전은 checking, 확인 뒤 회색(unread)/초록(read), 오류는 unknown", () => {
    let v = EMPTY_READ_VIEW;
    assert.equal(readDotState(v, "m1"), "checking");
    v = applyReadCheck(v, [{ messageId: "m1", read: false }, { messageId: "m2", read: true }]);
    assert.equal(readDotState(v, "m1"), "unread");
    assert.equal(readDotState(v, "m2"), "read");
    assert.equal(readDotState(v, "m3"), "checking");
  });

  it("읽음 확정은 후속 오류·미확인 응답으로 되돌리지 않고, 미확정만 확인 불가가 된다", () => {
    let v = applyReadCheck(EMPTY_READ_VIEW, [{ messageId: "m1", read: true }, { messageId: "m2", read: false }]);
    v = markReadCheckFailed(v);
    assert.equal(readDotState(v, "m1"), "read");
    assert.equal(readDotState(v, "m2"), "unknown");
    v = applyReadCheck(v, [{ messageId: "m1", read: false }]); // 서버가 (이상하게) 미확인을 줘도 확정 읽음 유지
    assert.equal(readDotState(v, "m1"), "read");
    assert.equal(readDotState(v, "m2"), "unread"); // 성공 응답이 오면 오류 표시 해제
    assert.equal(v.failed, false);
  });

  it("조회 대상 — 내 메시지 중 읽음 미확정만 최신순 100개 이하, 확정 항목은 재조회하지 않는다", () => {
    const list = [msg("a", true), msg("b", false), msg("c", true), msg("d", true)];
    const v = applyReadCheck(EMPTY_READ_VIEW, [{ messageId: "c", read: true }]);
    assert.deepEqual(readCheckIds(list, v), ["d", "a"]);
    const many = Array.from({ length: 150 }, (_, i) => msg(`m${i}`, true));
    assert.equal(readCheckIds(many, EMPTY_READ_VIEW).length, 100);
    assert.equal(readCheckIds(many, EMPTY_READ_VIEW)[0], "m149");
  });

  it("30분 안내 — 29:59 는 아니고 30:00 부터, 마지막 실제 메시지가 내 발신일 때만", () => {
    const t0 = Date.parse("2026-02-01T00:00:00.000Z");
    const open = { closed: false, lastMessage: null };
    const mine = [msg("a", false), msg("b", true, "2026-02-01T00:00:00.000Z")];
    const due = replyReminderDueAt(mine, open, true);
    assert.equal(due, t0 + REPLY_REMINDER_MS);
    assert.equal(shouldShowReplyReminder(due, t0 + REPLY_REMINDER_MS - 1000), false); // 29:59
    assert.equal(shouldShowReplyReminder(due, t0 + REPLY_REMINDER_MS), true); // 30:00
    // 상대 답변이 마지막이면 없음, 새 발신이면 기준이 새 메시지로 이동
    assert.equal(replyReminderDueAt([...mine, msg("c", false, "2026-02-01T00:10:00.000Z")], open, true), null);
    assert.equal(replyReminderDueAt([...mine, msg("d", true, "2026-02-01T00:20:00.000Z")], open, true), t0 + 20 * 60_000 + REPLY_REMINDER_MS);
    assert.equal(replyReminderDueAt([], open, true), null);
  });

  it("종료·조회 실패·방 없음이면 안내 대상이 아니다(최신 서버 상태일 때만)", () => {
    const mine = [msg("b", true)];
    assert.equal(replyReminderDueAt(mine, { closed: true, lastMessage: null }, true), null);
    assert.equal(replyReminderDueAt(mine, { closed: false, lastMessage: null }, false), null);
    assert.equal(replyReminderDueAt(mine, null, true), null);
    assert.equal(shouldShowReplyReminder(null, Date.now()), false);
  });

  it("서버 시각 보정 — Date 헤더와 기기 시각의 차이를 구하고 읽을 수 없으면 null", () => {
    const dev = Date.parse("2026-02-01T00:00:00Z");
    assert.equal(offsetFromDateHeader("Sun, 01 Feb 2026 00:05:00 GMT", dev), 5 * 60_000);
    assert.equal(offsetFromDateHeader(null, dev), null);
    assert.equal(offsetFromDateHeader("nonsense", dev), null);
  });

  it("연락처 — 번호 있으면 dial, 없으면 미공개, 조회 오류는 별도(로그인 번호 대체 없음)", () => {
    assert.deepEqual(phoneStatus({ counterpartPhone: "01012345678" }, true), { kind: "dial", phone: "01012345678" });
    assert.deepEqual(phoneStatus({ counterpartPhone: null }, true), { kind: "undisclosed" });
    assert.deepEqual(phoneStatus({ counterpartPhone: "01012345678" }, false), { kind: "unknown" });
    assert.deepEqual(phoneStatus({ counterpartPhone: "bad" }, true), { kind: "undisclosed" });
    assert.equal(phoneStatus(null, true), null);
    assert.ok(PHONE_UNDISCLOSED_TEXT.length > 0);
  });
});

describe("읽음 점 순환·미응답 안내 정합성(8-13 UI 보완)", () => {
  const mine = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${String(i).padStart(3, "0")}`, mine: true, body: "x", createdAt: `2026-02-01T00:${String(i % 60).padStart(2, "0")}:00.000Z` }));

  it("100개를 넘는 계속 미확인 메시지도 순환하며 모두 조회 기회를 갖는다", () => {
    const list = mine(250);
    let v = EMPTY_READ_VIEW;
    const asked = new Set<string>();
    for (let round = 0; round < 3; round += 1) {
      const ids = readCheckIds(list, v);
      assert.ok(ids.length <= 100);
      ids.forEach((id) => asked.add(id));
      v = applyReadCheck(v, ids.map((messageId) => ({ messageId, read: false })), ids);
    }
    assert.equal(asked.size, 250); // 3번의 배치로 전부 한 번씩
    // 첫 배치는 최신 100개, 그다음은 아직 시도하지 않은 항목이 우선
    assert.equal(readCheckIds(list, EMPTY_READ_VIEW)[0], "m249");
    // 모두 한 번씩 시도한 뒤에는 가장 오래 전에 시도한 것부터 다시 돈다(3회차 배치가 남는 칸을 채운 m249~m200 은 뒤로)
    assert.equal(readCheckIds(list, v)[0], "m199");
    assert.equal(v.round, 3);
  });

  it("새 메시지가 합류하면 시도 전인 새 메시지가 먼저 조회된다", () => {
    const list = mine(150);
    let v = EMPTY_READ_VIEW;
    const first = readCheckIds(list, v);
    v = applyReadCheck(v, first.map((messageId) => ({ messageId, read: false })), first);
    const grown = [...list, { id: "new1", mine: true, body: "x", createdAt: "2026-02-01T05:00:00.000Z" }];
    const next = readCheckIds(grown, v);
    assert.equal(next[0], "new1");
    assert.equal(next.length, 100);
    // 시도 전인 항목(새 1 + 이전에 못 묻힌 50)이 앞 51칸, 이미 시도한 항목은 남는 칸에만
    assert.ok(next.slice(0, 51).every((id) => id === "new1" || Number(id.slice(1)) < 50));
  });

  it("확정 초록은 순환에서 빠지고, 응답에 없는 ID(만료 등)도 시도로 기록되어 굶지 않는다", () => {
    const list = mine(3);
    let v = applyReadCheck(EMPTY_READ_VIEW, [{ messageId: "m002", read: true }], ["m002", "m001"]);
    assert.deepEqual(readCheckIds(list, v), ["m000", "m001"]); // m001 은 응답에 없었지만 시도됨 → 뒤로
    v = applyReadCheck(v, [{ messageId: "m000", read: false }], ["m000"]);
    assert.deepEqual(readCheckIds(list, v), ["m001", "m000"]);
    assert.equal(readDotState(v, "m002"), "read");
    // 실패는 시도 기록·읽음 확정을 바꾸지 않는다
    assert.equal(markReadCheckFailed(v).attempted, v.attempted);
  });

  it("실제 최신 메시지 — 서버 lastMessage 의 상대 답변이 로컬 목록보다 새로우면 안내하지 않는다", () => {
    const m = (id: string, mineFlag: boolean, at: string) => ({ id, mine: mineFlag, body: "x", createdAt: at });
    const local = [m("a", true, "2026-02-01T00:00:00.000000Z")];
    const reply = m("b", false, "2026-02-01T00:10:00.000000Z");
    // after 페이지가 다 도착하지 않아 로컬엔 답변이 없지만 방 요약은 이미 답변을 가리킨다
    assert.equal(latestMessageOf(local, reply), reply);
    assert.equal(replyReminderDueAt(local, { closed: false, lastMessage: reply }, true), null);
    // 방금 보낸 로컬 성공 발신이 오래된 방 요약보다 새로우면 그것이 최신
    const sent = m("c", true, "2026-02-01T01:00:00.000000Z");
    assert.equal(latestMessageOf([...local, sent], reply), sent);
    assert.equal(
      replyReminderDueAt([...local, sent], { closed: false, lastMessage: reply }, true),
      Date.parse("2026-02-01T01:00:00Z") + REPLY_REMINDER_MS
    );
    // 서버 요약도 내 발신이면 그대로 안내 대상
    const mineLast = m("a", true, "2026-02-01T00:00:00.000000Z");
    assert.equal(replyReminderDueAt([], { closed: false, lastMessage: mineLast }, true), Date.parse("2026-02-01T00:00:00Z") + REPLY_REMINDER_MS);
    // 같은 시각(마이크로초 포함)은 ID 순
    assert.equal(latestMessageOf([m("a", true, "2026-02-01T00:00:00.000001Z")], m("b", false, "2026-02-01T00:00:00.000002Z"))?.id, "b");
  });

  it("종료·조회 실패 가드 유지 + 공개 번호가 없으면 전화를 권하지 않는 문구만", () => {
    const m = { id: "a", mine: true, body: "x", createdAt: "2026-02-01T00:00:00.000Z" };
    assert.equal(replyReminderDueAt([m], { closed: true, lastMessage: m }, true), null);
    assert.equal(replyReminderDueAt([m], { closed: false, lastMessage: m }, false), null);
    assert.equal(replyReminderText({ kind: "dial" }), REPLY_REMINDER_TEXT);
    for (const k of ["undisclosed", "unknown"]) assert.equal(replyReminderText({ kind: k }), REPLY_REMINDER_TEXT_NO_PHONE);
    assert.equal(replyReminderText(null), REPLY_REMINDER_TEXT_NO_PHONE);
    assert.ok(!REPLY_REMINDER_TEXT_NO_PHONE.includes("전화"));
    // 30분 경계(번호 없음이어도 판단은 같다)
    const due = replyReminderDueAt([m], { closed: false, lastMessage: m }, true);
    assert.equal(shouldShowReplyReminder(due, Date.parse(m.createdAt) + REPLY_REMINDER_MS - 1), false);
    assert.equal(shouldShowReplyReminder(due, Date.parse(m.createdAt) + REPLY_REMINDER_MS), true);
  });
});

describe("즉시 전송 임시 말풍선(8-15)", () => {
  const msg = (id: string, body: string, mine: boolean, rid?: string, createdAt = "2026-12-09T00:00:00.000001+00:00") => ({
    id,
    body,
    mine,
    createdAt,
    ...(rid ? { clientRequestId: rid } : {}),
  });

  it("전송 즉시 임시 항목이 생기고(서버 응답 전) 확정 메시지 목록은 그대로다", () => {
    const messages = [msg("m1", "안녕", false)];
    const ob = outboxAdd([], "req-aaaaaaaa", "문의드립니다");
    assert.equal(ob.length, 1);
    assert.equal(ob[0].state, "sending");
    assert.equal(messages.length, 1); // 확정 목록(커서·읽음·미읽음·30분 안내 기준)은 변하지 않는다
  });

  it("성공: 임시 항목 제거 + 서버 확정 메시지가 병합된다", () => {
    let ob: OutboxItem[] = outboxAdd([], "req-aaaaaaaa", "문의");
    ob = outboxRemove(ob, "req-aaaaaaaa");
    const merged = mergeMessagesFn([], [msg("m9", "문의", true, "req-aaaaaaaa")]);
    assert.equal(ob.length, 0);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, "m9");
  });

  it("폴링이 먼저 내 메시지를 받으면(요청 ID 일치) 임시 항목을 숨겨 중복 표시하지 않는다", () => {
    const ob = outboxAdd([], "req-aaaaaaaa", "문의");
    const out = outboxDropConfirmed(ob, [msg("m9", "문의", true, "req-aaaaaaaa")]);
    assert.equal(out.length, 0);
  });

  it("동일 본문·비슷한 시각의 별개 전송은 합치지 않는다(요청 ID 로만 판별)", () => {
    let ob = outboxAdd([], "req-aaaaaaaa", "네");
    ob = outboxAdd(ob, "req-bbbbbbbb", "네");
    const out = outboxDropConfirmed(ob, [msg("m1", "네", true, "req-aaaaaaaa")]);
    assert.deepEqual(out.map((o) => o.id), ["req-bbbbbbbb"]);
    // 요청 ID 가 없는 내 메시지(또는 상대 메시지)는 본문이 같아도 합치지 않는다
    assert.equal(outboxDropConfirmed(ob, [msg("m2", "네", true)]).length, 2);
    assert.equal(outboxDropConfirmed(ob, [msg("m3", "네", false, "req-bbbbbbbb")]).length, 2);
  });

  it("실패: 오류가 임시 항목에 남고 같은 본문·같은 요청 ID 로 재시도(sending 복귀)", () => {
    let ob = outboxAdd([], "req-aaaaaaaa", "문의");
    ob = outboxFail(ob, "req-aaaaaaaa", "전송 실패");
    assert.equal(ob[0].state, "failed");
    assert.equal(ob[0].error, "전송 실패");
    ob = outboxSending(ob, "req-aaaaaaaa");
    assert.equal(ob[0].state, "sending");
    assert.equal(ob[0].error, null);
    assert.equal(ob[0].id, "req-aaaaaaaa");
    assert.equal(ob[0].body, "문의");
  });

  it("취소하면 임시 항목이 사라진다", () => {
    const ob = outboxRemove(outboxFail(outboxAdd([], "req-aaaaaaaa", "문의"), "req-aaaaaaaa", "x"), "req-aaaaaaaa");
    assert.equal(ob.length, 0);
  });

  it("같은 요청 ID 를 중복 추가하지 않는다", () => {
    const ob = outboxAdd(outboxAdd([], "req-aaaaaaaa", "문의"), "req-aaaaaaaa", "문의");
    assert.equal(ob.length, 1);
  });

  it("중복 클릭 방지: 진행 중이거나 실패 항목이 남아 있으면 새 전송 불가, 해결되면 가능", () => {
    const sendingOb = outboxAdd([], "req-aaaaaaaa", "문의");
    assert.equal(canStartSend(true, []), false);
    assert.equal(canStartSend(false, []), true);
    const failed = outboxFail(sendingOb, "req-aaaaaaaa", "x");
    assert.equal(hasFailedOutbox(failed), true);
    assert.equal(canStartSend(false, failed), false); // 새 초안 작성은 허용되지만 전송은 막는다
    assert.equal(canStartSend(false, outboxRemove(failed, "req-aaaaaaaa")), true); // 취소·재전송 성공 뒤
  });

  it("429: 대기 초 보정, 409 등 오류는 실패 항목으로 남는다", () => {
    assert.equal(cooldownSecondsFn(12), 12);
    assert.equal(cooldownSecondsFn(undefined), 30);
    assert.equal(cooldownSecondsFn(9999), 300);
    const ob = outboxFail(outboxAdd([], "req-aaaaaaaa", "문의"), "req-aaaaaaaa", "거래가 종료되었습니다");
    assert.equal(hasFailedOutbox(ob), true);
  });

  it("전송 성공 응답 검증은 내 메시지·같은 본문만 인정, clientRequestId 는 선택", () => {
    assert.equal(validSendResultFn({ duplicate: false, message: msg("m1", "문의", true, "req-aaaaaaaa") }, "문의"), true);
    assert.equal(validSendResultFn({ duplicate: false, message: msg("m1", "문의", true) }, "문의"), true);
    assert.equal(validSendResultFn({ duplicate: false, message: msg("m1", "다른", true) }, "문의"), false);
    assert.equal(validSendResultFn({ duplicate: false, message: { ...msg("m1", "문의", true), clientRequestId: 5 } }, "문의"), false);
  });

  it("확정 메시지가 서버 정렬 순서로 병합되고 임시 항목은 목록 뒤에 별도로 남는다", () => {
    const merged = mergeMessagesFn(
      [msg("m1", "a", false, undefined, "2026-12-09T00:00:01.000001+00:00")],
      [msg("m2", "b", true, "req-aaaaaaaa", "2026-12-09T00:00:02.000001+00:00")]
    );
    assert.deepEqual(merged.map((m) => m.id), ["m1", "m2"]);
    const pending = outboxAdd([], "req-bbbbbbbb", "c");
    assert.equal(outboxDropConfirmed(pending, merged).length, 1);
  });
});

describe("전송·재전송 공통 조건(8-15 보완)", () => {
  const ok = { sending: false, cooldown: 0, canSend: true, ready: true };

  it("정상 상태에서만 허용", () => {
    assert.equal(canDispatchSend(ok), true);
  });

  it("진행 중·429 대기·거래 종료·최신 조회 미확정이면 각각 차단", () => {
    assert.equal(canDispatchSend({ ...ok, sending: true }), false);
    assert.equal(canDispatchSend({ ...ok, cooldown: 5 }), false);
    assert.equal(canDispatchSend({ ...ok, canSend: false }), false);
    assert.equal(canDispatchSend({ ...ok, ready: false }), false);
  });

  it("복구되어 정상 조회에 성공하면 다시 허용된다", () => {
    const closed = { ...ok, canSend: false };
    assert.equal(canDispatchSend(closed), false);
    assert.equal(canDispatchSend({ ...closed, canSend: true }), true);
  });

  it("종료 중에도 실패 항목·요청 ID·본문은 유지되어 복구 후 같은 ID 로 재시도 가능", () => {
    const ob = outboxFail(outboxAdd([], "req-aaaaaaaa", "문의"), "req-aaaaaaaa", "거래가 종료되었습니다");
    assert.equal(canDispatchSend({ ...ok, canSend: false }), false);
    assert.equal(ob[0].id, "req-aaaaaaaa");
    assert.equal(ob[0].body, "문의");
    assert.equal(outboxSending(ob, "req-aaaaaaaa")[0].id, "req-aaaaaaaa");
  });

  it("실패 항목이 있으면 새 전송은 막히지만 초안 작성은 영향 없음(canStartSend 와 함께 사용)", () => {
    const failed = outboxFail(outboxAdd([], "req-aaaaaaaa", "문의"), "req-aaaaaaaa", "x");
    assert.equal(canStartSend(false, failed), false);
    assert.equal(canDispatchSend(ok), true);
  });
});

describe("채팅 표시·안내(8-18)", () => {
  it("입력 placeholder 는 짧은 문구, 긴 상담 안내를 넣지 않는다", () => {
    assert.equal(INQUIRY_PLACEHOLDER, "문의 내용을 입력하세요.");
    assert.ok(INQUIRY_PLACEHOLDER.length <= 20);
  });

  it("공개 안내 문구와 30일 보관 문구·환경변수 스위치는 그대로다", () => {
    assert.equal(INQUIRY_GUIDE_TEXT, "간단한 거래 문의는 채팅으로, 자세한 협의는 전화로 진행해 주세요.");
    assert.equal(INQUIRY_RETENTION_TEXT, "대화 내용은 원칙적으로 작성일로부터 30일 후 삭제됩니다.");
    assert.equal(retentionNoticeEnabled(undefined), false);
    assert.equal(retentionNoticeEnabled("true"), true);
    assert.equal(inquiryGuide(false), INQUIRY_GUIDE_TEXT);
    assert.equal(inquiryGuide(true), `${INQUIRY_GUIDE_TEXT} ${INQUIRY_RETENTION_TEXT}`);
  });
});

describe("읽음 점 표시(8-18 보완)", () => {
  const states = ["checking", "unread", "read", "unknown"] as const;

  it("상태별 클래스가 서로 달라 구분되고 크기는 10px", () => {
    const set = new Set(states.map((st) => readDotClassName(st)));
    assert.equal(set.size, 4);
    assert.equal(READ_DOT_SIZE_PX, 10);
    for (const st of states) assert.ok(readDotClassName(st).includes("h-2.5 w-2.5"), st);
  });

  it("확인 중은 은은한 펄스(움직임 줄이기 시 정지)와 보이는 회색, 투명 배경이 아니다", () => {
    const c = readDotClassName("checking");
    assert.ok(c.includes("bg-gray-200"));
    assert.ok(c.includes("animate-pulse") && c.includes("motion-reduce:animate-none"));
    assert.ok(!c.includes("bg-transparent"));
  });

  it("미읽음은 회색, 읽음은 초록, 조회 실패는 앰버 테두리로 구분(미읽음으로 단정하지 않음)", () => {
    assert.ok(readDotClassName("unread").includes("bg-gray-300"));
    assert.ok(readDotClassName("read").includes("bg-emerald-400"));
    const u = readDotClassName("unknown");
    assert.ok(u.includes("border-amber-300") && !u.includes("bg-gray-300") && !u.includes("bg-emerald-400"));
    assert.ok(!u.includes("animate-pulse"));
  });

  it("지연→정상→실패→읽음 전이: 확정 초록은 이후 오류·재조회에도 유지", () => {
    let v = EMPTY_READ_VIEW;
    assert.equal(readDotState(v, "M1"), "checking"); // 서버 전송 성공 직후(조회 전)
    v = applyReadCheck(v, [{ messageId: "m1", read: false }]);
    assert.equal(readDotState(v, "m1"), "unread");
    v = markReadCheckFailed(v);
    assert.equal(readDotState(v, "m1"), "unknown"); // 실패는 미읽음으로 단정하지 않음
    v = applyReadCheck(v, [{ messageId: "m1", read: true }]);
    assert.equal(readDotState(v, "m1"), "read");
    v = markReadCheckFailed(v);
    assert.equal(readDotState(v, "m1"), "read"); // 확정 읽음 유지
    assert.equal(readDotState(v, "m2"), "unknown");
  });

  it("접근성 이름은 상태마다 다르고 확인 중은 '확인 중'을 포함", () => {
    assert.equal(new Set(states.map((st) => READ_DOT_LABEL[st])).size, 4);
    assert.ok(READ_DOT_LABEL.checking.includes("확인 중"));
  });
});

describe("채팅 목록 검색·양쪽 협업 카드(PLAN R)", () => {
  const propItem = (over: Record<string, unknown> = {}) => ({
    publicId: "", roomType: "원룸", buildingKind: null, dealType: "월세", deposit: 1000, monthlyRent: 60, maintenanceFee: 7,
    areaBand: "10평 미만", roomCount: 1, bathroomCount: 1, moveInLabel: "협의 가능", region: "서울 강남구 역삼동", options: [],
    maintenanceIncludes: [], parking: "유", elevator: true, petAllowed: null, agency: { name: "한결공인중개사", phone: null },
    registeredDate: "2026-12-12", ...over,
  });
  const custItem = (over: Record<string, unknown> = {}) => ({
    publicId: "", roomType: "원룸", buildingKind: null, dealType: "월세", deposit: { from: 1000, to: 1000 }, monthlyRent: { from: 60, to: 70 },
    areaBand: "10평 미만", roomCount: 1, bathroomCount: 1, moveInLabel: "협의 가능", preferredRegions: ["서울 강남구 논현동"],
    wantsParking: null, wantsElevator: null, hasPet: null, agency: { name: "늘봄공인중개사", phone: null }, registeredDate: "2026-12-10", ...over,
  });
  const own = { kind: "customer" as const, id: "c1", dealType: "월세", typeText: "원룸", primary: "김민수", secondary: "논현동", amount: "보 1,000 / 월 60" };
  type Cards = import("./inquiryMatchCards").InquiryMatchCards;
  type Th = {
    threadId: string; role: "initiator" | "recipient"; initiatorKind: "customer" | "property"; counterpartName: string;
    ownRecord?: typeof own | null; matchCards?: Cards;
  };
  const cards = (): Cards => ({
    mine: { owner: "mine", kind: "customer", item: custItem() },
    other: { owner: "other", kind: "property", item: propItem() },
  } as unknown as Cards);
  const thread = (over: Partial<Th> = {}): Th => ({
    threadId: "t1", role: "initiator", initiatorKind: "customer", counterpartName: "한결공인중개사",
    ownRecord: own, matchCards: cards(), ...over,
  });

  it("카드 응답 검증: 소유 표시·종류·한 쌍 규칙을 지키고 null(공개 해제)은 허용한다", async () => {
    const { isInquiryMatchCards } = await import("./inquiryMatchCards");
    assert.equal(isInquiryMatchCards(cards()), true);
    assert.equal(isInquiryMatchCards({ mine: cards().mine, other: null }), true);
    assert.equal(isInquiryMatchCards({ mine: null, other: null }), true);
    assert.equal(isInquiryMatchCards({ mine: cards().other, other: cards().mine }), false); // 소유 표시 불일치
    assert.equal(isInquiryMatchCards({ mine: cards().mine, other: { ...cards().mine, owner: "other" } }), false); // 같은 종류 두 장
    assert.equal(isInquiryMatchCards({ mine: { owner: "mine", kind: "x", item: {} }, other: null }), false);
    assert.equal(isInquiryMatchCards({ mine: cards().mine }), false);
  });

  it("목록 두 줄은 내→상대 순서이며 공개 해제는 복원하지 않고, 보강 실패(pending)와 구분한다", async () => {
    const { threadMatchLines } = await import("./inquiryMatchCards");
    const [m, o] = threadMatchLines(thread());
    assert.deepEqual([m.owner, m.label, m.state, o.owner, o.label, o.state], ["mine", "내 고객", "ok", "other", "상대 매물", "ok"]);
    const gone = threadMatchLines(thread({ matchCards: { mine: cards().mine, other: null } }));
    assert.equal(gone[1].state, "gone");
    assert.equal(gone[1].amount, ""); // 스냅샷 금액으로 되살리지 않는다
    const pending = threadMatchLines(thread({ matchCards: undefined }));
    assert.equal(pending[0].dealType, "월세"); // 내 정보는 ownRecord 로 계속 표시
    assert.equal(pending[1].state, "pending");
  });

  it("검색: 상호·내 고객명/주소·공개 지역·유형·거래·라벨, 공백·쉼표 무시, 상대 비공개 값은 대상이 아니다", async () => {
    const { filterThreadsBySearch } = await import("./inquiryMatchCards");
    const a = thread();
    const b = thread({
      threadId: "t2", counterpartName: "온유부동산", ownRecord: { ...own, primary: "이서윤", secondary: "잠실동" },
      matchCards: {
        mine: cards().mine,
        other: { owner: "other", kind: "property", item: propItem({ region: "서울 송파구 잠실동", dealType: "전세", roomType: "아파트" }) } as unknown as Cards["other"],
      },
    });
    const all = [a, b];
    const ids = (q: string) => filterThreadsBySearch(all, q).map((t) => t.threadId);
    assert.equal(filterThreadsBySearch(all, "  "), all); // 빈 검색은 같은 배열
    assert.deepEqual(ids("한결"), ["t1"]);
    assert.deepEqual(ids("김민수"), ["t1"]); // 내 고객명
    assert.deepEqual(ids("이 서 윤"), ["t2"]);
    assert.deepEqual(ids("잠실"), ["t2"]); // 공개 지역·내 주소
    assert.deepEqual(ids("역삼"), ["t1"]);
    assert.deepEqual(ids("전세"), ["t2"]);
    assert.deepEqual(ids("아파트"), ["t2"]);
    assert.deepEqual(ids("내고객").sort(), ["t1", "t2"]);
    assert.deepEqual(ids("상대 매물").sort(), ["t1", "t2"]);
    assert.deepEqual(ids("01012345678"), []); // 번호 같은 값은 데이터에 없다
    // 공개 해제된 상대의 지역은 검색 대상에서 빠진다
    const revoked = thread({ matchCards: { mine: cards().mine, other: null } });
    assert.deepEqual(filterThreadsBySearch([revoked], "역삼").length, 0);
    assert.deepEqual(filterThreadsBySearch([revoked], "한결").length, 1); // 상호는 유지
  });

  it("경량 delta 만 이전 카드를 잇고, 성공 응답(해제 null 포함)은 그대로 반영한다", async () => {
    const { keepEnrichment, threadMatchLines, filterThreadsBySearch } = await import("./inquiryMatchCards");
    const prev = thread();
    const failed: Th = { ...prev, matchCards: undefined, ownRecord: undefined };
    const kept = keepEnrichment(prev, failed);
    assert.equal(kept.matchCards, prev.matchCards);
    assert.equal(kept.ownRecord, prev.ownRecord);
    const revoked: Th = { ...prev, matchCards: { mine: prev.matchCards?.mine ?? null, other: null } };
    assert.equal(keepEnrichment(prev, revoked), revoked); // 철회는 즉시 반영
    assert.equal(keepEnrichment({ ...prev, threadId: "other" }, failed), failed); // 다른 방 값은 쓰지 않는다
    // 최신 전체 응답의 보강 실패는 이전 상대 카드로 채우지 않는다 — 표시는 pending, 검색에서 제외
    assert.deepEqual(threadMatchLines({ ...failed }).map((l) => l.state), ["pending", "pending"]);
    assert.equal(filterThreadsBySearch([failed], "역삼").length, 0);
    // 확인된 철회는 gone
    assert.equal(threadMatchLines(revoked)[1].state, "gone");
  });

  it("준비·목록 응답 검증이 카드 형식 오류를 성공으로 받지 않는다", async () => {
    const { validMessagePage } = await import("./inquiryClient");
    const page = (matchCards: unknown) => ({
      thread: { threadId: "t1", counterpartName: "x", matchCards }, messages: [], hasMore: false, newestCursor: null,
    });
    assert.equal(validMessagePage(page(cards()) as never, "t1", "latest"), true);
    assert.equal(validMessagePage(page(undefined) as never, "t1", "latest"), true); // 보강 실패는 방 조회를 막지 않는다
    assert.equal(validMessagePage(page({ mine: 1, other: null }) as never, "t1", "latest"), false);
  });

  it("화면 계약: 목록은 숨기기 상시 버튼 없이 스와이프·키보드 유지, 검색은 조합·디바운스·기존 커서 사용", async () => {
    const { readFileSync } = await import("node:fs");
    const list = readFileSync("src/app/chat/page.tsx", "utf8");
    assert.doesNotMatch(list, /대화를 내 목록에서 숨기기/); // 상시 숨기기 버튼 제거
    assert.match(list, /onSwipeLeft=\{\(\) => setPendingHide\(t\)\}/);
    assert.match(list, /onSwipeRight=\{\(\) => setPendingHide\(t\)\}/);
    assert.match(list, /e\.key === "Delete"/);
    assert.match(list, /onCompositionEnd/);
    assert.match(list, /SEARCH_DEBOUNCE_MS/);
    assert.match(list, /searchPages\.current >= SEARCH_MAX_PAGES/); // 무한 요청 차단
    assert.match(list, /void loadMoreRef\.current\(\)/); // 기존 더 보기 경로만 사용
    assert.equal((list.match(/listThreads\(/g) ?? []).length, 2); // 신규 조회 경로를 만들지 않는다
    assert.match(list, /truncate/); // 마지막 메시지 한 줄 말줄임
    assert.doesNotMatch(list, /line-clamp-2/);
  });

  it("화면 계약: 카드 컴포넌트는 전화·길안내·채팅·제외 동작이 없고 모달은 현재 카드에서 파생된다", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/InquiryMatchCards.tsx", "utf8");
    assert.doesNotMatch(src, /tel:|PhoneLink|PhoneHandsetIcon|채팅 문의|매칭에서 제외|navi|길안내/i);
    assert.match(src, /const detail = phase === "latest" && cards && selected \? cards\[selected\] : null/); // 철회 시 즉시 닫힘
    assert.match(src, /!w-\[84%\] !max-w-\[326px\]/);
    assert.match(src, /showClose/);
    const header = readFileSync("src/components/InquiryOwnMiniCard.tsx", "utf8");
    assert.match(header, /InquiryHeaderActions/); // 헤더 전화·안내는 유지
  });

  it("화면 계약: 방 화면은 입력 렌더 억제·증분 관찰·모달 중 읽음 보류·실제 크기 변경 대응을 쓴다", async () => {
    const { readFileSync } = await import("node:fs");
    const room = readFileSync("src/app/chat/[threadId]/page.tsx", "utf8");
    assert.match(room, /const ThreadMessages = memo\(/);
    assert.match(room, /<ThreadMessages messages=\{shownMessages\} readView=\{readView\} boundary=\{boundary\} \/>/);
    assert.match(room, /!matchModalOpen\.current && canMarkRead/); // 모달 뒤 새 메시지는 읽음 처리하지 않는다
    assert.match(room, /observedRef/); // 관찰 대상 증분 갱신
    assert.equal((room.match(/new IntersectionObserver\(/g) ?? []).length, 1);
    assert.match(room, /new ResizeObserver\(/);
    assert.doesNotMatch(room, /setTimeout\(\(\) => \{\s*const el = scrollRef\.current;[\s\S]{0,80}250/); // 250ms 강제 이동 제거
    assert.doesNotMatch(room, /onFocus=/);
    assert.match(room, /data-testid="chat-new-message"/);
    assert.match(room, /loadOlder\(\)/); // 이전 메시지 기존 버튼 유지
    assert.doesNotMatch(room, /setInterval\([^)]*refresh/); // 신규 폴링 없음
    const fresh = readFileSync("src/app/chat/new/page.tsx", "utf8");
    assert.match(fresh, /readOnly=\{sending\}/);
    assert.doesNotMatch(fresh, /disabled=\{sending\} value=/);
    assert.match(fresh, /useVisiblePolling\(refresh, 5000, true\)/); // 5초 준비 재검증 유지
  });
});
