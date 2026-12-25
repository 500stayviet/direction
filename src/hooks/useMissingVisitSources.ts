"use client";

import { useEffect, useState } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { checkPropertySource } from "@/lib/storage";
import type { Property } from "@/lib/types";

const NONE: ReadonlySet<string> = new Set();

/** 일정 매물 칸 중 원본의 공유 종료·삭제가 확인된 칸 id. 확인에 실패한 칸은 넣지 않는다. */
export function useMissingVisitSources(slots: readonly Property[], enabled: boolean): ReadonlySet<string> {
  const viewer = useAuthUserId();
  const key = enabled ? JSON.stringify(slots.flatMap(p => (p.listedFromId ? [[p.id, p.listedFromId]] : []))) : "[]";
  const [found, setFound] = useState<{ key: string; ids: ReadonlySet<string> }>();
  useEffect(() => {
    if (!viewer || key === "[]") return;
    let active = true;
    void Promise.all((JSON.parse(key) as [string, string][]).map(async ([slotId, listedId]) => {
      try {
        return (await checkPropertySource(listedId, viewer)) === "missing" ? slotId : null;
      } catch {
        return null;
      }
    })).then(ids => {
      if (active) setFound({ key, ids: new Set(ids.filter((id): id is string => id !== null)) });
    });
    return () => { active = false; };
  }, [viewer, key]);
  return found?.key === key ? found.ids : NONE;
}
