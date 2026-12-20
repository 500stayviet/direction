import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/adminAuth";
import { adminBatches, adminRange, adminTeamPage } from "@/lib/adminPagination";
import { withApiErrorLog } from "@/lib/appErrorLog";

async function __GET_handler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.message },
      { status: auth.status }
    );
  }

  const url = new URL(request.url);
  const rawQ = (url.searchParams.get("q") ?? "").trim();
  const q = rawQ.toLowerCase();
  const { limit, offset } = adminRange(url);
  const { admin } = auth;

  // 기존 상세와 같은 이름 우선순위. 검색에만 필요한 값은 서버에서 처리한다.
  async function memberSearchText() {
    const text = new Map<string, string>();
    if (!q) return text;
    const profiles = new Map<string, {
      username: string; shop: string; name: string; phone: string;
    }>();
    const people = adminBatches((start, end, first) => admin
      .from("profiles")
      .select("id, username, shop_name, display_name, phone", first ? { count: "exact" } : {})
      .order("id").range(start, end));
    for await (const p of people) {
      profiles.set(p.id, {
        username: p.username ?? "", shop: p.shop_name?.trim() || "-",
        name: p.display_name ?? "", phone: p.phone?.trim() ?? "",
      });
    }
    const members = adminBatches((start, end, first) => admin
      .from("workspace_members")
      .select("workspace_id, user_id, display_name", first ? { count: "exact" } : {})
      .order("joined_at").order("user_id").range(start, end));
    for await (const m of members) {
      const p = profiles.get(m.user_id);
      const name = (p?.name || m.display_name || p?.username || "회원").trim() || "-";
      const fields = [p?.shop ?? "-", name, p?.username || "-", p?.phone ?? ""];
      const previous = text.get(m.workspace_id) ?? "";
      text.set(m.workspace_id, previous + " " + fields.join(" "));
    }
    return text;
  }

  try {
    const memberText = await memberSearchText();
    const { rows, total, hasMore } = await adminTeamPage(admin, { limit, offset }, q, memberText);
    return NextResponse.json({ ok: true, q: rawQ, limit, offset, total, hasMore, teams: rows });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "팀 조회 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
