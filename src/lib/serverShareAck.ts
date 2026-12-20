import type { AckItemResult } from "@/lib/alertAcknowledgements";
import { parseShareEventKey, type ShareAckItem } from "@/lib/shareAck";
import type { createAdminClient } from "@/lib/supabase/admin";

export async function ackShareItems(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  items: readonly ShareAckItem[]
): Promise<{ ok: true; results: AckItemResult[] } | { ok: false; status: 400 | 500 | 503 }> {
  const results: AckItemResult[] = [];
  try {
    for (const { key } of items) {
      const c = parseShareEventKey(key);
      if (!c) return { ok: false, status: 400 };
      const { data, error } = await admin.rpc("ack_alert_share", {
        p_user: userId, p_tab: c.kind, p_owner: c.ownerId, p_item: c.itemId, p_generation: c.generation,
      });
      if (error?.code === "PA002") {
        results.push({ key, result: "rejected", seq: null });
        continue;
      }
      if (error) return { ok: false, status: error.code === "PA001" ? 400 : 503 };
      const row = Array.isArray(data) ? data[0] : data;
      const seq = Number(row?.seq);
      if (!Number.isSafeInteger(seq) || seq < 1 || typeof row?.created !== "boolean") return { ok: false, status: 500 };
      results.push({ key, result: row.created ? "acked" : "duplicate", seq });
    }
    return { ok: true, results };
  } catch {
    return { ok: false, status: 503 };
  }
}
