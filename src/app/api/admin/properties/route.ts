import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/adminAuth";
import { withApiErrorLog } from "@/lib/appErrorLog";
import {
  adminPropertyPage, mapPropertyRow, matchesQuery, propertySearchParams, type AdminPropertyRow,
} from "@/lib/adminPropertySearch";

const fields = "id,user_id,created_at,created_by_name,address:payload->>address,roomType:payload->>roomType,dealType:payload->>dealType,deposit:payload->>deposit,monthlyRent:payload->>monthlyRent";

async function __GET_handler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { admin } = auth;
  const params = propertySearchParams(new URL(request.url));
  const { q, limit, offset, query } = params;
  const profiles = new Map<string, { username: string | null; shop_name: string | null } | null>();

  async function enrich(rows: AdminPropertyRow[]) {
    // 한 요청 안에서만 등록자 정보를 재사용한다. 프로필이 없는 매물도 남긴다.
    const ids = [...new Set(rows.map(row => row.user_id))].filter(id => !profiles.has(id));
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      const res = await admin.from("profiles").select("id,username,shop_name").in("id", batch);
      if (res.error) throw res.error;
      for (const id of batch) profiles.set(id, null);
      for (const profile of res.data) profiles.set(profile.id, profile);
    }
    return rows.map(row => mapPropertyRow(row, profiles.get(row.user_id) ?? undefined));
  }

  function batch(start: number, size: number, needCount: boolean) {
    return admin.from("listed_properties")
      .select(query ? fields : "id,user_id", needCount ? { count: "exact" } : {})
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .order("user_id", { ascending: false })
      .range(start, start + size - 1);
  }

  try {
    if (query) {
      const result = await adminPropertyPage(params, async (start, size, needCount) => {
        const { data, error, count } = await batch(start, size, needCount).returns<AdminPropertyRow[]>();
        if (error) throw error;
        return { rows: await enrich(data), count };
      }, row => matchesQuery(row, query));
      return NextResponse.json({ ok: true, q, limit, offset, ...result });
    }

    // DB 기본키는 (user_id, id)다. 빈 검색도 같은 id를 한 번만 세고 해당 페이지의 상세만 읽는다.
    const { properties: keys, ...page } = await adminPropertyPage(params, async (start, size, needCount) => {
      const { data, error, count } = await batch(start, size, needCount)
        .returns<Pick<AdminPropertyRow, "id" | "user_id">[]>();
      if (error) throw error;
      return { rows: data, count };
    }, () => true);
    const selected: AdminPropertyRow[] = [];
    if (keys.length) {
      const { data, error } = await admin.from("listed_properties").select(fields)
        .is("deleted_at", null).in("id", keys.map(key => key.id)).returns<AdminPropertyRow[]>();
      if (error) throw error;
      for (const key of keys) {
        const match = data.find(row => row.id === key.id && row.user_id === key.user_id);
        if (!match) throw new Error("목록 변경");
        selected.push(match);
      }
    }
    return NextResponse.json({ ok: true, q, limit, offset, ...page, properties: await enrich(selected) });
  } catch {
    return NextResponse.json(
      { ok: false, message: "매물 조회에 실패했습니다. 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
