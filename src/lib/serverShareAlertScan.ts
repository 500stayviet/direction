import { sharePairKey } from "@/lib/alertMessaging";
import type { AlertTab } from "@/lib/teamAlerts";
import type { AlertState } from "@/lib/teamAlerts";
import { isHiddenByState, type HideState } from "@/lib/teamShareHideGens";

export type ForeignSharedEntity = {
  id: string;
  tab: AlertTab;
  label: string;
  ownerId?: string;
  expiresAt?: number;
  /** 고객 공유 세대(workspace_share_generation) — 없으면 0 */
  generation?: number;
};

export type SharePushCandidate = {
  pairKey: string;
  generation?: number;
  tab: AlertTab;
  entityId: string;
  label: string;
  ownerId?: string;
  expiresAt?: number;
};

function isHidden(
  hides: HideState | null,
  entity: ForeignSharedEntity
): boolean {
  const bucket = entity.tab === "navi" ? "schedules" : entity.tab;
  return isHiddenByState(hides, bucket, entity.id, entity.generation ?? 0);
}

/** 클라이언트 syncShareIds 와 동일 — shareSeeded 탭에서 known에 없는 foreign id */
export function computeSharePushCandidates(input: {
  foreign: ForeignSharedEntity[];
  alerts: AlertState | null;
  hides: HideState | null;
}): SharePushCandidate[] {
  const out: SharePushCandidate[] = [];
  const alerts = input.alerts;
  if (!alerts) return out;

  for (const entity of input.foreign) {
    if (!alerts.shareSeeded[entity.tab]) continue;
    if (isHidden(input.hides, entity)) continue;
    if (alerts.knownShare[entity.tab].includes(entity.id)) continue;

    out.push({
      pairKey: sharePairKey(entity.tab, entity.id),
      tab: entity.tab,
      entityId: entity.id,
      label: entity.label,
      ownerId: entity.ownerId,
      expiresAt: entity.expiresAt,
      generation: entity.generation,
    });
  }

  return out;
}
