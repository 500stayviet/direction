"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminListControls, Chevron, useAdminList } from "@/components/admin/AdminListControls";
import { ADMIN_PAGE_SIZE } from "@/lib/adminPagination";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { formatSeoulDateTime, todayISO, toISODate } from "@/lib/date";
import { planDisplayForUser } from "@/lib/planDisplay";
import { PlanBadge } from "@/components/PlanBadge";
import { ParsersAdminPanel } from "@/components/admin/ParsersAdminPanel";

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toISODate(d);
}

const AUTH_STORAGE = "realty_admin_session_v2";
const ERROR_SEEN_STORAGE = "realty_admin_error_seen_at_v1";

function readErrorSeenAt(): string | null {
  try {
    const raw = sessionStorage.getItem(ERROR_SEEN_STORAGE);
    if (!raw) return null;
    return Number.isNaN(Date.parse(raw)) ? null : raw;
  } catch {
    return null;
  }
}

function writeErrorSeenAt(iso: string) {
  try {
    sessionStorage.setItem(ERROR_SEEN_STORAGE, iso);
  } catch {
    /* ignore */
  }
}

type AdminRole = "super" | "staff";
type Tab =
  | "accounts"
  | "properties"
  | "teams"
  | "deleted"
  | "data"
  | "staff"
  | "events"
  | "parser"
  | "errors"
  | "logs";

type Session = {
  id: string;
  username: string;
  displayName: string;
  title: string;
  role: AdminRole;
  token: string;
};

type Summary = {
  profiles: number;
  workspaces: number;
  customersActive: number;
  customersDeleted: number;
  propertiesActive: number;
  propertiesDeleted: number;
  schedulesActive: number;
  schedulesDeleted: number;
  deletedAccounts: number;
  todayVisitors: number;
  todaySignups: number;
};

type AccountListItem = {
  id: string;
  username: string;
  shopName: string;
  name: string;
  phone: string;
  createdAt: string;
};

type PropertyListItem = {
  id: string;
  userId: string;
  roomType: string;
  dealType: string;
  money: string;
  address: string;
  createdByName: string;
  username: string;
  shopName: string;
  createdAt: string;
};

type AccountDetail = {
  id: string;
  username: string;
  shopName: string;
  name: string;
  phone: string;
  passwordHint?: string;
  createdAt: string;
  status?: "active" | "suspended" | "deleted";
  suspendedAt?: string | null;
  suspendedReason?: string | null;
  planTier?: string;
  matchingEnabled?: boolean;
  promoSource?: string | null;
  counts: {
    customersActive: number;
    customersDeleted: number;
    propertiesActive: number;
    propertiesDeleted: number;
    schedulesActive: number;
    schedulesDeleted: number;
  };
  team: {
    workspaceId: string;
    name: string;
    role: string;
    memberCount: number;
  } | null;
};

type EntityKind = "customers" | "properties" | "schedules";
type EntityScope = "active" | "deleted" | "all";

type EntityRow = {
  id: string;
  title: string;
  subtitle: string;
  shared: boolean;
  deleted: boolean;
  updatedAt?: string;
};

type EntityDetailField = {
  label: string;
  value: string;
  secretKey?: string;
};

type EntityItemDetail = {
  id: string;
  kind: EntityKind;
  title: string;
  fields: EntityDetailField[];
  slots?: { title: string; fields: EntityDetailField[] }[];
  routes?: string[];
  secrets?: Record<string, string>;
  shared?: boolean;
  deleted?: boolean;
  createdByName?: string;
  updatedAt?: string;
  createdAt?: string;
  owner?: {
    id: string;
    username: string;
    shopName: string;
    name: string;
    phone: string;
    createdAt: string;
  } | null;
};

function resolveDetailField(
  field: EntityDetailField,
  reveal: boolean,
  secrets?: Record<string, string>
): string {
  if (
    reveal &&
    field.secretKey &&
    secrets?.[field.secretKey]
  ) {
    const raw = secrets[field.secretKey];
    if (field.secretKey.endsWith("roomNo") || field.secretKey === "roomNo") {
      return `${raw}호`;
    }
    return raw;
  }
  return field.value;
}

type TeamItem = {
  id: string;
  createdAt: string;
  name: string;
  memberCount: number;
  members: {
    userId: string;
    role: string;
    shopName: string;
    name: string;
    username: string;
  }[];
};

type DeletedRow = {
  /** permanent = 영구삭제 로그(최소 메타, 복원 불가) */
  kind?: "soft" | "permanent";
  restorable?: boolean;
  logId?: string;
  id: string;
  user_id: string;
  created_by_name: string;
  deleted_at: string | null;
  title: string;
  ageDays: number | null;
  within30Days: boolean;
  payload?: Record<string, unknown>;
  owner?: {
    username: string;
    shopName: string;
    name: string;
    phone: string;
  } | null;
};

type PromoCodeRow = {
  id: string;
  code: string;
  benefit: string;
  startsDate: string;
  endsDate: string;
  maxUses: number | null;
  useCount: number;
  active: boolean;
  memo: string;
  createdByName: string;
  createdAt: string;
};

type EarlyBirdCampaign = {
  id: string;
  slug: string;
  benefit: string;
  startsDate: string;
  endsDate: string;
  active: boolean;
  memo: string;
};

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

function checkAdminUnauthorized(res: Response): boolean {
  if (res.status !== 401) return false;
  sessionStorage.removeItem(AUTH_STORAGE);
  return true;
}

const SUSPEND_PRESETS = [
  "허위 매물·고객 등록",
  "약관 위반",
  "스팸·비정상 이용",
  "신고 접수·조사 중",
  "기타 (직접 입력)",
] as const;

const menuSections = [
  { name: "관리", tabs: [["accounts","계정"],["teams","팀"],["properties","매물"],["deleted","보관함"]] },
  { name: "운영", tabs: [["errors","오류"],["logs","감사 기록"]] },
  { name: "설정", tabs: [["staff","직원"],["parser","파서"],["events","이벤트"],["data","데이터 관리"]] },
] as const;

const paths = {
  accounts: "M4 21v-3q0-5 8-5t8 5v3 M16 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  teams: "M2 21v-2q0-5 7-5t7 5v2M13 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 3q6 3 0 7m1 4q5 1 4 6",
  properties: "M2 21h20M5 21V3h10v18m0-13h5v13M8 7h3m-3 4h3m-3 4h3",
  deleted: "M2 4h20v5H2zM5 9v11h14V9m-9 4h4",
  errors: "M12 3 2 20h20ZM12 9v4m0 3v.5",
  logs: "M5 3h11l3 3v15H5ZM9 9h6m-6 4h6m-6 4h3",
  staff: "M2 21v-2q0-5 7-5t7 5v2M13 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 7v6m-3-3h6",
  parser:"m6 6-5 6 5 6m12-12 5 6-5 6M14 3l-4 18",
  events:"M3 10h18v11H3zM2 6h20v4H2zM12 6v15M12 6Q9-2 5 3T12 6Q15-2 19 3T12 6",
  data:"M3 6v12c0 5 18 5 18 0V6M3 6c0-5 18-5 18 0S3 11 3 6m0 6c0 5 18 5 18 0",
  logout:"M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5",
  menu:"M3 5h18M3 12h18M3 19h18",
  calendar:"M3 5h18v16H3zM3 10h18M8 3v4m8-4v4",
  pulse:"M2 12h5l3-10 5 20 2-10h5",
  pin:"M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M9 10l2 2 4-4",
};

function AdminIcon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

function AdminBrand() {
  return <div className="flex items-center gap-2 font-extrabold">
    <span className="grid size-[29px] place-items-center rounded-[9px] bg-[#3182f6] text-white lg:size-[33px]">
      <AdminIcon name="pin" size={22}/>
    </span>
    <span className="text-[18px] lg:text-[20px]">현장동선</span>
    <span className="text-[13px] font-medium text-[#587298] lg:text-[#c7dafc]">관리자</span>
  </div>;
}

function SummaryBar({ summary, expanded, toggle, failed, retry }: {
  summary: Summary | null; expanded: boolean; toggle: () => void; failed: boolean; retry: () => void;
}) {
  const stats = [
    ["오늘 접속", summary?.todayVisitors, "명", "pulse", "bg-[#e8f1ff] text-[#246df5]"],
    ["오늘 가입", summary?.todaySignups, "명", "staff", "bg-[#e1f8f3] text-[#009e8b]"],
    ["전체 계정", summary?.profiles, "개", "teams", "bg-[#f0ebff] text-[#7852ff]"],
    ["전체 매물", summary?.propertiesActive, "건", "properties", "bg-[#fff3e4] text-[#dd7900]"],
  ] as const;
  return <section className="bg-[#f4f7fb] px-3 pt-1 pb-3.5 lg:mb-6 lg:p-0">
    <div className="mx-1 flex min-h-[45px] items-center justify-between lg:mx-0 lg:mb-2">
      <h1 className="text-[16px] font-bold lg:text-[23px]">오늘의 현황</h1>
      <button type="button" aria-expanded={expanded} onClick={toggle} className="flex min-h-11 items-center gap-1 text-[13px] font-medium text-[#526987]">
        전체 요약 <span className={expanded ? "-rotate-90" : "rotate-90"}><Chevron /></span>
      </button>
    </div>
    <div className="grid min-h-[70px] grid-cols-3 items-center rounded-[14px] border border-[#dee6f3] bg-white py-2.5 lg:min-h-[100px] lg:grid-cols-4 lg:rounded-2xl">
      {stats.map(([label, value, suffix, icon, color], i) => <div key={label}
        className={["items-center gap-3.5 text-center lg:px-[clamp(10px,1.9vw,28px)] lg:text-left",
          i ? "border-l border-[#e3ebf6]" : "", i === 3 ? "hidden lg:flex" : "lg:flex"].join(" ")}>
        <span className={"hidden size-[45px] shrink-0 place-items-center rounded-[13px] xl:grid " + color}><AdminIcon name={icon} size={23}/></span>
        <div className="min-w-0">
          <p className="text-[12px] text-[#536b91] lg:text-[14px]">{label}</p>
          <p className={"mt-0.5 text-[20px] leading-tight font-bold tabular-nums [overflow-wrap:anywhere] lg:text-[25px] " + (i===1 ? "max-lg:text-[#246df5]" : "")}>
            {value?.toLocaleString("ko-KR") ?? "–"}<span className="ml-0.5 text-[12px] font-medium text-[#536b91] max-[350px]:hidden lg:text-sm">{suffix}</span>
          </p>
        </div>
      </div>)}
    </div>
    {failed ? <button className="min-h-11 text-sm text-red-600" onClick={retry}>요약 조회 실패 · 다시 시도</button> : null}
    {expanded && !failed ? <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-[#dee6f3] bg-white p-3 text-center text-sm lg:grid-cols-5">
      {[["팀",summary?.workspaces],["탈퇴",summary?.deletedAccounts],["고객",summary?.customersActive],
        ["매물",summary?.propertiesActive],["네비",summary?.schedulesActive]].map(([label, value]) =>
        <p key={label}>{label}<strong className="block">{value?.toLocaleString("ko-KR") ?? "–"}</strong></p>)}
    </div> : null}
  </section>;
}

// 목록 전체가 서울 시간 변환기를 공유한다.
const listDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function AdminDate({ value }: { value: string }) {
  const date = new Date(value);
  const text = !value || Number.isNaN(date.getTime()) ? "-" : listDate.format(date).replaceAll("-", ".");
  return <time dateTime={value} className="shrink-0 text-[12px] whitespace-nowrap text-[#7487a5] tabular-nums lg:text-[13px] lg:text-[#475f81]">
    {text === "-" ? "-" : <><span className="hidden lg:inline">{text.slice(0,5)}</span>{text.slice(5)}</>}
  </time>;
}

function maskedPhone(value: string) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(0, digits.startsWith("02") ? 2 : 3) + "-••••-" + digits.slice(-4) : "–";
}

export default function AdminPage() {
  // 계정이 바뀌면 상세, 검색 결과, 권한별 메뉴를 모두 새 상태로 시작한다.
  const [generation, setGeneration] = useState(0);
  const [expired, setExpired] = useState(false);
  const reset = useCallback((timeout: boolean) => {
    sessionStorage.removeItem(AUTH_STORAGE);
    setExpired(timeout);
    setGeneration(n => n + 1);
  }, []);
  return <AdminSession key={generation} expired={expired} reset={reset} />;
}

function AdminSession({ expired, reset }: { expired: boolean; reset: (timeout: boolean) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState(expired ? "세션이 만료되었거나 계정이 비활성화되었습니다." : "");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("accounts");
  const [summary, setSummary] = useState<Summary | null>(null);

  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [entityKind, setEntityKind] = useState<EntityKind | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const entityRequest = useRef<AbortController | null>(null);
  const [entityError, setEntityError] = useState("");
  const [entityQuery, setEntityQuery] = useState("");
  const [entityScope, setEntityScope] = useState<EntityScope>("active");
  const [entityQ, setEntityQ] = useState("");
  const [entityRows, setEntityRows] = useState<EntityRow[]>([]);
  const [entityTotal, setEntityTotal] = useState(0);
  const [entityHasMore, setEntityHasMore] = useState(false);
  const [entityLoading, setEntityLoading] = useState(false);
  const [entityItem, setEntityItem] = useState<EntityItemDetail | null>(null);
  const [entityReveal, setEntityReveal] = useState(false);
  const [entityOwnerOpen, setEntityOwnerOpen] = useState(false);
  /** 올린 사람 → 가입자 상세에서 뒤로 시 복원할 매물/고객/네비 상세 */
  const [returnEntityItem, setReturnEntityItem] =
    useState<EntityItemDetail | null>(null);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendPreset, setSuspendPreset] = useState<string>(SUSPEND_PRESETS[0]);
  const [suspendCustom, setSuspendCustom] = useState("");
  const [resetPasswordInfo, setResetPasswordInfo] = useState<{
    username: string;
    temporaryPassword: string;
    phone: string;
  } | null>(null);

  const [teamDetail, setTeamDetail] = useState<TeamItem | null>(null);

  const [delType, setDelType] = useState<"customers" | "properties" | "schedules">(
    "customers"
  );
  const [deletedRows, setDeletedRows] = useState<DeletedRow[]>([]);
  const [deletedQ, setDeletedQ] = useState("");
  const [deletedAccountsQ, setDeletedAccountsQ] = useState("");
  const [deletedCategory, setDeletedCategory] = useState<"soft" | "withdrawn">("soft");
  const [restoreVisibleCount, setRestoreVisibleCount] = useState(5);
  const [withdrawVisibleCount, setWithdrawVisibleCount] = useState(5);
  const [restoreRow, setRestoreRow] = useState<DeletedRow | null>(null);
  const [restoreToUsername, setRestoreToUsername] = useState("");

  const [deletedAccounts, setDeletedAccounts] = useState<
    {
      username: string;
      formerUserId: string;
      shopName: string;
      name: string;
      phone?: string;
      deletedAt: string;
      ageDays: number | null;
      counts: Record<string, number>;
    }[]
  >([]);

  useEffect(() => {
    setRestoreVisibleCount(5);
  }, [deletedRows.length]);

  useEffect(() => {
    setWithdrawVisibleCount(5);
  }, [deletedAccounts.length]);

  const [staffList, setStaffList] = useState<Record<string, unknown>[]>([]);
  const [staffForm, setStaffForm] = useState({
    title: "직원",
    displayName: "",
    username: "",
    password: "",
    role: "staff" as AdminRole,
  });
  const [auditLogs, setAuditLogs] = useState<
    {
      id: string;
      actorName: string;
      action: string;
      entityType: string;
      entityId: string;
      detail: Record<string, unknown>;
      createdAt: string;
    }[]
  >([]);
  const [auditQ, setAuditQ] = useState("");
  const [auditFrom, setAuditFrom] = useState(() => daysAgoISO(30));
  const [auditTo, setAuditTo] = useState(() => todayISO());

  const [errorLogs, setErrorLogs] = useState<
    {
      id: string;
      createdAt: string;
      status: number;
      method: string;
      path: string;
      message: string;
      reportText: string;
    }[]
  >([]);
  const [errorLogQ, setErrorLogQ] = useState("");
  const [errorLogStatus, setErrorLogStatus] = useState<"all" | "4xx" | "5xx">(
    "5xx"
  );
  const [copiedErrorId, setCopiedErrorId] = useState<string | null>(null);
  const [errorBadge, setErrorBadge] = useState(0);
  const [expandedErrorId, setExpandedErrorId] = useState<string | null>(null);

  const [promoCodes, setPromoCodes] = useState<PromoCodeRow[]>([]);
  const [earlyBird, setEarlyBird] = useState<EarlyBirdCampaign | null>(null);
  const [earlyBirdOpen, setEarlyBirdOpen] = useState(false);
  const [earlyBirdForm, setEarlyBirdForm] = useState({
    startsDate: todayISO(),
    endsDate: "",
    active: true,
    memo: "가입 기간 자동 평생 무료(기본)",
  });
  const [promoCreate, setPromoCreate] = useState({
    code: "",
    autoGenerate: true,
    startsDate: todayISO(),
    endsDate: "",
    maxUses: "",
    memo: "",
  });
  const [promoEdits, setPromoEdits] = useState<
    Record<string, { startsDate: string; endsDate: string }>
  >({});

  const [menuOpen, setMenuOpen] = useState(false);
  const isSuper = session?.role === "super";

  const clearSession = useCallback(() => reset(true), [reset]);
  const loginForm = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [summaryError, setSummaryError] = useState(false);
  const summaryRequest = useRef<AbortController | null>(null);
  const accountList = useAdminList<AccountListItem>("accounts", clearSession);
  const propertyList = useAdminList<PropertyListItem>("properties", clearSession);
  const teamList = useAdminList<Omit<TeamItem, "members">>("teams", clearSession);
  const loadAccounts = accountList.load;

  useEffect(() => () => {
    detailRequest.current?.abort();
    entityRequest.current?.abort();
  }, []);
  const loadProperties = propertyList.load;
  const loadSummary = useCallback(async (token: string, compact = false) => {
    summaryRequest.current?.abort();
    const controller = new AbortController();
    summaryRequest.current = controller;
    const params = new URLSearchParams();
    const seen = readErrorSeenAt();
    if (compact) {
      params.set("view", "overview");
      if (seen) params.set("since", seen);
    }
    setSummaryError(false);
    try {
      const res = await fetch("/api/admin/summary" + (compact ? "?" + params : ""), {
        headers: authHeaders(token), signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.status === 401) return clearSession();
      const body = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok || !body.ok || !body.summary) throw new Error();
      setSummary(body.summary);
      if (compact && seen === readErrorSeenAt() && typeof body.errorCount === "number") {
        setErrorBadge(body.errorCount);
      }
    } catch {
      if (!controller.signal.aborted) setSummaryError(true);
    }
  }, [clearSession]);

  const enter = useCallback((next: Session) => {
    setSession(next);
    void loadSummary(next.token, true);
    void loadAccounts(next.token);
  }, [loadAccounts, loadSummary]);

  const openTeam = async (id: string) => {
    if (!session) return;
    detailRequest.current?.abort();
    const request = new AbortController();
    detailRequest.current = request;
    setError("");
    try {
      const res = await fetch(`/api/admin/teams/${id}`, {
        headers: authHeaders(session.token), signal: request.signal,
      });
      if (res.status === 401) return clearSession();
      const body = await res.json();
      if (request.signal.aborted) return;
      if (!res.ok || !body.ok || !body.team) throw new Error();
      setTeamDetail(body.team);
    } catch {
      if (!request.signal.aborted) setError("팀 상세를 불러오지 못했어요. 팀을 다시 선택해 주세요.");
    }
  };

  const loadDeleted = useCallback(
    async (token: string, type: typeof delType, q = "") => {
      const res = await fetch(
        `/api/admin/deleted?type=${type}&q=${encodeURIComponent(q)}`,
        {
          headers: authHeaders(token),
        }
      );
      if (checkAdminUnauthorized(res)) {
        clearSession();
        return;
      }
      const body = (await res.json()) as {
        ok?: boolean;
        rows?: DeletedRow[];
        message?: string;
      };
      if (!res.ok || !body.ok) throw new Error(body.message ?? "삭제 목록 실패");
      setDeletedRows(body.rows ?? []);
    },
    [clearSession]
  );

  const loadDeletedAccounts = useCallback(async (token: string, q = "") => {
    const res = await fetch(
      `/api/admin/deleted-accounts?q=${encodeURIComponent(q)}`,
      {
        headers: authHeaders(token),
      }
    );
    if (checkAdminUnauthorized(res)) {
      clearSession();
      return;
    }
    const body = (await res.json()) as {
      ok?: boolean;
      accounts?: {
        username: string;
        formerUserId: string;
        shopName: string;
        name: string;
        phone?: string;
        deletedAt: string;
        ageDays: number | null;
        counts: Record<string, number>;
      }[];
      message?: string;
    };
    if (!res.ok || !body.ok) throw new Error(body.message ?? "탈퇴 목록 실패");
    setDeletedAccounts(body.accounts ?? []);
  }, [clearSession]);

  const loadStaff = useCallback(async (token: string) => {
    const res = await fetch("/api/admin/staff", {
      headers: authHeaders(token),
    });
    if (checkAdminUnauthorized(res)) {
      clearSession();
      return;
    }
    const body = (await res.json()) as {
      ok?: boolean;
      staff?: Record<string, unknown>[];
      message?: string;
    };
    if (!res.ok || !body.ok) throw new Error(body.message ?? "직원 목록 실패");
    setStaffList(body.staff ?? []);
  }, [clearSession]);

  const loadAuditLogs = useCallback(
    async (token: string, q = "", from = auditFrom, to = auditTo) => {
      const params = new URLSearchParams({ limit: "30" });
      if (q) params.set("q", q);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await fetch(`/api/admin/audit-logs?${params}`, {
        headers: authHeaders(token),
      });
      if (checkAdminUnauthorized(res)) {
        clearSession();
        return;
      }
      const body = (await res.json()) as {
        ok?: boolean;
        rows?: typeof auditLogs;
        message?: string;
      };
      if (!res.ok || !body.ok) throw new Error(body.message ?? "로그 조회 실패");
      setAuditLogs(body.rows ?? []);
    },
    [auditFrom, auditTo, clearSession]
  );

  const loadErrorLogs = useCallback(
    async (
      token: string,
      q = "",
      status: "all" | "4xx" | "5xx" = "5xx"
    ) => {
      const params = new URLSearchParams({ limit: "40" });
      if (q.trim()) params.set("q", q.trim());
      if (status !== "all") params.set("status", status);
      const res = await fetch(`/api/admin/error-logs?${params}`, {
        headers: authHeaders(token),
      });
      if (checkAdminUnauthorized(res)) {
        clearSession();
        return;
      }
      const body = (await res.json()) as {
        ok?: boolean;
        message?: string;
        rows?: typeof errorLogs;
      };
      if (!res.ok || !body.ok) {
        throw new Error(body.message ?? "에러 로그 조회 실패");
      }
      setErrorLogs(body.rows ?? []);
    },
    [clearSession]
  );

  const loadErrorBadge = useCallback(
    async (token: string) => {
      const params = new URLSearchParams({ count: "1", status: "5xx" });
      const seen = readErrorSeenAt();
      if (seen) params.set("since", seen);
      const res = await fetch(`/api/admin/error-logs?${params}`, {
        headers: authHeaders(token),
      });
      if (checkAdminUnauthorized(res)) {
        clearSession();
        return;
      }
      const body = (await res.json()) as {
        ok?: boolean;
        count?: number;
      };
      if (!res.ok || !body.ok) return;
      if (seen === readErrorSeenAt()) setErrorBadge(Math.max(0, Number(body.count ?? 0)));
    },
    [clearSession]
  );

  const markErrorsSeenOnLeave = useCallback(() => {
    writeErrorSeenAt(new Date().toISOString());
    setErrorBadge(0);
  }, []);

  const copyErrorReport = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedErrorId(id);
      window.setTimeout(() => setCopiedErrorId(null), 1500);
    } catch {
      setError("클립보드 복사에 실패했습니다.");
    }
  };

  const loadPromoEvents = useCallback(
    async (token: string) => {
      const [codesRes, campaignRes] = await Promise.all([
        fetch("/api/admin/promo-codes", { headers: authHeaders(token) }),
        fetch("/api/admin/promo-campaigns", { headers: authHeaders(token) }),
      ]);
      if (checkAdminUnauthorized(codesRes) || checkAdminUnauthorized(campaignRes)) {
        clearSession();
        return;
      }
      const codesBody = (await codesRes.json()) as {
        ok?: boolean;
        codes?: PromoCodeRow[];
        message?: string;
      };
      const campaignBody = (await campaignRes.json()) as {
        ok?: boolean;
        campaign?: EarlyBirdCampaign | null;
        message?: string;
      };
      if (!codesRes.ok || !codesBody.ok) {
        throw new Error(codesBody.message ?? "프로모 코드 조회 실패");
      }
      if (!campaignRes.ok || !campaignBody.ok) {
        throw new Error(campaignBody.message ?? "캠페인 조회 실패");
      }
      const rows = codesBody.codes ?? [];
      setPromoCodes(rows);
      setPromoEdits(
        Object.fromEntries(
          rows.map((row) => [
            row.id,
            { startsDate: row.startsDate, endsDate: row.endsDate },
          ])
        )
      );
      const campaign = campaignBody.campaign ?? null;
      setEarlyBird(campaign);
      if (campaign) {
        setEarlyBirdForm({
          startsDate: campaign.startsDate,
          endsDate: campaign.endsDate,
          active: campaign.active,
          memo: campaign.memo,
        });
      }
    },
    [clearSession]
  );

  useEffect(() => {
    // AuthGate의 숨긴 부팅 트리에서는 세션 요청을 시작하지 않는다.
    const form = loginForm.current;
    if (!form || getComputedStyle(form).visibility === "hidden") return;
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      try {
        const saved = JSON.parse(sessionStorage.getItem(AUTH_STORAGE) ?? "null") as Session | null;
        if (saved?.token) enter(saved);
      } catch {
        sessionStorage.removeItem(AUTH_STORAGE);
      }
    });
    return () => {
      mounted = false;
      summaryRequest.current?.abort();
    };
  }, [enter]);

  useEffect(() => {
    if (!session || session.role !== "super") return;
    const tick = window.setInterval(() => {
      void loadErrorBadge(session.token);
    }, 60_000);
    return () => window.clearInterval(tick);
  }, [session, loadErrorBadge]);

  const login = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        message?: string;
        token?: string;
        session?: Omit<Session, "token">;
      };
      if (!res.ok || !body.ok || !body.token || !body.session) {
        setError(body.message ?? "로그인에 실패했습니다.");
        return;
      }
      const next: Session = { ...body.session, token: body.token };
      sessionStorage.setItem(AUTH_STORAGE, JSON.stringify(next));
      enter(next);
    } catch {
      setError("서버에 연결할 수 없습니다.");
    } finally {
      setBusy(false);
    }
  };

  const openAccount = async (
    id: string,
    opts?: { returnToEntity?: EntityItemDetail }
  ) => {
    if (!session) return;
    detailRequest.current?.abort();
    const request = new AbortController();
    detailRequest.current = request;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/accounts/${id}`, {
        headers: authHeaders(session.token), signal: request.signal,
      });
      if (res.status === 401) return clearSession();
      const body = (await res.json()) as {
        ok?: boolean;
        account?: AccountDetail;
        message?: string;
      };
      if (request.signal.aborted) return;
      if (!res.ok || !body.ok || !body.account) {
        alert(body.message ?? "상세를 불러오지 못했습니다.");
        return;
      }
      if (!detail || detail.id !== id) {
        entityRequest.current?.abort();
        setEntityKind(null);
        setEntityScope("active");
        setEntityQ("");
        setEntityRows([]);
        setEntityTotal(0);
        setEntityHasMore(false);
        setReturnEntityItem(opts?.returnToEntity ?? null);
      } else if (opts?.returnToEntity) {
        // 보유 자료에서 같은 소유자를 다시 열어도 검색과 스크롤을 유지한다.
        setReturnEntityItem(opts.returnToEntity);
      }
      setEntityItem(null);
      setEntityReveal(false);
      setEntityOwnerOpen(false);
      setDetail(body.account);
    } catch {
      if (!request.signal.aborted) alert("계정 상세를 불러오지 못했습니다.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };

  const closeAccountDetail = () => {
    detailRequest.current?.abort();
    entityRequest.current?.abort();
    setBusy(false);
    setEntityLoading(false);
    if (returnEntityItem) {
      const back = returnEntityItem;
      setReturnEntityItem(null);
      if (tab !== "accounts") setDetail(null);
      setEntityItem(back);
      setEntityReveal(false);
      setEntityOwnerOpen(false);
      return;
    }
    setDetail(null);
    setEntityItem(null);
    setEntityReveal(false);
    setEntityOwnerOpen(false);
  };

  const loadAccountEntities = async (
    userId: string,
    kind: EntityKind,
    scope: EntityScope,
    q: string,
    offset = 0
  ) => {
    if (!session) return;
    entityRequest.current?.abort();
    const request = new AbortController();
    entityRequest.current = request;
    setEntityLoading(true);
    setEntityError("");
    if (offset === 0) {
      detailRequest.current?.abort();
      setBusy(false);
      setEntityQuery(q);
      setEntityRows([]);
      setEntityHasMore(false);
      setEntityTotal(0);
    }
    try {
      const res = await fetch(
        `/api/admin/accounts/${userId}/entities?type=${kind}&scope=${scope}&q=${encodeURIComponent(q)}&limit=80&offset=${offset}`,
        { headers: authHeaders(session.token), signal: request.signal }
      );
      if (res.status === 401) return clearSession();
      const body = (await res.json()) as {
        ok?: boolean;
        rows?: EntityRow[];
        total?: number;
        hasMore?: boolean;
        message?: string;
      };
      if (request.signal.aborted) return;
      const rows = body.rows;
      if (!res.ok || !body.ok || !Array.isArray(rows) ||
          typeof body.total !== "number" || !Number.isSafeInteger(body.total) || body.total < 0) {
        throw new Error();
      }
      setEntityRows(prev => offset > 0 ? [...prev, ...rows] : rows);
      setEntityTotal(body.total);
      setEntityHasMore(Boolean(body.hasMore));
    } catch {
      if (!request.signal.aborted) setEntityError("자료를 불러오지 못했어요. 다시 시도해 주세요.");
    } finally {
      if (!request.signal.aborted) setEntityLoading(false);
    }
  };

  const openEntityItem = async (userId: string, kind: EntityKind, rowId: string) => {
    if (!session) return;
    detailRequest.current?.abort();
    const request = new AbortController();
    detailRequest.current = request;
    setEntityReveal(false);
    setEntityOwnerOpen(false);
    try {
      const res = await fetch(
        `/api/admin/accounts/${userId}/entities/${rowId}?type=${kind}`,
        { headers: authHeaders(session.token), signal: request.signal }
      );
      if (res.status === 401) return clearSession();
      const body = (await res.json()) as {
        ok?: boolean;
        item?: EntityItemDetail;
        message?: string;
      };
      if (request.signal.aborted) return;
      if (!res.ok || !body.ok || !body.item) {
        alert(body.message ?? "상세를 불러오지 못했습니다.");
        return;
      }
      setEntityItem(body.item);
    } catch {
      if (!request.signal.aborted) alert("상세를 불러오지 못했습니다.");
    }
  };

  const switchTab = async (next: Tab) => {
    if (!session) return;
    if (tab === "errors" && next !== "errors") {
      markErrorsSeenOnLeave();
    }
    if (next === tab) return;
    accountList.cancel();
    propertyList.cancel();
    teamList.cancel();
    detailRequest.current?.abort();
    setBusy(false);
    if (window.scrollY) window.scrollTo(0, 0);
    setTab(next);
    setError("");
    if (next === "accounts") {
      accountList.setInput(accountList.q);
      await loadAccounts(session.token, accountList.q, accountList.offset);
      return;
    }
    if (next === "properties") {
      propertyList.setInput(propertyList.q);
      await loadProperties(session.token, propertyList.q, propertyList.offset);
      return;
    }
    if (next === "teams") {
      teamList.setInput(teamList.q);
      await teamList.load(session.token, teamList.q, teamList.offset);
      return;
    }
    setBusy(true);
    try {
      if (next === "deleted") {
        await loadDeleted(session.token, delType, deletedQ);
        await loadDeletedAccounts(session.token, deletedAccountsQ);
      }
      if (next === "staff" && session.role === "super") {
        await loadStaff(session.token);
      }
      if (next === "events" && session.role === "super") {
        await loadPromoEvents(session.token);
      }
      if (next === "errors" && session.role === "super") {
        await loadErrorLogs(session.token, errorLogQ, errorLogStatus);
        await loadErrorBadge(session.token);
      }
      if (next === "logs" && session.role === "super") {
        await loadAuditLogs(session.token, auditQ, auditFrom, auditTo);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오기 실패");
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <main ref={loginForm} className="py-6">
        <PageHeader title="관리자" titleAlign="left" />
        <div className="mb-4 px-1">
          <p className="text-[13px] font-bold text-[#3182F6]">현장동선</p>
          <h1 className="mt-2 text-[28px] font-bold tracking-tight text-gray-900">
            로그인
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-gray-500">
            슈퍼관리자·직원 계정으로 로그인합니다. 직원은 정지·팀 강퇴 가능,
            복원·PII 열람은 슈퍼만.
          </p>
        </div>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void login();
          }}
        >
          <Card className="space-y-2.5">
            <Input
              label="아이디"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="아이디를 입력하세요"
              autoComplete="username"
              filledVariant="plain"
            />
            <Input
              label="비밀번호"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호를 입력하세요"
              autoComplete="current-password"
              filledVariant="plain"
            />
            {error ? (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-600">
                {error}
              </p>
            ) : null}
          </Card>
          <Button
            type="submit"
            fullWidth
            size="lg"
            disabled={busy || !username.trim() || !password.trim()}
          >
            {busy ? "로그인 중..." : "로그인"}
          </Button>
        </form>
      </main>
    );
  }

  const sections = isSuper ? menuSections : menuSections.slice(0, 1);
  const active = tab;
  const current = sections.find(section => section.tabs.some(([id]) => id === active));
  const title = current?.tabs.find(([id]) => id === active)?.[1];
  const badge = isSuper && errorBadge > 0 ? <span aria-label="새 오류" className="ml-auto rounded-full bg-[#e34a50] px-1.5 text-center text-[12px] leading-[18px] font-bold text-white">
    {errorBadge > 99 ? "99+" : errorBadge}
  </span> : null;
  const nav = (mobile: boolean) => <>
    {sections.map(section => (
      <div key={section.name} className="space-y-1">
        <p className={"mb-1.5 px-3 text-[12px] font-semibold " + (mobile ? "text-slate-500" : "text-[#9fb9da]")}>{section.name}</p>
        {section.tabs.map(([id,label]) => <button type="button" key={id}
          aria-current={active === id ? "page" : undefined}
          className="flex min-h-11 w-full items-center gap-3 rounded-[11px] px-3.5 text-[15px] font-semibold aria-[current=page]:bg-[#246fec] aria-[current=page]:text-white"
          onClick={() => {setMenuOpen(false); void switchTab(id);}}>
          <AdminIcon name={id}/>{label}{id === "errors" ? badge : null}
        </button>)}
      </div>
    ))}
    <div className="mt-auto flex items-center justify-between border-t border-slate-400/40 px-2 pt-5 text-sm font-semibold">
      <span title={session.displayName + " @" + session.username}>{session.title}</span>
      <button className="flex min-h-11 min-w-11 items-center justify-center gap-2" aria-label="로그아웃" title="로그아웃" onClick={() => reset(false)}>
        {mobile && "로그아웃"}<AdminIcon name="logout"/>
      </button>
    </div>
  </>;
  const grid = "lg:grid lg:grid-cols-[27%_25%_23%_1fr_16px] lg:items-center lg:gap-0";
  const head = "hidden border-y border-[#e9eef6] bg-[#f7f9fc] px-6 py-2.5 text-[13px] font-semibold text-[#5e7495] ";
  const row = "flex min-h-[65px] w-full items-center gap-2 border-t border-[#e9eef6] py-2 text-left text-[14px] [overflow-wrap:anywhere] hover:bg-slate-50 min-[351px]:min-h-[70px] lg:min-h-[65px] lg:px-6 lg:first:border-none ";
  const more = <span className="shrink-0 text-[#91a5c3]"><Chevron /></span>;
  const teamGrid = "lg:grid lg:grid-cols-[50%_22%_1fr_16px] lg:items-center lg:gap-0";
  const details = tab !== "accounts" && tab !== "properties" && tab !== "teams";

  return (
    <main className="admin-workspace min-h-dvh bg-white text-[#132a49] lg:bg-[#f4f7fb] lg:pl-[218px]">
      <aside className="fixed inset-y-0 left-0 hidden w-[218px] flex-col gap-6 overflow-y-auto bg-[#172c4b] px-4 pt-6 pb-4 text-[#d6e2f6] lg:flex">
        <div className="mb-[22px] px-2 text-white"><AdminBrand /></div>
        {nav(false)}
      </aside>
      <header className="flex min-h-[calc(57px+env(safe-area-inset-top))] items-center justify-between bg-white px-3.5 pt-[env(safe-area-inset-top)] lg:hidden">
        <AdminBrand />
        <button className="flex min-h-11 items-center gap-1.5 text-[13px] font-semibold" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
          <AdminIcon name="menu" />메뉴{badge}
        </button>
      </header>
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="관리자 메뉴" dense>
        <p className="mb-3 text-[13px]">{session.displayName} · @{session.username}</p>
        <nav aria-label="관리자 전체 메뉴" className="flex flex-col gap-3">{nav(true)}</nav>
      </Modal>
      <header className="hidden h-[65px] items-center justify-between border-b border-[#e1e8f2] bg-white px-[38px] text-sm text-[#657895] lg:flex">
        <p className="flex items-center gap-3">{current?.name}<Chevron /><strong className="text-[#132a49]">{title}</strong></p>
        <p className="flex items-center gap-1.5 text-[13px]"><AdminIcon name="calendar" size={16}/>
          {new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"full"}).format(new Date())}
        </p>
      </header>
      <div className="pb-[env(safe-area-inset-bottom)] lg:px-[38px] lg:pt-[25px] lg:pb-6">
        <SummaryBar summary={summary} failed={summaryError} expanded={expanded}
          retry={() => void loadSummary(session.token, !expanded)}
          toggle={() => {
            if (!expanded && summary?.workspaces == null) void loadSummary(session.token);
            setExpanded(!expanded);
          }}/>
        <nav className="sticky top-0 z-20 flex border-y border-[#e1e8f2] bg-white px-2.5 pt-[env(safe-area-inset-top)] [@media(max-height:560px)]:static lg:hidden" aria-label="관리">
          {menuSections[0].tabs.map(([id,label]) => <button key={id} type="button"
            aria-current={active === id ? "page" : undefined} onClick={() => void switchTab(id)}
            className="h-[46px] flex-1 border-b-[3px] border-transparent pt-1 text-[15px] font-medium text-[#617594] aria-[current=page]:border-[#2978ff] aria-[current=page]:font-bold aria-[current=page]:text-[#1063eb]">
            {label}
          </button>)}
        </nav>
        {error ? <p role="alert" className="p-2 text-sm font-semibold text-red-500">{error}</p> : null}
        {tab === "accounts" ? (
          <AdminListControls list={accountList} token={session.token} title="최근 가입 계정" label="계정" placeholder="이름, 아이디, 상호, 전화번호">
            <div className={head + grid}><span>이름</span><span>아이디</span><span>전화번호</span><span>가입 일시</span></div>
            <div className="px-3.5 lg:px-0">
              {accountList.rows.map((a,i) => (
                <button type="button" className={row + grid} key={a.id} onClick={() => void openAccount(a.id)}>
                  <span className="flex min-w-0 flex-1 items-center gap-2.5 lg:pr-3">
                    <span aria-hidden="true" className={"hidden size-[34px] shrink-0 place-items-center rounded-full font-bold min-[351px]:grid " +
                      ["bg-[#def6ef] text-[#008c79]","bg-[#f0ebff] text-[#724dd6]","bg-[#e9f1ff] text-[#2268dc]"][i%3]}>
                      {Array.from(a.name || a.username || "-")[0]}
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-[15px]">{a.name || "-"}</strong>
                      <span className="block text-[12px] text-[#7487a5] lg:hidden">@{a.username}</span>
                    </span>
                  </span>
                  <span className="hidden pr-3 text-[13px] text-[#506b91] lg:block">@{a.username}</span>
                  <span className="hidden lg:block">{maskedPhone(a.phone)}</span>
                  <AdminDate value={a.createdAt}/>{more}
                </button>
              ))}
            </div>
          </AdminListControls>
        ) : null}
        {tab === "properties" ? (
          <AdminListControls list={propertyList} token={session.token} title="등록 매물" label="매물" placeholder="주소, 유형, 금액, 등록자">
            <div className={head + grid}><span>주소</span><span>유형 · 거래 · 금액</span><span>등록자</span><span>등록 일시</span></div>
            <div className="px-3.5 lg:px-0">
              {propertyList.rows.map(p => (
                <button type="button" key={p.userId + ":" + p.id} data-property-id={p.id} className={row + grid}
                  onClick={() => void openEntityItem(p.userId, "properties", p.id)}>
                  <span className="min-w-0 flex-1 space-y-1 lg:contents lg:space-y-0">
                    <strong className="block text-[15px] lg:pr-3">{p.address || "주소 미입력"}</strong>
                    <span className="block text-[13px] lg:pr-3">{p.roomType} · {p.dealType} · {p.money}</span>
                    <span className="block text-[12px] text-[#587298] lg:pr-3 lg:text-[13px]">
                      {[p.createdByName, p.username && "@" + p.username, p.shopName].filter(Boolean).join(" · ") || "등록자 미확인"}
                    </span>
                    <span className="block"><AdminDate value={p.createdAt}/></span>
                  </span>
                  {more}
                </button>
              ))}
            </div>
          </AdminListControls>
        ) : null}
        {tab === "teams" ? (
          <AdminListControls list={teamList} token={session.token} title="팀 목록 (2인 이상)" label="팀" placeholder="팀명, 상호, 이름, 아이디, 전화">
            <div className={head + teamGrid}><span>팀명</span><span>인원</span><span>생성 일시</span></div>
            <div className="px-3.5 lg:px-0">
              {teamList.rows.map(t => (
                <button type="button" className={row + teamGrid} key={t.id} onClick={() => void openTeam(t.id)}>
                  <strong className="min-w-0 flex-1 pr-2 text-[15px]">{t.name}</strong>
                  <span className="shrink-0 text-[13px] text-[#506b91]">{t.memberCount}명</span>
                  <AdminDate value={t.createdAt}/>{more}
                </button>
              ))}
            </div>
          </AdminListControls>
        ) : null}
        <div className={details ? "mx-auto max-w-[430px] space-y-3 px-4 pt-3 pb-10 lg:pt-0" : "hidden"}>
        {tab === "data" && isSuper ? (
          <Card className="space-y-2.5 !p-3">
            <div>
              <p className="text-[14px] font-bold">데이터 관리</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-gray-500">
                개인 계정 고객·매물·네비, 탈퇴(deleted_accounts) 기록은
                삭제하지 않습니다. e2e 테스트 계정·마커 데이터만 정리합니다.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-600 disabled:opacity-50"
                onClick={() => {
                  void (async () => {
                    if (
                      !confirm(
                        "e2e 테스트 데이터만 정리할까요?\n\n유지: 개인 계정 고객·매물·네비, 탈퇴 기록\n삭제: e2e 계정 데이터, 파서 샘플, audit 등"
                      )
                    ) {
                      return;
                    }
                    setBusy(true);
                    setError("");
                    try {
                      const res = await fetch("/api/admin/cleanup-e2e-data", {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          ...authHeaders(session.token),
                        },
                        body: JSON.stringify({}),
                      });
                      const body = (await res.json()) as {
                        ok?: boolean;
                        message?: string;
                        e2eUserCount?: number;
                        personalUserCount?: number;
                      };
                      if (!res.ok || !body.ok) {
                        setError(body.message ?? "e2e 정리 실패");
                        return;
                      }
                      alert(
                        `e2e 테스트 정리 완료\ne2e 계정 ${body.e2eUserCount ?? 0} · 개인 계정 ${body.personalUserCount ?? 0} 유지`
                      );
                      await loadSummary(session.token);
                    } catch {
                      setError("e2e 정리에 실패했습니다.");
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                e2e 테스트 정리
              </button>
            </div>
          </Card>
        ) : null}

        {tab === "deleted" ? (
          <>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={deletedCategory === "soft" ? "primary" : "secondary"}
                className="!min-h-[40px] !px-4 !text-[13px]"
                onClick={() => setDeletedCategory("soft")}
              >
                소프트삭제 복원
              </Button>
              <Button
                type="button"
                variant={
                  deletedCategory === "withdrawn" ? "primary" : "secondary"
                }
                className="!min-h-[40px] !px-4 !text-[13px]"
                onClick={() => setDeletedCategory("withdrawn")}
              >
                탈퇴
              </Button>
            </div>
            {deletedCategory === "soft" ? (
              <Card className="space-y-2.5 !p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[14px] font-bold">소프트 삭제 · 복원</p>
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    최근 5건 · 나머지는 더보기 · 복원은 슈퍼만
                  </p>
                </div>
                {isSuper && process.env.NODE_ENV !== "production" ? (
                    <button
                      type="button"
                      disabled={busy}
                      className="shrink-0 text-[11px] font-semibold text-gray-400 disabled:opacity-50"
                      onClick={() => {
                        void (async () => {
                          setBusy(true);
                          setError("");
                          try {
                            const res = await fetch(
                              "/api/admin/deleted/seed-test",
                              {
                                method: "POST",
                                headers: {
                                  "Content-Type": "application/json",
                                  ...authHeaders(session.token),
                                },
                                body: JSON.stringify({}),
                              }
                            );
                            const body = (await res.json()) as {
                              ok?: boolean;
                              message?: string;
                              owner?: { username: string };
                            };
                            if (!res.ok || !body.ok) {
                              setError(body.message ?? "테스트 생성 실패");
                              return;
                            }
                            alert(
                              `소프트삭제 테스트 4건을 만들었습니다.\n소유: @${body.owner?.username ?? "-"}\n고객/매물/네비 탭에서 확인·복원해 보세요.`
                            );
                            await loadDeleted(session.token, delType, deletedQ);
                            await loadSummary(session.token);
                          } catch {
                            setError("테스트 생성에 실패했습니다.");
                          } finally {
                            setBusy(false);
                          }
                        })();
                      }}
                    >
                      테스트
                    </button>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1">
                {(
                  [
                    ["customers", "고객"],
                    ["properties", "매물"],
                    ["schedules", "네비"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={[
                      "rounded-lg py-1.5 text-[12px] font-bold transition-colors",
                      delType === id
                        ? "bg-white text-gray-900 shadow-sm"
                        : "text-gray-500",
                    ].join(" ")}
                    onClick={() => {
                      setDelType(id);
                      void loadDeleted(session.token, id, deletedQ);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex gap-1.5">
                <input
                  value={deletedQ}
                  onChange={(e) => setDeletedQ(e.target.value)}
                  placeholder="아이디·상호·전화·이름·주소"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-[13px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      void loadDeleted(session.token, delType, deletedQ);
                    }
                  }}
                />
                <Button
                  className="!min-h-[36px] !px-2.5 !text-[12px]"
                  disabled={busy}
                  onClick={() =>
                    void loadDeleted(session.token, delType, deletedQ)
                  }
                >
                  검색
                </Button>
              </div>

              <div className="space-y-0.5 text-[12px]">
                {deletedRows
                  .slice(0, restoreVisibleCount)
                  .map((row) => (
                  <div
                    key={`${row.kind ?? "soft"}:${row.logId ?? ""}:${row.user_id}:${row.id}`}
                    className="flex items-center gap-2 border-b border-gray-50 py-2"
                  >
                    {row.kind === "permanent" ? (
                      <div className="min-w-0 flex-1 text-left">
                        <p className="truncate font-semibold text-gray-500">
                          {row.title}
                        </p>
                        <p className="truncate text-[11px] text-gray-500">
                          {row.owner
                            ? `@${row.owner.username} · ${row.owner.shopName || "-"}`
                            : "-"}
                          {" · "}
                          {row.ageDays ?? "-"}일 · 삭제 ID {row.id}
                        </p>
                      </div>
                    ) : (
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left active:opacity-70"
                      onClick={() =>
                        void openEntityItem(row.user_id, delType, row.id)
                      }
                    >
                      <p className="truncate font-semibold text-gray-900">
                        {row.title}
                      </p>
                      <p className="truncate text-[11px] text-gray-500">
                        {row.owner
                          ? `@${row.owner.username} · ${row.owner.shopName || "-"}`
                          : row.created_by_name || "-"}
                        {" · "}
                        {row.ageDays ?? "-"}일
                        {row.within30Days ? "" : "+"}
                        {" · 상세 보기"}
                      </p>
                    </button>
                    )}
                    {isSuper && row.kind !== "permanent" ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="shrink-0 rounded-md bg-[#3182F6]/10 px-2.5 py-1 text-[11px] font-bold text-[#3182F6] disabled:opacity-50"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRestoreRow(row);
                          setRestoreToUsername("");
                        }}
                      >
                        복원
                      </button>
                    ) : null}
                  </div>
                  ))}
                {deletedRows.length === 0 ? (
                  <p className="py-3 text-center text-gray-400">
                    {deletedQ.trim()
                      ? "검색 결과가 없습니다."
                      : "삭제된 항목이 없습니다."}
                  </p>
                ) : (
                  <>
                    <p className="pt-1 text-center text-[10px] text-gray-400">
                      행을 누르면 삭제 시점 상세 · 최대 3건
                    </p>
                    {deletedRows.length > restoreVisibleCount ? (
                      <div className="pt-1 flex justify-center">
                        <Button
                          variant="secondary"
                          className="!min-h-[34px] !px-4 !text-[12px]"
                          disabled={busy}
                          onClick={() =>
                            setRestoreVisibleCount((v) => v + 5)
                          }
                        >
                          더보기 ({Math.min(deletedRows.length, restoreVisibleCount)}/{deletedRows.length})
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              </Card>
            ) : null}

            {deletedCategory === "withdrawn" ? (
              <Card className="space-y-2.5 !p-3">
              <div>
                <p className="text-[14px] font-bold">탈퇴 계정</p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  최근 5건 · 나머지는 더보기 · 복구는 슈퍼만
                </p>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={deletedAccountsQ}
                  onChange={(e) => setDeletedAccountsQ(e.target.value)}
                  placeholder="아이디·상호·이름·전화"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-[13px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      void loadDeletedAccounts(
                        session.token,
                        deletedAccountsQ
                      );
                    }
                  }}
                />
                <Button
                  className="!min-h-[36px] !px-2.5 !text-[12px]"
                  disabled={busy}
                  onClick={() =>
                    void loadDeletedAccounts(
                      session.token,
                      deletedAccountsQ
                    )
                  }
                >
                  검색
                </Button>
              </div>
              <div className="space-y-0.5 text-[12px]">
                {deletedAccounts
                  .slice(0, withdrawVisibleCount)
                  .map((d) => (
                  <div
                    key={d.username}
                    className="flex items-center gap-2 border-b border-gray-50 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-gray-900">
                        {d.username}
                      </p>
                      <p className="truncate text-[11px] text-gray-500">
                        {d.name} · {d.shopName}
                        {d.phone ? ` · ${d.phone}` : ""}
                      </p>
                      <p className="text-[10px] text-gray-400">
                        {d.ageDays ?? "-"}일 전
                      </p>
                    </div>
                    {isSuper ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="shrink-0 rounded-md bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-500 disabled:opacity-50"
                        onClick={() => {
                          if (
                            !window.confirm(
                              `${d.username} 탈퇴를 해제하고 로그인 가능하게 할까요?`
                            )
                          ) {
                            return;
                          }
                          void (async () => {
                            setBusy(true);
                            try {
                              const res = await fetch(
                                "/api/admin/deleted-accounts",
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                    ...authHeaders(session.token),
                                  },
                                  body: JSON.stringify({
                                    username: d.username,
                                  }),
                                }
                              );
                              const body = (await res.json()) as {
                                ok?: boolean;
                                message?: string;
                              };
                              if (!res.ok || !body.ok) {
                                alert(body.message ?? "복구 실패");
                                return;
                              }
                              await loadDeletedAccounts(
                                session.token,
                                deletedAccountsQ
                              );
                            } finally {
                              setBusy(false);
                            }
                          })();
                        }}
                      >
                        복구
                      </button>
                    ) : null}
                  </div>
                  ))}
                {deletedAccounts.length === 0 ? (
                  <p className="py-3 text-center text-gray-400">
                    {deletedAccountsQ.trim()
                      ? "검색 결과가 없습니다."
                      : "탈퇴 계정이 없습니다."}
                  </p>
                ) : (
                  <>
                    <p className="pt-1 text-center text-[10px] text-gray-400">
                      {deletedAccountsQ.trim()
                        ? "검색 최대 5건"
                        : "최근 5건 · 더보기를 누르세요"}
                    </p>
                    {deletedAccounts.length > withdrawVisibleCount ? (
                      <div className="pt-1 flex justify-center">
                        <Button
                          variant="secondary"
                          className="!min-h-[34px] !px-4 !text-[12px]"
                          disabled={busy}
                          onClick={() =>
                            setWithdrawVisibleCount((v) => v + 5)
                          }
                        >
                          더보기 ({Math.min(deletedAccounts.length, withdrawVisibleCount)}/{deletedAccounts.length})
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              </Card>
            ) : null}
          </>
        ) : null}

        {tab === "staff" && isSuper ? (
          <Card className="space-y-2.5 !p-3">
            <div>
              <p className="text-[14px] font-bold">관리자 계정</p>
              <p className="mt-0.5 text-[11px] text-gray-500">
                슈퍼만 비활성·생성 · 비활성 시 즉시 차단
              </p>
            </div>
            <div className="space-y-1 text-[12px]">
              {staffList.map((s) => {
                const active = s.active !== false;
                const id = String(s.id);
                const isSelf = id === session.id;
                return (
                  <div
                    key={id}
                    className="flex items-center gap-2 border-b border-gray-50 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-gray-900">
                        {String(s.display_name || s.username)} · @{String(s.username)}
                      </p>
                      <p className="truncate text-[11px] text-gray-500">
                        {String(s.title)} · {s.role === "super" ? "슈퍼" : "직원"}
                        {!active ? " · 비활성" : ""}
                      </p>
                    </div>
                    {!isSelf ? (
                      <button
                        type="button"
                        disabled={busy}
                        className={[
                          "shrink-0 rounded-md px-2.5 py-1 text-[11px] font-bold disabled:opacity-50",
                          active
                            ? "bg-red-50 text-red-500"
                            : "bg-[#3182F6]/10 text-[#3182F6]",
                        ].join(" ")}
                        onClick={() => {
                          const msg = active
                            ? `@${String(s.username)} 계정을 비활성화할까요?`
                            : `@${String(s.username)} 계정을 다시 활성화할까요?`;
                          if (!window.confirm(msg)) return;
                          void (async () => {
                            setBusy(true);
                            try {
                              const res = await fetch(
                                `/api/admin/staff/${id}`,
                                {
                                  method: "PATCH",
                                  headers: {
                                    "Content-Type": "application/json",
                                    ...authHeaders(session.token),
                                  },
                                  body: JSON.stringify({ active: !active }),
                                }
                              );
                              const body = (await res.json()) as {
                                ok?: boolean;
                                message?: string;
                              };
                              if (!res.ok || !body.ok) {
                                alert(body.message ?? "변경 실패");
                                return;
                              }
                              await loadStaff(session.token);
                            } finally {
                              setBusy(false);
                            }
                          })();
                        }}
                      >
                        {active ? "비활성" : "활성화"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
              {staffList.length === 0 ? (
                <p className="py-2 text-center text-gray-400">관리자가 없습니다.</p>
              ) : null}
            </div>

            <div className="border-t border-gray-100 pt-2.5">
              <p className="text-[13px] font-bold">계정 생성</p>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
                {(
                  [
                    ["staff", "직원"],
                    ["super", "슈퍼"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={[
                      "rounded-md py-1.5 text-[12px] font-bold",
                      staffForm.role === id
                        ? "bg-white text-gray-900 shadow-sm"
                        : "text-gray-500",
                    ].join(" ")}
                    onClick={() =>
                      setStaffForm((s) => ({ ...s, role: id }))
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-2 space-y-2">
                <Input
                  label="직함"
                  value={staffForm.title}
                  onChange={(e) =>
                    setStaffForm((s) => ({ ...s, title: e.target.value }))
                  }
                />
                <Input
                  label="이름"
                  value={staffForm.displayName}
                  onChange={(e) =>
                    setStaffForm((s) => ({ ...s, displayName: e.target.value }))
                  }
                />
                <Input
                  label="아이디"
                  value={staffForm.username}
                  onChange={(e) =>
                    setStaffForm((s) => ({ ...s, username: e.target.value }))
                  }
                />
                <Input
                  label="비밀번호"
                  type="password"
                  value={staffForm.password}
                  onChange={(e) =>
                    setStaffForm((s) => ({ ...s, password: e.target.value }))
                  }
                />
                <Button
                  fullWidth
                  disabled={busy}
                  onClick={() => {
                    if (
                      staffForm.role === "super" &&
                      !window.confirm("슈퍼관리자 계정을 만드시겠습니까?")
                    ) {
                      return;
                    }
                    void (async () => {
                      setBusy(true);
                      try {
                        const res = await fetch("/api/admin/staff", {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            ...authHeaders(session.token),
                          },
                          body: JSON.stringify(staffForm),
                        });
                        const body = (await res.json()) as {
                          ok?: boolean;
                          message?: string;
                        };
                        if (!res.ok || !body.ok) {
                          alert(body.message ?? "생성 실패");
                          return;
                        }
                        setStaffForm({
                          title: "직원",
                          displayName: "",
                          username: "",
                          password: "",
                          role: "staff",
                        });
                        await loadStaff(session.token);
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                >
                  {staffForm.role === "super" ? "슈퍼 만들기" : "직원 만들기"}
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {tab === "events" && isSuper ? (
          <Card className="space-y-3 !p-3">
            <div>
              <p className="text-[14px] font-bold">이벤트 · 프로모</p>
              <p className="mt-0.5 text-[11px] text-gray-500">
                얼리버드 기간·프로모 코드 생성·기간 수정·비활성화
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50/80">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-left"
                onClick={() => setEarlyBirdOpen((v) => !v)}
                aria-expanded={earlyBirdOpen}
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-gray-800">
                    얼리버드 캠페인
                  </p>
                  {!earlyBirdOpen ? (
                    <p className="mt-0.5 truncate text-[11px] text-gray-400">
                      {earlyBird
                        ? `${earlyBird.startsDate} ~ ${earlyBird.endsDate}${earlyBird.active ? " · 활성" : " · 비활성"}`
                        : "일시 이벤트 · 탭하여 설정"}
                    </p>
                  ) : null}
                </div>
                <span
                  className={[
                    "shrink-0 text-[12px] font-bold text-gray-400 transition-transform",
                    earlyBirdOpen ? "rotate-180" : "",
                  ].join(" ")}
                  aria-hidden
                >
                  ▼
                </span>
              </button>
              {earlyBirdOpen ? (
                <div className="space-y-2 border-t border-gray-100 px-2.5 pb-2.5 pt-2">
                  <p className="text-[11px] text-gray-500">
                    기간 내 <span className="font-semibold text-gray-600">신규 가입만</span>{" "}
                    기본 평생 무료 적용(본인 고객↔매물 조건 매칭은 원래 무료,
                    사이트내 공유 매칭은 별도). 기존 회원·저장 시점
                    일괄 부여는 하지 않습니다. 한 번 부여된 혜택은 종료 후에도
                    유지됩니다.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block text-[11px] text-gray-500">
                      시작
                      <input
                        type="date"
                        value={earlyBirdForm.startsDate}
                        onChange={(e) =>
                          setEarlyBirdForm((f) => ({
                            ...f,
                            startsDate: e.target.value,
                          }))
                        }
                        className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
                      />
                    </label>
                    <label className="block text-[11px] text-gray-500">
                      종료
                      <input
                        type="date"
                        value={earlyBirdForm.endsDate}
                        onChange={(e) =>
                          setEarlyBirdForm((f) => ({
                            ...f,
                            endsDate: e.target.value,
                          }))
                        }
                        className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-[12px] text-gray-600">
                    <input
                      type="checkbox"
                      checked={earlyBirdForm.active}
                      onChange={(e) =>
                        setEarlyBirdForm((f) => ({
                          ...f,
                          active: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-gray-300 accent-[#3182F6]"
                    />
                    활성
                    {earlyBird ? (
                      <span className="text-[11px] text-gray-400">· 저장됨</span>
                    ) : null}
                  </label>
                  <Button
                    fullWidth
                    className="!min-h-[36px] !text-[12px]"
                    disabled={
                      busy ||
                      !earlyBirdForm.startsDate ||
                      !earlyBirdForm.endsDate
                    }
                    onClick={() => {
                      void (async () => {
                        setBusy(true);
                        try {
                          const res = await fetch("/api/admin/promo-campaigns", {
                            method: "PUT",
                            headers: {
                              ...authHeaders(session.token),
                              "Content-Type": "application/json",
                            },
                            body: JSON.stringify(earlyBirdForm),
                          });
                          if (checkAdminUnauthorized(res)) {
                            clearSession();
                            return;
                          }
                          const body = (await res.json()) as {
                            ok?: boolean;
                            message?: string;
                          };
                          if (!res.ok || !body.ok) {
                            alert(body.message ?? "저장 실패");
                            return;
                          }
                          await loadPromoEvents(session.token);
                        } finally {
                          setBusy(false);
                        }
                      })();
                    }}
                  >
                    얼리버드 저장
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="space-y-2 rounded-xl border border-gray-100 p-2.5">
              <p className="text-[13px] font-bold text-gray-800">프로모 코드 생성</p>
              <label className="flex items-center gap-2 text-[12px] text-gray-600">
                <input
                  type="checkbox"
                  checked={promoCreate.autoGenerate}
                  onChange={(e) =>
                    setPromoCreate((f) => ({
                      ...f,
                      autoGenerate: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-gray-300 accent-[#3182F6]"
                />
                코드 자동 생성
              </label>
              {!promoCreate.autoGenerate ? (
                <input
                  value={promoCreate.code}
                  onChange={(e) =>
                    setPromoCreate((f) => ({ ...f, code: e.target.value }))
                  }
                  placeholder="수동 코드 (영문·숫자)"
                  className="h-9 w-full rounded-lg border border-gray-200 px-2.5 text-[13px] uppercase"
                />
              ) : null}
              <div className="grid grid-cols-2 gap-1.5">
                <label className="block text-[11px] text-gray-500">
                  시작
                  <input
                    type="date"
                    value={promoCreate.startsDate}
                    onChange={(e) =>
                      setPromoCreate((f) => ({
                        ...f,
                        startsDate: e.target.value,
                      }))
                    }
                    className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
                  />
                </label>
                <label className="block text-[11px] text-gray-500">
                  종료
                  <input
                    type="date"
                    value={promoCreate.endsDate}
                    onChange={(e) =>
                      setPromoCreate((f) => ({
                        ...f,
                        endsDate: e.target.value,
                      }))
                    }
                    className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
                  />
                </label>
              </div>
              <input
                value={promoCreate.maxUses}
                onChange={(e) =>
                  setPromoCreate((f) => ({ ...f, maxUses: e.target.value }))
                }
                placeholder="최대 사용 횟수 (비우면 무제한)"
                className="h-9 w-full rounded-lg border border-gray-200 px-2.5 text-[13px]"
              />
              <input
                value={promoCreate.memo}
                onChange={(e) =>
                  setPromoCreate((f) => ({ ...f, memo: e.target.value }))
                }
                placeholder="메모 (선택)"
                className="h-9 w-full rounded-lg border border-gray-200 px-2.5 text-[13px]"
              />
              <Button
                fullWidth
                variant="secondary"
                className="!min-h-[36px] !text-[12px]"
                disabled={
                  busy ||
                  !promoCreate.startsDate ||
                  !promoCreate.endsDate ||
                  (!promoCreate.autoGenerate && !promoCreate.code.trim())
                }
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    try {
                      const res = await fetch("/api/admin/promo-codes", {
                        method: "POST",
                        headers: {
                          ...authHeaders(session.token),
                          "Content-Type": "application/json",
                        },
                        body: JSON.stringify({
                          autoGenerate: promoCreate.autoGenerate,
                          code: promoCreate.code,
                          startsDate: promoCreate.startsDate,
                          endsDate: promoCreate.endsDate,
                          maxUses: promoCreate.maxUses.trim()
                            ? Number(promoCreate.maxUses)
                            : null,
                          memo: promoCreate.memo,
                        }),
                      });
                      if (checkAdminUnauthorized(res)) {
                        clearSession();
                        return;
                      }
                      const body = (await res.json()) as {
                        ok?: boolean;
                        message?: string;
                      };
                      if (!res.ok || !body.ok) {
                        alert(body.message ?? "생성 실패");
                        return;
                      }
                      setPromoCreate((f) => ({
                        ...f,
                        code: "",
                        endsDate: "",
                        maxUses: "",
                        memo: "",
                      }));
                      await loadPromoEvents(session.token);
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                프로모 코드 생성
              </Button>
            </div>

            <div className="space-y-1">
              <p className="text-[12px] font-bold text-gray-700">
                프로모 코드 ({promoCodes.filter((c) => c.active).length}개 활성)
              </p>
              {promoCodes.length === 0 ? (
                <p className="py-4 text-center text-[12px] text-gray-400">
                  등록된 코드가 없습니다.
                </p>
              ) : (
                promoCodes.map((row) => {
                  const edit = promoEdits[row.id] ?? {
                    startsDate: row.startsDate,
                    endsDate: row.endsDate,
                  };
                  return (
                    <div
                      key={row.id}
                      className={[
                        "flex flex-wrap items-center gap-1.5 border-b border-gray-50 py-2 text-[12px]",
                        row.active ? "" : "opacity-50",
                      ].join(" ")}
                    >
                      <span className="min-w-[72px] font-mono font-bold text-gray-900">
                        {row.code}
                      </span>
                      <input
                        type="date"
                        value={edit.startsDate}
                        disabled={!row.active}
                        onChange={(e) =>
                          setPromoEdits((prev) => ({
                            ...prev,
                            [row.id]: {
                              ...edit,
                              startsDate: e.target.value,
                            },
                          }))
                        }
                        className="h-8 min-w-0 flex-1 rounded border border-gray-200 px-1 text-[11px]"
                      />
                      <input
                        type="date"
                        value={edit.endsDate}
                        disabled={!row.active}
                        onChange={(e) =>
                          setPromoEdits((prev) => ({
                            ...prev,
                            [row.id]: {
                              ...edit,
                              endsDate: e.target.value,
                            },
                          }))
                        }
                        className="h-8 min-w-0 flex-1 rounded border border-gray-200 px-1 text-[11px]"
                      />
                      <span className="shrink-0 text-[11px] text-gray-400">
                        {row.useCount}
                        {row.maxUses != null ? `/${row.maxUses}` : ""}회
                      </span>
                      {row.active ? (
                        <>
                          <button
                            type="button"
                            className="shrink-0 rounded-lg bg-gray-100 px-2 py-1 text-[11px] font-bold text-gray-600"
                            disabled={busy}
                            onClick={() => {
                              void (async () => {
                                setBusy(true);
                                try {
                                  const res = await fetch(
                                    `/api/admin/promo-codes/${row.id}`,
                                    {
                                      method: "PATCH",
                                      headers: {
                                        ...authHeaders(session.token),
                                        "Content-Type": "application/json",
                                      },
                                      body: JSON.stringify(edit),
                                    }
                                  );
                                  if (checkAdminUnauthorized(res)) {
                                    clearSession();
                                    return;
                                  }
                                  const body = (await res.json()) as {
                                    ok?: boolean;
                                    message?: string;
                                  };
                                  if (!res.ok || !body.ok) {
                                    alert(body.message ?? "수정 실패");
                                    return;
                                  }
                                  await loadPromoEvents(session.token);
                                } finally {
                                  setBusy(false);
                                }
                              })();
                            }}
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            className="shrink-0 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-bold text-red-500"
                            disabled={busy}
                            onClick={() => {
                              if (
                                !confirm(
                                  `${row.code} 코드를 비활성화(삭제)할까요?`
                                )
                              ) {
                                return;
                              }
                              void (async () => {
                                setBusy(true);
                                try {
                                  const res = await fetch(
                                    `/api/admin/promo-codes/${row.id}`,
                                    {
                                      method: "DELETE",
                                      headers: authHeaders(session.token),
                                    }
                                  );
                                  if (checkAdminUnauthorized(res)) {
                                    clearSession();
                                    return;
                                  }
                                  const body = (await res.json()) as {
                                    ok?: boolean;
                                    message?: string;
                                  };
                                  if (!res.ok || !body.ok) {
                                    alert(body.message ?? "삭제 실패");
                                    return;
                                  }
                                  await loadPromoEvents(session.token);
                                } finally {
                                  setBusy(false);
                                }
                              })();
                            }}
                          >
                            삭제
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-gray-400">비활성</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        ) : null}

        {tab === "parser" && isSuper && session ? (
          <ParsersAdminPanel
            token={session.token}
          />
        ) : null}

        {tab === "errors" && isSuper ? (
          <Card className="space-y-2.5 !p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[14px] font-bold">API 에러</p>
                <p className="mt-0.5 text-[11px] leading-snug text-gray-500">
                  기본 500대 · 로그인 실패(4xx)는 기록하지 않음 · 「복사」후
                  Cursor에 붙여넣기 · 다른 탭으로 나가면 알림 숫자 초기화
                </p>
              </div>
              <button
                type="button"
                disabled={busy || !session}
                className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 disabled:opacity-50"
                onClick={() => {
                  if (!session) return;
                  const scopeLabel =
                    errorLogStatus === "4xx"
                      ? "400대"
                      : errorLogStatus === "5xx"
                        ? "500대"
                        : "전체";
                  if (
                    !confirm(
                      `표시 중인 ${scopeLabel} API 에러 로그를 모두 삭제할까요?\n\n복사하지 않은 내용은 복구할 수 없습니다.`
                    )
                  ) {
                    return;
                  }
                  void (async () => {
                    setBusy(true);
                    setError("");
                    try {
                      const params = new URLSearchParams();
                      if (errorLogStatus !== "all") {
                        params.set("status", errorLogStatus);
                      }
                      const qs = params.toString();
                      const res = await fetch(
                        `/api/admin/error-logs${qs ? `?${qs}` : ""}`,
                        {
                          method: "DELETE",
                          headers: authHeaders(session.token),
                        }
                      );
                      const body = (await res.json()) as {
                        ok?: boolean;
                        message?: string;
                        count?: number;
                      };
                      if (!res.ok || !body.ok) {
                        setError(body.message ?? "에러 로그 정리 실패");
                        return;
                      }
                      setErrorLogs([]);
                      setExpandedErrorId(null);
                      markErrorsSeenOnLeave();
                      alert(
                        `API 에러 로그 ${body.count ?? 0}건을 삭제했습니다.`
                      );
                    } catch {
                      setError("에러 로그 정리에 실패했습니다.");
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                로그 정리
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["all", "전체"],
                  ["4xx", "400대"],
                  ["5xx", "500대"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={[
                    "rounded-lg px-2.5 py-1.5 text-[11px] font-bold",
                    errorLogStatus === id
                      ? "bg-[#3182F6] text-white"
                      : "bg-gray-100 text-gray-600",
                  ].join(" ")}
                  onClick={() => {
                    setErrorLogStatus(id);
                    if (!session) return;
                    void loadErrorLogs(session.token, errorLogQ, id).catch(
                      (e) =>
                        setError(
                          e instanceof Error ? e.message : "에러 로그 조회 실패"
                        )
                    );
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                value={errorLogQ}
                onChange={(e) => setErrorLogQ(e.target.value)}
                placeholder="경로·메시지 검색"
                className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-[13px]"
              />
              <Button
                type="button"
                className="!min-h-[36px] shrink-0 !px-2.5 !text-[12px]"
                disabled={busy || !session}
                onClick={() => {
                  if (!session) return;
                  setBusy(true);
                  void loadErrorLogs(session.token, errorLogQ, errorLogStatus)
                    .catch((e) =>
                      setError(
                        e instanceof Error ? e.message : "에러 로그 조회 실패"
                      )
                    )
                    .finally(() => setBusy(false));
                }}
              >
                조회
              </Button>
            </div>
            <div className="overflow-hidden rounded-xl border border-red-100">
              {errorLogs.map((row, idx) => {
                const when = new Intl.DateTimeFormat("ko-KR", {
                  timeZone: "Asia/Seoul",
                  month: "2-digit",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  hour12: false,
                }).format(new Date(row.createdAt));
                const open = expandedErrorId === row.id;
                return (
                  <div
                    key={row.id}
                    className={[
                      "space-y-1.5 px-2.5 py-2.5",
                      idx > 0 ? "border-t border-red-100" : "",
                      row.status >= 500 ? "bg-red-50" : "bg-red-50/70",
                    ].join(" ")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] text-red-400/90">{when}</p>
                        <p className="mt-0.5 break-all text-[12px] font-bold leading-snug text-gray-900">
                          <span className="text-red-600">{row.status}</span>{" "}
                          {row.method} {row.path}
                          {row.message.startsWith("[AI]") ? (
                            <span className="ml-1 rounded bg-violet-100 px-1 py-0.5 align-middle text-[10px] font-bold text-violet-700">
                              AI
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-gray-600">
                          {row.message || "(메시지 없음)"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        <button
                          type="button"
                          className="rounded-lg bg-white/80 px-2 py-1 text-[11px] font-bold text-gray-700 ring-1 ring-red-100"
                          onClick={() =>
                            void copyErrorReport(row.id, row.reportText)
                          }
                        >
                          {copiedErrorId === row.id ? "복사됨" : "복사"}
                        </button>
                        <button
                          type="button"
                          className="rounded-lg bg-white/80 px-2 py-1 text-[11px] font-bold text-gray-500 ring-1 ring-red-100"
                          onClick={() =>
                            setExpandedErrorId((cur) =>
                              cur === row.id ? null : row.id
                            )
                          }
                        >
                          {open ? "접기" : "상세"}
                        </button>
                      </div>
                    </div>
                    {open ? (
                      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white/90 p-2 text-[10px] leading-relaxed text-gray-600 ring-1 ring-red-100">
                        {row.reportText}
                      </pre>
                    ) : null}
                  </div>
                );
              })}
              {errorLogs.length === 0 ? (
                <p className="bg-white py-3 text-center text-gray-400">
                  기록된 에러가 없습니다.
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}

        {tab === "logs" && isSuper ? (
          <Card className="space-y-2.5 !p-3">
            <div>
              <p className="text-[14px] font-bold">감사 로그</p>
              <p className="mt-0.5 text-[11px] text-gray-500">
                기간 선택 후 조회·CSV 다운로드 (최대 1만 건·366일)
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block text-[11px] text-gray-500">
                시작
                <input
                  type="date"
                  value={auditFrom}
                  onChange={(e) => setAuditFrom(e.target.value)}
                  className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
                />
              </label>
              <label className="block text-[11px] text-gray-500">
                종료
                <input
                  type="date"
                  value={auditTo}
                  onChange={(e) => setAuditTo(e.target.value)}
                  className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
                />
              </label>
            </div>
            <div className="flex gap-1.5">
              <input
                value={auditQ}
                onChange={(e) => setAuditQ(e.target.value)}
                placeholder="관리자·행동·대상 검색"
                className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-[13px]"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void loadAuditLogs(
                      session.token,
                      auditQ,
                      auditFrom,
                      auditTo
                    ).catch((err) =>
                      setError(
                        err instanceof Error ? err.message : "로그 조회 실패"
                      )
                    );
                  }
                }}
              />
              <Button
                className="!min-h-[36px] !px-2.5 !text-[12px]"
                disabled={busy}
                onClick={() =>
                  void loadAuditLogs(
                    session.token,
                    auditQ,
                    auditFrom,
                    auditTo
                  ).catch((e) =>
                    setError(e instanceof Error ? e.message : "로그 조회 실패")
                  )
                }
              >
                조회
              </Button>
            </div>
            <Button
              fullWidth
              variant="secondary"
              className="!min-h-[36px] !text-[12px]"
              disabled={busy || !auditFrom || !auditTo}
              onClick={() => {
                void (async () => {
                  setBusy(true);
                  try {
                    const params = new URLSearchParams({
                      from: auditFrom,
                      to: auditTo,
                    });
                    if (auditQ.trim()) params.set("q", auditQ.trim());
                    const res = await fetch(
                      `/api/admin/audit-logs/export?${params}`,
                      { headers: authHeaders(session.token) }
                    );
                    if (checkAdminUnauthorized(res)) {
                      clearSession();
                      return;
                    }
                    if (!res.ok) {
                      const body = (await res.json()) as { message?: string };
                      alert(body.message ?? "다운로드 실패");
                      return;
                    }
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `audit-logs_${auditFrom}_${auditTo}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              CSV 다운로드
            </Button>
            <div className="space-y-1 text-[12px]">
              {auditLogs.map((row) => (
                <div
                  key={row.id}
                  className="border-b border-gray-50 py-2"
                >
                  <p className="font-semibold text-gray-900">
                    {formatSeoulDateTime(row.createdAt)} · {row.actorName}
                  </p>
                  <p className="text-[11px] text-gray-600">
                    {row.action.replace(/^admin_/, "")} · {row.entityType}
                    {row.entityId ? ` · ${row.entityId}` : ""}
                  </p>
                </div>
              ))}
              {auditLogs.length === 0 ? (
                <p className="py-3 text-center text-gray-400">로그가 없습니다.</p>
              ) : null}
            </div>
          </Card>
        ) : null}
        </div>
      </div>

      <Modal
        open={Boolean(detail)}
        onClose={closeAccountDetail}
        title="계정 상세"
        description={detail ? `@${detail.username}` : undefined}
        dense
        footer={
          detail ? (
            <Button fullWidth variant="secondary" onClick={closeAccountDetail}>
              {returnEntityItem ? "뒤로" : "닫기"}
            </Button>
          ) : null
        }
        headerRight={
          detail && detail.status !== "deleted" ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                className="rounded-lg bg-gray-800 px-2.5 py-1.5 text-[12px] font-bold text-white disabled:opacity-50"
                onClick={() => {
                  if (
                    !window.confirm(
                      `@${detail.username} 비밀번호를 랜덤 코드로 재설정할까요?\n(이메일 발송은 준비중 · 지금은 화면에 표시된 코드로 로그인)`
                    )
                  ) {
                    return;
                  }
                  void (async () => {
                    setBusy(true);
                    try {
                      const res = await fetch(
                        `/api/admin/accounts/${detail.id}`,
                        {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            ...authHeaders(session.token),
                          },
                          body: JSON.stringify({ action: "reset_password" }),
                        }
                      );
                      const body = (await res.json()) as {
                        ok?: boolean;
                        message?: string;
                        temporaryPassword?: string;
                        username?: string;
                        phone?: string;
                      };
                      if (!res.ok || !body.ok || !body.temporaryPassword) {
                        alert(body.message ?? "비밀번호 재설정 실패");
                        return;
                      }
                      setResetPasswordInfo({
                        username: body.username ?? detail.username,
                        temporaryPassword: body.temporaryPassword,
                        phone: body.phone ?? detail.phone ?? "",
                      });
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                비밀번호 재설정
              </button>
              {detail.status === "suspended" ? (
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg bg-[#3182F6] px-2.5 py-1.5 text-[12px] font-bold text-white disabled:opacity-50"
                  onClick={() => {
                    if (
                      !window.confirm(
                        `@${detail.username} 계정 정지를 해제할까요?`
                      )
                    ) {
                      return;
                    }
                    void (async () => {
                      setBusy(true);
                      try {
                        const res = await fetch(
                          `/api/admin/accounts/${detail.id}`,
                          {
                            method: "POST",
                            headers: {
                              "Content-Type": "application/json",
                              ...authHeaders(session.token),
                            },
                            body: JSON.stringify({ action: "unsuspend" }),
                          }
                        );
                        const body = (await res.json()) as {
                          ok?: boolean;
                          message?: string;
                        };
                        if (!res.ok || !body.ok) {
                          alert(body.message ?? "정지 해제 실패");
                          return;
                        }
                        await openAccount(detail.id);
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                >
                  정지 해제
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg bg-red-500 px-2.5 py-1.5 text-[12px] font-bold text-white disabled:opacity-50"
                  onClick={() => {
                    setSuspendPreset(SUSPEND_PRESETS[0]);
                    setSuspendCustom("");
                    setSuspendOpen(true);
                  }}
                >
                  계정 정지
                </button>
              )}
            </div>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-3 text-[13px]">
            {(() => {
              const plan = planDisplayForUser({
                planTier: detail.planTier,
                matchingEnabled: detail.matchingEnabled,
                promoSource: detail.promoSource,
              });
              if (!plan) return null;
              return (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2">
                  <span className="text-[12px] text-gray-400">이용 요금</span>
                  <PlanBadge plan={plan} />
                </div>
              );
            })()}
            <div className="space-y-1 rounded-xl bg-gray-50 px-3 py-2">
              <p>
                <span className="text-gray-400">업장</span> {detail.shopName}
              </p>
              <p>
                <span className="text-gray-400">이름</span> {detail.name}
              </p>
              <p>
                <span className="text-gray-400">전화</span>{" "}
                {detail.phone || "-"}
              </p>
              <p>
                <span className="text-gray-400">가입</span>{" "}
                {formatSeoulDateTime(detail.createdAt)}
              </p>
              <p>
                <span className="text-gray-400">상태</span>{" "}
                {detail.status === "suspended" ? (
                  <span className="font-bold text-red-500">정지</span>
                ) : detail.status === "deleted" ? (
                  <span className="font-bold text-gray-500">탈퇴</span>
                ) : (
                  <span className="font-bold text-emerald-600">정상</span>
                )}
              </p>
              {detail.status === "suspended" && detail.suspendedReason ? (
                <p className="text-[12px] text-red-500">
                  사유: {detail.suspendedReason}
                </p>
              ) : null}
              {detail.passwordHint ? (
                <p>
                  <span className="text-gray-400">힌트</span>{" "}
                  {detail.passwordHint}
                </p>
              ) : null}
              <p className="text-[12px] text-gray-600">
                고객 {detail.counts.customersActive}/삭제{" "}
                {detail.counts.customersDeleted} · 매물{" "}
                {detail.counts.propertiesActive}/삭제{" "}
                {detail.counts.propertiesDeleted} · 네비{" "}
                {detail.counts.schedulesActive}/삭제{" "}
                {detail.counts.schedulesDeleted}
              </p>
              {detail.team ? (
                <p className="text-[12px] text-[#3182F6]">
                  팀 {detail.team.name} · {detail.team.memberCount}명 ·{" "}
                  {detail.team.role}
                </p>
              ) : (
                <p className="text-[12px] text-gray-400">팀 없음</p>
              )}
              {!isSuper ? (
                <p className="pt-1 text-[11px] text-gray-400">
                  고객·매물의 전화·호실은 마스킹됩니다. 항목을 눌러 상세를
                  보세요.
                </p>
              ) : (
                <p className="pt-1 text-[11px] text-gray-400">
                  고객·매물 목록의 전화·호실은 가려집니다. 항목 상세에서만
                  볼 수 있습니다.
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-gray-100 p-2.5">
              <p className="text-[13px] font-bold">자료 조회</p>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["customers", `고객 ${detail.counts.customersActive}`],
                    ["properties", `매물 ${detail.counts.propertiesActive}`],
                    ["schedules", `네비 ${detail.counts.schedulesActive}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={[
                      "min-h-10 rounded-full px-2.5 py-1 text-[12px] font-bold",
                      entityKind === id
                        ? "bg-[#3182F6] text-white"
                        : "bg-gray-100 text-gray-600",
                    ].join(" ")}
                    onClick={() => {
                      setEntityKind(id);
                      setEntityQ("");
                      void loadAccountEntities(
                        detail.id,
                        id,
                        entityScope,
                        "",
                        0
                      );
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {entityKind ? <>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["active", "활성"],
                      ["deleted", "삭제"],
                      ["all", "전체"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={[
                        "min-h-10 min-w-10 rounded-lg px-2 py-1 text-[12px] font-semibold",
                        entityScope === id
                          ? "bg-gray-800 text-white"
                          : "bg-gray-50 text-gray-500",
                      ].join(" ")}
                      onClick={() => {
                        setEntityScope(id);
                        void loadAccountEntities(
                          detail.id,
                          entityKind,
                          id,
                          entityQ,
                          0
                        );
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={entityQ}
                    onChange={(e) => setEntityQ(e.target.value)}
                    placeholder="이름·주소 검색"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-[13px]"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        void loadAccountEntities(
                          detail.id,
                          entityKind,
                          entityScope,
                          entityQ,
                          0
                        );
                      }
                    }}
                  />
                  <Button
                    className="!min-h-[36px] !px-2.5 !text-[12px]"
                    disabled={entityLoading}
                    onClick={() =>
                      void loadAccountEntities(
                        detail.id,
                        entityKind,
                        entityScope,
                        entityQ,
                        0
                      )
                    }
                  >
                    검색
                  </Button>
                </div>
                <p className="text-[11px] text-gray-400">
                  {!entityError && !entityLoading ? `${entityTotal}건 · ` : ""}탭하면 상세 · 전화·호실은 목록에서 가림
                </p>
                <div key={entityKind + entityScope + entityQuery} className="max-h-[36vh] space-y-1 overflow-y-auto">
                  {entityRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() =>
                        void openEntityItem(detail.id, entityKind, row.id)
                      }
                      className="flex w-full flex-col border-b border-gray-50 py-1.5 text-left active:bg-gray-50"
                    >
                      <p className="font-semibold text-gray-900">
                        {row.title}
                        {row.deleted ? (
                          <span className="ml-1 text-[10px] font-bold text-red-500">
                            삭제
                          </span>
                        ) : null}
                        {row.shared ? (
                          <span className="ml-1 text-[10px] font-bold text-[#3182F6]">
                            공유
                          </span>
                        ) : null}
                      </p>
                      <p className="text-gray-500">{row.subtitle || "-"}</p>
                    </button>
                  ))}
                  {entityRows.length === 0 && !entityLoading && !entityError ? (
                    <p className="py-2 text-gray-400">항목이 없습니다.</p>
                  ) : null}
                  {entityLoading ? (
                    <p className="py-2 text-gray-400">불러오는 중…</p>
                  ) : null}
                </div>
                {entityError ? <p role="alert" className="py-2 text-red-500">{entityError}</p> : null}
                {entityHasMore ? (
                  <Button
                    variant="secondary"
                    fullWidth
                    className="!min-h-[36px] !text-[12px]"
                    disabled={entityLoading}
                    onClick={() =>
                      void loadAccountEntities(
                        detail.id,
                        entityKind,
                        entityScope,
                        entityQuery,
                        entityRows.length
                      )
                    }
                  >
                    더 보기
                  </Button>
                ) : null}
              </> : <p className="text-[12px] text-gray-500">조회할 자료를 선택해 주세요.</p>}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(entityItem)}
        onClose={() => {
          setEntityItem(null);
          setEntityReveal(false);
          setEntityOwnerOpen(false);
        }}
        title={
          entityItem?.kind === "customers"
            ? entityItem.deleted
              ? "삭제된 고객 상세"
              : "고객 상세"
            : entityItem?.kind === "properties"
              ? entityItem.deleted
                ? "삭제된 매물 상세"
                : "매물 상세"
              : entityItem?.deleted
                ? "삭제된 네비 상세"
                : "네비 상세"
        }
        description={entityItem?.title}
        dense
        footer={
          entityItem ? (
            <Button
              fullWidth
              variant="secondary"
              onClick={() => {
                setEntityItem(null);
                setEntityReveal(false);
                setEntityOwnerOpen(false);
              }}
            >
              닫기
            </Button>
          ) : null
        }
        headerRight={
          isSuper && entityItem?.secrets && Object.keys(entityItem.secrets).length > 0 ? (
            <button
              type="button"
              className="rounded-md bg-[#3182F6] px-2 py-0.5 text-[11px] font-bold text-white"
              onClick={() => {
                void (async () => {
                  const next = !entityReveal;
                  if (next && entityItem && session) {
                    await fetch("/api/admin/audit/pii-reveal", {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        ...authHeaders(session.token),
                      },
                      body: JSON.stringify({
                        targetType: entityItem.kind,
                        targetId: entityItem.id,
                        field: "phone_room",
                      }),
                    });
                  }
                  setEntityReveal(next);
                })();
              }}
            >
              {entityReveal ? "가리기" : "전화·호실 보기"}
            </button>
          ) : null
        }
      >
        {entityItem ? (
          <div className="space-y-3 text-[13px]">
            {entityItem.owner ? (
              <div className="overflow-hidden rounded-xl border border-gray-100">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left"
                  onClick={() => setEntityOwnerOpen((v) => !v)}
                  aria-expanded={entityOwnerOpen}
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold text-gray-800">
                      올린 사람
                    </p>
                    {!entityOwnerOpen ? (
                      <p className="mt-0.5 truncate text-[11px] text-gray-400">
                        {entityItem.owner.name || "-"} · @
                        {entityItem.owner.username}
                        {entityItem.owner.shopName
                          ? ` · ${entityItem.owner.shopName}`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={[
                      "shrink-0 text-[11px] font-bold text-gray-400 transition-transform",
                      entityOwnerOpen ? "rotate-180" : "",
                    ].join(" ")}
                    aria-hidden
                  >
                    ▼
                  </span>
                </button>
                {entityOwnerOpen ? (
                  <div className="space-y-1 border-t border-gray-50 px-2.5 py-2 text-[12px]">
                    <p>
                      <span className="text-gray-400">업장</span>{" "}
                      {entityItem.owner.shopName || "-"}
                    </p>
                    <p>
                      <span className="text-gray-400">이름</span>{" "}
                      {entityItem.owner.name || "-"}
                    </p>
                    <p>
                      <span className="text-gray-400">아이디</span> @
                      {entityItem.owner.username}
                    </p>
                    <p>
                      <span className="text-gray-400">전화</span>{" "}
                      {entityItem.owner.phone || "-"}
                    </p>
                    {entityItem.owner.createdAt ? (
                      <p>
                        <span className="text-gray-400">가입</span>{" "}
                        {formatSeoulDateTime(entityItem.owner.createdAt)}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className="pt-0.5 text-[11px] font-bold text-[#3182F6]"
                      onClick={() => {
                        const ownerId = entityItem.owner?.id;
                        if (!ownerId) return;
                        void openAccount(ownerId, {
                          returnToEntity: entityItem,
                        });
                      }}
                    >
                      가입자 상세 보기
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              {entityItem.fields.map((field) => (
                <p key={`${field.label}-${field.secretKey ?? field.value}`}>
                  <span className="text-gray-400">{field.label}</span>{" "}
                  <span className="whitespace-pre-wrap text-gray-900">
                    {resolveDetailField(
                      field,
                      entityReveal,
                      entityItem.secrets
                    )}
                  </span>
                </p>
              ))}
            </div>

            {entityItem.slots?.map((slot) => (
              <div
                key={slot.title}
                className="space-y-1 rounded-xl border border-gray-100 px-2.5 py-2"
              >
                <p className="text-[12px] font-bold text-[#3182F6]">
                  {slot.title}
                </p>
                {slot.fields.map((field) => (
                  <p key={`${slot.title}-${field.label}-${field.secretKey ?? ""}`}>
                    <span className="text-gray-400">{field.label}</span>{" "}
                    <span className="whitespace-pre-wrap text-gray-900">
                      {resolveDetailField(
                        field,
                        entityReveal,
                        entityItem.secrets
                      )}
                    </span>
                  </p>
                ))}
              </div>
            ))}

            {entityItem.routes && entityItem.routes.length > 0 ? (
              <div className="space-y-1 rounded-xl bg-gray-50 px-2.5 py-2">
                <p className="text-[12px] font-bold text-gray-500">이동 경로</p>
                {entityItem.routes.map((r) => (
                  <p key={r} className="text-gray-800">
                    {r}
                  </p>
                ))}
              </div>
            ) : null}

            <p className="text-[12px] text-gray-500">
              {entityItem.shared ? "팀 공유 · " : ""}
              {entityItem.deleted ? "삭제됨 · " : ""}
              {entityItem.createdByName || ""}
              {entityItem.updatedAt ? ` · ${entityItem.updatedAt}` : ""}
            </p>
            {!isSuper ? (
              <p className="text-[11px] text-gray-400">
                전화·호실·비밀번호는 마스킹됩니다. (슈퍼만 상세에서 해제)
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(teamDetail)}
        onClose={() => setTeamDetail(null)}
        title="팀 상세"
        description={teamDetail?.name}
        dense
      >
        {teamDetail ? (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {(teamDetail.members ?? []).map((m) => (
              <div
                key={m.userId}
                className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 px-2.5 py-2 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {m.shopName} · {m.name}
                  </p>
                  <p className="text-gray-400">
                    @{m.username} · {m.role}
                  </p>
                </div>
                <Button
                  variant="danger"
                  className="!min-h-[32px] shrink-0 !px-2 !text-[11px]"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `${m.username} 님만 팀에서 나가게 할까요? 공유는 팀에서 빠집니다.`
                      )
                    ) {
                      return;
                    }
                    void (async () => {
                      setBusy(true);
                      try {
                        const res = await fetch(
                          `/api/admin/teams/${teamDetail.id}`,
                          {
                            method: "POST",
                            headers: {
                              "Content-Type": "application/json",
                              ...authHeaders(session.token),
                            },
                            body: JSON.stringify({
                              action: "remove-member",
                              userId: m.userId,
                            }),
                          }
                        );
                        const body = (await res.json()) as {
                          ok?: boolean;
                          message?: string;
                        };
                        if (!res.ok || !body.ok) {
                          alert(body.message ?? "실패");
                          return;
                        }
                        setTeamDetail(null);
                        const last = teamList.rows.length === 1 && teamList.offset > 0;
                        const offset = last && teamDetail.memberCount <= 2
                          ? teamList.offset - ADMIN_PAGE_SIZE : teamList.offset;
                        teamList.setInput(teamList.q);
                        await teamList.load(session.token, teamList.q, offset);
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                >
                  나가기
                </Button>
              </div>
            ))}
            <Button
              fullWidth
              variant="secondary"
              onClick={() => setTeamDetail(null)}
            >
              닫기
            </Button>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(resetPasswordInfo)}
        onClose={() => setResetPasswordInfo(null)}
        title="비밀번호 재설정"
        description={
          resetPasswordInfo
            ? `@${resetPasswordInfo.username} — 랜덤 코드가 새 비밀번호입니다`
            : undefined
        }
        dense
        position="center"
      >
        {resetPasswordInfo ? (
          <div className="space-y-3">
            <p className="text-[12px] leading-snug text-gray-500">
              아래 랜덤 코드로 로그인하세요. 가입 이메일로 보내는 발송은
              준비중이며, 지금은 이 화면에만 표시됩니다.
            </p>
            {resetPasswordInfo.phone ? (
              <p className="text-[12px] text-gray-600">
                연락처{" "}
                <span className="font-bold text-gray-900">
                  {resetPasswordInfo.phone}
                </span>
              </p>
            ) : null}
            <div className="rounded-xl bg-gray-50 px-3 py-3 text-center">
              <p className="text-[11px] text-gray-400">랜덤 코드 (로그인 비밀번호)</p>
              <p className="mt-1 break-all font-mono text-[20px] font-extrabold tracking-wide text-gray-900">
                {resetPasswordInfo.temporaryPassword}
              </p>
              <p className="mt-1.5 text-[10px] font-semibold text-amber-600">
                이메일 발송 · 준비중
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(resetPasswordInfo.temporaryPassword)
                    .then(() => alert("랜덤 코드를 복사했습니다."))
                    .catch(() => alert("복사에 실패했습니다."));
                }}
              >
                복사
              </Button>
              <Button onClick={() => setResetPasswordInfo(null)}>확인</Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={suspendOpen}
        onClose={() => setSuspendOpen(false)}
        title="계정 정지"
        description={
          detail ? `@${detail.username} — 사유를 선택하거나 직접 작성` : undefined
        }
        dense
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            {SUSPEND_PRESETS.map((preset) => (
              <label
                key={preset}
                className={[
                  "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13px]",
                  suspendPreset === preset
                    ? "border-[#3182F6] bg-blue-50 font-semibold text-[#3182F6]"
                    : "border-gray-100 text-gray-700",
                ].join(" ")}
              >
                <input
                  type="radio"
                  name="suspend-reason"
                  className="accent-[#3182F6]"
                  checked={suspendPreset === preset}
                  onChange={() => setSuspendPreset(preset)}
                />
                {preset}
              </label>
            ))}
          </div>
          {suspendPreset === "기타 (직접 입력)" ? (
            <Input
              label="직접 작성"
              value={suspendCustom}
              onChange={(e) => setSuspendCustom(e.target.value)}
              placeholder="정지 사유를 입력해 주세요"
            />
          ) : null}
          <p className="text-[11px] text-gray-500">
            정지도 로그인은 됩니다. 홈에서만 머물고 다른 메뉴는 문의 안내가
            뜹니다.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setSuspendOpen(false)}>
              취소
            </Button>
            <Button
              variant="danger"
              disabled={
                busy ||
                !detail ||
                (suspendPreset === "기타 (직접 입력)" &&
                  !suspendCustom.trim())
              }
              onClick={() => {
                if (!detail || !session) return;
                const reason =
                  suspendPreset === "기타 (직접 입력)"
                    ? suspendCustom.trim()
                    : suspendPreset;
                if (!reason) return;
                void (async () => {
                  setBusy(true);
                  try {
                    const res = await fetch(
                      `/api/admin/accounts/${detail.id}`,
                      {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          ...authHeaders(session.token),
                        },
                        body: JSON.stringify({
                          action: "suspend",
                          reason,
                        }),
                      }
                    );
                    const body = (await res.json()) as {
                      ok?: boolean;
                      message?: string;
                    };
                    if (!res.ok || !body.ok) {
                      alert(body.message ?? "정지 실패");
                      return;
                    }
                    setSuspendOpen(false);
                    await openAccount(detail.id);
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              정지하기
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(restoreRow)}
        onClose={() => setRestoreRow(null)}
        title="항목 복원"
        description="비워 두면 원래 계정으로 복원합니다. 다른 아이디를 넣으면 그 계정으로 옮깁니다."
        dense
      >
        <div className="space-y-3">
          <p className="text-[13px] font-semibold">{restoreRow?.title}</p>
          <Input
            label="복원 대상 아이디 (선택)"
            value={restoreToUsername}
            onChange={(e) => setRestoreToUsername(e.target.value)}
            placeholder="비우면 원래 계정"
          />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setRestoreRow(null)}>
              취소
            </Button>
            <Button
              disabled={busy || !restoreRow}
              onClick={() => {
                if (!restoreRow || !session) return;
                void (async () => {
                  setBusy(true);
                  try {
                    const res = await fetch("/api/admin/deleted", {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        ...authHeaders(session.token),
                      },
                      body: JSON.stringify({
                        type: delType,
                        id: restoreRow.id,
                        fromUserId: restoreRow.user_id,
                        toUsername: restoreToUsername.trim() || undefined,
                      }),
                    });
                    const body = (await res.json()) as {
                      ok?: boolean;
                      message?: string;
                    };
                    if (!res.ok || !body.ok) {
                      alert(body.message ?? "복원 실패");
                      return;
                    }
                    setRestoreRow(null);
                    await loadDeleted(session.token, delType, deletedQ);
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              복원
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
