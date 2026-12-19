import type { AckItemResult } from "@/lib/alertAcknowledgements";
import type { ExternalAckItem } from "@/lib/externalMatchAck";
import { loadNetworkAlertPairs } from "@/lib/publicNetworkMatch";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** 기존 협업 알림 조회와 동일한 소유·공개·매칭 조건을 요청당 한 번 확인한다. */
export async function ackExternalItems(
  admin: Admin,
  userId: string,
  items: readonly ExternalAckItem[],
  load = loadNetworkAlertPairs
): Promise<{ ok: true; results: AckItemResult[] } | { ok: false; status: 400 | 500 | 503 }> {
  try {
    const pairs = await load(admin, userId);
    const allowed = new Set(pairs.map((p) => `ext:${p.baseKind}:${p.baseId}:${p.publicId}`));
    const results: AckItemResult[] = [];
    for (const { key } of items) {
      if (!allowed.has(key)) {
        results.push({ key, result: "rejected", seq: null });
        continue;
      }
      const { data, error } = await admin.rpc("ack_alert_external", { p_user: userId, p_key: key });
      if (error) return { ok: false, status: error.code === "PA001" ? 400 : 503 };
      const row = Array.isArray(data) ? data[0] : data;
      const seq = Number(row?.seq);
      if (!Number.isSafeInteger(seq) || seq < 1 || typeof row?.created !== "boolean") return { ok: false, status: 500 };
      results.push({ key, result: row.created ? "acked" : "duplicate", seq });
    }
    return { ok: true, results };
  } catch {
    // 조회·저장 실패는 권한 소멸로 간주하지 않는다.
    return { ok: false, status: 503 };
  }
}
