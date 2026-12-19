import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  getAppAuth,
  hasE2eBackendEnv,
  insertSharedProperty,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

const BULK = 201;
const ROUNDS = 3;
const CACHE_KEY = "realty_entity_cache_v1";

type PropertyRow = Record<string, unknown> & { id: string; payload: Record<string, unknown> };

// 합성 사용자만 대량 삽입·삭제하므로 격리된 로컬 DB에서만 실행한다(운영·원격 DB 금지)
test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
  if (hasE2eBackendEnv()) {
    const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
    testInfo.skip(
      !["localhost", "127.0.0.1"].includes(host),
      "로컬 격리 DB에서만 실행"
    );
  }
});

/** 앱의 매물 메모리 캐시가 sessionStorage에 반영한 매물 ID */
async function cachedPropertyIds(page: Page, userId: string): Promise<string[]> {
  return page.evaluate(
    ([key, uid]) => {
      try {
        const raw = sessionStorage.getItem(`${key}:${uid}`);
        const list = raw ? (JSON.parse(raw).properties as Array<{ id: string }> | null) : null;
        return (list ?? []).map((p) => p.id);
      } catch {
        return [];
      }
    },
    [CACHE_KEY, userId]
  );
}

/** 기준 행의 payload를 복제해 무작위 id로 count건을 한 요청으로 삽입 */
async function insertBulkFromBase(base: PropertyRow, count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, () => randomUUID());
  const rows = ids.map((id) => ({ ...base, id, payload: { ...base.payload, id } }));
  const { error } = await serviceSupabase().from("listed_properties").insert(rows);
  if (error) throw new Error(`bulk insert: ${error.message}`);
  return ids;
}

/** 한 요청 DELETE — 합성 uid와 이번 ids만 지정 */
async function deleteBulk(uid: string, ids: string[]) {
  const { error } = await serviceSupabase()
    .from("listed_properties")
    .delete()
    .eq("user_id", uid)
    .in("id", ids);
  if (error) throw new Error(`bulk delete: ${error.message}`);
}

async function countRows(uid: string, ids: string[]): Promise<number> {
  const { count, error } = await serviceSupabase()
    .from("listed_properties")
    .select("id", { count: "exact", head: true })
    .eq("user_id", uid)
    .in("id", ids);
  if (error) throw new Error(`count: ${error.message}`);
  return count ?? 0;
}

/** 캐시에 ids 중 없는 개수가 0이 될 때까지(실제 수신이 없으면 시간 초과로 실패) */
async function expectAllCached(page: Page, uid: string, ids: string[], message: string) {
  await expect
    .poll(
      async () => {
        const cached = new Set(await cachedPropertyIds(page, uid));
        return ids.filter((id) => !cached.has(id)).length;
      },
      { message, timeout: 60_000 }
    )
    .toBe(0);
}

/** 캐시에 ids 중 남은 개수가 0이 될 때까지 */
async function expectNoneCached(page: Page, uid: string, ids: string[], message: string) {
  await expect
    .poll(
      async () => {
        const cached = new Set(await cachedPropertyIds(page, uid));
        return ids.filter((id) => cached.has(id)).length;
      },
      { message, timeout: 60_000 }
    )
    .toBe(0);
}

test("일반 계정으로 /admin 로그인 폼을 연 채 매물 201건 일괄 추가·삭제를 반복해도 pageerror가 없다", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const user = uniqueUser("e2e");
  let userId: string | undefined;
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;
    const uid = userId;

    // 첫 화면(로그인 직후)에서 별도 기준 매물 1건을 남겨 둔다 — 이후 모든 회차에서 유지돼야 한다
    const baseRef = await insertSharedProperty({
      ownerUserId: uid,
      workspaceId: null,
      marker: "e2e-bulk-base",
      shared: false,
    });
    const { data: baseRow, error: baseError } = await serviceSupabase()
      .from("listed_properties")
      .select("*")
      .eq("id", baseRef.id)
      .single();
    if (baseError || !baseRow) throw new Error(`base select: ${baseError?.message ?? "no row"}`);
    const base = baseRow as PropertyRow;
    const baseId = base.id;

    // 일반 세션 그대로 관리자 로그인 폼을 연다(전역 Realtime 동기화는 /admin에도 마운트된다)
    await prepareAppPage(page);
    await page.goto("/admin");
    await expect(page.getByRole("button", { name: "로그인", exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });

    // 기존 캐시 준비 확인: 기준 매물이 이 화면의 캐시에 들어와 있어야 한다
    await expectAllCached(page, uid, [baseId], "기준 매물 캐시 준비");

    // 실시간 구독 준비 확인: 탐침 행 하나가 삽입·삭제 통지로 캐시에 들어왔다 나가야 한다(유실 시 실패)
    const [probeId] = await insertBulkFromBase(base, 1);
    await expectAllCached(page, uid, [probeId], "Realtime 구독 준비(삽입 수신)");
    await deleteBulk(uid, [probeId]);
    await expectNoneCached(page, uid, [probeId], "Realtime 구독 준비(삭제 수신)");
    expect(await countRows(uid, [baseId]), "탐침 후 기준 매물 DB").toBe(1);
    pageErrors.length = 0;

    for (let round = 1; round <= ROUNDS; round += 1) {
      // 기준 행 payload를 복제한 무작위 id 201건을 한 요청으로 삽입
      const ids = await insertBulkFromBase(base, BULK);
      expect(await countRows(uid, ids), `${round}회차 삽입 DB`).toBe(BULK);

      // 실제 Realtime 수신 확인: 삽입한 ID와 기준 매물이 모두 캐시에 있어야 한다
      await expectAllCached(page, uid, [baseId, ...ids], `${round}회차 삽입 수신`);

      // 물리 삭제 — 한 요청으로 201건
      await deleteBulk(uid, ids);

      // 실제 삭제 통지 수신 확인: 삭제한 ID가 캐시에 하나도 남지 않을 때까지
      await expectNoneCached(page, uid, ids, `${round}회차 삭제 ID 캐시 잔류`);

      // 삭제 후에도 기준 매물은 캐시와 DB에 그대로 남아 있어야 한다
      await expectAllCached(page, uid, [baseId], `${round}회차 기준 매물 캐시 유지`);
      expect(await countRows(uid, ids), `${round}회차 DB 잔여`).toBe(0);
      expect(await countRows(uid, [baseId]), `${round}회차 기준 매물 DB`).toBe(1);

      expect(pageErrors, `${round}회차 pageerror`).toEqual([]);
    }
  } finally {
    await purgeE2eUser(userId);
  }
});
