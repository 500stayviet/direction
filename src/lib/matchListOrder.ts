/** 미확인 순위 — 숫자: 가장 최근 발생 시각, null: 미확인이지만 시각 없음, undefined: 미확인 없음 */
export type UnseenRank = number | null | undefined;

const tier = (r: UnseenRank) => (typeof r === "number" ? 0 : r === null ? 1 : 2);

/** 묶음 등 여러 구성원의 순위 중 가장 앞서는 값 */
export function bestUnseenRank(ranks: readonly UnseenRank[]): UnseenRank {
  let best: UnseenRank;
  for (const r of ranks) {
    if (tier(r) < tier(best) || (typeof r === "number" && typeof best === "number" && r > best)) best = r;
  }
  return best;
}

/** 시각 있는 미확인(최근순) → 시각 없는 미확인 → 나머지. 동률은 입력(등록 최신순) 순서를 유지한다. */
export function sortByUnseenRank<T>(items: readonly T[], rankOf: (item: T) => UnseenRank): T[] {
  const ranked = items.map((item, i) => ({ item, i, r: rankOf(item) }));
  ranked.sort((a, b) => {
    const d = tier(a.r) - tier(b.r);
    if (d) return d;
    if (typeof a.r === "number" && typeof b.r === "number" && a.r !== b.r) return b.r - a.r;
    return a.i - b.i;
  });
  return ranked.map((x) => x.item);
}
