import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadPublicNetworkMatches, parseNetworkMatchFilter } from "@/lib/publicNetworkMatch";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "@/lib/scheduleNetworkGate";
import { networkScheduleKind, scheduleNetworkProperty } from "@/lib/scheduleNetworkProperties";

const headers = { "Cache-Control": "private, no-store" };
const reject = (status: number) => NextResponse.json({ ok: false }, { status, headers });

async function lookup(request: Request) {
  // Both listing and selection go through this guard, before any auth or data access.
  if (!SCHEDULE_NETWORK_PICKER_ENABLED) return reject(404);
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return reject(401);
  const params = new URL(request.url).searchParams;
  const customerId = params.get("customerId")?.trim();
  const publicId = params.get("publicId");
  const parsed = parseNetworkMatchFilter(params);
  if (!parsed.ok || !networkScheduleKind(params.get("scheduleKind")) || !customerId ||
      params.has("propertyId") || params.has("version") || (publicId !== null && !publicId.trim())) {
    return reject(400);
  }
  try {
    const result = await loadPublicNetworkMatches(auth.admin, auth.user.id,
      { kind: "customer", id: customerId, filter: parsed.filter });
    if (result?.kind !== "customer") return reject(404);
    const matches = result.matches.filter(row => publicId === null || row.publicId === publicId);
    if (publicId !== null && matches.length !== 1) return reject(404);
    return NextResponse.json({ ok: true, matches: matches.map(scheduleNetworkProperty) }, { headers });
  } catch {
    return reject(500);
  }
}

export const GET = withApiErrorLog(lookup, { expectedStatuses: [401, 404] });
