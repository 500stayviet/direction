"use client";

import type { RealtimeChannel, RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { bumpEntityGen, invalidateEntityFresh } from "@/lib/entityCache";
import { loadAppAuth } from "@/lib/supabase/appAuth";
import { createClient } from "@/lib/supabase/client";
import {
  applyRealtimeEntityChange,
  getMyWorkspaceId,
  refreshEntityListsOnResume,
} from "@/lib/storage";
import {
  applyRemoteUiPrefs,
  pullAndMergeUiPrefs,
} from "@/lib/userUiPrefs";

const TABLES = ["customers", "listed_properties", "schedules"] as const;

let generation = 0;
/** 같은 계정에서 이미 한 번 SUBSCRIBED 했는지 — 재연결 완료 때만 갱신 */
let subscribedUser: string | null = null;
let active: RealtimeChannel | null = null;

async function ensureRealtimeAuth(): Promise<boolean> {
  const app = loadAppAuth();
  if (!app?.access_token?.trim() || !app.refresh_token?.trim()) return false;
  const supabase = createClient();
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token === app.access_token) return true;
    const { error } = await supabase.auth.setSession({
      access_token: app.access_token,
      refresh_token: app.refresh_token,
    });
    return !error;
  } catch {
    return false;
  }
}

async function dropChannel(channel: RealtimeChannel | null) {
  if (!channel) return;
  try {
    await createClient().removeChannel(channel);
  } catch {
    /* ignore */
  }
}

function onEntityChange(
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>
) {
  void applyRealtimeEntityChange({
    table: payload.table,
    eventType: payload.eventType,
    newRecord: payload.new as Record<string, unknown>,
    oldRecord: payload.old as Record<string, unknown>,
  });
}

function onProfileUiPrefsChange(
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>
) {
  if (payload.eventType !== "UPDATE") return;
  const uiPrefs = (payload.new as Record<string, unknown> | undefined)?.ui_prefs;
  if (uiPrefs === undefined) return;
  applyRemoteUiPrefs(uiPrefs);
}

export async function stopEntityRealtime(opts?: { resetUser?: boolean }): Promise<void> {
  generation += 1;
  if (opts?.resetUser) subscribedUser = null;
  const channel = active;
  active = null;
  await dropChannel(channel);
}

/** 화면이 앞에 있을 때만 구독. 숨기면 끊고, 다시 보이면 ui_prefs 맞춘 뒤 재구독 */
export async function startEntityRealtime(userId: string): Promise<void> {
  const mine = ++generation;
  const prev = active;
  active = null;
  await dropChannel(prev);

  if (!(await ensureRealtimeAuth())) return;
  if (mine !== generation) return;

  // 끊겼던 동안 놓친 변경이 있을 수 있어 다음 진입 조회는 TTL을 무시한다
  invalidateEntityFresh();
  await pullAndMergeUiPrefs();
  if (mine !== generation) return;
  if (typeof document !== "undefined" && document.visibilityState !== "visible") {
    return;
  }

  const workspaceId = await getMyWorkspaceId();
  if (mine !== generation) return;

  const supabase = createClient();
  const channel = supabase.channel(`entity-live:${userId}`);

  channel.on(
    "postgres_changes",
    {
      event: "UPDATE",
      schema: "public",
      table: "profiles",
      filter: `id=eq.${userId}`,
    },
    onProfileUiPrefsChange
  );

  channel.on("system", {}, (payload) => {
    const status = (payload as { status?: string }).status;
    if (
      status === "CHANNEL_ERROR" &&
      mine === generation &&
      typeof document !== "undefined" &&
      document.visibilityState === "visible"
    ) {
      invalidateEntityFresh();
      bumpEntityGen();
      void refreshEntityListsOnResume();
      void pullAndMergeUiPrefs();
    }
  });

  for (const table of TABLES) {
    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table,
        filter: `user_id=eq.${userId}`,
      },
      onEntityChange
    );
    if (workspaceId) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `workspace_id=eq.${workspaceId}`,
        },
        onEntityChange
      );
    }
  }

  await channel.subscribe((status) => {
    if (status !== "SUBSCRIBED" || mine !== generation) return;
    // 실제 구독 완료 시점에만: 같은 계정의 재연결이면 놓친 변경을 목록에 반영(복귀 이벤트와 통합됨)
    const reconnect = subscribedUser === userId;
    subscribedUser = userId;
    if (reconnect) {
      invalidateEntityFresh();
      void refreshEntityListsOnResume();
    }
  });
  if (mine !== generation) {
    await dropChannel(channel);
    return;
  }
  active = channel;
}
