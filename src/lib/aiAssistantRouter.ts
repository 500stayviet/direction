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
