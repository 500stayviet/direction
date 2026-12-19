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

/**
 * 기존 구독 수명(계정·가시성·재연결)을 공유하는 확장 지점 — 2-D0.
 * 등록된 확장이 없으면 아무 것도 추가하지 않는다(채널·구독 수 변화 없음).
 */
export type EntityRealtimeExtension = {
  /** subscribe 전에 호출 — 같은 채널에 본인 대상 postgres_changes 를 덧붙인다 */
  attach(channel: RealtimeChannel, userId: string): void;
  /** SUBSCRIBED 시점(최초·재연결 모두) — 구독 전 구간의 누락을 조회로 메우는 데 쓴다 */
  onSubscribed?(userId: string): void;
};
const extensions = new Set<EntityRealtimeExtension>();
/** 현재 채널에 실제로 붙은 계정·확장 — 구독이 시작된 뒤 늦게 등록된 확장을 감지하는 데 쓴다(2-D1) */
let attachedUser: string | null = null;
let attachedExtensions: ReadonlySet<EntityRealtimeExtension> = new Set();

export function registerEntityRealtimeExtension(ext: EntityRealtimeExtension): () => void {
  extensions.add(ext);
  // 구독이 이미 시작된 뒤 등록되면 이 확장은 채널에 붙지 못했다 — 같은 계정의 구독을 한 번 다시 시작해 붙인다.
  // (등록이 먼저면 시작 때 함께 붙으므로 재시작은 없다. 재시작 뒤에는 attachedExtensions 에 포함돼 반복되지 않는다.)
  if (attachedUser && !attachedExtensions.has(ext)) void startEntityRealtime(attachedUser);
  return () => { extensions.delete(ext); };
}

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
  attachedUser = null;
  const channel = active;
  active = null;
  await dropChannel(channel);
}

/** 화면이 앞에 있을 때만 구독. 숨기면 끊고, 다시 보이면 ui_prefs 맞춘 뒤 재구독 */
export async function startEntityRealtime(userId: string): Promise<void> {
  const mine = ++generation;
  const prev = active;
  active = null;
  attachedUser = null;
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

  attachedExtensions = new Set(extensions);
  attachedUser = userId;
  for (const ext of attachedExtensions) {
    try { ext.attach(channel, userId); } catch { /* 확장 오류가 기존 구독을 막지 않는다 */ }
  }

  await channel.subscribe((status) => {
    if (status !== "SUBSCRIBED" || mine !== generation) return;
    for (const ext of extensions) {
      try { ext.onSubscribed?.(userId); } catch { /* ignore */ }
    }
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
