"use client";

import { useCallback, useMemo, useState } from "react";
import { withShareOverride, type ShareFlags } from "@/lib/networkShare";

type ShareItem = ShareFlags & { id: string };
type Override = { networkShared?: boolean; workspaceShared?: boolean };

export type ListShareApi<T extends ShareItem> = {
  setNetwork: (id: string, next: boolean) => Promise<T>;
  /** 모든 공유 끄기 (028 RPC) */
  clearAll: (id: string) => Promise<T>;
  /** 계약완료 (028 RPC) */
  complete: (item: T) => Promise<T>;
  /** 팀 공유만 변경 — 저장 후 반환 목록의 해당 ID 행 */
  setTeam: (item: T, next: boolean) => Promise<T | undefined>;
};

/**
 * 목록의 공유 변경·모든 공유 끄기·계약완료.
 * - 요청 중인 카드는 중복 조작을 막고, 바뀔 값만 임시 표시해 항목·건수를 즉시 갱신한다.
 * - 성공하면 DB 가 돌려준 행으로 확정하고, 실패하면 임시 값만 해제해 최신 캐시 상태로 돌아간다.
 * - 현재 선택한 탭은 건드리지 않는다.
 */
export function useListShareActions<T extends ShareItem>(
  items: T[],
  setItems: (updater: (list: T[]) => T[]) => void,
  api: ListShareApi<T>
) {
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());

  const view = useMemo(
    () => items.map((item) => withShareOverride(item, overrides[item.id])),
    [items, overrides]
  );

  const isBusy = useCallback((id: string) => busyIds.has(id), [busyIds]);

  const run = useCallback(
    async (
      id: string,
      override: Override | null,
      task: () => Promise<T | undefined>,
      fallbackMessage: string
    ): Promise<boolean> => {
      if (busyIds.has(id)) return false;
      setBusyIds((prev) => new Set(prev).add(id));
      if (override) setOverrides((prev) => ({ ...prev, [id]: override }));
      try {
        const saved = await task();
        if (saved) {
          setItems((list) =>
            list.map((item) => (item.id === id ? { ...item, ...saved } : item))
          );
        }
        return true;
      } catch (err: unknown) {
        alert(err instanceof Error ? err.message : fallbackMessage);
        return false;
      } finally {
        // 성공·실패 모두 임시 값만 해제 — 확정 값은 캐시/반환 행이 가진다
        setOverrides((prev) => {
          const { [id]: _drop, ...rest } = prev;
          return rest;
        });
        setBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [busyIds, setItems]
  );

  return {
    /** 임시 표시가 반영된 목록 — 분류·건수에 사용 */
    view,
    isBusy,
    toggleNetwork: (item: T) =>
      run(
        item.id,
        { networkShared: !(item.networkShared === true) },
        () => api.setNetwork(item.id, !(item.networkShared === true)),
        "협업 공유 변경에 실패했습니다."
      ),
    toggleTeam: (item: T) =>
      run(
        item.id,
        { workspaceShared: !(item.workspaceShared === true) },
        () => api.setTeam(item, !(item.workspaceShared === true)),
        "팀 공유 변경에 실패했습니다."
      ),
    clearAll: (item: T) =>
      run(
        item.id,
        { networkShared: false, workspaceShared: false },
        () => api.clearAll(item.id),
        "공유 해제에 실패했습니다."
      ),
    complete: (item: T) =>
      run(
        item.id,
        { networkShared: false, workspaceShared: false },
        () => api.complete(item),
        "계약완료 처리에 실패했습니다."
      ),
  };
}
