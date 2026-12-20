"use client";

/**
 * 내부 매칭(match/newMatch) 기기 간 확인 연결 — 2-D1.
 * - 확인 동기화(AckSync)의 결과를 teamAlerts·상세 신규 표시에 반영하고, 이 기기의 직접 확인을 서버 확인 요청으로 보낸다.
 * - 배너 입장 판정에 쓰는 기기 이력(IndexedDB 예약·확정)과 준비 상태를 한곳에서 노출한다.
 * - D1 이 꺼져 있으면(기본·운영) attach 되지 않으므로 어떤 상태도 바뀌지 않는다.
 */
import type { AckSync } from "@/lib/alertAcknowledgements";
import { isAlertD1ActiveInBrowser, pairEventKey } from "@/lib/alertAcknowledgements";
import { parseMatchPairKey } from "@/lib/alertMessaging";
import { createDeviceBannerHistory, type DeviceBannerHistory, type DeviceHistoryEvent } from "@/lib/deviceBannerHistory";
import {
  addedPairs,
  internalAckItemOf,
  isInternalAckKind,
  pairsFromEventKeys,
  type InternalAckKind,
} from "@/lib/internalMatchAck";
import { internalDeviceEventKey, pairKeyOfBannerKey } from "@/lib/matchBannerHistory";
import {
  clearInternalAckedPairs,
  confirmInternalMatchPair,
  setInternalAckedPairs,
  setInternalSeenHandler,
} from "@/lib/teamAlerts";
import { markPairNewSeen } from "@/lib/userUiPrefs";

let current: { uid: string; sync: AckSync } | null = null;
let version = 0;
const listeners = new Set<() => void>();

function bump() {
  version += 1;
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      /* ignore */
    }
  }
}

/** 확인 동기화 상태(준비·확인 집합)가 바뀔 때마다 증가하는 버전 — useSyncExternalStore 용 */
export function subscribeInternalAck(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function getInternalAckVersion(): number {
  return version;
}

/** 이 계정의 활성 확인 동기화 — D1 이 아니거나 아직 attach 전이면 null */
export function getInternalAckSync(uid: string | null | undefined): AckSync | null {
  return uid && current && current.uid === uid ? current.sync : null;
}

/**
 * 브라우저에서 D1 이 켜졌는가(빌드 게이트 + 로컬 호스트). 동기화가 아직 붙기 전에도 참이다 — 그 구간에 내부 매칭 카드가
 * 기존 선점 경로로 새어 나가지 않게 하고, 준비(ready)가 될 때까지 입장만 보류한다.
 */
export function isInternalD1Active(uid: string | null | undefined): boolean {
  return !!uid && isAlertD1ActiveInBrowser();
}

/** 입장 판정에 쓰는 준비 상태 — 서버와 맞춘 뒤(시작 직후·복귀 중에는 false) */
export function isInternalAckReady(uid: string | null | undefined): boolean {
  const sync = getInternalAckSync(uid);
  return !!sync && sync.isReady();
}

/** 이 사건(종류+쌍)이 확인됐는가 — 서버 확정 또는 이 기기 전송 대기 */
export function isInternalPairAcknowledged(uid: string | null | undefined, kind: InternalAckKind, bannerKey: string): boolean {
  const sync = getInternalAckSync(uid);
  const pair = pairKeyOfBannerKey(bannerKey);
  if (!sync || !pair) return false;
  const parsed = parseMatchPairKey(pair);
  if (!parsed) return false;
  return sync.isAcknowledged(kind, pairEventKey(parsed.customerId, parsed.propertyId));
}

/**
 * 확인 동기화를 앱 상태에 연결한다.
 * - 서버 확정·전송 대기 확인 → teamAlerts 미읽음과 상세 신규 표시에서 해당 쌍만 정리(원격 적용은 재전송·표시 이력을 만들지 않는다)
 * - 이 기기의 직접 확인(teamAlerts 핸들러) → 확인 요청(대기열 → 서버)
 */
export function attachInternalAckSync(uid: string, sync: AckSync, opts: { isCurrent?: () => boolean } = {}): () => void {
  current = { uid, sync };
  let applied: { match: Set<string>; newMatch: Set<string> } = { match: new Set(), newMatch: new Set() };
  const isCurrent = () => current?.sync === sync && (opts.isCurrent ? opts.isCurrent() : true);
  const apply = () => {
    if (!isCurrent()) return;
    const match = pairsFromEventKeys(sync.ackedKeys("match"));
    const newMatch = pairsFromEventKeys(sync.ackedKeys("newMatch"));
    const fresh = [...addedPairs(applied.match, match), ...addedPairs(applied.newMatch, newMatch)];
    applied = { match, newMatch };
    setInternalAckedPairs(uid, match, newMatch);
    for (const pair of fresh) {
      const parsed = parseMatchPairKey(pair);
      if (parsed) markPairNewSeen(parsed.customerId, parsed.propertyId);
    }
    bump();
  };
  setInternalSeenHandler((kind, pairKey) => {
    if (!isCurrent()) return;
    const item = internalAckItemOf(kind, pairKey);
    if (item) sync.acknowledge(item);
  });
  const off = sync.onChange(apply);
  apply();
  return () => {
    off();
    if (current?.sync === sync) {
      current = null;
      setInternalSeenHandler(null);
      clearInternalAckedPairs();
    }
    bump();
  };
}

/** 배너 카드 하나의 직접 확인(X·완료 스와이프·탭) — 이 쌍만 로컬 정리하고 서버 확인을 요청한다 */
export function confirmInternalMatchCard(card: { kind: string; bannerKey?: string | null }): boolean {
  const pair = pairKeyOfBannerKey(card.bannerKey ?? null);
  if (!pair || !isInternalAckKind(card.kind)) return false;
  confirmInternalMatchPair(card.kind, pair);
  const parsed = parseMatchPairKey(pair);
  if (parsed) markPairNewSeen(parsed.customerId, parsed.propertyId);
  return true;
}

/* ───────── 기기 이력(같은 프로필의 탭은 한 기기) ───────── */

let history: DeviceBannerHistory | null = null;

/** 탭마다 하나 — 소유자 ID 가 안정적이어야 화면 전환·재마운트에서도 자기 예약을 이어 쓴다 */
export function getDeviceHistory(): DeviceBannerHistory {
  history ??= createDeviceBannerHistory();
  return history;
}

/** 기기 이력 키 — 종류와 무관하게 쌍 하나가 한 건(`pair:고객::매물`). 쌍이 아니면 null */
export function deviceEventKeyOf(bannerKey: string | null | undefined): string | null {
  return internalDeviceEventKey(bannerKey);
}

export function subscribeDeviceHistory(listener: (e: DeviceHistoryEvent) => void): () => void {
  return getDeviceHistory().subscribe(listener);
}
