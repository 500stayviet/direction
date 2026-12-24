/**
 * AI 비서가 지금 할 수 있는 일의 목록(0단계: 화면 이동과 사용법만).
 * 목록에 없는 일은 비서가 실행하지 않는다. 새 기능은 단계가 끝나 승인된 뒤에만 여기에 추가한다.
 */

export type AiNavTarget = {
  id: string;
  /** 고를 때 보여 주는 이름 */
  label: string;
  /** 이동할 화면 경로(고정값만 허용 — 말에서 경로를 만들지 않는다) */
  href: string;
  /** 비서가 이동 전에 하는 말 */
  say: string;
  /** 대화창 예시 문장 */
  example: string;
};

export const AI_NAV_TARGETS: readonly AiNavTarget[] = [
  { id: "home", label: "홈", href: "/", say: "홈 화면으로 이동할게요.", example: "홈으로 가줘" },
  { id: "customers", label: "고객 목록", href: "/customers", say: "고객 목록으로 이동할게요.", example: "고객 목록 보여줘" },
  { id: "customers-new", label: "고객 등록", href: "/customers/new", say: "고객 등록 화면으로 이동할게요.", example: "고객 등록 화면으로 이동해줘" },
  { id: "properties", label: "매물 목록", href: "/properties", say: "매물 목록으로 이동할게요.", example: "매물 목록 보여줘" },
  { id: "properties-new", label: "매물 등록", href: "/properties/new", say: "매물 등록 화면으로 이동할게요.", example: "매물 등록 페이지로 이동해줘" },
  { id: "schedules", label: "일정", href: "/schedules", say: "일정 화면으로 이동할게요.", example: "일정 화면 열어줘" },
  { id: "schedules-new", label: "일정 등록", href: "/schedules/new", say: "일정 등록 화면으로 이동할게요.", example: "일정 등록 화면 열어줘" },
  { id: "news", label: "뉴스", href: "/updates/news", say: "뉴스 목록으로 이동할게요.", example: "뉴스 보여줘" },
  { id: "legal", label: "시행 법령", href: "/updates/legal", say: "시행 법령 목록으로 이동할게요.", example: "시행 법령 보여줘" },
  { id: "guide", label: "사용설명", href: "/about#guide", say: "사용설명 화면으로 이동할게요.", example: "사용설명 보여줘" },
  { id: "chat", label: "채팅 목록", href: "/chat", say: "채팅 목록으로 이동할게요.", example: "채팅 열어줘" },
  { id: "about", label: "서비스 소개", href: "/about", say: "서비스 소개 화면으로 이동할게요.", example: "서비스 소개 열어줘" },
  { id: "terms", label: "약관", href: "/terms", say: "약관 화면으로 이동할게요.", example: "약관 열어줘" },
];

const BY_ID = new Map(AI_NAV_TARGETS.map((t) => [t.id, t]));

export function navTarget(id: string): AiNavTarget | undefined {
  return BY_ID.get(id);
}

/** 대화창 첫 인사 */
export const AI_GREETING = "안녕하세요! 오늘은 뭘 도와드릴까요?";
/** 이전 대화가 있을 때(새 대화로 시작하는 두 번째부터)의 인사 */
export const AI_GREETING_AGAIN = "또 어떤 작업이 필요하세요?";

/** 사용법 안내 머리말. 아래에 AI_EXAMPLES 가 이어진다(인사 바로 다음에 나오는 예시와 같다). */
export const AI_HELP_TEXT = "이렇게 말씀해 보세요.";

export const AI_ASK_WHICH_PLACE = "어느 쪽을 열까요?";
export const AI_NOT_SUPPORTED =
  "그건 제가 도와드릴 수 없어요. 해당 화면에서 직접 해 주세요.";
/** 전화번호·전화 걸기를 말했는데 누구인지 없을 때 */
export const AI_ASK_WHO = "누구인지 말씀해 주세요. 예) 김철수 전화번호 알려줘";
/** 주소·네비를 말했는데 어느 매물인지 없을 때 */
export const AI_ASK_WHICH_PROPERTY = "어느 매물인지 말씀해 주세요. 예) 성내동 매물 네비 켜줘";
/** 전화는 자동으로 걸지 않고 카드의 전화 버튼을 직접 누르게 한다 */
export const AI_CALL_SAY = "전화 버튼을 눌러 주세요.";
/** 비서가 네비를 직접 켜지는 않는다. 상세 화면의 네비 버튼으로 안내 */
export const AI_NAVI_SAY = "카드를 눌러 상세 화면에서 네비 버튼을 눌러 주세요.";
export const AI_NOT_UNDERSTOOD =
  "잘 알아듣지 못했어요. 가고 싶은 화면을 말씀해 주세요. 예) 고객 목록 보여줘";

/**
 * 인사 다음과 사용법 요청에 보여 줄 예시. 사용자가 실제로 자주 할 말만 둔다.
 * (이동·사용설명 같은 보조 말은 일부러 넣지 않는다. 새 기능이 승인되면 여기에 한 줄씩 추가한다.)
 */
export const AI_EXAMPLE_GROUPS: readonly (readonly string[])[] = [
  // 등록
  ["고객 등록해줘", "매물 등록해줘", "방문 일정 만들어줘"],
  // 일정
  ["오늘 일정 어떻게 돼?", "이번 주 일정 알려줘", "내일 9시 일정 4시로 바꿔줘", "김철수 방문 일정 완료로 해줘"],
  // 고객·매물
  ["김철수 계약완료 해줘", "김철수 전화번호 알려줘"],
  // 채팅·알림
  ["안 읽은 채팅 알려줘", "새 알림 알려줘"],
];

/** 사용법 요청에 보여 주는 전체 예시 */
export const AI_EXAMPLES: readonly string[] = AI_EXAMPLE_GROUPS.flat();

let lastPicked = "";

/**
 * 첫 화면에 보여 줄 예시. 들어올 때마다 갈래(등록·일정·고객/매물·채팅/알림)마다 하나씩 + 남은 것 중 하나를 골라
 * 매번 조금씩 다른 예시를 보여 준다(직전과 같은 묶음은 피한다). 전체는 "사용법 알려줘"에서 본다.
 */
export function pickAiExamples(rand: () => number = Math.random, extra = 1): string[] {
  const pickOne = <T,>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  let out: string[] = [];
  for (let i = 0; i < 4; i++) {
    const rest = AI_EXAMPLES.slice();
    out = AI_EXAMPLE_GROUPS.map((g) => pickOne(g));
    for (let k = 0; k < extra; k++) {
      const left = rest.filter((x) => !out.includes(x));
      if (left.length) out.push(pickOne(left));
    }
    if (out.join("|") !== lastPicked) break;
  }
  lastPicked = out.join("|");
  return out;
}

/** AI가 되물을 때 보여 주는 선택 버튼의 말. 누르면 이 말을 한 것으로 처리되며, 규칙이 바로 알아듣는 분명한 문장이다 */
export function assistantOptionText(task: import("@/lib/aiAssistantAi").AssistantTask): string {
  if (task.type === "go") return navTarget(task.id)?.example ?? "홈으로 가줘";
  if (task.type === "make") {
    const label = { visit: "방문", contract: "계약서", balance: "잔금", moveIn: "입주", outing: "임장", other: "업무" }[task.kind];
    return `${label} 일정 만들어줘`;
  }
  switch (task.id) {
    case "edit":
      return "일정 옮겨줘";
    case "done":
      return "일정 완료해줘";
    case "restore":
      return "일정 완료 복구해줘";
    case "delete":
      return "일정 취소해줘";
    case "contract":
      return "계약완료 처리해줘";
    case "chatRead":
      return "채팅 읽어줘";
    case "chatSend":
      return "답장 보내줘";
    case "alert":
      return "알림 읽어줘";
    case "query":
      return "오늘 일정 알려줘";
    case "search":
      return "고객 목록 보여줘";
    case "value":
      return "오늘 임장할 곳 주소가 뭐야";
    case "help":
    case "none":
      return "사용법 알려줘";
  }
}
