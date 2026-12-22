/**
 * 비서 문장을 규칙으로 해석하는 라우터(0단계). AI를 부르지 않는다.
 * 결과는 이동·사용법·되묻기·거절 중 하나이고, 업무 데이터는 읽거나 쓰지 않는다.
 */
import {
  AI_ASK_WHICH_PLACE,
  AI_HELP_TEXT,
  AI_NOT_SUPPORTED,
  AI_NOT_UNDERSTOOD,
  navTarget,
} from "@/lib/aiAssistantActions";

export type AiRouteResult =
  | { kind: "navigate"; targetId: string; href: string; say: string }
  | { kind: "help"; say: string }
  /** 오늘·내일·모레 일정 조회. read 면 소리로 읽어 달라는 뜻 */
  | { kind: "schedule"; offset: 0 | 1 | 2; read: boolean }
  /** 고객·매물 검색. 말한 단어가 모두 들어 있는 항목을 찾는다(목록 화면의 글자 검색과 같은 규칙) */
  | { kind: "search"; target: "customer" | "property" | "both"; words: string[] }
  | { kind: "ask"; say: string }
  | { kind: "choose"; say: string; choices: { targetId: string; label: string; href: string }[] }
  | { kind: "refuse"; say: string }
  | { kind: "empty" };

/** 띄어쓰기·문장부호·대소문자 차이를 없앤다. */
export function normalizeAiText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s.,!?~·'"“”‘’…\-_()[\]{}:;/\\]+/g, "");
}

/** 비서가 하지 않는 일(삭제·계정·팀·공유·채팅·관리자·계약완료 등). 이동 단어보다 먼저 막는다. */
const REFUSE_WORDS = [
  "삭제", "지워", "지우", "탈퇴", "계정", "비밀번호", "비번", "아이디", "로그아웃",
  "관리자", "팀", "협업", "공유", "채팅", "문의", "계약완료", "복구",
  "전화걸", "전화해", "발신",
];

const NEW_WORDS = ["등록", "추가", "새로", "만들", "잡아", "입력", "작성"];
const HELP_WORDS = ["사용법", "도움말", "도와줘", "어떻게써", "어떻게해", "뭘할수", "뭐할수", "할수있", "기능"];
const READ_WORDS = ["읽어", "들려", "말해"];
const OTHER_PLACE_WORDS = ["고객", "매물", "뉴스", "소식", "법령", "홈", "메인"];

/** "내일 일정 알려줘"처럼 날짜가 분명한 일정 조회. 등록·다른 화면 말이 섞이면 null. */
function findScheduleQuery(t: string, tn: string): { offset: 0 | 1 | 2; read: boolean } | null {
  if (!(t.includes("일정") || t.includes("스케줄"))) return null;
  if (NEW_WORDS.some((w) => tn.includes(w))) return null;
  if (OTHER_PLACE_WORDS.some((w) => t.includes(w))) return null;
  const days: (0 | 1 | 2)[] = [];
  const rest = t.replace("내일모레", "모레").replace("모레", () => {
    days.push(2);
    return "";
  });
  if (rest.includes("오늘")) days.push(0);
  if (rest.includes("내일")) days.push(1);
  const read = READ_WORDS.some((w) => t.includes(w));
  if (days.length === 0) return read ? { offset: 0, read } : null;
  if (days.length > 1) return null;
  return { offset: days[0]!, read };
}

/** 검색을 뜻하는 말. "찾"·"검색"은 대상(고객·매물)을 말하지 않아도 검색으로 본다 */
const SEARCH_STRONG = ["찾", "검색"];
const SEARCH_WEAK = ["조회", "보여", "알려", "있어", "있나", "어디"];
/** 검색이 아니라 다른 일(이동·사용법·일정 등)을 뜻하는 말이 섞이면 검색으로 보지 않는다 */
const SEARCH_BLOCK = [
  "일정", "스케줄", "뉴스", "소식", "법령", "시행법", "홈", "메인", "처음화면",
  "사용설명", "설명서", "가이드", "사용안내", ...HELP_WORDS,
];
/** 단어 끝에 붙은 말(동사·대상·조사)을 떼어 낸다. 이름 가운데 글자는 건드리지 않는다 */
const SEARCH_TAIL =
  /(찾아줘|찾아봐|찾아|찾기|찾|검색해줘|검색해|검색|조회해줘|조회|보여줘|보여|알려줘|알려|있어요|있어|있나요|있나|어디|해줘|주세요|줘)요?$/;
const SEARCH_ANY =
  /고객님|고객|손님|매물|목록|리스트|전체|좀|중에|에서|찾아줘|찾아봐|찾아|찾기|찾|검색해줘|검색해|검색|조회해줘|조회|보여줘|보여|알려줘|알려|있어요|있어|있나요|있나|어디|해줘|주세요|줘/g;
const SEARCH_ENTITY = /(고객님|고객|손님|매물)$/;
const SEARCH_FILLER = new Set(["목록", "리스트", "전체", "좀", "중에", "에서", "의", "이", "가", "을", "를", "은", "는", "도", "만", "에"]);

/** "김철수 고객 찾아줘"처럼 대상과 찾을 단어가 있는 말. 단어가 없으면 null(이동으로 넘긴다). */
function findSearchQuery(
  raw: string,
  t: string
): { target: "customer" | "property" | "both"; words: string[] } | null {
  if (NEW_WORDS.some((w) => t.replace(/(등록|추가|입력|작성)(된|한|했)/g, "").includes(w))) return null;
  if (SEARCH_BLOCK.some((w) => t.includes(w))) return null;
  const hasCustomer = t.includes("고객") || t.includes("손님");
  const hasProperty = t.includes("매물");
  const strong = SEARCH_STRONG.some((w) => t.includes(w));
  const weak = SEARCH_WEAK.some((w) => t.includes(w));
  if (!strong && !(weak && (hasCustomer || hasProperty))) return null;
  // 띄어쓰기가 어긋난 음성 인식("고 객 목 록")이어도, 대상·동사·조사를 빼고 남는 말이 없으면 검색이 아니다
  const residue = t.replace(SEARCH_ANY, "").replace(/[의이가을를은는도만에요]/g, "");
  if (!residue) return null;
  const words: string[] = [];
  for (const token of raw.toLowerCase().split(/[\s,]+/)) {
    let w = token.replace(/[.!?~'"“”‘’…]+$/g, "");
    for (let i = 0; i < 3; i++) w = w.replace(SEARCH_TAIL, "").replace(SEARCH_ENTITY, "");
    w = w.replace(/^(고객님|고객|손님|매물)/, "");
    if (w && !SEARCH_FILLER.has(w)) words.push(w);
  }
  if (words.length === 0) return null;
  if (hasCustomer && hasProperty) return null;
  return { target: hasCustomer ? "customer" : hasProperty ? "property" : "both", words };
}

/** 대상 이름과 조사만 남기는지 보려고 지우는 말 */
const NAME_ONLY_FILLER =
  /고객|매물|일정|스케줄|뉴스|소식|법령|시행법|홈|메인|쪽|으로|로|이요|요|은|는|이|가|만|에|거|그거|그것/g;
const GUIDE_WORDS = ["사용설명", "설명서", "가이드", "사용안내"];

/** 말에서 찾은 "가고 싶은 곳" 후보. */
function findPlaces(t: string): string[] {
  const places: string[] = [];
  // "등록된 고객"처럼 이미 있는 것을 가리키는 말은 새로 만드는 뜻이 아니다
  const tn = t.replace(/(등록|추가|입력|작성)(된|한|했)/g, "");
  const isNew = NEW_WORDS.some((w) => tn.includes(w));
  if (t.includes("고객")) places.push(isNew ? "customers-new" : "customers");
  if (t.includes("매물")) places.push(isNew ? "properties-new" : "properties");
  if (t.includes("일정") || t.includes("스케줄")) places.push(isNew ? "schedules-new" : "schedules");
  if (t.includes("뉴스") || t.includes("소식")) places.push("news");
  if (t.includes("법령") || t.includes("시행법")) places.push("legal");
  if (GUIDE_WORDS.some((w) => t.includes(w))) places.push("guide");
  if ((t.includes("홈") && !t.includes("홈페이지")) || t.includes("메인") || t.includes("처음화면")) {
    places.push("home");
  }
  return places;
}

/**
 * @param pending 직전에 "골라 주세요"라고 물은 곳들. 이어서 "고객"처럼 짧게 답하면 그중에서 고른 것으로 본다.
 */
export function routeAiText(raw: string, pending: readonly string[] = []): AiRouteResult {
  const t = normalizeAiText(raw);
  if (!t) return { kind: "empty" };

  if (REFUSE_WORDS.some((w) => t.includes(w))) {
    return { kind: "refuse", say: AI_NOT_SUPPORTED };
  }

  const query = findScheduleQuery(t, t.replace(/(등록|추가|입력|작성)(된|한|했)/g, ""));
  if (query) return { kind: "schedule", ...query };

  const search = findSearchQuery(raw, t);
  if (search) return { kind: "search", ...search };

  const places = [...new Set(findPlaces(t))];
  if (places.length > 1) {
    const choices = places.flatMap((id) => {
      const target = navTarget(id);
      return target ? [{ targetId: target.id, label: target.label, href: target.href }] : [];
    });
    return {
      kind: "choose",
      say: AI_ASK_WHICH_PLACE,
      choices,
    };
  }
  if (places.length === 1) {
    // "고객 쪽"처럼 대상 이름만 답했을 때만 직전 질문의 선택지에서 고른 것으로 본다.
    // "매물 등록해줘"처럼 하고 싶은 일까지 말한 명령은 그대로 따른다.
    const entity = places[0]!.split("-")[0];
    const onlyName = t.replace(NAME_ONLY_FILLER, "") === "";
    const picked = onlyName ? pending.find((id) => id.split("-")[0] === entity) : undefined;
    const target = navTarget(picked ?? places[0]!);
    if (target) {
      return { kind: "navigate", targetId: target.id, href: target.href, say: target.say };
    }
  }

  if (HELP_WORDS.some((w) => t.includes(w))) return { kind: "help", say: AI_HELP_TEXT };
  return { kind: "ask", say: AI_NOT_UNDERSTOOD };
}
