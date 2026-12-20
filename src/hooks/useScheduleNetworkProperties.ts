"use client";

import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { getAuthEpoch, peekCurrentUser, subscribeAuthChange } from "@/lib/auth";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { fetchScheduleNetworkProperties, networkPairKey, verifyNetworkCard } from "@/lib/networkMatchClient";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "@/lib/scheduleNetworkGate";
import { isScheduleNetworkCustomer, networkScheduleKind, type ScheduleNetworkProperty } from "@/lib/scheduleNetworkProperties";
import { useNetworkMatches } from "@/hooks/useNetworkMatches";
import type { PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import type { Customer, ScheduleKind } from "@/lib/types";

type State = { key: string; rows: ScheduleNetworkProperty[]; status: "ready" | "error" | "gone" };
type Pending = { controller: AbortController };

function useScheduleNetworkScope(customer: Customer | undefined, userId: string | null, excluded: ReadonlySet<string>) {
  const id = customer?.id ?? "";
  const hidden = useCallback((publicId: string) =>
    excluded.has(networkPairKey("customer", id, publicId)), [excluded, id]);
  return { id, hidden, eligible: isScheduleNetworkCustomer(customer, userId) };
}

// Visits retain their original API, polling and multi-select verification.
export function useVisitNetworkProperties(
  enabled: boolean, customer: Customer | undefined, userId: string | null,
  filter: MatchAmountFilter | null, excluded: ReadonlySet<string>
) {
  const { id, hidden, eligible } = useScheduleNetworkScope(customer, userId, excluded);
  const externalAllowed = enabled && eligible;
  const external = useNetworkMatches<PublicNetworkProperty>("customer", id, filter, externalAllowed, userId);
  const networkRows = (external.matches ?? []).filter(p => !hidden(p.publicId));
  return { externalAllowed, external, networkRows };
}

export function useScheduleNetworkProperties(
  kind: ScheduleKind | undefined, customer: Customer | undefined, userId: string | null,
  filter: MatchAmountFilter | null, excluded: ReadonlySet<string>
) {
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const { id, hidden, eligible } = useScheduleNetworkScope(customer, userId, excluded);
  const allowed = SCHEDULE_NETWORK_PICKER_ENABLED && networkScheduleKind(kind) &&
    eligible && peekCurrentUser()?.id === userId;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>();
  const pending = useRef<Pending | null>(null);
  const [checking, setChecking] = useState<string>();
  const key = JSON.stringify([kind, allowed, userId, epoch, id, filter, [...excluded].sort(), attempt]);
  const cancel = useCallback(() => {
    pending.current?.controller.abort();
    pending.current = null;
    setChecking(undefined);
  }, []);

  useLayoutEffect(() => {
    if (!allowed || !networkScheduleKind(kind)) return;
    const controller = new AbortController();
    void fetchScheduleNetworkProperties(kind, id, filter, controller.signal).then(result => {
      if (controller.signal.aborted || epoch !== getAuthEpoch()) return;
      if (result.ok) setState({ key, status: "ready", rows: result.matches });
      else setState({ key, status: result.reason === "gone" ? "gone" : "error", rows: [] });
    });
    return () => {
      controller.abort();
      pending.current?.controller.abort();
      pending.current = null;
    };
  }, [allowed, kind, id, filter, key, epoch]);

  const current = state?.key === key ? state : undefined;
  const rows = current?.rows.filter(p => !hidden(p.publicId)) ?? [];
  const verify = async (publicId: string, accept: (row: ScheduleNetworkProperty) => void) => {
    if (!allowed || !networkScheduleKind(kind) || pending.current ||
        !rows.some(p => p.publicId === publicId)) return;
    const request = { controller: new AbortController() };
    pending.current = request;
    setChecking(key);
    const closed = () => request.controller.signal.aborted || pending.current !== request ||
      getAuthEpoch() !== epoch || peekCurrentUser()?.id !== userId;
    let latest: ScheduleNetworkProperty[] = [];
    try {
      const check = await verifyNetworkCard<ScheduleNetworkProperty>({ refresh: async () => {
        const result = await fetchScheduleNetworkProperties(kind, id, filter, request.controller.signal, publicId);
        if (!result.ok) return { status: "error", reason: result.reason };
        latest = result.matches;
        return { status: "applied", data: latest };
      } }, publicId, 1, closed);
      if (closed()) return;
      const fresh = latest.find(item => item.publicId === publicId);
      if (check === "ok" && fresh && !hidden(publicId)) accept(fresh);
      else setState({ key, status: check === "gone" ? "gone" : "error", rows: [] });
    } finally {
      if (pending.current === request) cancel();
    }
  };

  return { allowed, hidden, rows, key, checking: checking === key, verify, cancel,
    retry: () => { cancel(); setAttempt(n => n + 1); },
    status: current?.status ?? "loading" };
}
