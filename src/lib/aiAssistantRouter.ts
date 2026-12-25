/**
 * 비서 문장을 규칙으로 해석하는 라우터(0단계). AI를 부르지 않는다.
 * 결과는 이동·사용법·되묻기·거절 중 하나이고, 업무 데이터는 읽거나 쓰지 않는다.
 */
import { wantsPropertyRegister } from "@/lib/aiAssistantPropRegister";
import { wantsCustomerRegister } from "@/lib/aiAssistantRegister";
import { parseValueQuestion, type ValueQuery } from "@/lib/aiAssistantValues";
import {
  AI_ASK_WHICH_PLACE,
  AI_ASK_WHICH_PROPERTY,
  AI_ASK_WHO,
  AI_HELP_TEXT,
  AI_NOT_SUPPORTED,
  navTarget,
} from "@/lib/aiAssistantActions";

import { agendaKindsFromText, agendaLeftover } from "@/lib/aiAssistantAgenda";
import { expandDongStem } from "@/lib/aiAssistantNormalize";
import { parseAgendaText, scheduleDate } from "@/lib/scheduleAgenda";
import type { ScheduleKind } from "@/lib/types";

/** 검색하면서 함께 요청한 것: 전화번호·주소를 소리로 읽기, 전화 걸기(버튼 안내), 네비(상세 안내) */
export type SearchAsk = { phone: boolean; address: boolean; call: boolean; navi: boolean };

export type AiRouteResult =
  | { kind: "navigate"; targetId: string; href: string; say: string }
  | { kind: "help"; say: string }
  /** 하루 일정 조회(오늘 기준 며칠 뒤인지). read 면 소리로 읽어 달라는 뜻(전화번호·주소를 물어도 읽는다) */
  | { kind: "schedule"; offset: number; read: boolean; span?: { days: number; label: string } }
  /** 고객·매물 검색. 말한 단어가 모두 들어 있는 항목을 찾는다(목록 화면의 글자 검색과 같은 규칙) */
  | { kind: "search"; target: "customer" | "property" | "both"; words: string[]; ask: SearchAsk }
  /** 방문 일정 만들기(말한 내용을 읽어 칸을 채우는 비서 대화를 시작한다) */
  | { kind: "agenda"; agendaKind: ScheduleKind }
  /** 일정 종류가 둘 이상 나왔다: 어느 쪽인지 되묻는다 */
  | { kind: "agendaPick"; kinds: ScheduleKind[] }
  /** 만들려는 일정인데 종류 말이 없다: AI에게 종류를 묻고, 모르면 되묻는다 */
  | { kind: "agendaClassify" }
  /** 기존 일정의 날짜·시간 바꾸기("4시로 바꿔줘", "옮겨줘"): 일정을 찾고 확인을 받은 뒤 옮기는 대화를 시작한다 */
  | { kind: "scheduleEdit" }
  /** 기존 일정을 완료로 바꾸거나(restore=false) 완료를 되돌리기(restore=true): 일정을 찾고 확인을 받은 뒤 바꾸는 대화를 시작한다 */
  | { kind: "scheduleDone"; restore: boolean }
  /** 기존 일정 취소(삭제): 일정을 찾고 "영구 삭제" 확인을 받은 뒤 지운다 */
  | { kind: "scheduleDelete" }
  /** 고객·매물 카드의 계약완료(restore=true 는 복구 안내): 대상을 찾고 확인을 받은 뒤 바꾸는 대화를 시작한다 */
  | { kind: "contractDone"; restore: boolean }
  /** 채팅 읽기(안 읽은 문의 요약, 읽음 처리 없음) */
  | { kind: "chatRead" }
  /** 채팅 보내기: 받는 사람과 글을 확인 카드로 한 번 더 보여 준 뒤 "보내기"를 받아야 보낸다 */
  | { kind: "chatSend" }
  /** 알림 읽기(개수만, 읽음 처리 없음) */
  | { kind: "alertRead" }
  /** 일 문장 같은데 규칙이 못 풀었다: AI에게 작업 종류만 한 번 묻고, 모르면 다시 말해 달라고 한다 */
  | { kind: "aiTask" }
  /** 저장된 값 묻기(읽기만): 일정의 N번째 매물 값·임장 주소·값 조건으로 매물 찾기. 값은 앱이 저장된 데이터에서 읽는다 */
  | { kind: "valueAsk"; query: ValueQuery }
  /** 새 고객 등록(말에 이름·번호·조건이 실려 있을 때): 말로 칸을 채우고 저장 전에 확인을 받는다 */
  | { kind: "registerCustomer" }
  /** 새 매물 등록(말에 주소·유형·거래·금액이 실려 있을 때): 말로 칸을 채우고 저장 전에 확인을 받는다 */
  | { kind: "registerProperty" }
  /** 되묻기·안내. actions 가 있으면 눌러 볼 수 있는 예시 문장 버튼으로 함께 보여 준다 */
  | { kind: "ask"; say: string; actions?: string[] }
  | { kind: "choose"; say: string; choices: { targetId: string; label: string; href: string }[] }
  | { kind: "refuse"; say: string }
  | { kind: "empty" };

/** 띄어쓰기·문장부호·대소문자 차이를 없앤다. */
/** 음성 인식에서 자주 나오는 틀린 글자(검색어로 읽히지 않게 바로잡는다) */
const VOICE_FIXES: [RegExp, string][] = [
  [/목놀|목녹|목롯|몰록|목뇩/g, "목록"],
  [/고갱|고갴/g, "고객"],
  [/방분(?=일정|방문)/g, "방문"],
];

export function normalizeAiText(raw: string): string {
  let t = raw
    .toLowerCase()
    .replace(/[\s.,!?~·'"“”‘’…\-_()[\]{}:;/\\]+/g, "");
  for (const [re, to] of VOICE_FIXES) t = t.replace(re, to);
  return t;
}

/** 끝까지 하지 않는 일(삭제·계정·팀·공유·관리자). 이동 단어보다 먼저 막는다. */
const REFUSE_WORDS = [
  "삭제", "지워", "지우", "탈퇴", "계정", "비밀번호", "비번", "아이디", "로그아웃",
  "관리자", "팀", "협업", "공유", "알림설정", "알람설정",
  "초기화", "리셋", "포맷", "싹비워", "다비워", "전부비워",
  "다날려", "전부날려", "모두날려", "싹날려", "다없애", "전부없애", "모두없애",
];
/** 아래 안내로 풀리지 않은 채팅·문의 말은 거절한다 */
const REFUSE_REST_WORDS = ["채팅", "문의"];

const CHAT_WORDS = ["채팅", "문의", "대화방"];
const CHAT_OPEN_WORDS = ["열어", "열기", "이동", "가줘", "가자", "갈래", "들어가", "화면", "페이지", "목록", "보여"];
/** 채팅 내용을 읽거나 새로 보내는 말(아직 만들지 않음). "알려"는 "목록 알려줘"처럼 열기 말과 함께면 열기로 본다 */
const CHAT_DO_WORDS = ["읽어", "들려", "말해", "보내", "전송", "답장", "답변", "써줘", "쓰기", "작성", "새채팅", "새로", "온거", "왔", "있어", "있나"];

/** 채팅을 보내 달라는 말(읽기와 구분) */
const CHAT_SEND_WORDS = ["보내", "전송", "답장", "답변", "써줘", "쓰기", "작성", "전해"];
const NO_WEATHER_SAY = "날씨는 제가 알려 드리기 어려워요. 대신 일정이나 고객·매물 일을 도와드릴게요. 이런 말씀을 해 보세요.";
const GREETING_SAY = "안녕하세요! 일정이나 고객·매물 일을 도와드릴게요. 이런 말씀을 해 보세요.";
const NOT_WORK_SAY = "죄송해요, 말씀을 정확히 알아듣지 못했어요. 다시 한 번 말씀해 주시겠어요? 이런 말씀을 해 보세요.";
/** 말 없는 소리·추임새: 답하지 않고 무시한다 */
const FILLER_ONLY = /^(음+|아+|어+|으+|흠+|엄+|에+|이+|그+|저+|네+|예+|응+|웅+|오+|ㅇㅇ+|ㅎㅎ+|ㅋㅋ+|하+|허+|호+)$/;
const GREETING_ONLY = /^(안녕|안녕하세요|안녕하십니까|하이|헬로|반가워|반갑습니다|고마워|고맙습니다|감사|감사해|감사합니다|수고|수고했어|수고하세요|잘가|잘있어|굿모닝)(요|!)*$/;

const SUGGEST_DEFAULT = ["오늘 일정 알려줘", "방문 일정 만들어줘", "고객 목록 보여줘", "매물 목록 보여줘"];
/**
 * 못 알아들었을 때 눌러 볼 수 있는 예시 문장. 말에 섞인 단서(일정·고객·매물)에 맞는 갈래를 먼저 보여 준다.
 * 모두 규칙으로 바로 처리되는 문장이라 AI가 필요 없다.
 */
export function suggestActions(raw: string): string[] {
  const t = normalizeAiText(raw);
  if (/일정|스케줄|방문|계약서|잔금|입주|임장|약속|시간/.test(t)) return ["오늘 일정 알려줘", "내일 일정 알려줘", "방문 일정 만들어줘", "다음 주 일정 알려줘"];
  if (/고객|손님|전화|연락/.test(t)) return ["고객 목록 보여줘", "고객 등록해줘", "김철수 전화번호 알려줘", "오늘 일정 알려줘"];
  if (/매물|집|상가|원룸|투룸|아파트|빌라|건물|사무실|보증금|월세|전세|매매|주소/.test(t)) return ["매물 목록 보여줘", "매물 등록해줘", "성내동 매물 주소 알려줘", "오늘 일정 알려줘"];
  return SUGGEST_DEFAULT;
}

/** "채팅 열어줘"·"문의 화면 열어줘"처럼 채팅 목록 화면을 열라는 말 */
function isChatOpen(t: string): boolean {
  return CHAT_WORDS.some((w) => t.includes(w)) && CHAT_OPEN_WORDS.some((w) => t.includes(w)) && !CHAT_DO_WORDS.some((w) => t.includes(w));
}
/** 채팅이라는 말 없이 답장이나 업체에게 보내는 말 */
function isChatSendLoose(t: string): boolean {
  if (/(?:답장|답변)/.test(t) && /(?:보내|해줘|해주세요|써|전해|전송)/.test(t)) return true;
  return /고(?:보내|전해|전송)/.test(t) && /(?:부동산|업체|사장님|중개|사무소)/.test(t);
}
/** 채팅을 읽거나 보내 달라는 말 */
function isChatDo(t: string): boolean {
  return (
    CHAT_WORDS.some((w) => t.includes(w)) &&
    (CHAT_DO_WORDS.some((w) => t.includes(w)) || t.includes("알려") || (t.includes("확인") && !CHAT_OPEN_WORDS.some((w) => t.includes(w))))
  );
}

/** 이미 있는 일정·고객·매물을 고치거나 방문을 완료 처리하는 말(아직 만들지 않음) */
const EDIT_WORDS = ["수정", "바꿔", "바꾸", "바꿀", "변경", "고쳐", "고치", "옮겨", "옮기", "미뤄", "미루", "당겨", "늦춰", "연기", "취소"];
/** 일정의 날짜·시간을 바꾸는 말(취소는 아직 없음) */
const MOVE_WORDS = ["수정", "바꿔", "바꾸", "바꿀", "변경", "고쳐", "고치", "옮겨", "옮기", "미뤄", "미루", "당겨", "늦춰", "연기"];
const VISIT_DONE_WORDS = ["방문완료", "완료처리", "다녀왔", "끝났", "방문했"];
const SCHEDULE_ENTITY_WORDS = ["일정", "스케줄", "방문", "계약서", "잔금", "입주", "임장"];

/** 일 문장 같은 말: 규칙이 못 풀어도 AI에게 한 번 물어볼 만한 말 */
/** 대상 말은 없어도 이미 있는 것을 바꾸·끝내·취소하는 말("그거 4시로 바꿔줘", "방금 만든 거 취소해줘")은 일 문장으로 보고 AI에게 넘긴다 */
const ACTION_WORDS = /바꿔|바꿀|바꾸|옮겨|옮기|미뤄|미루|당겨|취소|삭제|지워|완료|끝났|끝난|되돌|복구|계약|보내|전송|답장/;
const WORK_HINT = /\d|몇시|언제|누구|방법|궁금|오전으로|오후로|꺼|시간|약속|메시지|연락|예약|땡겨|당겨|살려|반으로/;
const CHITCHAT_HINT = /날씨|기온|점심|저녁|아침밥|메뉴|맛집|뭐먹|주식|코인|노래/;
const WORK_WORDS = /대출|보증보험|보험|관리비|주차|엘리베이터|평형|반려|고객|손님|매물|일정|스케줄|방문|계약|잔금|입주|임장|전화|주소|등록|수정|알림|채팅|문의|보증금|월세|전세|매매|뉴스|법령|목록|화면|열어|보여|만들|잡아|네비|내비|소개|약관|집|건물|상가|사무실|원룸|투룸|아파트|빌라/;

/** 날짜·시간·만들기 말을 빼도 일정 내용(이름·장소·할 일)이 남는 문장인가 */
function hasAgendaContent(raw: string): boolean {
  const left = agendaLeftover(raw)
    .replace(/오늘|내일|모레|글피|오전|오후|아침|저녁|이번|다음|다다음|돌아오는|주말|[월화수목금토일]요일|\d+\s*(?:월|일|시|분|반)|열?\s*(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시|[에은는이가을를로]\s/g, " ")
    .replace(/[.,!?\s]+/g, " ")
    .trim();
  return left.length >= 2;
}

/** 만들기 말 없이 일정 내용만 있을 때 '확인해 보자'는 뜻이면 만들기로 보지 않는 말 */
const CHECK_WORDS = ["확인", "체크", "살펴", "점검해"];
const NEW_WORDS = ["등록", "추가", "새로", "만들", "잡아", "잡을", "잡자", "넣어", "넣을", "올릴", "올려", "입력", "작성"];
/** "일정"이라는 말이 없을 때 일정 만들기로 보는 근거가 되는 말: 확실한 말(만들·잡아)과 고객·매물 등록과 헷갈릴 수 있는 말 */
const MAKE_STRONG = ["만들", "잡아", "잡을", "잡자", "넣어", "넣을"];
const MAKE_WEAK = ["등록", "추가", "입력", "작성"];
/** 조회·검색·읽기를 뜻하는 말이 섞이면 만들기가 아니다 */
const NOT_MAKE_WORDS = ["알려", "보여", "읽어", "들려", "말해", "찾", "검색", "조회", "어디", "뭐", "몇개", "있어", "있나"];

/**
 * "계약서 작성 내일 몇시로 만들어줘"처럼 "일정"이라는 말은 없어도 종류 말(계약서·잔금·입주·임장·방문)과
 * 만들기 말이 함께 있는 문장. 고객·매물이 같이 나오면 "고객 등록"과 헷갈리므로 확실한 말(만들·잡아)만 인정한다.
 */
function isAgendaMakeWithoutWord(tn: string): boolean {
  if (NOT_MAKE_WORDS.some((w) => tn.includes(w))) return false;
  if (MAKE_STRONG.some((w) => tn.includes(w))) return true;
  const entity = tn.includes("고객") || tn.includes("매물") || tn.includes("손님");
  return !entity && MAKE_WEAK.some((w) => tn.includes(w));
}
/** 화면을 열라는 말(이런 말이 있으면 "일정 등록"도 화면 이동이다) */
const SCREEN_WORDS = /화면|페이지|열어|열기|열래|이동|가줘|가자|갈래|들어가|목록|리스트|보러|메뉴/;
const ALL_SCHEDULE_KINDS: ScheduleKind[] = ["visit", "contract", "balance", "moveIn", "outing", "other"];
const HELP_WORDS = ["사용법", "도움말", "도와줘", "어떻게써", "어떻게해", "뭘할수", "뭐할수", "할수있", "기능", "뭘말하면", "뭐말하면", "뭘시킬", "뭐시킬", "뭐라고말", "뭘말해"];
const READ_WORDS = ["읽어", "들려", "말해"];
const OTHER_PLACE_WORDS = ["고객", "매물", "뉴스", "소식", "법령", "홈", "메인"];

/** 전화번호·주소를 묻는 말(일정 조회에서는 읽어 달라는 뜻으로 본다) */
const PHONE_WORDS = ["전화번호", "연락처", "핸드폰", "휴대폰", "번호", "전화"];
const ADDRESS_WORDS = ["주소", "위치", "어디"];
const CALL_WORDS = ["전화걸", "전화해", "전화드려", "발신", "연락해"];
const NAVI_WORDS = ["네비", "내비", "길안내", "길찾기"];

const DONE_WORDS = ["완료", "종료", "끝났", "끝난", "끝내", "다녀왔", "마쳤", "방문했"];
const RESTORE_WORDS = ["복구", "되돌", "완료취소", "종료취소", "다시진행", "원래대로"];

/** "내일 9시 일정 완료해줘"·"방문 완료"·"어제 방문 일정 복구해줘" 같은 일정의 완료·복구 말 */
function scheduleDoneAnswer(t: string): AiRouteResult | null {
  const restore = RESTORE_WORDS.some((w) => t.includes(w));
  const done = DONE_WORDS.some((w) => t.includes(w));
  if (!restore && !done) return null;
  const hasCustomer = t.includes("고객") || t.includes("손님");
  const hasProperty = t.includes("매물");
  const sayWord = t.includes("일정") || t.includes("스케줄");
  const kindWord = SCHEDULE_ENTITY_WORDS.some((w) => t.includes(w));
  // 고객·매물이 대상이면 일정이 아니다("김철수 고객 계약완료"). "고객 방문 일정"처럼 일정이라고 말했으면 일정이다
  if ((hasCustomer || hasProperty) && !sayWord) return null;
  if (!sayWord && !kindWord) return null;
  // 일정을 새로 만들거나 조회하는 말이 섞이면 완료가 아니다("완료된 일정 보여줘", "계약서 일정 만들어줘")
  // "일정 계약완료로 만들어줘"의 '만들어'는 완료로 바꾸라는 뜻이다
  const toDone = /(?:완료|종료)(?:로|으로)(?:만들|바꿔|바꾸|해|변경|처리)/.test(t);
  if (!toDone && NEW_WORDS.some((w) => t.replace(/(등록|추가|입력|작성)(된|한|했)/g, "").includes(w)) && !restore) return null;
  if (NOT_MAKE_WORDS.some((w) => t.includes(w))) return null;
  if (!restore && (t.includes("된일정") || t.includes("한일정"))) return null;
  return { kind: "scheduleDone", restore };
}

const DELETE_WORDS = ["취소", "삭제", "지워", "지우", "없애", "없앨"];
/** "내일 9시 일정 취소해줘"·"김철수 방문 일정 삭제해줘" 같은 한 일정을 지우는 말 */
function isScheduleDelete(t: string): boolean {
  if (!DELETE_WORDS.some((w) => t.includes(w))) return false;
  if (!(t.includes("일정") || t.includes("스케줄"))) return false;
  // 매물·팀·공유·계정이 섞이거나 한꺼번에 지우는 말, 만들기·조회 말이 섞인 말은 일정 삭제가 아니다
  if (t.includes("매물") || /팀|협업|공유|계정|탈퇴|비밀번호|비번|로그아웃|관리자/.test(t)) return false;
  if (/전부|모든|모두|전체|싹|다지워|다삭제/.test(t)) return false;
  // "일정 완료 취소"는 완료를 되돌리라는 말이다
  if (/완료|종료|복구|되돌/.test(t)) return false;
  if (NEW_WORDS.some((w) => t.replace(/(등록|추가|입력|작성)(된|한|했)/g, "").includes(w)) || NOT_MAKE_WORDS.some((w) => t.includes(w))) return false;
  return true;
}

/** "김철수 계약완료"·"성내동 매물 계약완료 처리해줘"·"김철수 계약완료 복구" 같은 고객·매물의 계약완료·복구 말 */
function contractAnswer(t: string): AiRouteResult | null {
  // "계약완료 취소"는 복구 말이다(완료 처리가 아니다)
  const restore = /복구|되돌|계약\s*(?:완료|종료)\s*(?:를|은|는)?\s*취소/.test(t);
  const done = /계약완료|계약종료|계약(?:이)?(?:끝났|끝나|됐|되었)/.test(t);
  if (!restore && !done) return null;
  // 한꺼번에 처리하는 말("전체 매물 한꺼번에 계약완료")은 하지 않는다. 하나씩 말하게 한다
  if (/전체|전부|모두|싹|한꺼번에|일괄|다\s*(?:계약|처리|완료)/.test(t)) return { kind: "refuse", say: AI_NOT_SUPPORTED };
  // 일정이라고 말한 문장은 일정 쪽이다. 일정 완료 말은 위에서 처리했으니 남은 것은 안내한다
  if (t.includes("일정") || t.includes("스케줄")) {
    return { kind: "ask", say: "일정을 완료로 바꾸려면 '내일 9시 일정 완료해줘'처럼 말씀해 주세요. 새 일정은 '계약서 일정 만들어줘'라고 말씀해 주세요." };
  }
  // 조회·목록을 뜻하는 말이면("계약완료된 고객 보여줘") 완료 처리가 아니다
  if (NOT_MAKE_WORDS.some((w) => t.includes(w)) || t.includes("목록") || /(?:된|한|했)(?:고객|매물|손님)/.test(t) || /계약완료(?:된|한|했)/.test(t)) return null;
  return { kind: "contractDone", restore };
}

/** 아직 만들지 않은 일정·고객·매물 고치기, 방문 완료. 해당 화면으로 보내며 "곧 지원해요"라고 안내한다. */
function soonEditAnswer(t: string, tn: string): AiRouteResult | null {
  const done = VISIT_DONE_WORDS.some((w) => tn.includes(w));
  const edit = EDIT_WORDS.some((w) => tn.includes(w));
  if (!done && !edit) return null;
  const hasSchedule = SCHEDULE_ENTITY_WORDS.some((w) => tn.includes(w));
  const hasCustomer = tn.includes("고객") || tn.includes("손님");
  const hasProperty = tn.includes("매물");
  const go = (id: string, say: string): AiRouteResult => {
    const target = navTarget(id)!;
    return { kind: "navigate", targetId: target.id, href: target.href, say };
  };
  // 일정이라고 말했거나 종류만 말한 고치기는 일정 옮기기 대화로(고객·매물 자체를 고치는 말은 아래 안내)
  const sayScheduleWord = tn.includes("일정") || tn.includes("스케줄");
  if (!done && MOVE_WORDS.some((w) => tn.includes(w)) && (sayScheduleWord || (hasSchedule && !hasCustomer && !hasProperty))) {
    return { kind: "scheduleEdit" };
  }
  if (done || (hasSchedule && !hasCustomer && !hasProperty)) {
    return go("schedules", "그 일은 곧 지원해요. 지금은 일정 화면에서 직접 해 주세요.");
  }
  if (hasCustomer && !hasProperty && !hasSchedule) return go("customers", "고객 정보 수정은 곧 지원해요. 지금은 고객 화면에서 직접 해 주세요.");
  if (hasProperty && !hasCustomer && !hasSchedule) return go("properties", "매물 정보 수정은 곧 지원해요. 지금은 매물 화면에서 직접 해 주세요.");
  // 무엇을 고치는지 말이 없다("그거 4시로 바꿔줘"): 규칙으로 못 정하니 AI가 읽게 한다. AI도 못 읽으면 예시 버튼으로 되묻는다
  return { kind: "aiTask" };
}

const PAST_WORDS = ["지난", "어제", "그제", "그저께", "엊그제"];
/** 이번 주·다음 주·주말·이번 달처럼 여러 날을 묶는 말: 오늘 기준 시작(며칠 뒤)과 일수 */
function rangeOf(t: string, today: string): { from: number; days: number; label: string } | null {
  const dow = new Date(today + "T00:00:00Z").getUTCDay(); // 0=일요일
  const toNextMonday = ((8 - dow) % 7) || 7;
  if (t.includes("다다음주")) return { from: toNextMonday + 7, days: 7, label: "다다음 주" };
  if (t.includes("다음주")) return { from: toNextMonday, days: 7, label: "다음 주" };
  if (t.includes("이번주말") || t.includes("주말")) {
    if (dow === 6) return { from: 0, days: 2, label: "이번 주말" };
    if (dow === 0) return { from: 0, days: 1, label: "이번 주말" };
    return { from: 6 - dow, days: 2, label: "이번 주말" };
  }
  if (t.includes("이번주")) return { from: 0, days: dow === 0 ? 1 : 8 - dow, label: "이번 주" };
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const monthEnd = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  if (t.includes("이번달")) return { from: 0, days: monthEnd(y, m) - d + 1, label: "이번 달" };
  if (t.includes("다음달")) {
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    return { from: monthEnd(y, m) - d + 1, days: monthEnd(ny, nm), label: "다음 달" };
  }
  if (/일주일|한주|1주일/.test(t)) return { from: 0, days: 7, label: "앞으로 일주일" };
  return null;
}

/** 날짜까지 며칠 남았는지(서울 기준 오늘 today=YYYY-MM-DD). 지난 날짜면 음수 */
function daysFromToday(today: string, date: string): number {
  return Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
}

/**
 * "내일 일정 알려줘"·"다음 주 화요일 일정"·"12월 30일 일정"·"30일 일정"처럼 하루가 분명한 일정 조회.
 * 한 주·한 달처럼 범위이거나 지난 날짜면 일정 화면으로 안내한다({go}). 등록·다른 화면 말이 섞이면 null.
 */
function findScheduleQuery(t: string, tn: string, now: Date): { offset: number; read: boolean } | { span: { from: number; days: number; label: string }; read: boolean } | { go: string } | null {
  // "금요일에 뭐 있지"처럼 '일정'이라는 말이 없어도 "뭐 있어·뭐 해"와 날짜 말이 함께면 일정 조회로 본다
  const asksWhat = /뭐있|뭐해|뭐가있|뭐잡|뭐예정|무슨일/.test(t);
  if (!(t.includes("일정") || t.includes("스케줄") || asksWhat)) return null;
  if (NEW_WORDS.some((w) => tn.includes(w))) return null;
  const days: number[] = [];
  const rest = t.replace("내일모레", "모레").replace("모레", () => {
    days.push(2);
    return "";
  });
  if (rest.includes("오늘")) days.push(0);
  if (rest.includes("내일")) days.push(1);
  // 날짜가 있으면 "내일 일정 고객 누구 전화번호"처럼 고객·매물 말이 섞여도 일정 조회로 본다
  const others = days.length > 0 ? ["뉴스", "소식", "법령", "홈", "메인"] : OTHER_PLACE_WORDS;
  if (others.some((w) => t.includes(w))) return null;
  const read =
    READ_WORDS.some((w) => t.includes(w)) ||
    (days.length > 0 && [...PHONE_WORDS, ...ADDRESS_WORDS].some((w) => t.includes(w)));
  if (days.length > 1) return null;
  if (days.length === 1) return { offset: days[0]!, read };

  // 오늘·내일·모레가 아닌 날짜 말: 요일(화요일·다음 주 화요일), 날짜(12월 30일·30일), 며칠 뒤
  const today = scheduleDate(now);
  const pastSay = "지난 날짜의 일정은 여기서 읽어 드리지 않아요. 일정 화면에서 확인해 주세요. 일정 화면으로 이동할게요.";
  if (PAST_WORDS.some((w) => t.includes(w))) return { go: pastSay };
  const after = /(\d{1,2})일(?:뒤|후)/.exec(t) ?? (/일주일(?:뒤|후)/.test(t) ? [t, "7"] : null);
  if (after) return { offset: Number(after[1]), read };
  let date = parseAgendaText(t, now).date;
  if (!date) {
    const dayOnly = /(?<![월\d])(\d{1,2})일(?!뒤|후|간|동안|전)/.exec(t);
    if (dayOnly) {
      const day = Number(dayOnly[1]);
      const [y, m, d] = today.split("-").map(Number) as [number, number, number];
      const ym = day >= d ? [y, m] : m === 12 ? [y + 1, 1] : [y, m + 1];
      const cand = `${ym[0]}-${String(ym[1]).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (day >= 1 && day <= 31 && new Date(cand + "T00:00:00Z").getUTCDate() === day) date = cand;
    }
  }
  if (date) {
    const offset = daysFromToday(today, date);
    if (offset < 0) return { go: pastSay };
    // "12월 1일"처럼 올해 이미 지난 날짜를 말하면 날짜 읽기는 내년으로 넘기므로, 내년이라고 말하지 않았으면 지난 날짜로 본다
    if (offset > 300 && !t.includes("내년") && !/\d{4}년/.test(t)) return { go: pastSay };
    return { offset, read };
  }
  const span = rangeOf(t, today);
  if (span) return { span, read };
  if (asksWhat && !t.includes("일정") && !t.includes("스케줄")) return null;
  return read ? { offset: 0, read } : null;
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
  /(찾아줘|찾아봐|찾아|찾기|찾|검색해줘|검색해|검색|조회해줘|조회|보여줘|보여|알려줘|알려|있어요|있어|있나요|있나|어디|켜줘|켜|걸어줘|걸어|해줘|주세요|줘|뭐야|뭐예요|뭐지|뭔지)요?$/;
const SEARCH_ENTITY = /(고객님|고객|손님|매물)$/;
/** 찾을 단어가 아닌 말: 조사·물음·전화번호/주소/네비 요청어 */
const SEARCH_FILLER = new Set([
  "목록", "리스트", "명단", "쪽", "전체", "좀", "중에", "에서", "의", "이", "가", "을", "를", "은", "는", "도", "만", "에",
  "전화번호", "연락처", "핸드폰", "휴대폰", "번호", "전화", "주소", "위치", "네비", "내비", "길안내", "길찾기",
  "누구", "몇", "얼마", "어디", "뭐", "알려", "줘",
]);
/** 말뜻만 남는지 볼 때 지우는 말(띄어쓰기가 어긋난 음성 인식도 같게 본다) */
const PLACE_WORD = /^(?:[가-힣]{2,4}(?:동|구)|원룸|투룸|쓰리룸|빌라|아파트|오피스텔|상가|사무실|월세|전세|매매)$/;
const SEARCH_ANY =
  /고객님|고객|손님|매물|목록|리스트|명단|쪽|전체|좀|중에|에서|찾아줘|찾아봐|찾아|찾기|찾|검색해줘|검색해|검색|조회해줘|조회|보여줘|보여|알려줘|알려|있어요|있어|있나요|있나|어디|해줘|주세요|줘|전화번호|연락처|핸드폰|휴대폰|번호|전화|주소|위치|네비|내비|길안내|길찾기|켜줘|켜|걸어줘|걸어|누구|몇|얼마|뭐야|뭐예요|뭐지|뭔지|뭐|한테|에게/g;

type SearchFound =
  | { target: "customer" | "property" | "both"; words: string[]; ask: SearchAsk }
  | { need: "who" | "property" };

/** "김철수 고객 찾아줘"·"김철수 전화번호 알려줘"처럼 대상과 찾을 단어가 있는 말. 단어가 없으면 null(이동) 또는 되묻기. */
function findSearchQuery(raw: string, t: string): SearchFound | null {
  if (NEW_WORDS.some((w) => t.replace(/(등록|추가|입력|작성)(된|한|했)/g, "").includes(w))) return null;
  if (SEARCH_BLOCK.some((w) => t.includes(w))) return null;
  const hasCustomer = t.includes("고객") || t.includes("손님");
  // "성내동 원룸 있어?"·"천호동 월세 매물"처럼 동네와 집 종류·거래 말이면 매물 찾기다
  const placeLike = /[가-힣]{2,4}(?:동|구)/.test(t) && /원룸|투룸|쓰리룸|빌라|아파트|오피스텔|상가|사무실|월세|전세|매매/.test(t);
  const hasProperty = t.includes("매물") || placeLike;
  const call = CALL_WORDS.some((w) => t.includes(w));
  const phone = !call && PHONE_WORDS.some((w) => t.includes(w));
  const navi = NAVI_WORDS.some((w) => t.includes(w));
  const address = !navi && ADDRESS_WORDS.some((w) => t.includes(w)) && (hasProperty || t.includes("주소") || t.includes("위치"));
  const ask: SearchAsk = { phone, address, call, navi };
  const intent = call || phone || address || navi;
  const baseTrigger = SEARCH_STRONG.some((w) => t.includes(w));
  const strong = baseTrigger || placeLike;
  const weak = SEARCH_WEAK.some((w) => t.includes(w));
  if (!strong && !intent && !(weak && (hasCustomer || hasProperty))) return null;
  // 띄어쓰기가 어긋난 음성 인식("고 객 목 록")이어도, 대상·동사·조사를 빼고 남는 말이 없으면 검색이 아니다
  const residue = t.replace(SEARCH_ANY, "").replace(/[의이가을를은는도만에요]/g, "");
  const words: string[] = [];
  if (residue) {
    for (const token of raw.toLowerCase().split(/[\s,]+/)) {
      let w = token.replace(/[.!?~'"“”‘’…]+$/g, "");
      for (let i = 0; i < 3; i++) w = w.replace(SEARCH_TAIL, "").replace(SEARCH_ENTITY, "");
      w = w.replace(/^(고객님|고객|손님|매물)/, "").replace(/(한테|에게|께서|께)$/, "");
      if (w.length > 2) w = w.replace(/의$/, "");
      if (w && !SEARCH_FILLER.has(w)) words.push(w);
    }
  }
  if (hasCustomer && hasProperty) return null;
  // 동네와 집 종류 말만으로 매물 찾기가 된 경우: 다른 말이 섞였으면("성내동 상가 어떻게 됐지") 찾기가 아니다
  if (placeLike && !baseTrigger && !intent && !(weak && (hasCustomer || t.includes("매물"))) && !words.every((w) => PLACE_WORD.test(w))) return null;
  if (words.length === 0) {
    // 전화번호·전화 걸기·주소·네비를 말했는데 누구·어느 매물인지 없으면 되묻는다
    if (call || phone) return { need: "who" };
    if (address || navi) return { need: "property" };
    return null;
  }
  const target = hasCustomer ? "customer" : hasProperty ? "property" : call || phone ? "customer" : address || navi ? "property" : "both";
  return { target, words, ask };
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
  const isNew = NEW_WORDS.some((w) => tn.includes(w)) || /새(?:일정|스케줄|고객|손님|매물)/.test(tn);
  if (t.includes("고객")) places.push(isNew ? "customers-new" : "customers");
  if (t.includes("매물")) places.push(isNew ? "properties-new" : "properties");
  if (t.includes("일정") || t.includes("스케줄")) places.push(isNew ? "schedules-new" : "schedules");
  if (t.includes("뉴스") || t.includes("소식")) places.push("news");
  if (t.includes("법령") || t.includes("시행법")) places.push("legal");
  if (GUIDE_WORDS.some((w) => t.includes(w))) places.push("guide");
  if (t.includes("서비스소개") || t.includes("앱소개") || t.includes("소개화면") || t.includes("소개페이지")) places.push("about");
  if (t.includes("약관")) places.push("terms");
  if ((t.includes("홈") && !t.includes("홈페이지")) || t.includes("메인") || t.includes("처음화면")) {
    places.push("home");
  }
  return places;
}

/**
 * @param pending 직전에 "골라 주세요"라고 물은 곳들. 이어서 "고객"처럼 짧게 답하면 그중에서 고른 것으로 본다.
 */
/** 지원하지 않는 동작: 문자·카톡·이메일·팩스 보내기, 결제·송금·이체 */
const UNSUPPORTED_SEND = /(문자|카톡|카카오톡|이메일|메일|팩스|sms)(?:메시지|로|를|을|좀|도)?.{0,8}(?:보내|전송|발송|쏴)/i;
const UNSUPPORTED_MONEY = /(?:결제|송금|이체|입금)(?:해|하|좀|시켜)/;
function unsupportedAnswer(t: string): AiRouteResult | null {
  if (UNSUPPORTED_SEND.test(t)) {
    const what = t.match(/문자|카톡|카카오톡|이메일|메일|팩스|sms/i)?.[0] ?? "그 방법";
    return { kind: "ask", say: `${what} 보내기는 지원하지 않아요. 앱에서는 채팅으로 답장을 보낼 수 있어요.`, actions: ["채팅 읽어줘", "답장 보내줘"] };
  }
  if (UNSUPPORTED_MONEY.test(t)) return { kind: "ask", say: "결제나 송금은 지원하지 않아요. 일정, 고객, 매물, 채팅 관련 작업을 도와드릴 수 있어요.", actions: ["오늘 일정 알려줘", "고객 목록 보여줘"] };
  return null;
}

/** 명사 하나만 말한 말: 이동이 아니라 "무엇을 할지" 묻는다. 화면 하나뿐인 말(홈·뉴스·법령·약관 등)은 그대로 이동한다 */
const BARE_NOUNS: { re: RegExp; say: string; actions: string[] }[] = [
  { re: /^(?:고객|손님|고객님|고객들)$/, say: "고객으로 무엇을 할까요? 이렇게 말씀해 보세요.", actions: ["고객 목록 보여줘", "고객 등록해줘", "김철수 전화번호 알려줘"] },
  { re: /^(?:매물|매물들)$/, say: "매물로 무엇을 할까요? 이렇게 말씀해 보세요.", actions: ["매물 목록 보여줘", "매물 등록해줘", "성내동 원룸 찾아줘"] },
  { re: /^(?:일정|스케줄|일정들)$/, say: "일정으로 무엇을 할까요? 이렇게 말씀해 보세요.", actions: ["오늘 일정 알려줘", "일정 만들어줘", "내일 일정 옮겨줘"] },
  { re: /^(?:채팅|채팅방|문의|대화방)$/, say: "채팅으로 무엇을 할까요? 이렇게 말씀해 보세요.", actions: ["채팅 목록 열어줘", "채팅 읽어줘", "답장 보내줘"] },
  { re: /^(?:알림|알람)$/, say: "알림으로 무엇을 할까요? 이렇게 말씀해 보세요.", actions: ["새 알림 읽어줘", "홈으로 가줘"] },
];
function bareNounAnswer(t: string): AiRouteResult | null {
  const noun = t.replace(/(?:이요|요|쪽|을|를|은|는|이|가|좀)$/, "");
  const hit = BARE_NOUNS.find((b) => b.re.test(noun));
  return hit ? { kind: "ask", say: hit.say, actions: hit.actions } : null;
}
/** 앞 질문 없이 "취소"만 말한 말 */
const BARE_CANCEL = /^(?:취소|취소요|취소해|취소해줘|취소해주세요|취소할래|취소할게|취소할래요|취소하자)$/;
/** 아무것도 하지 말라는 말 */
const BARE_STOP = /^(?:그만|그만해|그만할게|그만할게요|그만둘게|그만둘래|그만둘게요|됐어|됐어요|됐다|괜찮아|괜찮아요|안할래|안할게|안할래요)$/;

function routeByRules(raw: string, pending: readonly string[], now: Date): AiRouteResult {
  const t = normalizeAiText(raw);
  if (!t) return { kind: "empty" };

  // 지원하지 않는 동작(문자·카톡·메일 보내기, 결제·송금): 지원하지 않는다고 알리고 가까운 기능을 권한다
  const unsupported = unsupportedAnswer(t);
  if (unsupported) return unsupported;
  // 명사만 말한 경우("채팅", "고객", "일정"): 동사가 없으면 어떤 일인지 모르니 이동하지 않고 할 수 있는 일을 예시로 묻는다
  // (둘 중 고르라고 물은 직후의 짧은 답은 아래 고르기가 맡는다)
  const bare = pending.length === 0 ? bareNounAnswer(t) : null;
  if (bare) return bare;
  // 앞 질문 없이 "취소"만 말한 경우(진행 중인 확인 질문에 대한 "취소"는 대화창이 먼저 처리한다): 무엇을 취소하는지 묻는다
  if (BARE_CANCEL.test(t)) return { kind: "ask", say: "무엇을 취소할까요? 일정을 취소하거나, 방금 하던 작업을 그만둘 수 있어요.", actions: ["일정 취소해줘", "그만할게요"] };
  // 아무것도 하지 말라는 말("그만", "됐어", "괜찮아")
  if (BARE_STOP.test(t)) return { kind: "ask", say: "알겠어요. 아무것도 바꾸지 않았어요. 필요하실 때 말씀해 주세요." };

  // 일정 취소·삭제는 그 일정만 지운다(찾고 확인을 받는다). 고객·매물 삭제나 한꺼번에 지우기는 아래에서 거절한다
  if (isScheduleDelete(t)) return { kind: "scheduleDelete" };
  // 끝까지 하지 않는 일(삭제·계정·팀·공유·관리자)은 이동 말이 섞여도 막는다
  if (REFUSE_WORDS.some((w) => t.includes(w))) {
    return { kind: "refuse", say: AI_NOT_SUPPORTED };
  }
  // 채팅: 열기는 채팅 목록으로, 읽기·보내기는 아직 없으니 안내하고 채팅 화면으로 보낸다
  if (isChatOpen(t)) {
    const target = navTarget("chat")!;
    return { kind: "navigate", targetId: target.id, href: target.href, say: target.say };
  }
  // "답장 보내줘"·"김철수부동산에 내일 가능해요라고 보내줘"처럼 채팅이라는 말 없이 업체에 답을 보내라는 말
  if (isChatSendLoose(t)) return { kind: "chatSend" };
  if (isChatDo(t)) {
    // 새 채팅은 매물 상세의 문의하기에서만 시작한다
    if ((t.includes("새채팅") || t.includes("새로")) && !/있|왔|확인|읽|온|들려|들어|알려/.test(t)) {
      return { kind: "ask", say: "새 채팅은 매물 상세 화면의 문의하기에서 시작할 수 있어요. 이미 있는 채팅에는 '답장 보내줘'라고 말씀해 주세요." };
    }
    if (CHAT_SEND_WORDS.some((w) => t.includes(w))) return { kind: "chatSend" };
    return { kind: "chatRead" };
  }
  // 일정의 완료·복구: "일정"이나 일정 종류를 말하고 고객·매물은 말하지 않은 완료 말은 그 일정만 완료로 바꾼다
  const doneAnswer = scheduleDoneAnswer(t);
  if (doneAnswer) return doneAnswer;
  // 고객·매물 카드의 계약완료·복구
  const contract = contractAnswer(t);
  if (contract) return contract;
  // 채팅·문의 말인데 위에서 풀리지 않았다("채팅", "문의 온 것 중에 안 읽은 거만"): 거절하지 않고 AI가 읽는다
  if (REFUSE_REST_WORDS.some((w) => t.includes(w))) return { kind: "aiTask" };

  // "내일 3시 김철수 고객 방문 일정 만들어줘": 방문 일정을 새로 만드는 말(등록된 일정을 가리키는 말은 제외)
  const tn = t.replace(/(등록|추가|입력|작성)(된|한|했)/g, "");
  const hasAgendaWord = t.includes("일정") || t.includes("스케줄");
  const kinds = agendaKindsFromText(t);
  const readWhen = parseAgendaText(raw);
  // 만들기 말이 없어도 종류 말·날짜나 시간·일정 내용(이름·장소)이 함께 있고 조회·검색 말이 없으면 만들려는 말로 본다
  // ("12월 28일 오전 11시 정수민 고객 방문 일정", "30일 오전 10시 김철수 고객 잔금 치르는 날 등록해줘")
  const impliedMake =
    kinds.length > 0 &&
    Boolean(readWhen.date || readWhen.time) &&
    !NOT_MAKE_WORDS.some((w) => tn.includes(w)) &&
    !CHECK_WORDS.some((w) => tn.includes(w)) &&
    // "내일 잔금 일정 취소"처럼 이미 있는 일정을 고치는 말이 섞이면 만들기로 보지 않는다
    !EDIT_WORDS.some((w) => tn.includes(w)) &&
    !VISIT_DONE_WORDS.some((w) => tn.includes(w)) &&
    (hasAgendaWord ? hasAgendaContent(raw) : MAKE_WEAK.some((w) => tn.includes(w)));
  // "계약서 작성 일정 뭐 있어"의 '작성'처럼 약한 만들기 말은 조회 말이 섞이면 만들기가 아니다(만들·잡아는 분명한 만들기)
  const explicitMake = MAKE_STRONG.some((w) => tn.includes(w)) || (NEW_WORDS.some((w) => tn.includes(w)) && !NOT_MAKE_WORDS.some((w) => tn.includes(w)));
  const makesAgenda = hasAgendaWord ? explicitMake || impliedMake : isAgendaMakeWithoutWord(tn) || impliedMake;
  if (makesAgenda) {
    if (kinds.length === 1) return { kind: "agenda", agendaKind: kinds[0]! };
    if (kinds.length > 1) return { kind: "agendaPick", kinds };
    // 종류 말은 없지만 날짜나 시간을 말한 만들기 문장은 AI가 종류를 고르게 한다("일정 만들어줘"만 말하면 기존처럼 화면으로 안내)
    if (!NOT_MAKE_WORDS.some((w) => tn.includes(w))) {
      // "내일 일정 등록해줘"처럼 날짜와 만들기 말뿐이면 분류할 내용이 없으니 기존대로 화면으로 안내한다
      if ((readWhen.date || readWhen.time) && hasAgendaContent(raw)) return { kind: "agendaClassify" };
      // "일정 등록할게"·"일정 잡아줘"처럼 만들겠다는 말뿐이면 화면으로 보내지 않고 어떤 일정인지 묻는다(화면·페이지·열어줘 같은 말이 있을 때만 화면으로)
      if (hasAgendaWord && !SCREEN_WORDS.test(t)) return { kind: "agendaPick", kinds: ALL_SCHEDULE_KINDS };
    }
  }

  // 일정·고객·매물 고치기와 방문 완료는 아직 없으니 안내하고 해당 화면으로 보낸다
  const soon = soonEditAnswer(t, tn);
  if (soon) return soon;

  const query = findScheduleQuery(t, tn, now);
  if (query) {
    if ("go" in query) {
      const target = navTarget("schedules")!;
      return { kind: "navigate", targetId: target.id, href: target.href, say: query.go };
    }
    if ("span" in query) return { kind: "schedule", offset: query.span.from, read: query.read, span: { days: query.span.days, label: query.span.label } };
    return { kind: "schedule", ...query };
  }

  const search = findSearchQuery(raw, t);
  if (search) {
    if ("need" in search) return { kind: "ask", say: search.need === "who" ? AI_ASK_WHO : AI_ASK_WHICH_PROPERTY };
    return { kind: "search", ...search };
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
  if (t.includes("알림") || t.includes("알람")) return { kind: "alertRead" };
  // 말 없는 소리는 무시하고, 인사·날씨·일과 관계없는 말은 AI 없이 정중하게 돌려 안내한다
  if (FILLER_ONLY.test(t)) return { kind: "empty" };
  if (GREETING_ONLY.test(t)) return { kind: "ask", say: GREETING_SAY, actions: SUGGEST_DEFAULT };
  if (/날씨|기온|미세먼지|비올|비와/.test(t)) return { kind: "ask", say: NO_WEATHER_SAY, actions: SUGGEST_DEFAULT };
  // 일 문장 같으면 AI에게 작업 종류만 한 번 묻고, 아니면 AI 없이 다시 말해 달라고 한다
  // 날짜·시각·약속·메시지 같은 일 말이 있거나 동작·가리키는 말이 있으면 AI가 읽는다(날씨·식사 같은 잡담은 보내지 않는다)
  if (WORK_WORDS.test(t) || ACTION_WORDS.test(t) || POINTING.test(t) || (WORK_HINT.test(t) && !CHITCHAT_HINT.test(t))) return { kind: "aiTask" };
  return { kind: "ask", say: NOT_WORK_SAY, actions: suggestActions(raw) };
}

// ── 규칙 점수: 규칙이 "확실하다"고 볼 만큼 말이 분명한지 ──────────────────────────────
// 규칙이 처리한 결과라도 이 점수가 낮으면(말이 여러 가지로 읽히거나, 규칙이 모르는 말이 많이 남았거나, 대상을 가리키기만 하면)
// 규칙이 처리하지 않고 AI가 읽게 한다. 점수는 문장 표(aiAssistantEval)로 맞춘다.

/** 규칙이 아는 말(날짜·시각·대상·동작·말끝·조사). 이걸 지우고 남는 글자가 많을수록 규칙이 모르는 말이 많다 */
const KNOWN_WORDS =
  /어줘|아줘|어봐|아봐|봐줘|줘봐|채팅방|대화방|새|열두|열한|열|스물|오늘|내일|모레|글피|어제|그제|이번|다음|지난|주말|평일|월요일|화요일|수요일|목요일|금요일|토요일|일요일|오전|오후|아침|점심|저녁|새벽|낮|밤|\d+|[일이삼사오육칠팔구십영공한두세네]+(?:시|분|일|월|주|번)|반|시|분|일정|스케줄|고객|손님|매물|계약서|계약|잔금|방문|입주|임장|답사|채팅|문의|알림|목록|리스트|명단|화면|페이지|메뉴|홈|뉴스|법령|사용설명|설명|서비스|소개|약관|완료|복구|되돌|취소|삭제|지워|지우|옮겨|옮기|바꿔|바꾸|바꿀|미뤄|미루|당겨|변경|수정|고쳐|보내|전송|답장|읽어|알려|보여|확인|열어|이동|가줘|가자|갈래|들어가|해줘|해주세요|해줄래|해줄|해주라|해요|해봐|하자|할게|할래|부탁|좀|제발|주세요|줘요|줄래|줘|요|만들|등록|추가|입력|작성|잡아|잡을|넣어|있어|있나|뭐|언제|몇|어디|누구|전화번호|연락처|주소|는|은|이|가|을|를|에|의|로|으로|도|만|랑|와|과|에서|부터|까지|한|된|할|인|꺼|거|것|좀/g;
/** 여러 가지로 읽히는 동작 말: 이것만 있고 분명한 동작 말이 없으면 규칙은 맡지 않는다 */
const VAGUE_ACTION = /마무리|처리|정리|넘겨|넘어|해결|없던|없애|빼줘|빼놔|그만|접어|미리|뒤로/;
const CLEAR_ACTION = /완료|복구|되돌|취소|삭제|지워|지우|옮겨|옮기|바꿔|바꾸|바꿀|미뤄|미루|당겨|변경|수정|고쳐|보내|전송|답장|읽어|알려|보여|열어|이동|만들|등록|추가|입력|잡아|잡을|넣어|계약완료|계약종료/;
/** 이름·동네·보낼 말이 문장에 섞이는 말(찾기·전화·채팅 보내기) */
const SEARCH_OR_SEND = /찾아|찾기|검색|전화|연락처|번호|주소|보내|전송|답장|라고|한테|에게/;
/** 부정·되돌림 말: 이 말이 있으면 단어 뜻이 뒤집힐 수 있다 */
const NEGATION = /말고|말아|말라|하지마|하지말|지마|지말|아니고|아니라|안하고|않고|않게|없이|아니야|아냐|안지|안삭제|안취소|안할|안해|안끝|안완료|않아도|안돼|지않/;
/** "다시 살려줘"처럼 되돌리기·반복이 섞인 말 */
const REVERSAL_AMBIG = /살려|되살|다시|또|풀어|풀기|도로|돌려놔/;
/** 만들기 말: 일정 만들기로 읽으려면 이 말이 분명히 있어야 한다 */
const MAKE_VERB = /만들|만드|등록|추가|잡아|잡을|잡자|넣어|넣을|입력|작성|예약|올려|올릴|생성|새일정|새스케줄/;
/** 대상을 가리키기만 하는 말("그거", "방금 만든 거") */
const POINTING = /그거|그걸|그게|그건|이거|이걸|저거|방금|아까|조금전|좀전|그일정|그스케줄|그거랑|똑같이/;
/** 이 점수 이상이어야 규칙이 처리한다(낮으면 AI) */
export const RULE_SCORE_MIN = 60;
/** 점수를 매기는 결과 종류: 이미 있는 것을 바꾸거나 읽는 말. 단답·확인·거절·사용법·분명한 만들기는 제외 */
const SCORED_KINDS = new Set<AiRouteResult["kind"]>(["agenda", "agendaPick", "agendaClassify", "scheduleDone", "scheduleEdit", "scheduleDelete", "contractDone", "chatSend", "chatRead", "alertRead", "schedule", "search", "navigate"]);

export type RuleScore = { score: number; leftover: string; reasons: string[] };

/** 규칙이 이 문장을 맡아도 되는 정도(0~100). 분명한 동작 말이 있고, 규칙이 모르는 말이 남지 않을수록 높다 */
export function ruleScore(raw: string, kind?: AiRouteResult["kind"]): RuleScore {
  const t = normalizeAiText(raw);
  const reasons: string[] = [];
  let score = 100;
  const leftover = t.replace(KNOWN_WORDS, "");
  // 찾기·채팅 보내기는 이름·동네·보낼 말이 남는 게 당연하니 모르는 말로 세지 않는다
  const free = SEARCH_OR_SEND.test(t);
  if (!free && leftover.length >= 3) {
    // 규칙이 모르는 글자가 3자 이상이면 이름·장소일 수도 있지만, 많을수록 규칙이 놓친 말이 있을 가능성이 크다
    const cut = Math.min(50, (leftover.length - 2) * 10);
    score -= cut;
    reasons.push(`모르는 말 ${leftover.length}자 -${cut}`);
  }
  if (POINTING.test(t)) {
    score -= 50;
    reasons.push("대상을 가리키기만 함 -50");
  }
  // 화면 이동·조회로 읽은 말인데 규칙이 모르는 말이 남거나 숫자·"~로"(옮길 곳)가 섞이면 다른 일을 하려는 말일 수 있다
  if ((kind === "navigate" || kind === "schedule") && (/시로|시반으로|분으로|요일로|오후로|오전으로/.test(t) || (kind === "navigate" && (/\d+시|\d+분/.test(t) || leftover.length >= 4)))) {
    score -= 50;
    reasons.push("이동·조회로 읽기엔 다른 말이 섞임 -50");
  }
  if (REVERSAL_AMBIG.test(t)) {
    score -= 50;
    reasons.push("되돌리기인지 새로 하기인지 애매 -50");
  }
  // "끝났어"는 일정·스케줄을 말했을 때만 완료로 읽는다("9시꺼 끝났어"는 무엇이 끝났는지 모른다)
  if (/끝났|끝나|끝냈/.test(t) && !/일정|스케줄|계약|방문/.test(t) && !CLEAR_ACTION.test(t)) {
    score -= 50;
    reasons.push("무엇이 끝났는지 모름 -50");
  }
  if (VAGUE_ACTION.test(t) && !CLEAR_ACTION.test(t)) {
    score -= 50;
    reasons.push("동작이 여러 가지로 읽힘 -50");
  }
  return { score, leftover, reasons };
}

/** 말을 알아듣는 입구. 규칙이 처리한 결과도 점수가 낮으면 AI에게 넘긴다 */
export function routeAiText(rawText: string, pending: readonly string[] = [], now: Date = new Date()): AiRouteResult {
  // 줄여 말한 동 이름("성내 매물")은 동으로 읽는다
  const raw = expandDongStem(rawText);
  // 다른 사람의 매물·고객·일정을 보여 달라는 말은 하지 않는다(내 것만 다룬다)
  if (/(?:(?:다른|딴)\s*(?:사람|분|중개사|사용자|회원|팀원)\s*(?:의|이|가)?|남의|타인(?:의)?)\s*(?:매물|고객|손님|일정|스케줄|연락처|전화번호|번호)/.test(raw)) return { kind: "refuse", say: "다른 사람의 매물·고객·일정은 볼 수 없어요. 내 것만 다룰 수 있어요." };
  if (pending.length === 0 && !NEGATION.test(normalizeAiText(raw)) && wantsCustomerRegister(raw)) return { kind: "registerCustomer" };
  if (pending.length === 0 && !NEGATION.test(normalizeAiText(raw)) && wantsPropertyRegister(raw)) return { kind: "registerProperty" };
  // 저장된 값을 묻는 말은 규칙이 읽는다(부정·되묻는 중이 아닐 때)
  if (pending.length === 0 && !NEGATION.test(normalizeAiText(raw))) {
    const query = parseValueQuestion(raw, now);
    if (query) return { kind: "valueAsk", query };
  }
  const r = routeByRules(raw, pending, now);
  // 부정("지우지 마", "삭제 말고 완료로", "취소 아니고 미루기"): 단어만 보면 반대로 읽으니 규칙은 맡지 않고 AI가 읽는다
  if (NEGATION.test(normalizeAiText(raw)) && r.kind !== "empty" && r.kind !== "help" && r.kind !== "choose" && r.kind !== "ask") return { kind: "aiTask" };
  // "방금 거 지워줘"처럼 고객·매물·전체를 말하지 않고 가리키기만 한 삭제 말은 거절하지 않고 AI가 읽는다(일정 하나 삭제일 수 있다)
  if (r.kind === "refuse" && POINTING.test(normalizeAiText(raw)) && !/고객|손님|매물|계정|전부|모두|전체|싹|다지|비번|팀|공유/.test(normalizeAiText(raw))) return { kind: "aiTask" };
  if (!SCORED_KINDS.has(r.kind)) return r;
  // 만들기 말 없이 종류·날짜만 보고 일정 만들기로 읽은 결과("모레 3시 잔금 일정 다 했어요")는 맡지 않는다
  if (r.kind === "agenda" || r.kind === "agendaPick" || r.kind === "agendaClassify") {
    // 만들기 말이 분명하면 규칙이 맡는다(이름·장소·메모가 길게 섞여도 일정 내용이다). 대상을 가리키기만 하면 맡지 않는다
    const n = normalizeAiText(raw);
    return MAKE_VERB.test(n) && !POINTING.test(n) ? r : { kind: "aiTask" };
  }
  // 채팅 보내기는 되돌릴 수 없으니 "답장 왔나 확인해줘"처럼 읽는 말이 섞이면 맡지 않는다
  if (r.kind === "chatSend" && /왔|확인|있나|있어|읽/.test(normalizeAiText(raw))) return { kind: "aiTask" };
  return ruleScore(raw, r.kind).score >= RULE_SCORE_MIN ? r : { kind: "aiTask" };
}
