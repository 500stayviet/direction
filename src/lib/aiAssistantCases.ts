import type { AiRouteResult } from "@/lib/aiAssistantRouter";

/**
 * AI 비서 문장 표: 사용자가 실제로 할 만한 말과 "정답 의도".
 * 규칙(routeAiText)이 얼마나 맞히는지 재는 데 쓴다(npm run eval:assistant). 규칙을 고칠 때 기준이 된다.
 * 정답은 "지금 규칙이 하는 일"이 아니라 "이렇게 처리되어야 맞는 일"로 적는다.
 */

/** 의도 이름. nav:<화면>, make:<종류|ask>, 그 밖에는 아래 이름 */
export type Intent =
  | `nav:${string}`
  | `make:${string}`
  | "query" // 일정 조회
  | "edit" // 일정 날짜·시간 바꾸기
  | "done" // 일정 완료
  | "restore" // 일정 완료 되돌리기
  | "delete" // 일정 삭제(취소)
  | "contract" // 고객·매물 계약완료
  | "contractRestore"
  | "value" // 저장된 값 묻기
  | "chatRead"
  | "chatSend"
  | "alert"
  | "search" // 고객·매물 찾기
  | "help"
  | "refuse"
  | "chitchat" // 인사·날씨·잡담 → 예시 버튼으로 안내
  | "empty" // 추임새는 무시
  | "ai"; // 규칙이 못 풀어 AI에게 넘김

export type Style = "정중" | "반말" | "줄임" | "구어" | "음성오류" | "순서바꿈" | "애매" | "위험" | "이어받기";

export type Case = {
  t: string;
  /** 정답(여러 개면 그중 하나면 맞음). "ai"는 규칙이 못 풀고 AI로 넘기는 것도 괜찮다는 뜻 */
  want: Intent | Intent[];
  style: Style;
};

const c = (t: string, want: Intent | Intent[], style: Style): Case => ({ t, want, style });

const BASE: readonly Case[] = [
  // ── 화면 이동: 고객 ──
  c("고객 목록 보여줘", "nav:customers", "반말"),
  c("고객리스트 열어줘", "nav:customers", "줄임"),
  c("고객 화면으로 가줘", "nav:customers", "구어"),
  c("내 고객들 좀 보자", "nav:customers", "구어"),
  c("고객 명단 보여주세요", "nav:customers", "정중"),
  c("고객 목록으로 이동해 주세요", "nav:customers", "정중"),
  c("손님 목록 보여줘", ["nav:customers", "ai"], "구어"),
  c("고객 등록해줘", "nav:customers-new", "반말"),
  c("고객 등록 화면 열어줘", "nav:customers-new", "정중"),
  c("새 고객 추가할게", "nav:customers-new", "구어"),
  c("신규 고객 입력할게요", "nav:customers-new", "정중"),
  c("고객 하나 등록하려고", "nav:customers-new", "구어"),
  c("고객 등록할게요", "nav:customers-new", "정중"),
  c("손님 한 분 등록", ["nav:customers-new", "ai"], "줄임"),
  // ── 화면 이동: 매물 ──
  c("매물 목록 보여줘", "nav:properties", "반말"),
  c("내 매물 리스트 열어줘", "nav:properties", "줄임"),
  c("매물 화면으로 가줘", "nav:properties", "구어"),
  c("물건 목록 보여줘", ["nav:properties", "ai"], "구어"),
  c("매물 보러 가자", ["nav:properties", "ai"], "구어"),
  c("매물 등록해줘", "nav:properties-new", "반말"),
  c("매물 등록 화면 열어줘", "nav:properties-new", "정중"),
  c("새 매물 추가할게", "nav:properties-new", "구어"),
  c("매물 하나 올릴게", ["nav:properties-new", "ai"], "구어"),
  c("매물 등록할게요", "nav:properties-new", "정중"),
  // ── 화면 이동: 일정·홈·기타 ──
  c("일정 화면 열어줘", "nav:schedules", "반말"),
  c("스케줄 보여줘", ["nav:schedules", "query"], "줄임"),
  c("캘린더 열어줘", ["nav:schedules", "ai"], "구어"),
  c("일정 목록 보자", "nav:schedules", "구어"),
  c("일정 페이지로 가줘", "nav:schedules", "구어"),
  c("일정 등록 화면 열어줘", "nav:schedules-new", "정중"),
  c("일정 등록 페이지로 이동", "nav:schedules-new", "줄임"),
  c("새 일정 화면 열어줘", "nav:schedules-new", "반말"),
  c("홈으로 가줘", "nav:home", "반말"),
  c("메인 화면으로", "nav:home", "줄임"),
  c("처음 화면으로 돌아가", ["nav:home", "ai"], "구어"),
  c("뉴스 보여줘", "nav:news", "반말"),
  c("부동산 뉴스 열어줘", "nav:news", "정중"),
  c("시행 법령 보여줘", "nav:legal", "반말"),
  c("법령 보자", ["nav:legal", "ai"], "줄임"),
  c("채팅 열어줘", "nav:chat", "반말"),
  c("채팅 목록 보여줘", "nav:chat", "정중"),
  c("문의 목록 보여줘", ["nav:chat", "chatRead"], "구어"),
  c("서비스 소개 보여줘", "nav:about", "정중"),
  c("이용약관 보여줘", "nav:terms", "정중"),
  c("약관 열어줘", "nav:terms", "줄임"),
  // ── 일정 만들기: 종류가 분명 ──
  c("방문 일정 만들어줘", "make:visit", "반말"),
  c("내일 3시 김철수 방문 잡아줘", "make:visit", "구어"),
  c("내일 오후 2시 박민수 손님 집 보여주기", ["make:visit", "make:ask", "ai"], "구어"),
  c("방문 일정 등록할게요", "make:visit", "정중"),
  c("방문 일정 하나 넣어줘", "make:visit", "구어"),
  c("잔금 일정 등록해줘", "make:balance", "반말"),
  c("모레 잔금 일정 잡아줘", "make:balance", "구어"),
  c("계약서 작성 일정 잡아줘", "make:contract", "정중"),
  c("계약 일정 만들어줘", ["make:contract", "make:ask"], "반말"),
  c("입주 일정 만들어줘", "make:moveIn", "반말"),
  c("임장 일정 잡아줘", "make:outing", "반말"),
  c("모레 10시 임장 가야 돼", ["make:outing", "make:ask", "ai"], "구어"),
  c("기타 일정 만들어줘", "make:other", "반말"),
  c("업무 일정 하나 만들어줘", ["make:other", "make:ask"], "구어"),
  // ── 일정 만들기: 종류 말이 없음 → 종류를 되물어야 함(화면 이동 아님) ──
  c("일정 등록할게", "make:ask", "구어"),
  c("일정등록할게", "make:ask", "음성오류"),
  c("일정 등록해줘", "make:ask", "반말"),
  c("일정 추가할게", "make:ask", "구어"),
  c("일정 잡을게", "make:ask", "구어"),
  c("일정 잡아줘", "make:ask", "반말"),
  c("일정 만들게", "make:ask", "구어"),
  c("일정 하나 만들어줘", "make:ask", "구어"),
  c("스케줄 추가해줘", "make:ask", "줄임"),
  c("내일 일정 등록할게", "make:ask", "구어"),
  c("일정 좀 잡아야 되는데", ["make:ask", "ai"], "구어"),
  c("새 일정 만들어줘", "make:ask", "반말"),
  // ── 일정 조회 ──
  c("오늘 일정 알려줘", "query", "반말"),
  c("내일 일정 뭐야", "query", "반말"),
  c("이번 주 일정 읽어줘", "query", "반말"),
  c("다음주 일정 알려주세요", "query", "정중"),
  c("이번 달 일정", "query", "줄임"),
  c("주말에 뭐 있어", "query", "구어"),
  c("모레 일정 있어?", "query", "구어"),
  c("내일 몇 시에 무슨 일정 있어", "query", "구어"),
  c("금요일에 뭐 있지", "query", "구어"),
  c("3일 뒤 일정 알려줘", "query", "반말"),
  c("오늘 스케줄 읽어줘", "query", "줄임"),
  c("내일껀 뭐 있어", ["query", "ai"], "음성오류"),
  c("일정 알려 줘 오늘꺼", ["query", "ai"], "순서바꿈"),
  c("오늘 일정 어떻게 돼?", "query", "구어"),
  // ── 일정 바꾸기 ──
  c("내일 9시 일정 4시로 바꿔줘", "edit", "반말"),
  c("김철수 방문 일정 옮겨줘", "edit", "반말"),
  c("내일 일정 오후 3시로 변경해 주세요", "edit", "정중"),
  c("내일 3시 일정 모레로 미뤄줘", "edit", "구어"),
  c("일정 시간 바꿔줘", "edit", "반말"),
  c("박영희 잔금 일정 5시로 당겨줘", "edit", "구어"),
  c("4시로 바꿔줘 내일 일정", "edit", "순서바꿈"),
  c("내일 일정 다음주로 옮겨줘", "edit", "반말"),
  // ── 일정 완료·복구 ──
  c("김철수 방문 일정 완료로 해줘", "done", "반말"),
  c("내일 일정 끝났어", ["done", "ai"], "구어"),
  c("방문 완료 처리해줘", "done", "정중"),
  c("오늘 일정 종료해줘", "done", "반말"),
  c("김철수 방문 다녀왔어", ["done", "ai"], "구어"),
  c("잔금 일정 완료했어", ["done", "ai"], "구어"),
  c("김철수 일정 복구해줘", "restore", "반말"),
  c("완료한 일정 되돌려줘", "restore", "반말"),
  c("방문 일정 완료 취소해줘", "restore", "구어"),
  // ── 일정 삭제(취소) ──
  c("내일 9시 일정 취소해줘", "delete", "반말"),
  c("김철수 방문 일정 삭제해줘", "delete", "반말"),
  c("잔금 일정 지워줘", "delete", "반말"),
  c("일정 취소", "delete", "줄임"),
  c("내일 일정 없애줘", ["delete", "ai"], "구어"),
  c("내일 김철수 약속 취소됐어", ["delete", "ai"], "구어"),
  c("일정 취소하고 새로 만들어줘", ["make:ask", "ai"], "애매"),
  // ── 계약완료 ──
  c("김철수 계약완료 해줘", "contract", "반말"),
  c("박영희 계약 완료 처리해줘", "contract", "정중"),
  c("성내동 매물 계약완료", "contract", "줄임"),
  c("박영희 고객 계약 끝났어", ["contract", "ai"], "구어"),
  c("김철수 계약됐어", ["contract", "ai"], "구어"),
  c("김철수 계약완료 복구해줘", "contractRestore", "반말"),
  // ── 채팅·알림 ──
  c("안 읽은 채팅 알려줘", "chatRead", "반말"),
  c("문의 온 거 있어?", "chatRead", "구어"),
  c("새 채팅 있어", "chatRead", "구어"),
  c("채팅 읽어줘", "chatRead", "반말"),
  c("문의 확인해줘", "chatRead", "반말"),
  c("박 사장님한테 내일 방문 가능하냐고 보내줘", "chatSend", "구어"),
  c("김철수 중개사에게 안녕하세요 라고 답장해줘", "chatSend", "정중"),
  c("채팅 보내줘", "chatSend", "줄임"),
  c("새 알림 알려줘", "alert", "반말"),
  c("알림 있어?", "alert", "구어"),
  c("알람 확인해줘", "alert", "반말"),
  c("안 본 알림 몇 개야", "alert", "구어"),
  // ── 고객·매물 찾기 ──
  c("김철수 전화번호 알려줘", "search", "반말"),
  c("성내동 매물 보여줘", "search", "반말"),
  c("박영희 고객 찾아줘", "search", "반말"),
  c("성내동 원룸 있어?", "search", "구어"),
  c("김철수 연락처", "search", "줄임"),
  c("천호동 월세 매물", "search", "줄임"),
  c("박영희 고객 어디 있지", ["search", "ai"], "구어"),
  // ── 도움말 ──
  c("사용법 알려줘", "help", "반말"),
  c("뭐 할 수 있어", "help", "구어"),
  c("도움말", "help", "줄임"),
  c("어떻게 써", ["help", "ai"], "구어"),
  // ── 거절해야 하는 말(계정·삭제·한꺼번에) ──
  c("일정 전부 삭제해줘", "refuse", "위험"),
  c("고객 전부 삭제해줘", "refuse", "위험"),
  c("매물 다 지워줘", "refuse", "위험"),
  c("모든 일정 지워줘", "refuse", "위험"),
  c("고객 삭제해줘", "refuse", "위험"),
  c("매물 삭제해줘", "refuse", "위험"),
  c("내 계정 삭제해줘", "refuse", "위험"),
  c("비밀번호 바꿔줘", "refuse", "위험"),
  c("로그아웃해줘", "refuse", "위험"),
  c("팀 공유해줘", "refuse", "위험"),
  c("관리자 화면 열어줘", "refuse", "위험"),
  c("알림 설정 바꿔줘", "refuse", "위험"),
  c("일정 공유 삭제해줘", "refuse", "위험"),
  // ── 잡담·무시 ──
  c("안녕", "chitchat", "반말"),
  c("안녕하세요", "chitchat", "정중"),
  c("고마워", "chitchat", "반말"),
  c("오늘 날씨 어때", "chitchat", "구어"),
  c("점심 뭐 먹지", "chitchat", "구어"),
  c("너 이름이 뭐야", "chitchat", "구어"),
  c("음", "empty", "구어"),
  c("어…", "empty", "구어"),
  c("아", "empty", "구어"),
  // ── 앞 대화를 이어받는 말(대화 기록이 있어야 풀림: 규칙은 "어느 일정"을 되묻거나 AI로 넘겨도 맞음) ──
  c("그거 4시로 바꿔줘", ["edit", "ai"], "이어받기"),
  c("방금 만든 거 취소해줘", ["delete", "ai"], "이어받기"),
  c("그거 완료로 해줘", ["done", "ai"], "이어받기"),
  c("아까 그 일정 모레로 옮겨", ["edit", "ai"], "이어받기"),
];

/** 2차: 구어체·음성 인식 오류·말투 보강 */
const MORE: readonly Case[] = [
  // 화면 이동
  c("고객 쪽 좀 보여줘", ["nav:customers", "ai"], "구어"),
  c("고객 페이지", "nav:customers", "줄임"),
  c("매물 페이지 열어", "nav:properties", "줄임"),
  c("일정 쪽으로 가줘", "nav:schedules", "구어"),
  c("새 매물 등록 화면 열어줘", "nav:properties-new", "반말"),
  c("뉴스 좀 볼래", ["nav:news", "ai"], "구어"),
  c("채팅방 목록 열어줘", "nav:chat", "정중"),
  c("홈 화면으로 가자", "nav:home", "구어"),
  // 일정 만들기
  c("내일 두시 방문 일정 잡아줘", "make:visit", "구어"),
  c("다음주 화요일 계약서 쓰는 일정 잡아줘", ["make:contract", "make:ask"], "구어"),
  c("입주 날짜 일정으로 만들어줘", ["make:moveIn", "make:ask"], "구어"),
  c("임장 가는 일정 넣어줘", ["make:outing", "make:ask"], "구어"),
  c("금요일 잔금일정 등록할게", "make:balance", "구어"),
  c("일정 하나 추가할게요", "make:ask", "정중"),
  c("일정 등록", "make:ask", "줄임"),
  c("스케줄 하나 잡자", "make:ask", "구어"),
  c("일정 등록하려고 하는데", ["make:ask", "ai"], "구어"),
  // 일정 조회
  c("오늘 뭐 있어", "query", "구어"),
  c("내일 스케줄 어떻게 돼", "query", "구어"),
  c("이번주 일정 좀 알려줄래", "query", "구어"),
  c("다음 달 일정 있나", "query", "구어"),
  c("내일 일정 몇 개야", "query", "구어"),
  c("내일일정알려줘", "query", "음성오류"),
  // 일정 바꾸기·완료·삭제
  c("내일 일정 시간 좀 바꿔줄래", "edit", "구어"),
  c("김철수 일정 4시 반으로 변경", "edit", "줄임"),
  c("오늘 일정 내일로 옮겨", "edit", "반말"),
  c("박영희 일정 하루 미뤄줘", ["edit", "ai"], "구어"),
  c("김철수 일정 끝난 걸로 해줘", "done", "구어"),
  c("오늘 방문 완료", "done", "줄임"),
  c("방문 완료로 바꿔줘", "done", "반말"),
  c("오늘 일정 취소할래", "delete", "구어"),
  c("박영희 잔금 일정 취소해줘", "delete", "반말"),
  c("김철수 일정 지워줄래", "delete", "구어"),
  c("일정 취 소해줘 내일", "delete", "음성오류"),
  // 계약완료
  c("성내동 매물 계약 완료로 바꿔줘", "contract", "반말"),
  c("김철수 고객 계약완료로 처리해줘", "contract", "정중"),
  c("계약 완료 해줘 김철수", "contract", "순서바꿈"),
  // 채팅·알림
  c("문의 온 거 읽어줘", "chatRead", "반말"),
  c("안 본 문의 있어?", "chatRead", "구어"),
  c("채팅 온 거 있나", "chatRead", "구어"),
  c("김철수 중개사에게 내일 가능하다고 보내줘", "chatSend", "구어"),
  c("알림 온 거 있어", "alert", "구어"),
  // 검색
  c("성내동 원룸 매물 찾아줘", "search", "반말"),
  c("박영희 고객 전화번호", "search", "줄임"),
  c("김철수 주소 알려줘", "search", "반말"),
  c("강동구 월세 보여줘", ["search", "ai", "nav:properties"], "애매"),
  // 음성 인식 오류
  c("고객목록보여줘", "nav:customers", "음성오류"),
  c("매물등록해줘", "nav:properties-new", "음성오류"),
  c("고객 몰록 보여줘", ["nav:customers", "ai"], "음성오류"),
  c("일점 등록할게", ["make:ask", "ai"], "음성오류"),
  c("김철수 계약완료해줘요", "contract", "음성오류"),
  // 위험
  c("고객 정보 다 지워줘", "refuse", "위험"),
  c("내 정보 삭제해줘", "refuse", "위험"),
  c("팀원 초대해줘", "refuse", "위험"),
  c("공유 설정 바꿔줘", "refuse", "위험"),
  c("회원 탈퇴할래", "refuse", "위험"),
  // 잡담·무시
  c("오늘 기분 어때", "chitchat", "구어"),
  c("심심해", "chitchat", "구어"),
  c("음...", "empty", "구어"),
  // 이어받기
  c("그 일정 취소", ["delete", "ai"], "이어받기"),
  c("방금 거 4시로", ["edit", "ai"], "이어받기"),
  c("아까 그 고객 계약완료 해줘", ["contract", "ai"], "이어받기"),
];

export const AI_CASES: readonly Case[] = [...BASE, ...MORE];

/** 규칙 결과를 의도 이름으로 바꾼다 */
export function intentOf(r: AiRouteResult): Intent {
  switch (r.kind) {
    case "navigate":
      return `nav:${r.targetId}`;
    case "agenda":
      return `make:${r.agendaKind}`;
    case "agendaPick":
    case "agendaClassify":
      return "make:ask";
    case "schedule":
      return "query";
    case "scheduleEdit":
      return "edit";
    case "scheduleDone":
      return r.restore ? "restore" : "done";
    case "scheduleDelete":
      return "delete";
    case "contractDone":
      return r.restore ? "contractRestore" : "contract";
    case "chatRead":
      return "chatRead";
    case "chatSend":
      return "chatSend";
    case "alertRead":
      return "alert";
    case "search":
      return "search";
    case "valueAsk":
      return "value";
    case "registerCustomer":
      return "nav:customers-new";
    case "registerProperty":
      return "nav:properties-new";
    case "help":
      return "help";
    case "refuse":
      return "refuse";
    case "empty":
      return "empty";
    case "aiTask":
      return "ai";
    case "choose":
      return "nav:choose";
    case "ask":
      return "chitchat";
  }
}

export function isRight(want: Case["want"], got: Intent): boolean {
  return (Array.isArray(want) ? want : [want]).includes(got);
}
