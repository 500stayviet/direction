import { formatDepositRent } from "./format";

export type AdminPropertyRow = {
  id: string;
  user_id: string;
  created_at: string;
  created_by_name: string | null;
  address: string | null;
  dealType: string | null;
  roomType: string | null;
  deposit: string | null;
  monthlyRent: string | null;
};

type Profile = { username: string | null; shop_name: string | null };

export function mapPropertyRow(row: AdminPropertyRow, profile?: Profile) {
  const dealType = String(row.dealType ?? "").trim() || "-";
  const roomType = String(row.roomType ?? "").trim() || "-";
  const deposit = Number(row.deposit ?? 0);
  const monthlyRent =
    row.monthlyRent == null || row.monthlyRent === ""
      ? undefined
      : Number(row.monthlyRent);
  const money = formatDepositRent(
    dealType,
    Number.isFinite(deposit) ? deposit : 0,
    monthlyRent != null && Number.isFinite(monthlyRent) ? monthlyRent : undefined
  );
  const address = String(row.address ?? "").trim();

  return {
    id: String(row.id),
    userId: String(row.user_id),
    roomType,
    dealType,
    money,
    address,
    createdByName: String(row.created_by_name ?? "").trim(),
    username: profile?.username ?? "",
    shopName: profile?.shop_name ?? "",
    createdAt: String(row.created_at),
  };
}

export function matchesQuery(
  row: ReturnType<typeof mapPropertyRow>,
  q: string
): boolean {
  if (!q) return true;
  const hay = [
    row.roomType,
    row.dealType,
    row.money,
    row.address,
    row.createdByName,
    row.username,
    row.shopName,
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q.toLowerCase());
}

export function propertySearchParams(url: URL) {
  const q = (url.searchParams.get("q") ?? "").trim();
  const size = Number(url.searchParams.get("limit"));
  const start = Number(url.searchParams.get("offset"));
  return {
    q,
    query: q.replace(/[%_,]/g, "").trim().toLowerCase(),
    limit: Number.isSafeInteger(size) && size ? Math.min(50, Math.max(1, size)) : 20,
    offset: Number.isSafeInteger(start) && start >= 0 && start <= Number.MAX_SAFE_INTEGER - 50 ? start : 0,
  };
}

/** 정렬된 전체 후보에서 검색을 먼저 하고 같은 매물 ID는 첫 일치만 센다. */
export async function adminPropertyPage<T extends { id: string }>(
  { offset, limit }: ReturnType<typeof propertySearchParams>,
  read: (start: number, size: number, needCount: boolean) =>
    Promise<{ rows: T[]; count: number | null }>,
  matches: (row: T) => boolean
) {
  const properties: T[] = [];
  const seen = new Set<string>();
  let start = 0;
  let end: number | undefined;
  do {
    const { rows, count } = await read(start, 500, end === undefined);
    if (end === undefined) {
      if (count == null) throw new Error("전체 매물 수를 확인하지 못했습니다.");
      end = count;
    }
    if (!rows.length && start < end) throw new Error("매물 목록이 변경되었습니다. 다시 검색해 주세요.");
    for (const row of rows) {
      if (!matches(row) || seen.has(row.id)) continue;
      if (seen.size >= offset && properties.length < limit) properties.push(row);
      seen.add(row.id);
    }
    // PostgREST가 요청보다 적게 돌려준 경우에도 실제 읽은 행만큼만 전진한다.
    start += rows.length;
  } while (start < end);
  const total = seen.size;
  return { properties, total, hasMore: offset + properties.length < total };
}
