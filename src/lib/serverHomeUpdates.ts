/** 서버 전용 — home_update_feed 읽기·쓰기. 클라이언트에서 import 하지 않는다. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  HOME_UPDATES,
  mergeHomeUpdates,
  updatesFromRows,
  type HomeUpdate,
  type NewsUpdate,
} from "@/lib/homeUpdates";
import type { FeedStore } from "@/lib/homeUpdatesIngest";

const TABLE = "home_update_feed";
const READ_LIMIT = 100;
const READ_TIMEOUT_MS = 3_000;

/** 승인된 저장분을 초기 자료와 병합한다. 설정·테이블이 없거나 실패하면 초기 자료만 */
export async function getPublicHomeUpdates(): Promise<HomeUpdate[]> {
  try {
    const admin = createAdminClient();
    const results = await Promise.all(
      (["news", "legal"] as const).map((category) =>
        admin
          .from(TABLE)
          .select("slug, category, payload, approved, added_on")
          .eq("category", category)
          .eq("approved", true)
          .order("published_on", { ascending: false })
          .order("collected_at", { ascending: false })
          .limit(READ_LIMIT)
          .abortSignal(AbortSignal.timeout(READ_TIMEOUT_MS))
      )
    );
    const rows = results.flatMap((result) => result.data ?? []);
    return mergeHomeUpdates(HOME_UPDATES, updatesFromRows(rows));
  } catch {
    return [...HOME_UPDATES];
  }
}

export function createFeedStore(admin: SupabaseClient): FeedStore {
  return {
    async listNews(since) {
      const { data, error } = await admin
        .from(TABLE)
        .select("payload")
        .eq("category", "news")
        .gte("published_on", since)
        .limit(500);
      if (error) throw new Error("feed-read");
      return (data ?? []).map((row) => row.payload as NewsUpdate);
    },
    async insertNew(rows) {
      // 기존 행의 승인 상태·정정 내용·첫 등록일은 덮어쓰지 않는다
      const { data, error } = await admin
        .from(TABLE)
        .upsert(rows, { onConflict: "slug", ignoreDuplicates: true })
        .select("slug");
      if (error) throw new Error("feed-write");
      return data?.length ?? 0;
    },
  };
}
