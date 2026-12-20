import type { createAdminClient } from "@/lib/supabase/admin";
import type { AlertState } from "@/lib/teamAlerts";
import { shareWatermarks } from "./resharePush";
import { sanitizeGens, type HideState } from "@/lib/teamShareHideGens";

type Admin = ReturnType<typeof createAdminClient>;

export type RemoteUiPrefs = {
  alerts: AlertState | null;
  hides: HideState | null;
  /** 읽기 오류 — 정상적으로 설정이 비어 있는 것과 구별한다(숨김을 확인할 수 없으면 매칭 발송을 보류) */
  failed?: boolean;
};

function emptyHides(): HideState {
  return { customers: [], properties: [], schedules: [] };
}

function parseAlerts(raw: unknown): AlertState | null {
  if (!raw || typeof raw !== "object") return null;
  const a = (raw as { alerts?: Partial<AlertState> }).alerts;
  if (!a || typeof a !== "object") return null;
  return {
    ...shareWatermarks(a.shareReadThrough),
    shareSeeded: {
      customers: Boolean(a.shareSeeded?.customers),
      properties: Boolean(a.shareSeeded?.properties),
      navi: Boolean(a.shareSeeded?.navi),
    },
    matchSeeded: Boolean(a.matchSeeded),
    newMatchSeeded: Boolean(a.newMatchSeeded),
    knownShare: {
      customers: a.knownShare?.customers ?? [],
      properties: a.knownShare?.properties ?? [],
      navi: a.knownShare?.navi ?? [],
    },
    unseenShare: {
      customers: a.unseenShare?.customers ?? [],
      properties: a.unseenShare?.properties ?? [],
      navi: a.unseenShare?.navi ?? [],
    },
    knownMatch: a.knownMatch ?? [],
    knownNewMatch: a.knownNewMatch ?? [],
    unseenMatchCustomer: a.unseenMatchCustomer ?? [],
    unseenMatchProperty: a.unseenMatchProperty ?? [],
    unseenNewMatchCustomer: a.unseenNewMatchCustomer ?? [],
    unseenNewMatchProperty: a.unseenNewMatchProperty ?? [],
    alertSince:
      a.alertSince && typeof a.alertSince === "object"
        ? (a.alertSince as Record<string, number>)
        : {},
  };
}

function parseHides(raw: unknown): HideState {
  if (!raw || typeof raw !== "object") return emptyHides();
  const h = (raw as { hides?: Partial<HideState> }).hides;
  if (!h || typeof h !== "object") return emptyHides();
  return {
    customers: Array.isArray(h.customers) ? h.customers : [],
    properties: Array.isArray(h.properties) ? h.properties : [],
    schedules: Array.isArray(h.schedules) ? h.schedules : [],
    customerGens: sanitizeGens(h.customerGens),
    propertyGens: sanitizeGens(h.propertyGens),
  };
}

export async function loadRemoteUiPrefsForUser(
  admin: Admin,
  userId: string
): Promise<RemoteUiPrefs> {
  const { data, error } = await admin
    .from("profiles")
    .select("ui_prefs")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { alerts: null, hides: emptyHides(), failed: true };
  }
  if (!data?.ui_prefs) {
    return { alerts: null, hides: emptyHides() };
  }

  const raw = data.ui_prefs;
  return {
    alerts: parseAlerts(raw),
    hides: parseHides(raw),
  };
}
