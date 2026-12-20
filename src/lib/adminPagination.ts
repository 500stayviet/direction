import type { createAdminClient } from "@/lib/supabase/admin";

export const ADMIN_PAGE_SIZE = 20;

export function adminPages(total: number, offset: number) {
  const count = Math.ceil(total / ADMIN_PAGE_SIZE);
  const page = Math.floor(offset / ADMIN_PAGE_SIZE) + 1;
  const first = Math.max(1, Math.min(page - 2, count - 4));
  const pages = Array.from({ length: Math.min(5, count) }, (_, i) => first + i);
  return { page, count, pages };
}

export function adminListUrl(path: string, query: string, offset: number) {
  const params = new URLSearchParams({
    q: query.trim(), limit: String(ADMIN_PAGE_SIZE), offset: String(offset),
  });
  return `/api/admin/${path}?${params}`;
}

/** 초기 오류 배지와 기존 60초 조회의 기준은 동일하게 유지한다. */
export function validAdminSince(value: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

export function adminRange(url: URL, defaultLimit = ADMIN_PAGE_SIZE, max = 50) {
  const size = Number(url.searchParams.get("limit"));
  const start = Number(url.searchParams.get("offset"));
  return {
    limit: Number.isSafeInteger(size) && size > 0 ? Math.min(max, size) : defaultLimit,
    offset: Number.isSafeInteger(start) && start >= 0 && start <= Number.MAX_SAFE_INTEGER - max ? start : 0,
  };
}

/** 서버의 응답 상한이 요청보다 작아도 실제로 받은 행 수만큼 전진한다. */
export async function* adminBatches<T>(
  read: (start: number, end: number, first: boolean) =>
    PromiseLike<{ data: T[] | null; count: number | null; error: { message: string } | null }>
) {
  let total = 0;
  let start = 0;
  do {
    const { data, count, error } = await read(start, start + 999, start === 0);
    if (error) throw new Error(error.message);
    if (!start) {
      if (count == null) throw new Error("전체 건수를 확인하지 못했습니다.");
      total = count;
    }
    if (!data?.length && start < total) throw new Error("목록이 변경되었습니다. 다시 검색해 주세요.");
    yield* data ?? [];
    start += data?.length ?? 0;
  } while (start < total);
}

/** 전체 일치 건수와 현재 페이지를 한 번에 계산한다. */
export async function adminFilteredPage<T extends { id: string }>(
  source: AsyncIterable<T>, { offset, limit }: { offset: number; limit: number },
  matches: (row: T) => boolean
) {
  const seen = new Set<string>();
  const rows: T[] = [];
  for await (const row of source) {
    if (seen.has(row.id) || !matches(row)) continue;
    if (seen.size >= offset && rows.length < limit) rows.push(row);
    seen.add(row.id);
  }
  return { rows, total: seen.size, hasMore: seen.size > offset + rows.length };
}

export function isListedTeam(team: { id: string; name: string; memberCount: number },
  query: string, memberText: ReadonlyMap<string, string>) {
  return team.memberCount >= 2 &&
    (!query || (team.name + (memberText.get(team.id) ?? "")).toLowerCase().includes(query));
}

/** 한국 날짜의 다음 날 0시를 제외 경계로 써서 마이크로초까지 포함한다. */
export function adminDateRange(from: string, to: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(from) || !valid(to) || from > to) return null;
  return {
    startIso: new Date(from + "T00:00:00+09:00").toISOString(),
    untilIso: new Date(Date.parse(to + "T00:00:00+09:00") + 86400000).toISOString(),
  };
}

export function adminTextFilter(fields: readonly string[], text: string) {
  const value = text.trim().replace(/[\\%_]/g, "\\$&");
  if (!value) return "";
  const escaped = value.replace(/["\\]/g, "\\$&");
  return fields.map(field => `${field}.ilike."%${escaped}%"`).join(",");
}

export function adminSampleStatus(value: string | null) {
  if (!value || value === "all") return "all";
  if (value === "new" || value === "exported" || value === "reviewed") return value;
  return null;
}

export async function adminExactCount(query: PromiseLike<{
  count: number | null; error: { message: string } | null;
}>) {
  const { count, error } = await query;
  if (error || count == null) throw new Error(error?.message ?? "건수 조회 실패");
  return count;
}

/** 배열의 i번째 매물이 존재하는 일정 수를 합한다. 원문과 개별 매물은 전송하지 않는다. */
export async function countSampleProperties(countAt: (index: number) => Promise<number>) {
  // 앞 세 위치를 병렬로 세고 더 긴 일정에서만 다음 묶음을 조회한다.
  let total = 0;
  for (let index = 0; ; index += 3) {
    const counts = await Promise.all([countAt(index), countAt(index + 1), countAt(index + 2)]);
    total += counts[0] + counts[1] + counts[2];
    if (!counts[2]) return total;
  }
}

/** 삭제·영구삭제 각각의 정렬된 앞부분만 보관한다. 검색 시에는 마지막 행까지 검사한다. */
export async function adminArchiveSource<T>(
  read: (start: number, end: number, first: boolean) =>
    PromiseLike<{ data: T[] | null; count: number | null; error: { message: string } | null }>,
  needed: number, matches?: (row: T) => boolean
) {
  const rows: T[] = [];
  let total = 0;
  let size = 0;
  for (let start = 0; ; ) {
    const end = Math.min(start + 1000, matches ? Infinity : needed);
    const { data, count, error } = await read(start, end - 1, !start);
    if (error) throw new Error(error.message);
    if (!start) {
      if (count == null) throw new Error("건수 조회 실패");
      size = count;
    }
    if (!data?.length && start < size) throw new Error("목록이 변경되었습니다. 다시 검색해 주세요.");
    for (const row of data ?? []) {
      if (matches && !matches(row)) continue;
      if (rows.length < needed) rows.push(row);
      total++;
    }
    start += data?.length ?? 0;
    if (start >= size || (!matches && start >= needed)) break;
  }
  return { rows, total: matches ? total : size };
}

/** 두 원본은 각각 삭제 시각 내림차순, 고유키 순이다. 동시각에는 복원 가능한 행이 먼저다. */
export function adminArchivePage<T extends { deleted_at: string }, U extends { deleted_at: string }>(
  soft: { rows: T[]; total: number }, logs: { rows: U[]; total: number },
  offset: number, limit: number
) {
  // PostgREST의 UTC 시각을 마이크로초까지 비교한다. 같은 시각의 DB 정렬은 유지한다.
  const time = (value: string) => value.slice(0, 19) + (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0");
  const rows = [...soft.rows, ...logs.rows].sort((a, b) => {
    const x = time(a.deleted_at), y = time(b.deleted_at);
    return x === y ? 0 : x < y ? 1 : -1;
  });
  return { total: soft.total + logs.total, rows: rows.slice(offset, offset + limit) };
}

export function adminArchiveDates(url: URL) {
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  if (!from && !to) return {};
  const range = adminDateRange(from || to, to || from);
  return range && { startIso: from ? range.startIso : undefined, untilIso: to ? range.untilIso : undefined };
}

/** 복구 등으로 마지막 페이지가 사라지면 PostgREST가 416을 준다. 같은 조건으로 건수를 다시 읽는다. */
export async function adminExactPage<T>(
  read: (start: number, end: number) => PromiseLike<{
    status: number; count: number | null; data: T[] | null; error: { message: string } | null;
  }>,
  offset: number, limit: number
) {
  const result = await read(offset, offset + limit - 1);
  if (result.status !== 416 || !offset) return result;
  const first = await read(0, 0);
  if (first.error || first.count == null || offset < first.count) return result;
  // 원래 요청한 페이지는 비어 있다. useAdminReport가 마지막 유효 페이지를 선택한다.
  return { ...first, data: [] };
}

/** 팀 탭과 요약은 같은 멤버 집계와 필터를 쓴다. 요약은 limit 0으로 행을 반환하지 않는다. */
export function adminTeamPage(
  admin: ReturnType<typeof createAdminClient>, range: { limit: number; offset: number },
  q = "", memberText: ReadonlyMap<string, string> = new Map()
) {
  async function* candidates() {
    const groups = adminBatches((start, end, first) => admin
      .from("workspaces")
      .select("id, name, created_at, members:workspace_members(count)", first ? { count: "exact" } : {})
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(start, end));
    for await (const w of groups) {
      yield {
        id: w.id, name: w.name ?? "팀 공간", createdAt: w.created_at,
        memberCount: Number(w.members[0]?.count ?? 0),
      };
    }
  }

  return adminFilteredPage(candidates(), range, team => isListedTeam(team, q, memberText));
}
