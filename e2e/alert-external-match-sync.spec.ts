import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { isAlertD1BuildEnabled, isLoopbackHostname } from "../src/lib/alertAcknowledgements";
import {
  futureYmd, getAppAuth, hasE2eBackendEnv, loginViaUi, purgeE2eUser,
  serviceSupabase, signupViaUi, uniqueUser,
} from "./helpers";

// D2 전용 격리 DB(050) + 로컬 앱. 협업 후보·공개 ID·확인 응답을 모의하지 않는다.
test.beforeEach(({ baseURL }) => {
  test.skip(!baseURL || !isLoopbackHostname(new URL(baseURL).hostname) || !hasE2eBackendEnv() ||
    !isAlertD1BuildEnabled({
      NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    }), "로컬 D1 게이트와 격리 DB 필요");
});

async function seed(viewer: string, partner: string, dong: string) {
  const db = serviceSupabase();
  const base = "cus_" + randomUUID();
  const at = new Date().toISOString();
  const date = futureYmd(30);
  const row = (id: string, user: string, payload: object) => ({
    id, user_id: user, created_by: user, created_by_name: "e2e", workspace_shared: false,
    network_shared: user === partner, created_at: at, updated_at: at,
    payload: {
      id, dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50,
      moveInFrom: date, moveInTo: date, moveInSingle: true, parkingType: "무", petAllowed: "무",
      createdAt: at, updatedAt: at, createdBy: user, workspaceShared: false, ...payload,
    },
  });
  const c = await db.from("customers").insert(row(base, viewer, {
    name: "협업확인", depositTo: 1000, depositSingle: true, monthlyRentTo: 50, monthlyRentSingle: true,
    preferredGus: ["강동구"], preferredDongs: [`강동구|${dong}`],
    loanNeeded: "무", insuranceNeeded: "무", elevatorNeeded: "무",
  }));
  if (c.error) throw c.error;
  const ids = [randomUUID(), randomUUID()];
  const p = await db.from("listed_properties").insert(ids.map((id, i) => row(id, partner, {
    address: `서울 강동구 ${dong} 423`, roomNo: String(101 + i), networkShared: true,
    loanAvailable: "무", insuranceType: "무", maintenanceFee: 0, elevator: false,
  })));
  if (p.error) throw p.error;
  return { base, ids };
}

async function displays(page: Page, base: string): Promise<string[]> {
  return page.evaluate((id) => (JSON.parse(sessionStorage.getItem("d2-dom") ?? "[]") as string[])
    .filter((k) => k.startsWith("ext:customer:" + id + ":")), base);
}

async function ackKeys(user: string) {
  const { data, error } = await serviceSupabase().from("alert_acknowledgements")
    .select("event_key").eq("user_id", user).eq("kind", "external");
  if (error) throw error;
  return data.map((r) => r.event_key);
}

for (const action of ["close", "tap", "swipe"] as const) {
  test(`D2 협업 ${action} • A 두 탭과 B 각각 한 번, 다른 공개 ID는 자동 종료 후에도 미읽음`, async ({ browser }) => {
    test.setTimeout(240_000);
    const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
    const [a, b, partnerPage] = await Promise.all(contexts.map((ctx) => ctx.newPage()));
    const user = uniqueUser("d2v"), partner = uniqueUser("d2p");
    let uid: string | undefined, other: string | undefined;
    try {
      await signupViaUi(a, user);
      await loginViaUi(a, user);
      uid = (await getAppAuth(a))?.user.id;
      await loginViaUi(b, user);
      await signupViaUi(partnerPage, partner);
      await loginViaUi(partnerPage, partner);
      other = (await getAppAuth(partnerPage))?.user.id;
      if (!uid || !other) throw new Error("로그인 실패");
      const a2 = await contexts[0].newPage();
      const pages = [a, a2, b];
      const store = "realty_ext_match_alerts_v1:" + uid;
      await Promise.all(pages.map(async (page) => {
        await page.addInitScript(() => {
          const mounted = new WeakSet<Element>();
          const ids = JSON.parse(sessionStorage.getItem("d2-dom") ?? "[]") as string[];
          new MutationObserver(() => {
            for (const el of document.querySelectorAll<HTMLElement>('[data-alert-kind="external"]')) {
              if (mounted.has(el)) continue;
              mounted.add(el);
              ids.push(el.dataset.alertId!);
              sessionStorage.setItem("d2-dom", JSON.stringify(ids));
            }
          }).observe(document, { subtree: true, childList: true });
        });
        const baseline = page.waitForResponse((r) => r.url().endsWith("/api/network-match-alerts") && r.ok());
        await page.goto("/customers");
        await baseline;
        await page.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) ?? "{}").deviceBaseline, store);
      }));
      // 병렬 실행 시 다른 시나리오의 공개 매물이 매칭되지 않도록 희망 동을 분리한다.
      const dong = { close: "천호동", tap: "암사동", swipe: "성내동" }[action];
      const { base, ids } = await seed(uid, other, dong);
      const seenA = async () => [...await displays(a, base), ...await displays(a2, base)].sort();
      await Promise.all(pages.map((p) => p.evaluate(() => window.dispatchEvent(new Event("focus")))));
      await expect.poll(seenA, { timeout: 30_000 }).toHaveLength(2);
      const keys = await seenA();
      expect(new Set(keys).size).toBe(2);
      await expect.poll(async () => (await displays(b, base)).sort()).toEqual(keys);
      const [chosen, untouched] = keys;
      const card = (p: Page, key: string) => p.locator(`[data-alert-id="${key}"]`);
      const target = card(b, chosen);
      if (action === "close") await target.getByRole("button", { name: "알림 닫기" }).click();
      if (action === "tap") {
        await target.locator("a").click();
        await expect(b).toHaveURL(new RegExp("/customers/" + base + "[?]extAlert=1&extTarget=" + chosen.split(":")[3]));
      }
      if (action === "swipe") {
        const box = await target.locator("a").boundingBox();
        if (!box) throw new Error("배너 없음");
        await b.mouse.move(box.x + 20, box.y + 20);
        await b.mouse.down();
        await b.mouse.move(box.x + 190, box.y + 20, { steps: 6 });
        await b.mouse.up();
      }
      await expect.poll(() => ackKeys(uid!), { timeout: 20_000 }).toEqual([chosen]);
      for (const p of pages) {
        await expect(card(p, chosen)).toHaveCount(0);
        await expect(card(p, untouched)).toHaveCount(0, { timeout: 12_000 });
        await expect.poll(() => p.evaluate(({ store, base }) => {
          const rows = JSON.parse(localStorage.getItem(store) ?? "{}").unseen ?? [];
          return rows.filter((u: { baseId: string }) => u.baseId === base).map((u: { key: string }) => "ext:" + u.key);
        }, { store, base }), { timeout: 20_000 }).toEqual([untouched]);
      }
      expect(await ackKeys(uid)).toEqual([chosen]);
      expect(await ackKeys(other)).toEqual([]);
      await Promise.all(pages.map((p) => p.reload()));
      await b.waitForTimeout(3000);
      expect(await seenA()).toEqual(keys);
      expect((await displays(b, base)).sort()).toEqual(keys);
      const revoked = await serviceSupabase().from("listed_properties").update({ network_shared: false })
        .eq("user_id", other).in("id", ids);
      if (revoked.error) throw revoked.error;
      const auth = await getAppAuth(b);
      const res = await b.request.post("/api/alerts/acknowledgements", {
        headers: { Authorization: "Bearer " + auth?.access_token },
        data: { acks: [{ kind: "external", key: untouched }] },
      });
      expect((await res.json()).results).toEqual([{ key: untouched, result: "rejected", seq: null }]);
      expect(await ackKeys(uid)).toEqual([chosen]);
    } finally {
      await Promise.all(contexts.map((ctx) => ctx.close()));
      await Promise.all([purgeE2eUser(uid), purgeE2eUser(other)]);
    }
  });
}
