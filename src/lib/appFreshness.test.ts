import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REFRESH_COOLDOWN_MS,
  canCheckNow,
  compareVersions,
  fetchServerBuildId,
  getDeferReason,
  hasNotificationQuery,
  isProtectedPath,
  parseBuildIdResponse,
  readRefreshRecord,
  shouldOfferRefresh,
  writeRefreshRecord,
  type DeferContext,
} from "./appFreshness";

const safeCtx: DeferContext = {
  pathname: "/properties",
  search: "",
  editingMarker: false,
  inputFocused: false,
  dirtyForm: false,
  regStepper: false,
  modalBack: false,
  regLeaving: false,
  modalOpen: false,
  pendingNotification: false,
};

function memStore(initial?: string) {
  let v: string | null = initial ?? null;
  return {
    getItem: () => v,
    setItem: (_k: string, val: string) => {
      v = val;
    },
  };
}

test("compareVersions: 빈 값은 unknown, 다르면 different", () => {
  assert.equal(compareVersions("a", "a"), "same");
  assert.equal(compareVersions("a", "b"), "different");
  assert.equal(compareVersions("a", null), "unknown");
  assert.equal(compareVersions("", "b"), "unknown");
});

test("canCheckNow: 30초 간격으로 묶고 시계 역행은 허용", () => {
  assert.equal(canCheckNow(null, 1000), true);
  assert.equal(canCheckNow(1000, 20_000), false);
  assert.equal(canCheckNow(1000, 31_000), true);
  assert.equal(canCheckNow(5000, 1000), true);
});

test("parseBuildIdResponse: buildId 문자열만 인정", () => {
  assert.equal(parseBuildIdResponse({ buildId: "x1" }), "x1");
  assert.equal(parseBuildIdResponse({ buildId: "" }), null);
  assert.equal(parseBuildIdResponse({ buildId: 3 }), null);
  assert.equal(parseBuildIdResponse(null), null);
});

test("fetchServerBuildId: no-store·credentials omit, 실패는 null", async () => {
  let seen: RequestInit | undefined;
  let seenUrl = "";
  const ok = await fetchServerBuildId(async (url, init) => {
    seenUrl = url;
    seen = init;
    return new Response(JSON.stringify({ buildId: "b2" }), { status: 200 });
  });
  assert.equal(ok, "b2");
  assert.equal(seenUrl, "/api/app-version");
  assert.equal(seen?.cache, "no-store");
  assert.equal(seen?.credentials, "omit");

  assert.equal(await fetchServerBuildId(async () => new Response("{}", { status: 503 })), null);
  assert.equal(
    await fetchServerBuildId(async () => {
      throw new Error("offline");
    }),
    null
  );
});

test("fetchServerBuildId: 타임아웃이면 null", async () => {
  const r = await fetchServerBuildId(
    (_url, init) =>
      new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener("abort", () => rej(new Error("aborted")));
      }),
    20
  );
  assert.equal(r, null);
});

test("보호 경로와 알림 쿼리", () => {
  for (const p of ["/customers/new", "/properties/new", "/schedules/new", "/account/edit", "/chat/new", "/chat/abc", "/signup/input"]) {
    assert.equal(isProtectedPath(p), true, p);
  }
  for (const p of ["/", "/properties", "/customers/12", "/schedules/3", "/account"]) {
    assert.equal(isProtectedPath(p), false, p);
  }
  for (const k of ["scrollMatch", "match", "scrollShare", "extAlert", "extTarget"]) {
    assert.equal(hasNotificationQuery(`?${k}=1`), true, k);
  }
  assert.equal(hasNotificationQuery("?tab=a"), false);
});

test("getDeferReason: 안전하면 null, 각 조건은 보류", () => {
  assert.equal(getDeferReason(safeCtx), null);
  const cases: Partial<DeferContext>[] = [
    { editingMarker: true },
    { pathname: "/customers/new" },
    { search: "?scrollMatch=1" },
    { pendingNotification: true },
    { regStepper: true },
    { modalBack: true },
    { regLeaving: true },
    { modalOpen: true },
    { inputFocused: true },
    { dirtyForm: true },
  ];
  for (const c of cases) {
    assert.notEqual(getDeferReason({ ...safeCtx, ...c }), null, JSON.stringify(c));
  }
});

test("shouldOfferRefresh: 같은 대상은 유예 동안 반복하지 않는다", () => {
  const now = 1_000_000;
  assert.equal(shouldOfferRefresh("a", "a", null, now), false);
  assert.equal(shouldOfferRefresh("a", "b", null, now), true);
  const rec = { from: "a", to: "b", at: now - 1000 };
  assert.equal(shouldOfferRefresh("a", "b", rec, now), false);
  assert.equal(shouldOfferRefresh("a", "c", rec, now), true);
  assert.equal(shouldOfferRefresh("a", "b", rec, now + REFRESH_COOLDOWN_MS), true);
});

test("refresh 기록: 저장·복원, 손상·차단 저장소는 안전", () => {
  const store = memStore();
  assert.equal(writeRefreshRecord(store, { from: "a", to: "b", at: 5 }), true);
  assert.deepEqual(readRefreshRecord(store), { from: "a", to: "b", at: 5 });
  assert.equal(readRefreshRecord(memStore("not json")), null);
  assert.equal(readRefreshRecord(memStore('{"from":1}')), null);
  assert.equal(readRefreshRecord(null), null);
  assert.equal(writeRefreshRecord(null, { from: "a", to: "b", at: 1 }), false);
  const throwing = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(readRefreshRecord(throwing), null);
  assert.equal(writeRefreshRecord(throwing, { from: "a", to: "b", at: 1 }), false);
});
