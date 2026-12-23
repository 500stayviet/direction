import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AI_EXAMPLES, AI_NAV_TARGETS } from "./aiAssistantActions";
import { normalizeAiText, routeAiText } from "./aiAssistantRouter";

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
    ["일정 잡아줘", "schedules-new"],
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
    assert.equal(routeAiText("내일 일정 등록해줘").kind, "navigate");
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
    // 고르라고 묻지 않았다면 그냥 목록
    const r3 = routeAiText("고객");
    assert.equal(r3.kind === "navigate" && r3.targetId, "customers");
  });

  it("사용법 요청은 안내 문장을 돌려준다", () => {
    for (const text of ["사용법 알려줘", "도움말", "뭘 할 수 있어?", "어떻게 써?"]) {
      assert.equal(routeAiText(text).kind, "help", text);
    }
  });

  it("삭제·계정·팀·공유·채팅·관리자 등은 거절한다(이동 말이 섞여도)", () => {
    for (const text of [
      "고객 삭제해줘",
      "매물 지워줘",
      "회원탈퇴 하고 싶어",
      "비밀번호 바꿔줘",
      "팀 만들어줘",
      "협업공유 켜줘",
      "채팅 화면으로 이동해줘",
      "관리자 화면 열어줘",
      "계약완료 처리해줘",
      "고객 목록에서 삭제해줘",
    ]) {
      assert.equal(routeAiText(text).kind, "refuse", text);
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

  it("대화창 예시는 모두 실제로 이동 또는 일정 조회로 처리된다", () => {
    for (const ex of AI_EXAMPLES) assert.ok(["navigate", "schedule"].includes(routeAiText(ex).kind), ex);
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
    assert.equal(routeAiText("내일 일정 등록해줘").kind, "navigate");
    assert.equal(routeAiText("일정 만들어줘").kind, "navigate");
  });
  it("만들기 말이 없어도 종류·날짜·내용이 있으면 만들기로 읽고, 조회·확인 말이 섞이면 읽지 않는다", () => {
    assert.deepEqual(routeAiText("12월 28일 오전 11시 정수민 고객 방문 일정"), { kind: "agenda", agendaKind: "visit" });
    assert.deepEqual(routeAiText("12월 30일 오전 10시 김철수 고객 잔금 치르는 날 등록해줘"), { kind: "agenda", agendaKind: "balance" });
    assert.deepEqual(routeAiText("내일 오후 4시 성내동 임장 일정 세입자 010-1111-2222"), { kind: "agenda", agendaKind: "outing" });
    assert.notEqual(routeAiText("모레 계약서 작성 일정 뭐 있어").kind, "agenda");
    assert.notEqual(routeAiText("다음 주 화요일 임장 일정 확인해줘").kind, "agenda");
    assert.equal(routeAiText("내일 방문 일정 알려줘").kind, "schedule");
    assert.equal(routeAiText("내일 오후 3시 방문 일정").kind, "schedule");
  });
});
