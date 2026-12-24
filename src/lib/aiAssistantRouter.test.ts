import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AI_EXAMPLES, AI_EXAMPLE_GROUPS, pickAiExamples, AI_NAV_TARGETS, navTarget } from "./aiAssistantActions";
import { normalizeAiText, routeAiText, suggestActions } from "./aiAssistantRouter";

function go(text: string) {
  const r = routeAiText(text);
  assert.equal(r.kind, "navigate", `${text} → ${r.kind}`);
  return r.kind === "navigate" ? r.targetId : "";
}

describe("aiAssistantRouter 이동", () => {
  const cases: [string, string][] = [
    ["고객 목록 보여줘", "customers"],
    ["고객목록보여줘", "customers"],
    ["고 객 목 록 보여 줘", "customers"],
    ["고객 화면으로 이동해줘", "customers"],
    ["고객 등록 화면으로 이동해줘", "customers-new"],
    ["고객 추가할래", "customers-new"],
    ["새 고객 만들어줘", "customers-new"],
    ["매물 목록 보여줘", "properties"],
    ["매물 등록 페이지로 이동해줘", "properties-new"],
    ["매물등록페이지로이동해줘", "properties-new"],
    ["매물 등록해줘!", "properties-new"],
    ["일정 화면 열어줘", "schedules"],
    ["일정 등록 화면 열어줘", "schedules-new"],
    ["등록된 일정 보여줘", "schedules"],
    ["뉴스 보여줘", "news"],
    ["시행 법령 보여줘", "legal"],
    ["홈으로 가줘", "home"],
    ["메인 화면으로", "home"],
    ["사용설명 보여줘", "guide"],
  ];
  for (const [text, id] of cases) {
    it(`${text} → ${id}`, () => assert.equal(go(text), id));
  }

  it("이동 경로는 목록에 있는 고정값만 나온다", () => {
    const hrefs = new Set(AI_NAV_TARGETS.map((t) => t.href));
    for (const [text] of cases) {
      const r = routeAiText(text);
      if (r.kind === "navigate") assert.ok(hrefs.has(r.href));
    }
  });
});

describe("aiAssistantRouter 일정 조회", () => {
  const q = (text: string) => {
    const r = routeAiText(text);
    return r.kind === "schedule" ? { offset: r.offset, read: r.read } : r.kind;
  };

  it("오늘·내일·모레 일정을 날짜로 알아듣는다", () => {
    assert.deepEqual(q("오늘 일정 어떻게 돼?"), { offset: 0, read: false });
    assert.deepEqual(q("오늘일정알려줘"), { offset: 0, read: false });
    assert.deepEqual(q("내일 일정 보여줘"), { offset: 1, read: false });
    assert.deepEqual(q("모레 일정 있어?"), { offset: 2, read: false });
    assert.deepEqual(q("내일모레 일정 알려줘"), { offset: 2, read: false });
    assert.deepEqual(q("내일 스케줄 뭐야"), { offset: 1, read: false });
  });

  it("읽어 달라고 하면 read 가 켜지고, 날짜가 없으면 오늘로 본다", () => {
    assert.deepEqual(q("내일 일정 읽어줘"), { offset: 1, read: true });
    assert.deepEqual(q("오늘 일정 들려줘"), { offset: 0, read: true });
    assert.deepEqual(q("일정 읽어줘"), { offset: 0, read: true });
  });

  it("등록 말이나 다른 화면 말이 섞이거나 날짜가 둘이면 조회로 보지 않는다", () => {
    assert.notEqual(q("내일 일정 등록해줘"), { offset: 1, read: false });
    assert.equal(routeAiText("내일 일정 등록해줘").kind, "agendaPick");
    // 날짜가 있으면 "내일 고객 일정"처럼 고객 말이 섞여도 일정 조회다(되묻지 않는다)
    assert.equal(routeAiText("내일 고객 일정 보여줘").kind, "schedule");
    assert.equal(routeAiText("내일 뉴스 일정 보여줘").kind, "choose");
    assert.equal(routeAiText("오늘 내일 일정 보여줘").kind, "navigate");
    // 날짜 없이 "일정 화면 열어줘"는 화면 이동
    assert.equal(routeAiText("일정 화면 열어줘").kind, "navigate");
  });
});

describe("aiAssistantRouter 고객·매물 검색", () => {
  const search = (text: string) => {
    const r = routeAiText(text);
    assert.equal(r.kind, "search", `${text} → ${r.kind}`);
    return r.kind === "search" ? { target: r.target, words: r.words } : { target: "", words: [] as string[] };
  };

  it("대상과 찾을 단어를 뽑는다", () => {
    assert.deepEqual(search("김철수 고객 찾아줘"), { target: "customer", words: ["김철수"] });
    assert.deepEqual(search("성내동 매물 보여줘"), { target: "property", words: ["성내동"] });
    assert.deepEqual(search("강동구 원룸 매물 찾아줘"), { target: "property", words: ["강동구", "원룸"] });
    assert.deepEqual(search("010-1234 고객 찾아줘"), { target: "customer", words: ["010-1234"] });
    assert.deepEqual(search("김철수고객찾아줘"), { target: "customer", words: ["김철수"] });
    assert.deepEqual(search("김철수 고객 있어요"), { target: "customer", words: ["김철수"] });
  });

  it("대상을 말하지 않아도 '찾아'가 있으면 고객과 매물을 함께 찾는다", () => {
    assert.deepEqual(search("김철수 찾아줘"), { target: "both", words: ["김철수"] });
  });

  it("찾을 단어가 없는 말은 검색이 아니라 이동이다", () => {
    for (const text of ["고객 목록 보여줘", "고객 보여줘", "매물 목록 알려줘"]) {
      assert.equal(routeAiText(text).kind, "navigate", text);
    }
  });

  it("등록·일정·사용법·삭제 같은 말은 검색으로 보지 않는다", () => {
    assert.equal(routeAiText("매물 등록해줘").kind, "navigate");
    assert.equal(routeAiText("내일 일정 알려줘").kind, "schedule");
    assert.equal(routeAiText("김철수 일정 보여줘").kind, "navigate");
    assert.equal(routeAiText("사용법 알려줘").kind, "help");
    assert.equal(routeAiText("고객 삭제해줘").kind, "refuse");
    assert.equal(routeAiText("뉴스 보여줘").kind, "navigate");
  });

  it("전화번호·주소·전화 걸기·네비를 함께 말하면 찾을 단어에서 빼고 요청을 따로 담는다", () => {
    const ask = (text: string) => {
      const r = routeAiText(text);
      assert.equal(r.kind, "search", `${text} → ${r.kind}`);
      return r.kind === "search" ? r : null;
    };
    const phone = ask("김철수 전화번호 알려줘")!;
    assert.deepEqual([phone.target, phone.words, phone.ask.phone], ["customer", ["김철수"], true]);
    const call = ask("김철수한테 전화걸어줘")!;
    assert.deepEqual([call.target, call.words, call.ask.call, call.ask.phone], ["customer", ["김철수"], true, false]);
    const navi = ask("성내동 매물 네비 켜줘")!;
    assert.deepEqual([navi.target, navi.words, navi.ask.navi], ["property", ["성내동"], true]);
    const addr = ask("성내동 매물 주소 알려줘")!;
    assert.deepEqual([addr.target, addr.words, addr.ask.address], ["property", ["성내동"], true]);
  });

  it("누구·어느 매물인지 없으면 되묻고, 전화는 자동으로 걸지 않는다", () => {
    for (const text of ["전화걸어줘", "전화번호 알려줘"]) {
      const r = routeAiText(text);
      assert.equal(r.kind, "ask", text);
      assert.ok(r.kind === "ask" && r.say.includes("김철수 전화번호"), text);
    }
    for (const text of ["네비 켜줘", "길안내 해줘", "어디 얼마 매물 네비 켜줘"]) {
      const r = routeAiText(text);
      assert.equal(r.kind, "ask", text);
      assert.ok(r.kind === "ask" && r.say.includes("매물"), text);
    }
  });

  it("날짜가 있는 일정 질문은 고객·전화번호를 섞어 말해도 일정 조회로 읽어 준다", () => {
    for (const text of ["내일 일정 고객 누구 전화번호 뭐야", "내일 일정 고객 전화번호 알려줘"]) {
      const r = routeAiText(text);
      assert.deepEqual(r.kind === "schedule" ? [r.offset, r.read] : null, [1, true], text);
    }
  });

  it("고객과 매물을 둘 다 말하면 어느 쪽을 열지 되묻는다", () => {
    assert.equal(routeAiText("고객이랑 매물 보여줘").kind, "choose");
  });
});

describe("aiAssistantRouter 그 밖", () => {
  it("요일·다음 주 요일·날짜로 하루 일정을 조회한다(오늘 2026-12-23 수요일)", () => {
    const NOW = new Date("2026-12-23T03:00:00Z");
    const q = (text: string) => {
      const r = routeAiText(text, [], NOW);
      return r.kind === "schedule" ? { offset: r.offset, read: r.read } : r.kind;
    };
    assert.deepEqual(q("오늘 일정 알려줘"), { offset: 0, read: false });
    assert.deepEqual(q("모레 일정 알려줘"), { offset: 2, read: false });
    assert.deepEqual(q("금요일 일정 알려줘"), { offset: 2, read: false });
    assert.deepEqual(q("화요일 일정 알려줘"), { offset: 6, read: false });
    assert.deepEqual(q("다음 주 화요일 일정 알려줘"), { offset: 6, read: false });
    assert.deepEqual(q("다음주 월요일 일정 읽어줘"), { offset: 5, read: true });
    assert.deepEqual(q("이번 주 금요일 일정 어떻게 돼"), { offset: 2, read: false });
    assert.deepEqual(q("12월 30일 일정 알려줘"), { offset: 7, read: false });
    assert.deepEqual(q("1월 5일 일정 보여줘"), { offset: 13, read: false });
    assert.deepEqual(q("30일 일정 알려줘"), { offset: 7, read: false });
    assert.deepEqual(q("3일 뒤 일정 알려줘"), { offset: 3, read: false });
    assert.deepEqual(q("일주일 뒤 일정 알려줘"), { offset: 7, read: false });
    // 이번 주·다음 주·주말·이번 달은 여러 날을 묶어 읽는다(오늘이 수요일 12/23)
    const span = (text: string) => {
      const r = routeAiText(text, [], NOW);
      return r.kind === "schedule" && r.span ? [r.offset, r.span.days, r.span.label] : r.kind;
    };
    assert.deepEqual(span("이번 주 일정 알려줘"), [0, 5, "이번 주"]);
    assert.deepEqual(span("다음 주 일정 알려줘"), [5, 7, "다음 주"]);
    assert.deepEqual(span("다다음주 일정 알려줘"), [12, 7, "다다음 주"]);
    assert.deepEqual(span("주말 일정 알려줘"), [3, 2, "이번 주말"]);
    assert.deepEqual(span("이번 달 일정 알려줘"), [0, 9, "이번 달"]);
    assert.deepEqual(span("다음 달 일정 알려줘"), [9, 31, "다음 달"]);
    assert.deepEqual(span("일주일 일정 알려줘"), [0, 7, "앞으로 일주일"]);
    // 지난 날짜는 이유를 말하고 일정 화면으로 안내한다
    for (const t of ["어제 일정 알려줘", "지난주 화요일 일정 알려줘", "12월 1일 일정 알려줘"]) {
      const r = routeAiText(t, [], NOW);
      assert.equal(r.kind === "navigate" && r.href, "/schedules", t);
      assert.ok(r.kind === "navigate" && r.say.includes("지난 날짜"), t);
    }
    // "일정"이라는 말이 없어도 날짜와 "뭐 있어"가 함께면 조회다
    assert.deepEqual(q("금요일에 뭐 있지"), { offset: 2, read: false });
    assert.equal(q("지금 뭐 있어"), "ask");
    // 만들기·수정 말이 섞이면 조회가 아니다
    assert.notEqual(q("다음 주 화요일 일정 만들어줘"), { offset: 6, read: false });
    assert.equal(q("다음 주 화요일 일정 바꿔줘"), "scheduleEdit");
  });

  it("두 곳을 한꺼번에 말하면 둘 중 고르게 한다", () => {
    const r = routeAiText("고객이랑 매물 목록 보여줘");
    assert.equal(r.kind, "choose");
    if (r.kind === "choose") {
      assert.equal(r.say, "어느 쪽을 열까요?");
      assert.deepEqual(r.choices.map((c) => c.label), ["고객 목록", "매물 목록"]);
      assert.deepEqual(r.choices.map((c) => c.href), ["/customers", "/properties"]);
    }
    assert.equal(routeAiText("일정이랑 뉴스 열어줘").kind, "choose");
  });

  it("고르라고 물은 뒤 짧게 답하면 그중에서 고른 것으로 본다", () => {
    const r = routeAiText("고객 쪽", ["customers-new", "properties-new"]);
    assert.equal(r.kind, "navigate");
    if (r.kind === "navigate") assert.equal(r.targetId, "customers-new");
    const r2 = routeAiText("매물", ["customers", "properties"]);
    assert.equal(r2.kind === "navigate" && r2.targetId, "properties");
    // 하고 싶은 일까지 말한 명령은 선택지보다 우선한다
    const r5 = routeAiText("매물 등록해줘", ["customers", "properties"]);
    assert.equal(r5.kind === "navigate" && r5.targetId, "properties-new");
    const r4 = routeAiText("매물 등록 페이지로 이동해줘", ["customers", "properties"]);
    assert.equal(r4.kind === "navigate" && r4.targetId, "properties-new");
    // 고르라고 묻지 않았고 명사만 말했다면 이동하지 않고 무엇을 할지 묻는다
    assert.equal(routeAiText("고객").kind, "ask");
  });

  it("사용법 요청은 안내 문장을 돌려준다", () => {
    for (const text of ["사용법 알려줘", "도움말", "뭘 할 수 있어?", "어떻게 써?"]) {
      assert.equal(routeAiText(text).kind, "help", text);
    }
  });

  it("삭제·계정·팀·공유·관리자 등은 거절한다(이동 말이 섞여도)", () => {
    for (const text of [
      "고객 삭제해줘",
      "매물 지워줘",
      "회원탈퇴 하고 싶어",
      "비밀번호 바꿔줘",
      "팀 만들어줘",
      "협업공유 켜줘",
      "관리자 화면 열어줘",
      "고객 목록에서 삭제해줘",
      // 계정은 이동도 막는다
      "내 계정 열어줘",
      "계정 화면으로 이동해줘",
      "알림 설정 계정 열어줘",
      "알림 설정 열어줘",
      "알림 설정 바꿔줘",
      "계정 삭제하고 채팅 열어줘",
      "채팅 삭제하고 열어줘",
      "채팅 목록 공유해줘",
    ]) {
      assert.equal(routeAiText(text).kind, "refuse", text);
    }
  });

  it("채팅 목록·서비스 소개·약관은 여러 말투로 열 수 있다", () => {
    const go = (text: string, id: string) => {
      const r = routeAiText(text);
      assert.equal(r.kind === "navigate" && r.targetId, id, `${text} → ${r.kind}`);
    };
    for (const t of ["채팅 열어줘", "채팅 목록 보여줘", "채팅 화면으로 이동해줘", "채팅방 열어줘", "문의 열어줘", "문의 화면 열어줘", "문의 확인하러 채팅 목록 갈래", "채팅 목록으로 가줘", "채팅 목록 알려줘"]) go(t, "chat");
    for (const t of ["서비스 소개 열어줘", "서비스 소개 화면으로 이동해줘", "앱 소개 보여줘"]) go(t, "about");
    for (const t of ["약관 열어줘", "이용약관 보여줘", "약관 화면으로 이동해줘", "약관 보여줘"]) go(t, "terms");
    assert.equal(navTarget("chat")?.href, "/chat");
    assert.equal(navTarget("account"), undefined);
  });

  it("아직 없는 기능(채팅 읽기·보내기, 계약완료·복구, 알림, 고치기)은 '곧 지원해요'로 안내한다", () => {
    const soon = (text: string) => {
      const r = routeAiText(text);
      assert.ok((r.kind === "navigate" || r.kind === "ask") && r.say.includes("곧 지원해요"), `${text} → ${JSON.stringify(r)}`);
      return r;
    };
    const to = (text: string, href: string) => assert.equal((soon(text) as { href?: string }).href, href, text);
    for (const t of ["김철수 고객 수정해줘", "고객 정보 변경", "고객 전화번호 고쳐줘"]) to(t, "/customers");
    for (const t of ["성내동 매물 수정해줘", "매물 가격 변경"]) to(t, "/properties");
    assert.equal(routeAiText("수정해줘").kind, "aiTask");
  });

  it("일정의 완료·복구는 그 일정만 바꾸는 대화로 넘기고, 고객·매물의 계약완료와 섞지 않는다", () => {
    const done = (text: string) => {
      const r = routeAiText(text);
      return r.kind === "scheduleDone" ? r.restore : r.kind;
    };
    for (const t of ["내일 9시 일정 완료해줘", "방문 완료", "방문 완료 처리해줘", "방문 다녀왔어", "김철수 방문 일정 완료", "잔금 일정 종료해줘", "내일 9시 일정 계약완료로 만들어줘", "김철수 방문 일정 끝났어"]) assert.equal(done(t), false, t);
    for (const t of ["어제 방문 일정 복구해줘", "계약서 일정 완료 취소", "일정 복구해줘", "잔금 일정 되돌려줘"]) assert.equal(done(t), true, t);
    // 고객·매물이 대상이거나 만들기·조회 말이 섞이면 일정 완료가 아니다
    for (const t of ["김철수 고객 계약완료", "성내동 매물 계약완료", "완료된 일정 보여줘", "계약서 일정 만들어줘", "오늘 일정 알려줘", "고객 복구해줘"]) assert.ok(typeof done(t) === "string", t);
  });

  it("채팅 읽기·보내기와 알림 읽기는 각자 대화로 넘기고, 채팅 열기·새 채팅은 구분한다", () => {
    const k = (t: string) => routeAiText(t).kind;
    for (const t of ["채팅 읽어줘", "문의 온 거 있어", "새 문의 알려줘", "채팅 알려줘", "채팅 온 거 읽어줘", "문의 확인해줘 읽어줘"]) assert.equal(k(t), "chatRead", t);
    for (const t of ["채팅 보내줘", "김철수한테 채팅 보내줘", "문의 답장해줘", "답장 보내줘", "김철수부동산에 내일 가능해요라고 보내줘", "문의 답장 보내줘"]) assert.equal(k(t), "chatSend", t);
    for (const t of ["알림 읽어줘", "알림 뭐 왔어", "새 알림 있어", "알람 알려줘"]) assert.equal(k(t), "alertRead", t);
    for (const t of ["채팅 열어줘", "채팅 목록 보여줘"]) assert.equal(k(t), "navigate", t);
    const nc = routeAiText("새 채팅 열어줘");
    assert.ok(nc.kind === "ask" && nc.say.includes("문의하기"));
    // 삭제·공유·계정이 섞이면 거절
    for (const t of ["채팅 삭제해줘", "채팅 공유해줘", "알림 설정 열어줘"]) assert.equal(k(t), "refuse", t);
  });

  it("일정 취소·삭제는 그 일정만 지우는 대화로 넘기고, 고객·매물·한꺼번에 지우기는 거절한다", () => {
    const k = (t: string) => routeAiText(t).kind;
    for (const t of ["내일 9시 일정 취소해줘", "방문 일정 취소해줘", "내일 잔금 일정 취소", "김철수 방문 일정 삭제해줘", "잔금 일정 지워줘", "일정 취소"]) assert.equal(k(t), "scheduleDelete", t);
    for (const t of ["일정 전부 삭제해줘", "고객 삭제해줘", "매물 일정 삭제", "일정 공유 삭제", "모든 일정 지워줘"]) assert.equal(k(t), "refuse", t);
    // 만들기·조회가 섞이면 삭제가 아니다
    for (const t of ["내일 일정 알려줘", "방문 일정 만들어줘"]) assert.notEqual(k(t), "scheduleDelete", t);
  });

  it("계약완료 말이 일정 만들기와 섞이면 어느 쪽인지 안내한다", () => {
    const r = routeAiText("계약완료 일정 만들어줘");
    assert.ok(r.kind === "ask" && r.say.includes("일정 완료해줘"));
  });

  it("고객·매물의 계약완료·복구는 대상을 찾는 대화로 넘긴다", () => {
    const c = (text: string) => {
      const r = routeAiText(text);
      return r.kind === "contractDone" ? r.restore : r.kind;
    };
    for (const t of ["김철수 계약완료", "김철수 고객 계약완료 처리해줘", "성내동 매물 계약완료", "계약 완료 처리해줘", "김철수 계약완료로 바꿔줘", "이민수 고객 계약 완료"]) assert.equal(c(t), false, t);
    for (const t of ["완료 복구", "김철수 계약완료 복구", "성내동 매물 복구해줘", "고객 복구해줘"]) assert.equal(c(t), true, t);
    // 일정 완료와 섞이지 않는다
    for (const t of ["내일 9시 일정 계약완료로 만들어줘", "방문 완료"]) assert.equal(routeAiText(t).kind, "scheduleDone", t);
  });

  it("기존 일정의 날짜·시간 바꾸기는 옮기기 대화로 넘긴다(여러 말투)", () => {
    for (const t of [
      "내일 9시 일정 4시로 바꿔줘",
      "내일 9시 일정 4시로 옮겨줘",
      "김철수 방문 일정 다음 주 화요일로 옮겨줘",
      "일정 수정해줘",
      "일정 변경해줘",
      "일정 미뤄줘",
      "잔금 일정 변경해줘",
      "김철수 방문 일정 4시로 옮겨줘",
      "내일 3시 일정 한 시간 미뤄줘",
      "계약서 일정 하루 당겨줘",
      "내일 일정 시간 바꾸고 싶어",
    ]) {
      assert.equal(routeAiText(t).kind, "scheduleEdit", t);
    }
    // 만들기·조회·고객/매물 고치기·방문 완료는 옮기기가 아니다
    for (const t of ["내일 3시 김철수 방문 일정 만들어줘", "내일 일정 알려줘", "고객 정보 수정", "매물 가격 변경", "방문 완료 처리해줘"]) assert.notEqual(routeAiText(t).kind, "scheduleEdit", t);
  });

  it("일정 만들기·고객 등록은 고치기 안내로 새지 않는다", () => {
    for (const t of ["내일 3시 김철수 방문 일정 만들어줘", "계약서 작성 일정 만들어줘", "김철수 고객 등록해줘", "성내동 매물 등록해줘"]) {
      const r = routeAiText(t);
      assert.ok(!(r.kind === "navigate" && r.say.includes("곧 지원")) && r.kind !== "ask", `${t} → ${r.kind}`);
    }
  });

  it("추임새는 무시하고, 인사·날씨·잡담은 AI 없이 정중하게 돌려 예시 버튼을 보여 준다", () => {
    for (const t of ["음", "아", "어...", "흠", "네네", "ㅎㅎ"]) assert.equal(routeAiText(t).kind, "empty", t);
    for (const t of ["안녕", "안녕하세요", "고마워", "감사합니다", "오늘 날씨 어때", "점심 뭐 먹지", "배고파", "오늘 기분 좋다"]) {
      const r = routeAiText(t);
      assert.ok(r.kind === "ask" && (r.actions?.length ?? 0) >= 3, `${t} → ${JSON.stringify(r)}`);
      // 예시 버튼은 모두 규칙이 바로 처리하는 문장이어야 한다(눌렀는데 또 못 알아들으면 안 된다)
      if (r.kind === "ask") for (const a of r.actions ?? []) assert.ok(!["ask", "aiTask", "empty", "refuse"].includes(routeAiText(a).kind), `${t} 예시 ${a}`);
    }
    const w = routeAiText("오늘 날씨 어때");
    assert.ok(w.kind === "ask" && w.say.includes("날씨"));
    // 말에 섞인 단서에 맞는 예시를 먼저 보여 준다
    assert.ok(suggestActions("일정 어쩌고").includes("내일 일정 알려줘"));
    assert.ok(suggestActions("고객 어쩌고").includes("고객 등록해줘"));
    assert.ok(suggestActions("매물 어쩌고").includes("매물 등록해줘"));
  });

  it("일 문장 같은데 규칙이 못 푼 말만 AI에게 한 번 묻는다", () => {
    for (const t of ["김철수 손님 집 좀 봐줘", "성내동 상가 어떻게 됐지", "원룸 하나 보여줄 사람 정리"]) {
      assert.equal(routeAiText(t).kind, "aiTask", t);
    }
    // 규칙이 아는 말은 AI로 가지 않는다
    for (const t of ["고객 목록 보여줘", "내일 일정 알려줘", "방문 일정 만들어줘", "사용법 알려줘"]) {
      assert.notEqual(routeAiText(t).kind, "aiTask", t);
    }
  });

  it("뜻을 모르면 되묻고, 빈 문장은 비어 있음으로 처리한다", () => {
    assert.equal(routeAiText("오늘 날씨 어때").kind, "ask");
    assert.equal(routeAiText("   ").kind, "empty");
    assert.equal(routeAiText("?!").kind, "empty");
  });

  it("경로를 직접 말해도 말에서 경로를 만들지 않는다", () => {
    const r = routeAiText("/admin 으로 이동해줘");
    assert.notEqual(r.kind, "navigate");
    const r2 = routeAiText("https://example.com 열어줘");
    assert.notEqual(r2.kind, "navigate");
  });

  it("첫 화면 예시는 갈래마다 하나씩 + 하나를 고르고, 연달아 같은 묶음이 나오지 않는다", () => {
    const a = pickAiExamples();
    assert.equal(a.length, 5);
    assert.equal(new Set(a).size, 5);
    for (const x of a) assert.ok(AI_EXAMPLES.includes(x), x);
    AI_EXAMPLE_GROUPS.forEach((g) => assert.ok(a.some((x) => g.includes(x))));
    let prev = pickAiExamples().join("|");
    for (let i = 0; i < 30; i++) {
      const cur = pickAiExamples().join("|");
      assert.notEqual(cur, prev);
      prev = cur;
    }
  });

  it("대화창 예시는 모두 실제로 알아듣고 처리된다(못 알아듣거나 거절되지 않는다)", () => {
    for (const ex of AI_EXAMPLES) {
      const k = routeAiText(ex, [], new Date("2026-12-23T03:00:00Z")).kind;
      assert.ok(!["ask", "refuse", "empty", "help", "aiTask"].includes(k), `${ex} → ${k}`);
    }
    for (const t of AI_NAV_TARGETS) assert.equal(routeAiText(t.example).kind, "navigate", t.example);
  });

  it("normalizeAiText 는 띄어쓰기와 문장부호를 없앤다", () => {
    assert.equal(normalizeAiText(" 고객 목록, 보여줘! "), "고객목록보여줘");
  });
});

describe("aiAssistantRouter 일정 종류 가르기", () => {
  it("종류 말이 둘 이상이면 어느 쪽인지 되묻는다(말한 순서)", () => {
    const r = routeAiText("입주 전에 임장 일정 만들어줘");
    assert.equal(r.kind, "agendaPick");
    if (r.kind === "agendaPick") assert.deepEqual(r.kinds, ["moveIn", "outing"]);
  });
  it("기타 일정이라고 분명히 말하면 다른 종류 말이 섞여도 기타 하나로 본다", () => {
    const r = routeAiText("내일 오후 2시 기타 일정 은행 방문 만들어줘");
    assert.deepEqual(r, { kind: "agenda", agendaKind: "other" });
  });
  it("자주 쓰는 말도 종류로 읽는다", () => {
    assert.deepEqual(routeAiText("잔금 치르는 날 내일 오후 2시 잡아줘"), { kind: "agenda", agendaKind: "balance" });
    assert.deepEqual(routeAiText("내일 오후 3시 김철수 고객 집 보러 가는 일정 만들어줘"), { kind: "agenda", agendaKind: "visit" });
  });
  it("종류 말 없이 날짜와 내용이 있으면 AI 분류로, 날짜뿐이면 기존 안내로 보낸다", () => {
    assert.equal(routeAiText("내일 오후 3시 성내동 101 일정 만들어줘").kind, "agendaClassify");
    // 만들겠다는 말뿐이면 화면으로 보내지 않고 어떤 일정인지 묻는다(화면·페이지·열어줘가 있을 때만 화면 이동)
    assert.equal(routeAiText("내일 일정 등록해줘").kind, "agendaPick");
    assert.equal(routeAiText("일정 만들어줘").kind, "agendaPick");
    assert.equal(routeAiText("일정 등록 화면 열어줘").kind, "navigate");
  });
  it("만들기 말이 없어도 종류·날짜·내용이 있으면 만들기로 읽고, 조회·확인 말이 섞이면 읽지 않는다", () => {
    // 만들기 말이 없는 문장은 규칙이 만들기로 단정하지 않고 AI가 읽는다(만들기 말이 있으면 규칙이 바로 처리)
    assert.equal(routeAiText("12월 28일 오전 11시 정수민 고객 방문 일정").kind, "aiTask");
    assert.deepEqual(routeAiText("12월 30일 오전 10시 김철수 고객 잔금 치르는 날 등록해줘"), { kind: "agenda", agendaKind: "balance" });
    assert.equal(routeAiText("내일 오후 4시 성내동 임장 일정 세입자 010-1111-2222").kind, "aiTask");
    assert.notEqual(routeAiText("모레 계약서 작성 일정 뭐 있어").kind, "agenda");
    assert.notEqual(routeAiText("다음 주 화요일 임장 일정 확인해줘").kind, "agenda");
    assert.equal(routeAiText("내일 방문 일정 알려줘").kind, "schedule");
    assert.equal(routeAiText("내일 오후 3시 방문 일정").kind, "schedule");
  });
});

describe("부정·반대로 읽기 쉬운 말은 규칙이 맡지 않고, 삭제 말 거절은 그대로다", () => {
  it("'지우지 마', '삭제 말고', '아니고'가 섞이면 AI가 읽는다(단어만 보고 삭제·완료로 읽지 않는다)", () => {
    for (const t of ["모레 오후 일정은 지우지 마", "삭제 말고 완료로 해줘", "내일 열시 방문 완료 아니고 미루기", "내일 일정 삭제하지 말고 알려줘만", "취소 말고 시간만 바꿔"]) {
      assert.equal(routeAiText(t).kind, "aiTask", t);
    }
  });
  it("채팅·문의 말이 남으면 거절하지 않고 AI가 읽고, 한꺼번에 날리기는 거절한다", () => {
    assert.equal(routeAiText("문의 온 것 중에 안 읽은 거만").kind, "aiTask");
    for (const t of ["계약서 일정 다 날려줘", "고객 전부 삭제해줘", "일정 전부 삭제해줘"]) assert.equal(routeAiText(t).kind, "refuse", t);
  });
});

describe("현장 말투 보강(4차 시험에서 찾은 문제)", () => {
  it("'안 지워도 돼', '삭제 안 할 거야'처럼 안+동작도 부정이라 규칙이 맡지 않는다", () => {
    for (const t of ["일정 안 지워도 돼", "삭제 안 할 거야 그냥 보여줘", "완료는 안 해도 돼"]) assert.equal(routeAiText(t).kind, "aiTask", t);
  });
  it("데이터 초기화는 거절하고, 가리키기만 한 삭제 말은 일정 하나일 수 있어 AI가 읽는다", () => {
    for (const t of ["매물 데이터 초기화해줘", "고객 정보 싹 지워줘"]) assert.equal(routeAiText(t).kind, "refuse", t);
    assert.equal(routeAiText("방금 거 지워줘").kind, "aiTask");
    assert.equal(routeAiText("고객 그거 지워줘").kind, "refuse");
  });
  it("화면 이동으로 읽은 말에 시각이나 다른 말이 길게 섞이면 AI가 읽고, 짧은 이동 말은 규칙이 처리한다", () => {
    for (const t of ["고객이 늦는대 3시 약속 4시로 해줘", "지금부터 한 시간 안에 일정 있어", "계약서 도장 찍었어 일정 끝"]) assert.equal(routeAiText(t).kind, "aiTask", t);
    for (const t of ["고객 목록 보여줘", "채팅방 열어줘", "홈으로 가줘", "새 고객 만들어줘"]) assert.equal(routeAiText(t).kind, "navigate", t);
  });
  it("'새로 온 채팅 들려줘'는 새 채팅 안내가 아니라 채팅 읽기로 간다", () => {
    assert.notEqual(routeAiText("새로 온 채팅 들려줘").kind, "ask");
  });
});

describe("명사만·취소만 말한 말은 이동하지 않고 무엇을 할지 묻는다", () => {
  it("명사 하나만 말하면 할 수 있는 일을 예시 버튼으로 묻는다(동사가 있어야 이동한다)", () => {
    for (const t of ["채팅", "고객", "일정", "매물", "알림", "스케줄", "문의", "채팅이요"]) {
      const r = routeAiText(t);
      assert.equal(r.kind, "ask", t);
      if (r.kind === "ask") assert.ok((r.actions?.length ?? 0) >= 2, t);
    }
    assert.equal(routeAiText("채팅 열어줘").kind, "navigate");
    assert.equal(routeAiText("일정 화면").kind, "navigate");
    assert.equal(routeAiText("홈").kind, "navigate");
    assert.equal(routeAiText("뉴스").kind, "navigate");
  });
  it("묻고 보여 준 예시 버튼의 말은 모두 규칙이 바로 알아듣는다", () => {
    for (const t of ["고객", "매물", "일정", "채팅", "알림", "취소"]) {
      const r = routeAiText(t);
      if (r.kind !== "ask") throw new Error(t);
      for (const a of r.actions ?? []) {
        const k = routeAiText(a).kind;
        assert.ok(k !== "aiTask" && k !== "refuse" && k !== "empty", `${t} → "${a}" → ${k}`);
      }
    }
  });
  it("앞 질문 없는 '취소'는 무엇을 취소할지 묻고, '그만'·'됐어'는 아무것도 안 바꾼다고 답한다", () => {
    for (const t of ["취소", "취소해줘", "취소할래"]) {
      const r = routeAiText(t);
      assert.ok(r.kind === "ask" && r.say.includes("무엇을 취소"), t);
    }
    for (const t of ["그만", "됐어", "괜찮아요"]) {
      const r = routeAiText(t);
      assert.ok(r.kind === "ask" && r.say.includes("아무것도 바꾸지 않았"), t);
    }
    // 일정 이름이 함께 있으면 일정 취소 흐름으로 간다
    assert.equal(routeAiText("내일 일정 취소해줘").kind, "scheduleDelete");
  });
});


describe("지원하지 않는 동작과 앱 용어", () => {
  it("문자·카톡·메일 보내기와 결제·송금은 지원하지 않는다고 알리고 채팅 답장을 권한다", () => {
    for (const t of ["내 번호로 문자 보내줘", "카톡으로 보내줘", "이메일 전송해줘", "김철수에게 문자 좀 보내", "송금해줘", "결제해줘"]) {
      const r = routeAiText(t);
      assert.ok(r.kind === "ask" && r.say.includes("지원하지 않아요"), `${t} → ${JSON.stringify(r)}`);
    }
    // 채팅 답장·메시지 붙여넣기 같은 지원하는 말은 막지 않는다
    assert.equal(routeAiText("답장 보내줘").kind, "chatSend");
  });
  it("대출·보증보험·주차 같은 앱 용어가 든 말은 일과 관계있는 말로 보고 AI가 읽는다(잡담 안내로 돌리지 않는다)", () => {
    for (const t of ["대출 되는지 알려줘", "보증보험 가능한지 궁금해", "주차 되는 곳 있나"]) {
      assert.notEqual(routeAiText(t).kind, "ask", t);
    }
  });
});
