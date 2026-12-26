import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ListPageHeader } from "@/components/ListPageHeader";
import { ListShareFilter } from "@/components/ListShareFilter";
import { CustomerShareFilter } from "@/app/customers/CustomerShareFilter";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canChangeShare,
  completeShareWarning,
  deleteBlockReason,
  hasAnyShare,
  listShareRights,
  revokeActionLabel,
  classifyShareTab,
  compareCompletedDesc,
  countByShareTab,
  parseShareTab,
  planEntityWrite,
  splitPrivateTab,
  withShareOverride,
  countByShareView,
  homeShareView,
  matchesShareView,
  parseShareView,
  shareViewHref,
  shareViewParams,
  shareViewTab,
  splitByShareView,
  viewForItem,
  planScrollReveal,
  countByCustomerShareView,
  customerShareViewHref,
  customerShareViewParams,
  customerViewForItem,
  parseCustomerShareView,
  splitByCustomerShareView,
  countByListShareView,
  parseListShareView,
  listShareViewHref,
  splitByListShareView,
  SHARE_DETAIL_ORDER,
  SHARE_DETAIL_LABEL,
} from "@/lib/networkShare";

describe("classifyShareTab", () => {
  it("네 가지 조합을 한 탭에만 배정한다", () => {
    assert.equal(classifyShareTab({ networkShared: true, workspaceShared: true }), "shared");
    assert.equal(classifyShareTab({ networkShared: true, workspaceShared: false }), "shared");
    assert.equal(classifyShareTab({ networkShared: false, workspaceShared: true }), "team");
    assert.equal(classifyShareTab({ networkShared: false, workspaceShared: false }), "private");
  });

  it("값 누락은 OFF 로 처리한다", () => {
    assert.equal(classifyShareTab({}), "private");
    assert.equal(classifyShareTab({ workspaceShared: true }), "team");
    assert.equal(classifyShareTab({ networkShared: true }), "shared");
    assert.equal(classifyShareTab({ networkShared: null, workspaceShared: null }), "private");
  });

  it("협업 공유만 해제하면 팀만 공유중으로, 두 공유를 해제하면 비공유로 이동한다", () => {
    const both = { networkShared: true, workspaceShared: true };
    assert.equal(classifyShareTab(both), "shared");
    assert.equal(classifyShareTab({ ...both, networkShared: false }), "team");
    assert.equal(
      classifyShareTab({ ...both, networkShared: false, workspaceShared: false }),
      "private"
    );
  });

  it("계약완료 건은 공유 값과 무관하게 비공유다", () => {
    assert.equal(
      classifyShareTab({ networkShared: true, workspaceShared: true, contractCompleted: true }),
      "private"
    );
  });
});

describe("parseShareTab / countByShareTab", () => {
  it("알 수 없는 값은 private", () => {
    assert.equal(parseShareTab(undefined), "private");
    assert.equal(parseShareTab(null), "private");
    assert.equal(parseShareTab("x"), "private");
    assert.equal(parseShareTab("team"), "team");
    assert.equal(parseShareTab("shared"), "shared");
  });

  it("항목당 한 탭만 세고 비공유에 완료 건을 포함한다", () => {
    const counts = countByShareTab([
      { networkShared: true, workspaceShared: true },
      { networkShared: true },
      { workspaceShared: true },
      {},
      { contractCompleted: true, networkShared: true },
    ]);
    assert.deepEqual(counts, { shared: 2, team: 1, private: 2 });
  });
});

describe("splitPrivateTab", () => {
  const item = (
    id: string,
    createdAt: string,
    extra: Record<string, unknown> = {}
  ) => ({ id, createdAt, ...extra });

  it("완료 건은 완료일 최신순, 동률이면 등록일·ID 로 고정한다", () => {
    const { active, completed } = splitPrivateTab([
      item("a", "2026-01-01", { contractCompleted: true, contractCompletedAt: "2026-03-01T00:00:00.000Z" }),
      item("b", "2026-01-02", { contractCompleted: true, contractCompletedAt: "2026-04-01T00:00:00.000Z" }),
      item("c", "2026-01-05", { contractCompleted: true, contractCompletedAt: "2026-03-01T00:00:00.000Z" }),
      item("d", "2026-01-05", { contractCompleted: true, contractCompletedAt: "2026-03-01T00:00:00.000Z" }),
      item("e", "2026-02-01"),
      item("f", "2026-02-09"),
      item("g", "2026-02-09", { networkShared: true }),
    ]);
    assert.deepEqual(completed.map((x) => x.id), ["b", "d", "c", "a"]);
    assert.deepEqual(active.map((x) => x.id), ["f", "e"]);
  });

  it("완료일이 없는 완료 건은 맨 뒤로 간다", () => {
    const sorted = [
      { id: "x", createdAt: "2026-05-01" },
      { id: "y", createdAt: "2026-01-01", contractCompletedAt: "2026-02-01T00:00:00.000Z" },
    ].sort(compareCompletedDesc);
    assert.deepEqual(sorted.map((x) => x.id), ["y", "x"]);
  });
});

describe("withShareOverride / canChangeShare", () => {
  it("낙관적 값만 덮어쓰고 원본은 유지한다", () => {
    const base = { networkShared: true, workspaceShared: true };
    const next = withShareOverride(base, { networkShared: false });
    assert.equal(next.networkShared, false);
    assert.equal(next.workspaceShared, true);
    assert.equal(base.networkShared, true);
    assert.equal(withShareOverride(base, undefined), base);
  });

  it("본인 소유·미완료만 공유를 바꿀 수 있다", () => {
    assert.equal(canChangeShare({ ownerId: "u1", myUserId: "u1" }), true);
    assert.equal(canChangeShare({ ownerId: "u2", myUserId: "u1" }), false);
    assert.equal(canChangeShare({ ownerId: "u1", myUserId: "u1", contractCompleted: true }), false);
    assert.equal(canChangeShare({ ownerId: undefined, myUserId: undefined }), false);
  });
});

describe("planEntityWrite", () => {
  const owner = "u1";
  const open = { ownerId: owner, contractCompleted: false };
  const done = {
    ownerId: owner,
    contractCompleted: true,
    contractCompletedAt: "2026-03-01T00:00:00.000Z",
  };

  it("신규 등록은 모달의 두 공유 값을 그대로 쓴다", () => {
    const plan = planEntityWrite({
      incoming: { workspaceShared: true, networkShared: true },
      existing: null,
      actorId: owner,
    });
    assert.equal(plan.workspaceShared, true);
    assert.equal(plan.insertNetworkShared, true);
    assert.equal(plan.useRestoreRpc, false);
    assert.equal(plan.skipWrite, false);
  });

  it("기존 행 일반 저장은 협업 공유 값을 보내지 않는다", () => {
    const plan = planEntityWrite({
      incoming: { workspaceShared: true, networkShared: true },
      existing: open,
      actorId: owner,
    });
    assert.equal(plan.insertNetworkShared, false);
    assert.equal(plan.workspaceShared, true);
  });

  it("오래된 화면의 저장은 DB 의 완료 상태·완료일을 유지하고 공유를 켜지 않는다", () => {
    const plan = planEntityWrite({
      incoming: { contractCompleted: false, workspaceShared: true, networkShared: true },
      existing: done,
      actorId: owner,
    });
    assert.deepEqual(plan.completion, {
      contractCompleted: true,
      contractCompletedAt: "2026-03-01T00:00:00.000Z",
    });
    assert.equal(plan.workspaceShared, false);
    assert.equal(plan.useRestoreRpc, false);
  });

  it("복구는 명시 옵션일 때만 RPC 로 하고 완료를 해제하며 공유는 OFF 다", () => {
    const plan = planEntityWrite({
      incoming: { contractCompleted: false, workspaceShared: true },
      existing: done,
      actorId: owner,
      opts: { restoreContract: true },
    });
    assert.equal(plan.useRestoreRpc, true);
    assert.equal(plan.completion.contractCompleted, false);
    assert.equal(plan.completion.contractCompletedAt, undefined);
    assert.equal(plan.workspaceShared, false);
  });

  it("복구 공유 범위: 선택한 조합을 그대로 보내고 선택이 없으면 모두 OFF", () => {
    const base = { incoming: { contractCompleted: false, workspaceShared: true }, existing: done, actorId: owner };
    for (const [n, w] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      const plan = planEntityWrite({ ...base, opts: { restoreContract: true, restoreShare: { networkShared: n, workspaceShared: w } } });
      assert.equal(plan.useRestoreRpc, true);
      assert.equal(plan.restoreNetworkShared, n);
      assert.equal(plan.workspaceShared, w);
    }
    const none = planEntityWrite({ ...base, opts: { restoreContract: true } });
    assert.equal(none.restoreNetworkShared, false);
    assert.equal(none.workspaceShared, false);
  });

  it("복구 공유 범위: 일반 수정·완료 유지 저장에는 적용되지 않는다", () => {
    const share = { networkShared: true, workspaceShared: true };
    // 일반 수정(복구 아님)은 restoreShare 를 무시
    const edit = planEntityWrite({ incoming: { workspaceShared: false }, existing: open, actorId: owner, opts: { restoreShare: share } });
    assert.equal(edit.useRestoreRpc, false);
    assert.equal(edit.restoreNetworkShared, false);
    assert.equal(edit.workspaceShared, false);
    // 완료 상태의 일반 저장은 계속 OFF
    const kept = planEntityWrite({ incoming: { workspaceShared: true }, existing: done, actorId: owner, opts: { restoreShare: share } });
    assert.equal(kept.workspaceShared, false);
    assert.equal(kept.restoreNetworkShared, false);
  });

  it("복구 거부(팀원·진행 건)는 공유 선택이 있어도 저장하지 않는다", () => {
    const share = { networkShared: true, workspaceShared: true };
    const mate = planEntityWrite({ incoming: {}, existing: done, actorId: "other", opts: { restoreContract: true, restoreShare: share } });
    assert.equal(mate.rejectReason, "restore_not_owner");
    assert.equal(mate.skipWrite, true);
    assert.equal(mate.restoreNetworkShared, false);
    const live = planEntityWrite({ incoming: {}, existing: open, actorId: owner, opts: { restoreContract: true, restoreShare: share } });
    assert.equal(live.rejectReason, "restore_not_completed");
    assert.equal(live.workspaceShared, false);
  });

  it("소유자의 미완료→완료는 완료일을 보내지 않고(서버 기록) 공유를 끈다", () => {
    const plan = planEntityWrite({
      incoming: { contractCompleted: true, workspaceShared: true },
      existing: open,
      actorId: owner,
    });
    assert.equal(plan.completion.contractCompleted, true);
    assert.equal(plan.completion.contractCompletedAt, undefined);
    assert.equal(plan.workspaceShared, false);
    assert.equal(plan.useRestoreRpc, false);
  });

  it("이미 완료된 건의 완료 재요청은 최초 완료일을 유지한다", () => {
    const plan = planEntityWrite({
      incoming: { contractCompleted: true },
      existing: done,
      actorId: owner,
    });
    assert.equal(plan.completion.contractCompletedAt, done.contractCompletedAt);
  });

  it("팀원의 자동 완료 판정은 쓰지 않고, 직접 편집 저장은 완료 없이 저장한다", () => {
    const foreign = { ownerId: "u2", contractCompleted: false };
    const auto = planEntityWrite({
      incoming: { contractCompleted: true, workspaceShared: true },
      existing: foreign,
      actorId: owner,
      opts: { autoComplete: true },
    });
    assert.equal(auto.skipWrite, true);

    const edit = planEntityWrite({
      incoming: { contractCompleted: true, workspaceShared: true },
      existing: foreign,
      actorId: owner,
    });
    assert.equal(edit.skipWrite, false);
    assert.equal(edit.completion.contractCompleted, false);
    assert.equal(edit.workspaceShared, true);
  });

  it("이미 복구된 진행 건이나 없는 행의 복구 요청은 쓰지 않고 실패 사유를 낸다", () => {
    const open2 = planEntityWrite({
      incoming: { contractCompleted: false, workspaceShared: true, name: "편집" } as never,
      existing: open,
      actorId: owner,
      opts: { restoreContract: true },
    });
    assert.equal(open2.rejectReason, "restore_not_completed");
    assert.equal(open2.skipWrite, true);
    assert.equal(open2.useRestoreRpc, false);
    assert.deepEqual(open2.completion, {});

    const none = planEntityWrite({
      incoming: {},
      existing: null,
      actorId: owner,
      opts: { restoreContract: true },
    });
    assert.equal(none.rejectReason, "restore_not_completed");
  });

  it("소유자가 아니면 완료 건이어도 복구를 거부한다", () => {
    const plan = planEntityWrite({
      incoming: { contractCompleted: false },
      existing: { ...done, ownerId: "u2" },
      actorId: owner,
      opts: { restoreContract: true },
    });
    assert.equal(plan.rejectReason, "restore_not_owner");
    assert.equal(plan.skipWrite, true);
    assert.equal(plan.useRestoreRpc, false);
  });

  it("완료 상태로 새로 등록해도 완료일은 서버가 기록하고 공유는 OFF 다", () => {
    const plan = planEntityWrite({
      incoming: { contractCompleted: true, workspaceShared: true, networkShared: true },
      existing: null,
      actorId: owner,
    });
    assert.equal(plan.skipWrite, false);
    assert.equal(plan.completion.contractCompleted, true);
    assert.equal(plan.completion.contractCompletedAt, undefined);
    assert.equal(plan.workspaceShared, false);
    assert.equal(plan.insertNetworkShared, false);
    assert.equal(plan.rejectReason, undefined);
  });
});

describe("리스트 카드 조작 권한", () => {
  const rights = (
    item: Record<string, boolean>,
    over: Partial<Parameters<typeof listShareRights>[0]> = {}
  ) =>
    listShareRights({ ownerId: "u1", myUserId: "u1", item, ...over });

  it("본인의 공유 중인 일반 카드만 좌→우 공유 해제를 쓴다", () => {
    assert.equal(rights({ workspaceShared: true }).canRevokeAll, true);
    assert.equal(rights({ networkShared: true }).canRevokeAll, true);
    assert.equal(rights({}).canRevokeAll, false); // 비공유
    assert.equal(
      rights({ workspaceShared: true }, { ownerId: "u2" }).canRevokeAll,
      false
    ); // 팀원 소유
    assert.equal(
      rights({ workspaceShared: true, contractCompleted: true }).canRevokeAll,
      false
    ); // 완료 건
  });

  it("우→좌는 본인 진행 건은 계약완료, 본인 완료 건은 복구/수정이며 팀원 건에는 없다", () => {
    assert.equal(rights({}).canComplete, true);
    assert.equal(rights({}).canRestore, false);
    const done = rights({ contractCompleted: true });
    assert.equal(done.canComplete, false);
    assert.equal(done.canRestore, true);
    const foreign = rights({ workspaceShared: true }, { ownerId: "u2" });
    assert.equal(foreign.canComplete, false);
    assert.equal(foreign.canRestore, false);
    assert.equal(foreign.canToggleShare, false);
  });

  it("해제 라벨과 계약완료 안내", () => {
    assert.equal(revokeActionLabel({ networkShared: true, workspaceShared: true }), "모든 공유 끄기");
    assert.equal(revokeActionLabel({ networkShared: true }), "비공유로 전환");
    assert.equal(revokeActionLabel({ workspaceShared: true }), "비공유로 전환");
    assert.equal(
      completeShareWarning({ workspaceShared: true }),
      "계약완료하면 팀과 협업업체 공유가 해제됩니다"
    );
    assert.equal(completeShareWarning({}), null);
    assert.equal(hasAnyShare({ networkShared: false, workspaceShared: false }), false);
  });

  it("공유 중인 본인 항목은 삭제할 수 없고, 비공유·팀원 항목은 이 제한을 받지 않는다", () => {
    assert.equal(
      deleteBlockReason({ ownerId: "u1", myUserId: "u1", item: { networkShared: true } }),
      "공유를 모두 끈 후 삭제할 수 있습니다"
    );
    assert.equal(
      deleteBlockReason({ ownerId: "u1", myUserId: "u1", item: {} }),
      null
    );
    assert.equal(
      deleteBlockReason({ ownerId: "u2", myUserId: "u1", item: { workspaceShared: true } }),
      null
    );
  });
});

describe("공유중·비공유 두 목록(8-17 재구성)", () => {
  const item = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    createdAt: "2026-01-01T00:00:00.000Z",
    networkShared: false,
    workspaceShared: false,
    contractCompleted: false,
    ...over,
  });
  const both = item("both", { networkShared: true, workspaceShared: true });
  const net = item("net", { networkShared: true });
  const team = item("team", { workspaceShared: true });
  const none = item("none");
  const all4 = [both, net, team, none];
  const hit = (v: Parameters<typeof matchesShareView>[1]) => all4.map((i) => matchesShareView(i, v));

  it("공유 필터 메뉴는 모두·협업공유·팀공유만 표시한다", () => {
    assert.deepEqual(SHARE_DETAIL_ORDER.map((v) => SHARE_DETAIL_LABEL[v]), ["모두", "협업공유", "팀공유"]);
  });

  it("공유 4조합: 두 공유 ON이면 협업공유와 팀공유 모두에 포함", () => {
    assert.deepEqual(hit("shared"), [true, true, true, false]);
    assert.deepEqual(hit("network"), [true, true, false, false]);
    assert.deepEqual(hit("team"), [true, false, true, false]);
    assert.deepEqual(hit("private"), [false, false, false, true]);
  });

  it("값 누락은 OFF — 비공유, 계약완료는 공유 ON 이어도 비공유 탭(하단 구역)", () => {
    assert.equal(matchesShareView({}, "private"), true);
    assert.equal(matchesShareView({ networkShared: null, workspaceShared: null }, "shared"), false);
    const done = item("d", { contractCompleted: true, networkShared: true, workspaceShared: true });
    for (const v of ["shared", "network", "team"] as const) assert.equal(matchesShareView(done, v), false);
    assert.equal(matchesShareView(done, "private"), true);
  });

  it("공유중 탭은 진행만(완료 구역 없음), 비공유 탭은 진행 최신순 + 하단 완료(완료일 최신순), 한 원본은 한 번", () => {
    const list = [
      item("a", { createdAt: "2026-01-01T00:00:00.000Z" }),
      item("b", { createdAt: "2026-03-01T00:00:00.000Z", networkShared: true, workspaceShared: true }),
      item("c", { createdAt: "2026-02-01T00:00:00.000Z", workspaceShared: true }),
      item("d1", { contractCompleted: true, contractCompletedAt: "2026-04-01T00:00:00.000Z" }),
      item("d2", { contractCompleted: true, contractCompletedAt: "2026-05-01T00:00:00.000Z", networkShared: true }),
      item("b", { createdAt: "2026-03-01T00:00:00.000Z", networkShared: true, workspaceShared: true }), // 중복 원본
    ];
    const shared = splitByShareView(list, "shared");
    assert.deepEqual(shared.active.map((i) => i.id), ["b", "c"]);
    assert.deepEqual(shared.completed, []);
    const priv = splitByShareView(list, "private");
    assert.deepEqual(priv.active.map((i) => i.id), ["a"]);
    assert.deepEqual(priv.completed.map((i) => i.id), ["d2", "d1"]);
    assert.deepEqual(splitByShareView(list, "network").active.map((i) => i.id), ["b"]);
    assert.deepEqual(splitByShareView(list, "team").active.map((i) => i.id), ["b", "c"]);
  });

  it("검색 교집합: 위치 결과에 검색을 적용해도 위치 밖 항목은 나오지 않는다", () => {
    const list = [item("net", { networkShared: true, name: "홍길동" }), item("none", { name: "홍길순" })];
    const q = (i: object) => String((i as { name?: unknown }).name).includes("홍");
    assert.deepEqual(splitByShareView(list, "network").active.filter(q).map((i) => i.id), ["net"]);
    assert.deepEqual(splitByShareView(list, "private").active.filter(q).map((i) => i.id), ["none"]);
  });

  it("건수는 원본 단위 — 모두는 중복 없이, 두 세부 필터에 동시 포함 가능", () => {
    const c = countByShareView([both, net, team, none, item("done", { contractCompleted: true }), item("net", { networkShared: true })]);
    assert.deepEqual(c, { shared: 3, network: 2, team: 2, private: 2 });
  });

  it("URL: 새 shareTab/shareDetail, 구 shareTab·shareFilter 호환, 완료 링크는 비공유, 새 진입은 공유중·모두", () => {
    assert.equal(parseShareView(null), "shared");
    assert.equal(parseShareView("shared", "both"), "shared");
    assert.equal(parseShareView("shared", "network"), "network");
    assert.equal(parseShareView("shared", "team"), "team");
    assert.equal(parseShareView("shared", "bogus"), "shared");
    assert.equal(parseShareView("private", "both"), "private");
    assert.equal(parseShareView("team"), "team"); // 구 shareTab=team
    assert.equal(parseShareView("bogus", "bogus", "bogus"), "shared");
    assert.equal(parseShareView(null, null, "completed"), "private");
    assert.equal(parseShareView(null, null, "private"), "private");
    assert.equal(parseShareView(null, null, "team"), "team");
    assert.equal(parseShareView(null, null, "shared"), "shared");
    assert.equal(parseShareView(null, null, "all"), "shared");
    // 쓰기 → 읽기 왕복
    for (const v of ["shared", "network", "team", "private"] as const) {
      const q = shareViewParams(v);
      assert.equal(parseShareView(q.shareTab, q.shareDetail), v);
    }
  });

  it("등록 후 이동: 저장된 공유 상태에 맞는 탭 주소", () => {
    assert.equal(shareViewHref("/customers", homeShareView(none)), "/customers?shareTab=private");
    assert.equal(shareViewHref("/customers", homeShareView(both)), "/customers");
    assert.equal(shareViewHref("/properties", "network"), "/properties?shareTab=shared&shareDetail=network");
    assert.equal(homeShareView(item("d", { contractCompleted: true, networkShared: true })), "private");
    assert.equal(shareViewTab("team"), "shared");
    assert.equal(shareViewTab("private"), "private");
  });

  it("공유 상태 변경 후 위치 이동: 맞지 않는 위치에서는 자연스럽게 제외되고 대상 위치로 안내된다", () => {
    assert.equal(viewForItem(net, "network"), "network");
    assert.equal(viewForItem(both, "team"), "team");
    assert.equal(viewForItem(both, "network"), "network");
    assert.equal(viewForItem(net, "team"), "shared"); // 같은 탭의 다른 세부 → 모두
    assert.equal(viewForItem(net, "private"), "shared"); // 다른 탭 → 대상의 탭
    assert.equal(viewForItem(none, "shared"), "private");
  });

  it("기존 classifyShareTab 의 저장·권한 의미는 변하지 않는다", () => {
    assert.equal(classifyShareTab({ networkShared: true, workspaceShared: true }), "shared");
    assert.equal(classifyShareTab({ contractCompleted: true, networkShared: true }), "private");
  });
});

describe("알림 대상 이동 계획", () => {
  const base = { hasTarget: true, shownNow: false, viewMatches: true, shownInHomeWithQuery: true };

  it("이미 보이면 아무것도 바꾸지 않는다(일반 검색·필터 유지)", () => {
    assert.deepEqual(planScrollReveal({ ...base, shownNow: true }), { nextView: null, clearSearch: false });
  });

  it("위치만 불일치 — 대상의 탭으로 전환, 검색은 유지", () => {
    assert.deepEqual(planScrollReveal({ ...base, viewMatches: false }), { nextView: "home", clearSearch: false });
  });

  it("검색만 불일치(위치는 맞음) — 검색만 해제", () => {
    assert.deepEqual(planScrollReveal({ ...base, shownInHomeWithQuery: false }), { nextView: null, clearSearch: true });
  });

  it("둘 다 불일치 — 대상의 탭으로 전환하고 검색도 해제", () => {
    assert.deepEqual(
      planScrollReveal({ ...base, viewMatches: false, shownInHomeWithQuery: false }),
      { nextView: "home", clearSearch: true }
    );
  });

  it("미로드·대상 없음/접근 불가 — 아무 조치 없음(기존 권한 유지)", () => {
    assert.deepEqual(
      planScrollReveal({ ...base, hasTarget: false, viewMatches: false, shownInHomeWithQuery: false }),
      { nextView: null, clearSearch: false }
    );
  });
});

describe("고객 목록 단일 필터(DESIGN-1 A)", () => {
  const net = { id: "n", networkShared: true };
  const team = { id: "t", workspaceShared: true };
  const both = { id: "b", networkShared: true, workspaceShared: true };
  const priv = { id: "p" };
  const done = { id: "d", contractCompleted: true, networkShared: true };

  it("URL: 없음·알 수 없음·shareTab=all·구 공유중/모두는 전체", () => {
    assert.equal(parseCustomerShareView(null), "all");
    assert.equal(parseCustomerShareView("zzz"), "all");
    assert.equal(parseCustomerShareView("all"), "all");
    assert.equal(parseCustomerShareView("shared"), "all");
    assert.equal(parseCustomerShareView("shared", "both"), "all");
    assert.equal(parseCustomerShareView(null, null, "all"), "all");
    assert.equal(parseCustomerShareView(null, null, "shared"), "all");
  });
  it("URL: 구 network/team/private 링크와 완료 링크 유지", () => {
    assert.equal(parseCustomerShareView("shared", "network"), "network");
    assert.equal(parseCustomerShareView("shared", "team"), "team");
    assert.equal(parseCustomerShareView("team"), "team");
    assert.equal(parseCustomerShareView("private"), "private");
    assert.equal(parseCustomerShareView(null, null, "completed"), "private");
    assert.equal(parseCustomerShareView(null, null, "team"), "team");
  });
  it("쿼리 값·href 왕복", () => {
    assert.deepEqual(customerShareViewParams("all"), { shareTab: null, shareDetail: null });
    assert.deepEqual(customerShareViewParams("network"), { shareTab: "shared", shareDetail: "network" });
    assert.deepEqual(customerShareViewParams("private"), { shareTab: "private", shareDetail: null });
    assert.equal(customerShareViewHref("/customers", "all"), "/customers");
    assert.equal(customerShareViewHref("/customers", "team"), "/customers?shareTab=shared&shareDetail=team");
    for (const v of ["all", "network", "team", "private"] as const) {
      const q = customerShareViewParams(v);
      assert.equal(parseCustomerShareView(q.shareTab, q.shareDetail), v);
    }
  });
  it("건수: 양쪽 공유는 전체에 한 번, 협업·팀에 각각 포함, 중복 id 제거", () => {
    const c = countByCustomerShareView([net, team, both, priv, done, { ...net }]);
    assert.deepEqual(c, { all: 5, network: 2, team: 2, private: 2 });
  });
  it("분류: 전체·비공유에서만 완료 구역, 협업·팀은 진행 건만", () => {
    const items = [
      { ...net, createdAt: "2" },
      { ...priv, createdAt: "3" },
      { ...done, createdAt: "1", contractCompletedAt: "9" },
    ];
    assert.deepEqual(
      splitByCustomerShareView(items, "all").completed.map((x) => x.id),
      ["d"]
    );
    assert.deepEqual(
      splitByCustomerShareView(items, "all").active.map((x) => x.id),
      ["p", "n"]
    );
    assert.equal(splitByCustomerShareView(items, "network").completed.length, 0);
    assert.deepEqual(splitByCustomerShareView(items, "private").completed.map((x) => x.id), ["d"]);
  });
  it("알림 대상 이동: 현재 필터가 포함하면 유지, 아니면 전체", () => {
    assert.equal(customerViewForItem(net, "network"), "network");
    assert.equal(customerViewForItem(net, "team"), "all");
    assert.equal(customerViewForItem(priv, "all"), "all");
  });
});

describe("목록 화면 연결 계약(8-17 재구성)", () => {
  {
    const src = readFileSync("src/app/properties/page.tsx", "utf8");
    it("properties: 고객과 같은 단일 필터와 거래종류, 로드된 목록에서만 계산", () => {
      assert.match(src, /<ListShareFilter/);
      assert.match(src, /<DealTypeFilter/);
      assert.match(src, /useListShareView/);
      assert.match(src, /countByListShareView\(dealView\)/);
      assert.match(src, /selectPropertyList\(view, shareView, dealFilter, query\)/);
      assert.doesNotMatch(src, /<ShareCategoryTabs|<ShareFilterControl|<StickyActionBar/);
    });
  }
  it("customers: 고객 전용 단일 필터만 쓰고 공통 탭·드롭다운은 쓰지 않는다", () => {
    const src = readFileSync("src/app/customers/page.tsx", "utf8");
    assert.match(src, /<CustomerShareFilter/);
    assert.doesNotMatch(src, /<ShareCategoryTabs|<ShareFilterControl/);
    assert.match(src, /useCustomerShareView/);
  });
  it("신규 등록은 저장된 공유 상태에 맞는 탭으로 이동한다", () => {
    {
      const src = readFileSync("src/app/properties/new/page.tsx", "utf8");
      assert.match(src, /setSavedHref\(listShareViewHref\(/);
      assert.match(src, /leaveRegistration\(router, savedHref\)/);
    }
    {
      const src = readFileSync("src/app/customers/new/page.tsx", "utf8");
      assert.match(src, /setSavedHref\(\s*customerShareViewHref\(/);
      assert.match(src, /leaveRegistration\(router, savedHref\)/);
    }
  });
});

describe("공통 고객·매물 공유 필터 API", () => {
  it("새 매물 기본 전체 및 구 URL, 신규 저장 복귀 링크 호환", () => {
    assert.equal(parseListShareView(null), "all");
    assert.equal(parseListShareView("shared", "both"), "all");
    assert.equal(parseListShareView("shared", "network"), "network");
    assert.equal(parseListShareView("shared", "team"), "team");
    assert.equal(parseListShareView("private"), "private");
    assert.equal(parseListShareView(null, null, "completed"), "private");
    assert.equal(listShareViewHref("/properties", "all"), "/properties");
    assert.equal(listShareViewHref("/properties", "private"), "/properties?shareTab=private");
  });
  it("공통 API는 양쪽 공유·완료·원본 중복에 기존 고객과 동일한 정책", () => {
    const items = [
      { id: "both", networkShared: true, workspaceShared: true },
      { id: "private" },
      { id: "done", contractCompleted: true, networkShared: true },
      { id: "both", networkShared: true, workspaceShared: true },
    ];
    assert.deepEqual(countByListShareView(items), { all: 3, network: 1, team: 1, private: 2 });
    for (const share of ["all", "network", "team", "private"] as const) {
      assert.deepEqual(splitByListShareView(items, share), splitByCustomerShareView(items, share));
    }
  });
});

it("공통 공유 필터는 고객 기존 UI와 매물 UI에 같은 4버튼·건수·선택 상태를 렌더한다", () => {
  const props = { value: "team" as const, counts: { all: 32, network: 12, team: 8, private: 15 }, onChange: () => {} };
  const customer = renderToStaticMarkup(createElement(CustomerShareFilter, props));
  const property = renderToStaticMarkup(createElement(ListShareFilter, { ...props, label: "매물 공유 필터" }));
  assert.equal(property.replace("매물 공유 필터", "고객 공유 필터"), customer);
  assert.equal((property.match(/<button/g) ?? []).length, 4);
  assert.equal((property.match(/aria-pressed="true"/g) ?? []).length, 1);
  for (const label of ["전체", "협업공유", "팀공유", "비공유"]) assert.ok(property.includes(label));
});

it("고객·매물 공용 목록 헤더는 뒤로가기 없이 안전영역+6px, 검색과 6px 간격, 등록 44px", () => {
  for (const kind of ["customer", "property"] as const) {
    const label = kind === "customer" ? "고객" : "매물";
    const path = kind === "customer" ? "customers" : "properties";
    const markup = renderToStaticMarkup(createElement(ListPageHeader, { kind, count:32, loading:false }));
    assert.match(markup, /data-list-header="true"/);
    assert.match(markup, /sticky top-0/);
    assert.match(markup, /class="(?:[^"]*\s)?pb-\[5px\](?:\s[^"]*)?"/);
    assert.ok(markup.includes("calc(env(safe-area-inset-top, 0px) + 6px)"));
    assert.ok(markup.includes(`${label}리스트`));
    assert.ok(markup.includes(`총 32${kind === "customer" ? "명" : "건"}`));
    assert.ok(markup.includes(`href="/${path}/new"`));
    assert.match(markup, /min-h-11/);
    assert.doesNotMatch(markup, /뒤로|href="\/"/);
    const page = readFileSync(`src/app/${path}/page.tsx`, "utf8");
    assert.ok(page.includes(`<ListPageHeader kind="${kind}"`));
    assert.doesNotMatch(page, /aria-label="뒤로"/);
    assert.match(page, /<ListPageHeader[^>]*\/>\s*<PullToRefresh [^>]*\/>\s*<div[^>]*>\s*<div className="relative">\s*<svg[^]*?<\/svg>\s*<ListSearchInput/);
  }
  const shell = readFileSync("src/components/AppShell.tsx", "utf8");
  assert.match(shell, /listHeaderPage = pathname === "\/customers" \|\| pathname === "\/properties"/);
  assert.match(shell, /listHeaderPage \? "pt-0" : "pt-\[/);
});
