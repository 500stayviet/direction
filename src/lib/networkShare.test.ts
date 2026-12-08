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

  it("본인 소유·미완료·비데모만 공유를 바꿀 수 있다", () => {
    assert.equal(canChangeShare({ ownerId: "u1", myUserId: "u1" }), true);
    assert.equal(canChangeShare({ ownerId: "u2", myUserId: "u1" }), false);
    assert.equal(canChangeShare({ ownerId: "u1", myUserId: "u1", contractCompleted: true }), false);
    assert.equal(canChangeShare({ ownerId: "u1", myUserId: "u1", isDemo: true }), false);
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
      rights({ workspaceShared: true }, { isDemo: true }).canRevokeAll,
      false
    ); // 데모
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
