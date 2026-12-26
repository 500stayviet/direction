/** 고객·매물 등록·수정 화면의 보조 그림. 이름은 항상 옆의 글자로 읽히므로 화면 읽기에서는 숨긴다. */

const PATHS = {
  check: "m4 12 5 5L20 6",
  minus: "M5 12h14",
  chevron: "m9 5 7 7-7 7",
  loan: "m2 8 10-5 10 5H2ZM5 11v7m5-7v7m4-7v7m5-7v7M3 21h18",
  insurance: "M12 2 3.5 5.5v6C3.5 17 8 20 12 22c4-2 8.5-5 8.5-10.5v-6L12 2Zm-4 10 2.7 2.7 5.3-5.5",
  parking: "M6.8 2.8h10.4a4 4 0 0 1 4 4v10.4a4 4 0 0 1-4 4H6.8a4 4 0 0 1-4-4V6.8a4 4 0 0 1 4-4ZM9.5 17V7h3.7a3 3 0 0 1 0 6H9.5",
  elevator: "M4.5 3h15A1.5 1.5 0 0 1 21 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-15A1.5 1.5 0 0 1 4.5 3ZM8.5 17V7L6 9.5M8.5 7 11 9.5M15.5 7v10L13 14.5m2.5 2.5 2.5-2.5",
  options: "M4.5 3h4A1.5 1.5 0 0 1 10 4.5v4A1.5 1.5 0 0 1 8.5 10h-4A1.5 1.5 0 0 1 3 8.5v-4A1.5 1.5 0 0 1 4.5 3Zm11 0h4A1.5 1.5 0 0 1 21 4.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 14 8.5v-4A1.5 1.5 0 0 1 15.5 3Zm-11 11h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 8.5 21h-4A1.5 1.5 0 0 1 3 19.5v-4A1.5 1.5 0 0 1 4.5 14Zm9.5 3.5h7M17.5 14v7",
  sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M9 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm6 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z",
  person: "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM4 21v-2c0-4 3-5 8-5s8 1 8 5v2",
  personAdd: "M9 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM2 21v-2c0-3.5 2.5-4.8 7-4.8s7 1.3 7 4.8v2M16.5 4a3.8 3.8 0 0 1 0 7M19 14.5v5m-2.5-2.5h5",
  phone: "M5 2.7h3l2.1 5-2.3 2.6a16 16 0 0 0 5.9 5.9l2.6-2.3 5 2.1v3c0 1.6-1.6 2.8-3.3 2.4A19.8 19.8 0 0 1 2.6 6C2.2 4.3 3.4 2.7 5 2.7Z",
  memo: "M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7M9 15l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L13 14l-4 1Z",
  calendar: "M6 4.5h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3ZM7.5 2v5m9-5v5M3 10h18M8 14h1m3 0h1m3 0h.1M8 18h1m3 0h1",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM12 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z",
  map: "m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  swap: "M4 8h16l-4-4m4 12H4l4 4",
  home: "m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 21v-7h6v7",
  area: "M3 4h18v16H3zM3 9h4m2-5v3m5-3v3m5-3v3M3 14h4",
  wallet: "M19 8V5a1 1 0 0 0-1-1L5 6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a1 1 0 0 0-1-1H4m17 4h-5a2 2 0 0 0 0 4h5",
  list: "m3 5 1.5 1.5L7 4m-4 8 1.5 1.5L7 11m-4 8 1.5 1.5L7 18M11 5.5h10M11 12.5h10M11 19.5h10",
  clipboard: "M8 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 2.5h8v4H8zM8 11h8m-8 5h8",
  document: "M6 2.5h8L20 8v11.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM14 3v5h5M8 13h8m-8 4h5",
  company: "M4 21V4.5A1.5 1.5 0 0 1 5.5 3h7A1.5 1.5 0 0 1 14 4.5V21M14 9h4.5A1.5 1.5 0 0 1 20 10.5V21M2.5 21h19M7.5 7h.1m3 0h.1m-3.2 4h.1m3 0h.1m-3.2 4h.1m3 0h.1M17 13h.1M17 17h.1",
  team: "M9 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM2.5 20v-1.5c0-3 2.5-4.5 6.5-4.5s6.5 1.5 6.5 4.5V20M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2.3.5 3.5 1.8 3.5 4V20",
  store: "M4 11v9.5h16V11M2.5 9 5 3.5h14L21.5 9a2.4 2.4 0 0 1-4.75 0 2.4 2.4 0 0 1-4.75 0 2.4 2.4 0 0 1-4.75 0 2.4 2.4 0 0 1-4.75 0ZM9.5 20.5v-5.5h5v5.5",
  receipt: "M5 3h14v18l-2.4-1.7-2.3 1.7-2.3-1.7L9.7 21l-2.3-1.7L5 21V3ZM8.5 8h7m-7 4h7m-7 4h4",
  card: "M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5ZM3 9.5h18M7 15h3",
  pencil: "M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Zm9.5-13.5 3 3",
  message: "M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9l-4 3.2V6.5Z",
  mic: "M12 3.5a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0v-4a3 3 0 0 1 3-3ZM7 11a5 5 0 0 0 10 0M12 16v3.2M8.5 20.5h7",
  tag: "M3.5 5A1.5 1.5 0 0 1 5 3.5h7.2a2 2 0 0 1 1.4.6l6.8 6.8a2 2 0 0 1 0 2.8l-6.7 6.7a2 2 0 0 1-2.8 0L4.1 13.600a2 2 0 0 1-.6-1.400V5ZM8 7a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z",
  camera: "M4.5 7h3L9 4.5h6L16.5 7h3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-9A1.5 1.5 0 0 1 4.5 7ZM12 9.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z",
  photo: "M5.7 6h12.6a2.2 2.2 0 0 1 2.2 2.2v8.6a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2V8.2A2.2 2.2 0 0 1 5.7 6ZM9 9.4a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2ZM8 19l4.2-5.5a1.2 1.2 0 0 1 1.9 0l6.4 5.5",
} as const;

export type RegIconName = keyof typeof PATHS;

export function RegIcon({ name, className = "h-[18px] w-[18px]", strokeWidth = 1.85 }: {
  name: RegIconName;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** 고른 값·입력을 마친 칸의 체크. 자리는 reg-look.css 가 칸 모양에 맞춘다. */
export function RegTick() {
  return <RegIcon name="check" className="reg-tick" strokeWidth={2.8} />;
}

/** 확인이 필요한 값 앞의 느낌표 */
export function AlertDot({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#C9303A] text-[11px] font-extrabold leading-none text-white ${className}`}>!</span>
  );
}

const DEAL_TINT: Record<string, string> = { 전세: "purple", 월세: "green" };
const ROOM_TINT: Record<string, string> = { 오피스텔: "purple", 상가: "purple", 사무실: "purple", 토지: "green", 건물: "green" };

export function dealTintName(deal: string): string {
  return DEAL_TINT[deal] ?? "blue";
}

export function roomTintName(room: string): string {
  return ROOM_TINT[room] ?? "blue";
}

export function DealGlyph({ deal }: { deal: string }) {
  return (
    <svg data-glyph viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {deal === "매매" ? (
        <>
          <path d="M2.8 13.6 14.1 4a2.9 2.9 0 0 1 3.8 0l11.3 9.6M5.7 11.5v13.7a2 2 0 0 0 2 2H11V16h4.4M26.3 11.5V14" />
          <path fill="currentColor" fillOpacity=".09" stroke="none" d="M5.7 11.2 16 2.8l10.3 8.4v12.5h-21Z" />
          <path d="M16 20h13.5m-2.9-2.9 2.9 2.9-2.9 2.9M29.5 27H16m2.9-2.9L16 27l2.9 2.9" />
        </>
      ) : deal === "전세" ? (
        <>
          <ellipse cx="11.5" cy="7.5" rx="8.6" ry="3.9" fill="currentColor" fillOpacity=".11" />
          <path d="M2.9 7.5v13c0 2.3 3.3 4 7.2 4M20.1 7.5v3M2.9 11.9c0 2.3 4.2 4 9.2 3.9M2.9 16.4c0 2 3.1 3.7 6.7 3.9" />
          <circle cx="20.9" cy="20.9" r="9" fill="currentColor" fillOpacity=".08" />
          <path strokeWidth="1.65" d="m16.4 17.7 2.1 6.6 2.4-6.6 2.4 6.6 2.1-6.6m-9.8 2.9h10.6" />
        </>
      ) : (
        <>
          <rect x="3.2" y="5.8" width="25.6" height="23.2" rx="4" />
          <path d="M4 6h24v6H4Z" stroke="none" fill="currentColor" fillOpacity=".13" />
          <path d="M3.5 12h25M9.5 3v5m13-5v5m-12.5 8.7 2.9 8 3.1-8 3.1 8 2.9-8m-13 3.5h14" />
        </>
      )}
    </svg>
  );
}

const ROOM_PATHS: Record<string, string> = {
  아파트: "M2 21h20M4 21V5l10-3v19m0-14 6 2v12M7.5 8h.3m2.7 0h.3m-3.3 4h.3m2.7 0h.3m-3.3 4h.3m2.7 0h.3M17 12h.3m-.3 4h.3",
  원룸: "M14 21H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v17h-2M3 9h6V3M14 21v-5a5 5 0 0 1 5 5",
  투룸: "M14 21H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v17h-2M12 3v9M3 12h5m4 0h4m4 0h1M14 21v-5a5 5 0 0 1 5 5",
  "3룸+": "M11 21H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v7M12 3v9M3 12h5m4 0h2m-4 0v4m0 4v1M15 18h7m-3.5-3.5v7",
  오피스텔: "M3 21h18M5 21V5h14v16M9 5V2.5h6V5M8.5 9h7m-7 3.5h7M10 21v-5h4v5",
  상가: "M4 11v10h16V11M2 9l2.5-6h15L22 9a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0Zm5 0 1-6m4 6V3m5 6-1-6M8 21v-6h4v6m3-6h2",
  사무실: "M2 15h20M4 15v6m16-6v6M6 4h12v8H6zM12 12v3m-3 3h6",
  토지: "m2 20 5-9 5 2 5-2 5 9-6 1-5-2-5 2zM7 11 6 21m6-8-1 6m6-8-1 10M15 5c0 2.5-3 5-3 5S9 7.5 9 5a3 3 0 0 1 6 0Zm-3 0h.01",
  건물: "M2 21h20M4 21V9l8-6 8 6v12M8 21v-6h8v6M8 11h1m6 0h1M12 15v6",
};

export function RoomGlyph({ room }: { room: string }) {
  const path = ROOM_PATHS[room];
  if (!path) return null;
  return (
    <svg data-glyph viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
  );
}

/** `InlineChoice`에 넘기는 매물 유형 그림 카드 */
export const ROOM_LOOK = {
  tile: "room" as const,
  glyph: (room: string) => <RoomGlyph room={room} />,
  tint: roomTintName,
};

/** `InlineChoice`에 넘기는 방 수·화장실 수 그림 카드 */
export const ROOM_COUNT_LOOK = {
  tile: "count" as const,
  glyph: (option: string) => <CountGlyph count={parseInt(option, 10)} />,
};
export const BATH_COUNT_LOOK = {
  tile: "count" as const,
  glyph: () => <ShowerGlyph />,
};

/** 방 개수만큼 칸을 나눈 그림. 실제 구조나 면적을 뜻하지 않는다. */
export function CountGlyph({ count }: { count: number }) {
  const top = count > 2 ? Math.ceil(count / 2) : count;
  const bottom = count - top;
  let lines = bottom ? "M2 12h24" : "";
  for (let i = 1; i < top; i += 1) lines += `M${2 + (i * 24) / top} 3V${bottom ? 12 : 21}`;
  for (let i = 1; i < bottom; i += 1) lines += `M${2 + (i * 24) / bottom} 12V21`;
  return (
    <svg data-glyph viewBox="0 0 28 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="3" width="24" height="18" rx="2" />
      {lines ? <path d={lines} /> : null}
    </svg>
  );
}

export function ShowerGlyph() {
  return (
    <svg data-glyph viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 21V7a4.5 4.5 0 0 1 9 0v1M7.5 12h11a5.7 5.7 0 0 0-11 0ZM9 15l-.5 1.2M13 15v1.2m4-1.2.5 1.2M7.5 19l-.5 1.2M13 19v1.2m5.5-1.2.5 1.2" />
    </svg>
  );
}
