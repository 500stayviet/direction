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
