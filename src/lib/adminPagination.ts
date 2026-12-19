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
