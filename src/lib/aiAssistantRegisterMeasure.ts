// 비서 새 등록 측정(W1): 규칙만으로 등록 하나를 끝내는 데 비서가 몇 번 물었는지, 처음 문장에서 못 읽은 칸이 무엇인지 잰다.
//   node --import tsx src/lib/aiAssistantRegisterMeasure.ts [prop|cust] [자세히] [부분]
//   부분: 안내된 칸의 앞쪽 절반만 말하는 사용자(덜 이상적인 경우)
// AI는 부르지 않는다. 가상의 사용자는 "알고 있는 정보를 질문받은 칸에 그대로 답하는 사람"이다.
// 문장은 제가 만든 것이다(실제 중개사 말투 아님). 실제 말투 문장이 들어오면 CASES에 추가한다.
import { answerPropField, newPropReg, propRegBuild, propRegGuide, readPropSentence, type PropRegKey, type PropRegState } from "@/lib/aiAssistantPropRegister";
import { answerCustField, custRegBuild, custRegGuide, newCustReg, readCustSentence, type CustRegState } from "@/lib/aiAssistantRegister";
import type { CustomerFieldKey } from "@/lib/customerValidation";

type Level = "L0" | "L1" | "L2" | "L3";
const LEVELS: Level[] = ["L0", "L1", "L2", "L3"];
const LEVEL_NAME: Record<Level, string> = {
  L0: "L0 아무 정보 없이 시작",
  L1: "L1 주소·유형·거래종류",
  L2: "L2 + 금액·관리비·면적",
  L3: "L3 + 조건·연락처",
};

type Run = {
  id: string;
  level: Level;
  questions: number;
  unread: number;
  stuck: boolean;
  missedFirst: string[];
  asked: string[];
  wrong: string[];
};

// ── 매물 ───────────────────────────────────────────────────────────────────
type PFact = { deal: "월세" | "전세" | "매매"; type: string; addr: string; unit: string; dep: number; rent: number; fee: number; area: string };
const PFACTS: PFact[] = [
  { deal: "월세", type: "원룸", addr: "강동구 성내동 123-4", unit: "502호", dep: 1000, rent: 50, fee: 6, area: "8평" },
  { deal: "월세", type: "투룸", addr: "강동구 천호동 45-6", unit: "301호", dep: 2000, rent: 70, fee: 8, area: "12평" },
  { deal: "월세", type: "오피스텔", addr: "송파구 잠실동 77", unit: "1203호", dep: 1000, rent: 65, fee: 10, area: "9평" },
  { deal: "월세", type: "상가", addr: "강동구 길동 210-3", unit: "101호", dep: 5000, rent: 150, fee: 15, area: "20평" },
  { deal: "전세", type: "원룸", addr: "강동구 성내동 88-1", unit: "403호", dep: 12000, rent: 0, fee: 5, area: "7평" },
  { deal: "전세", type: "투룸", addr: "강동구 둔촌동 15-2", unit: "202호", dep: 20000, rent: 0, fee: 7, area: "14평" },
  { deal: "전세", type: "아파트", addr: "강동구 고덕동 300", unit: "101동 1502호", dep: 40000, rent: 0, fee: 12, area: "25평" },
  { deal: "전세", type: "오피스텔", addr: "송파구 문정동 55-9", unit: "908호", dep: 18000, rent: 0, fee: 9, area: "10평" },
  { deal: "매매", type: "아파트", addr: "강동구 암사동 400", unit: "102동 803호", dep: 90000, rent: 0, fee: 0, area: "32평" },
  { deal: "매매", type: "투룸", addr: "강동구 성내동 33-5", unit: "201호", dep: 50000, rent: 0, fee: 0, area: "13평" },
  { deal: "매매", type: "오피스텔", addr: "강동구 천호동 12-7", unit: "705호", dep: 30000, rent: 0, fee: 0, area: "11평" },
  { deal: "매매", type: "상가", addr: "강동구 성내동 66-2", unit: "103호", dep: 70000, rent: 0, fee: 0, area: "18평" },
];

const man = (n: number): string => (n >= 10000 ? `${Math.floor(n / 10000)}억${n % 10000 ? ` ${n % 10000}만원` : ""}` : `${n}만원`);

function pFirst(f: PFact, level: Level): string {
  if (level === "L0") return "매물 등록해줘";
  const base = `${f.addr} ${f.unit} ${f.type}`;
  const money = f.deal === "월세" ? `월세 보증금 ${man(f.dep)}에 월세 ${f.rent}만원` : f.deal === "전세" ? `전세 ${man(f.dep)}` : `매매 ${man(f.dep)}`;
  if (level === "L1") return `${base} ${f.deal} 매물 등록해줘`;
  const fee = f.fee > 0 ? ` 관리비 ${f.fee}만원` : "";
  const l2 = `${base} ${money}${fee} ${f.area} 매물 등록해줘`;
  if (level === "L2") return l2;
  return `${l2} 대출 가능 엘리베이터 있어요 주차 가능 임차인 010-1234-5678`;
}

function pExpect(f: PFact, level: Level): string[] {
  if (level === "L0") return [];
  const l1 = ["주소", "매물 유형", "거래종류"];
  if (level === "L1") return l1;
  const l2 = [...l1, f.deal === "매매" ? "매매가" : "보증금", ...(f.deal === "월세" ? ["월세"] : []), "면적", ...(f.fee > 0 ? ["관리비"] : [])];
  return level === "L2" ? l2 : l2;
}

function pAnswers(f: PFact): Record<string, string> {
  return {
    address: f.addr,
    unit: f.unit,
    roomType: f.type,
    dealType: f.deal,
    deposit: man(f.dep),
    monthlyRent: `${f.rent}만원`,
    maintenance: f.fee > 0 ? `${f.fee}만원` : "없어요",
    usableArea: f.area,
    roomCount: "1개",
    bathroomCount: "1개",
    buildingKind: "다세대주택",
    loan: "가능해요",
    elevator: "있어요",
    options: "없음",
    insurance: "불가해요",
    parking: "가능해요",
    moveIn: "협의가능",
    contacts: "임차인 010-1234-5678",
  };
}

/** 사용자가 칸 하나를 말하는 조각(질문받은 칸 이름을 붙여 말하는 사람) */
function pFragment(f: PFact, k: PropRegKey): string {
  switch (k) {
    case "dealType": return f.deal;
    case "roomType": return f.type;
    case "usableArea": return f.area;
    case "deposit": return f.deal === "월세" ? `보증금 ${man(f.dep)}` : f.deal === "전세" ? `전세 ${man(f.dep)}` : `매매 ${man(f.dep)}`;
    case "monthlyRent": return `월세 ${f.rent}만원`;
    case "maintenance": return f.fee > 0 ? `관리비 ${f.fee}만원` : "관리비 없어요";
    case "address": return f.addr;
    case "unit": return f.unit;
    case "moveIn": return "협의 가능";
    case "loan": return "대출 가능";
    case "insurance": return "보증보험 불가";
    case "parking": return "주차 가능";
    case "elevator": return "엘리베이터 있음";
    case "options": return "옵션 없음";
    case "contacts": return "임차인 010-1234-5678";
    case "roomCount": return "방 1개";
    case "bathroomCount": return "화장실 1개";
    case "buildingKind": return "다세대주택";
    default: return "";
  }
}

// W2: 묶음 안내를 따르는 가상 사용자. 칸이 여럿 남으면 안내에 나온 칸들을 한 문장으로 말하고, 하나 남으면 그 칸의 질문에 답한다.
function runProp(f: PFact, level: Level): Run {
  const first = pFirst(f, level);
  const ans = pAnswers(f);
  const r0 = readPropSentence(newPropReg(), first);
  let s: PropRegState = r0.state;
  const run: Run = { id: first, level, questions: 0, unread: 0, stuck: false, missedFirst: pExpect(f, level).filter((l) => !r0.filled.includes(l)), asked: [], wrong: [] };
  if (!r0.filled.length && !r0.error) {
    // 정보가 하나도 없으면 비서가 예시와 함께 많이 말하게 안내한다. 사용자는 예시처럼 거래·유형, 금액, 주소를 한꺼번에 말한다
    run.questions++;
    run.asked.push("opening");
    const said = (["dealType", "roomType", "usableArea", "deposit", "monthlyRent", "maintenance", "address", "unit"] as PropRegKey[]).filter((k) => !(k === "monthlyRent" && f.deal !== "월세") && !(k === "maintenance" && f.deal === "매매")).map((k) => pFragment(f, k)).join(" ");
    s = readPropSentence(s, said).state;
  }
  let tries = 0;
  for (let i = 0; i < 40; i++) {
    const g = propRegGuide(s);
    if (!g.shown.length) break;
    run.questions++;
    run.asked.push(g.single ?? `[${g.shown.join("+")}]`);
    if (g.single) {
      const a = ans[g.single];
      if (!a) { run.stuck = true; break; }
      const r = answerPropField(s, g.single, a);
      if (r && !("error" in r)) { s = r as PropRegState; tries = 0; continue; }
    } else {
      const before = g.shown.length;
      // 부분: 안내된 칸의 앞쪽 절반만 말하는 사용자(실제 사용자는 다 말하지 않을 수 있다)
      const said = PARTIAL ? g.shown.slice(0, Math.max(1, Math.ceil(g.shown.length / 2))) : g.shown;
      const r = readPropSentence(s, said.map((k) => pFragment(f, k)).filter(Boolean).join(" "));
      s = r.state;
      if (r.filled.length || r.error) { if (r.filled.length < before) run.unread += before - r.filled.length; tries = 0; continue; }
    }
    run.unread++;
    if (++tries >= 3) { run.stuck = true; break; }
  }
  if (!run.stuck) {
    const built = propRegBuild(s);
    if (!built) run.stuck = true;
    else {
      if (built.dealType !== f.deal) run.wrong.push(`거래종류 ${built.dealType}`);
      if (built.roomType !== f.type) run.wrong.push(`유형 ${built.roomType}`);
      if (built.deposit !== f.dep) run.wrong.push(`보증금 ${built.deposit}`);
      if (f.deal === "월세" && built.monthlyRent !== f.rent) run.wrong.push(`월세 ${built.monthlyRent}`);
      if (f.deal !== "매매" && (built.maintenanceFee ?? 0) !== f.fee) run.wrong.push(`관리비 ${built.maintenanceFee}`);
    }
  }
  return run;
}

// ── 고객 ───────────────────────────────────────────────────────────────────
type CFact = { deal: "월세" | "전세" | "매매"; type: string; loc: string; dep: number; rent: number; area: string; name: string; phone: string };
const CFACTS: CFact[] = [
  { deal: "월세", type: "원룸", loc: "강동구 성내동", dep: 1000, rent: 50, area: "8평", name: "김철수", phone: "010-1111-2222" },
  { deal: "월세", type: "투룸", loc: "강동구 천호동", dep: 2000, rent: 70, area: "12평", name: "이영희", phone: "010-2222-3333" },
  { deal: "월세", type: "오피스텔", loc: "송파구 잠실동", dep: 1000, rent: 65, area: "9평", name: "박민수", phone: "010-3333-4444" },
  { deal: "월세", type: "상가", loc: "강동구 길동", dep: 5000, rent: 150, area: "20평", name: "최지우", phone: "010-4444-5555" },
  { deal: "전세", type: "원룸", loc: "강동구 성내동", dep: 12000, rent: 0, area: "7평", name: "정하늘", phone: "010-5555-6666" },
  { deal: "전세", type: "투룸", loc: "강동구 둔촌동", dep: 20000, rent: 0, area: "14평", name: "한소영", phone: "010-6666-7777" },
  { deal: "전세", type: "아파트", loc: "강동구 고덕동", dep: 40000, rent: 0, area: "25평", name: "오세훈", phone: "010-7777-8888" },
  { deal: "전세", type: "오피스텔", loc: "송파구 문정동", dep: 18000, rent: 0, area: "10평", name: "윤서연", phone: "010-8888-9999" },
  { deal: "매매", type: "아파트", loc: "강동구 암사동", dep: 90000, rent: 0, area: "32평", name: "강동원", phone: "010-9999-0000" },
  { deal: "매매", type: "투룸", loc: "강동구 성내동", dep: 50000, rent: 0, area: "13평", name: "송미라", phone: "010-1212-3434" },
  { deal: "매매", type: "오피스텔", loc: "강동구 천호동", dep: 30000, rent: 0, area: "11평", name: "임재현", phone: "010-5656-7878" },
  { deal: "매매", type: "상가", loc: "강동구 성내동", dep: 70000, rent: 0, area: "18평", name: "배수진", phone: "010-9090-1212" },
];

function cFirst(f: CFact, level: Level): string {
  if (level === "L0") return "고객 등록해줘";
  const dong = f.loc.split(" ").pop()!;
  if (level === "L1") return `${dong} ${f.type} ${f.deal} 고객 등록해줘`;
  const money = f.deal === "월세" ? `보증금 ${man(f.dep)} 월세 ${f.rent}만원` : f.deal === "전세" ? `전세 ${man(f.dep)}` : `매매 ${man(f.dep)}`;
  const l2 = `${dong} ${f.type} ${f.deal === "월세" ? "월세" : ""} ${money} ${f.area} 고객 등록해줘`.replace(/\s+/g, " ");
  if (level === "L2") return l2;
  return `${f.name} ${f.phone} ${l2} 12월 25일 입주 대출 무관 주차 무관`;
}

function cExpect(f: CFact, level: Level): string[] {
  if (level === "L0") return [];
  const l1 = ["매물 유형", "거래종류", "희망 지역"];
  if (level === "L1") return l1;
  const l2 = [...l1, f.deal === "매매" ? "매매가" : "보증금", ...(f.deal === "월세" ? ["월세"] : []), "평형"];
  return level === "L2" ? l2 : [...l2, "고객명 또는 명칭", "전화번호"];
}

function cAnswers(f: CFact): Record<string, string> {
  return {
    name: f.name,
    phone: f.phone,
    roomType: f.type,
    dealType: f.deal,
    deposit: man(f.dep),
    monthlyRent: `${f.rent}만원`,
    usableArea: f.area,
    preferredLocation: f.loc,
    moveIn: "12월 25일",
    loan: "무관해요",
    insurance: "무관해요",
    parking: "무관해요",
    elevator: "무관해요",
    roomCount: "1개",
    bathroomCount: "1개",
    buildingKind: "다세대주택",
  };
}

/** 사용자가 칸 하나를 말하는 조각 */
function cFragment(f: CFact, k: CustomerFieldKey | "name"): string {
  switch (k) {
    case "name": return `${f.name} 고객`;
    case "phone": return f.phone;
    case "dealType": return f.deal;
    case "roomType": return f.type;
    case "usableArea": return f.area;
    case "deposit": return f.deal === "월세" ? `보증금 ${man(f.dep)}` : f.deal === "전세" ? `전세 ${man(f.dep)}` : `매매 ${man(f.dep)}`;
    case "monthlyRent": return `월세 ${f.rent}만원`;
    case "preferredLocation": return f.loc;
    case "moveIn": return "입주 12월 25일";
    case "loan": return "대출 무관";
    case "insurance": return "보증보험 무관";
    case "parking": return "주차 무관";
    case "elevator": return "엘리베이터 무관";
    case "roomCount": return "방 1개";
    case "bathroomCount": return "화장실 1개";
    case "buildingKind": return "다세대주택";
    default: return "";
  }
}

// W3: 묶음 안내를 따르는 가상 사용자(매물과 같은 방식)
function runCust(f: CFact, level: Level): Run {
  const first = cFirst(f, level);
  const ans = cAnswers(f);
  const r0 = readCustSentence(newCustReg(), first);
  let s: CustRegState = r0.state;
  const run: Run = { id: first, level, questions: 0, unread: 0, stuck: false, missedFirst: cExpect(f, level).filter((l) => !r0.filled.includes(l)), asked: [], wrong: [] };
  if (!r0.filled.length && !r0.error) {
    run.questions++;
    run.asked.push("opening");
    const said = (["name", "phone", "dealType", "roomType", "usableArea", "deposit", "monthlyRent", "preferredLocation", "moveIn"] as (CustomerFieldKey | "name")[]).filter((k) => !(k === "monthlyRent" && f.deal !== "월세")).map((k) => cFragment(f, k)).join(" ");
    s = readCustSentence(s, said).state;
  }
  let tries = 0;
  for (let i = 0; i < 40; i++) {
    const g = custRegGuide(s);
    if (!g.shown.length) break;
    run.questions++;
    run.asked.push(g.single ?? `[${g.shown.join("+")}]`);
    if (g.single) {
      const a = ans[g.single];
      if (!a) { run.stuck = true; break; }
      const r = answerCustField(s, g.single, a);
      if (r && !("error" in r)) { s = { ...s, draft: r, nameAsked: s.nameAsked || g.single === "name" }; tries = 0; continue; }
    } else {
      const said = PARTIAL ? g.shown.slice(0, Math.max(1, Math.ceil(g.shown.length / 2))) : g.shown;
      const r = readCustSentence({ ...s, nameAsked: s.nameAsked || g.shown.includes("name") }, said.map((k) => cFragment(f, k)).filter(Boolean).join(" "));
      s = r.state;
      if (r.filled.length || r.error) { tries = 0; continue; }
    }
    run.unread++;
    if (++tries >= 3) { run.stuck = true; break; }
  }
  if (!run.stuck && !custRegBuild(s)) run.stuck = true;
  return run;
}

// ── 집계 ───────────────────────────────────────────────────────────────────
const which = process.argv[2] === "cust" ? "cust" : process.argv[2] === "prop" ? "prop" : "both";
const verbose = process.argv.includes("자세히");
const PARTIAL = process.argv.includes("부분");

function report(title: string, runs: Run[]) {
  console.log(`\n=== ${title} (${runs.length}건) ===`);
  for (const lv of LEVELS) {
    const rs = runs.filter((r) => r.level === lv);
    const avg = rs.reduce((a, r) => a + r.questions, 0) / rs.length;
    const max = Math.max(...rs.map((r) => r.questions));
    const stuck = rs.filter((r) => r.stuck).length;
    const unread = rs.reduce((a, r) => a + r.unread, 0);
    const missed = rs.reduce((a, r) => a + r.missedFirst.length, 0);
    console.log(`${LEVEL_NAME[lv].padEnd(24)} 평균 질문 ${avg.toFixed(1)}회 (최대 ${max}) · 끝내지 못함 ${stuck}건 · 답을 못 읽음 ${unread}회 · 첫 문장에서 못 읽은 칸 ${missed}개`);
  }
  const all = runs.reduce((a, r) => a + r.questions, 0) / runs.length;
  console.log(`전체 평균 질문 ${all.toFixed(1)}회`);
  const missedCount = new Map<string, number>();
  for (const r of runs) for (const m of r.missedFirst) missedCount.set(m, (missedCount.get(m) ?? 0) + 1);
  if (missedCount.size) console.log(`첫 문장에서 못 읽은 칸: ${[...missedCount].map(([k, n]) => `${k} ${n}건`).join(", ")}`);
  const wrong = runs.filter((r) => r.wrong.length);
  console.log(`끝난 뒤 값이 틀린 건: ${wrong.length}건${wrong.length ? ` → ${wrong.slice(0, 5).map((r) => `[${r.id}] ${r.wrong.join(",")}`).join(" / ")}` : ""}`);
  const stuck = runs.filter((r) => r.stuck);
  if (stuck.length) console.log(`끝내지 못한 건 예: ${stuck.slice(0, 5).map((r) => `[${r.id}] ${r.asked.slice(-2).join(">")}`).join(" / ")}`);
  if (verbose) for (const r of runs) console.log(`${r.level} ${String(r.questions).padStart(2)}회 ${r.stuck ? "끝못함 " : ""}${r.id} → ${r.asked.join(">")}`);
}

if (which !== "cust") report("매물 새 등록", PFACTS.flatMap((f) => LEVELS.map((lv) => runProp(f, lv))));
if (which !== "prop") report("고객 새 등록", CFACTS.flatMap((f) => LEVELS.map((lv) => runCust(f, lv))));
