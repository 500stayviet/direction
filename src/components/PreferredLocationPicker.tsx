"use client";

import { useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SEOUL_DONG_BY_GU, SEOUL_GU_LIST } from "@/lib/seoulRegions";
import {
  PREFERRED_DONG_SEP as SEP,
  completedPreferredGus,
  encodedDongsForGu,
  encodePreferredDong,
  groupDongsByGu,
} from "@/lib/preferredLocation";
import {
  invalidHintClass,
  invalidLabelClass,
  requiredStarClass,
  controlStatusClass, idleChoiceClass,
} from "@/lib/uiInvalid";
import { useRegLook } from "@/lib/regLookContext";
import { RegIcon, RegTick } from "@/components/RegIcons";
import { addPreferredHint, reselectHintClass } from "@/lib/choiceHint";

/** 구·동 다중 선택. 고르기 전에는 빈 칸을 두지 않음. */
export function PreferredLocationPicker({
  preferredGus,
  preferredDongs,
  onChange,
  onConfirm,
  invalid,
}: {
  preferredGus: string[];
  preferredDongs: string[];
  onChange: (next: {
    preferredGus: string[];
    preferredDongs: string[];
  }) => void;
  onConfirm?: () => void;
  invalid?: boolean;
}) {
  const navy = useRegLook();
  const [guOpen, setGuOpen] = useState(false);
  const [dongOpen, setDongOpen] = useState(false);
  const [boxGu, setBoxGu] = useState("");
  const [draftDongs, setDraftDongs] = useState<string[]>([]);
  const [editingGu, setEditingGu] = useState("");

  const grouped = useMemo(
    () => groupDongsByGu(preferredDongs),
    [preferredDongs]
  );
  const resultGus = useMemo(
    () => completedPreferredGus(preferredGus, preferredDongs),
    [preferredGus, preferredDongs]
  );

  const activeGu = boxGu;
  const dongList = SEOUL_DONG_BY_GU[activeGu] ?? [];
  const hasSelection = resultGus.length > 0;
  const savedDongs = grouped[activeGu] ?? [];

  const openPicker = () => {
    setEditingGu("");
    setGuOpen(true);
  };

  const pickGu = (gu: string) => {
    setBoxGu(gu);
    setDraftDongs(
      editingGu === gu ? encodedDongsForGu(gu, grouped[gu] ?? []) : []
    );
    setGuOpen(false);
    setDongOpen(true);
  };

  const closeDongModal = () => {
    setDongOpen(false);
    setBoxGu("");
    if (editingGu) {
      setEditingGu("");
      return;
    }
    setGuOpen(true);
  };

  const toggleDong = (dong: string) => {
    if (editingGu !== activeGu && savedDongs.includes(dong)) return;
    const key = encodePreferredDong(activeGu, dong);
    setDraftDongs((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const toggleAllDongs = () => {
    const allKeys = dongList.map((d) => encodePreferredDong(activeGu, d));
    const allSelected =
      allKeys.length > 0 && allKeys.every((k) => draftDongs.includes(k));
    setDraftDongs(allSelected ? [] : allKeys);
  };

  const allDraftSelected =
    dongList.length > 0 &&
    dongList.every((d) =>
      draftDongs.includes(encodePreferredDong(activeGu, d))
    );

  const confirmDongs = () => {
    const gu = activeGu;
    if (!gu) return;
    const others = preferredDongs.filter(
      (raw) => !raw.startsWith(`${gu}${SEP}`)
    );
    const merged =
      editingGu === gu
        ? draftDongs
        : [
            ...new Set([
              ...encodedDongsForGu(gu, savedDongs),
              ...draftDongs,
            ]),
          ];
    if (merged.length === 0) return;
    const nextDongs = [...others, ...merged].sort();
    const nextGus = preferredGus.includes(gu)
      ? preferredGus
      : [...preferredGus, gu].sort();
    onChange({ preferredGus: nextGus, preferredDongs: nextDongs });
    setDongOpen(false);
    setBoxGu("");
    setEditingGu("");
    onConfirm?.();
  };

  const removeGu = (gu: string) => {
    const nextDongs = preferredDongs.filter(
      (raw) => !raw.startsWith(`${gu}${SEP}`)
    );
    onChange({
      preferredGus: preferredGus.filter((g) => g !== gu),
      preferredDongs: nextDongs,
    });
  };

  const labelClass = [
    "text-[13px] font-semibold",
    invalid ? invalidLabelClass : "text-gray-600",
  ].join(" ");
  const star = (
    <span className={requiredStarClass}>
      *
    </span>
  );

  return (
    <div
      className={navy ? (hasSelection ? "space-y-2" : "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1") : "space-y-1"}
      data-q
      data-done={hasSelection || undefined}
    >
      <div className={navy && hasSelection ? "flex flex-wrap items-center justify-between gap-x-2" : "flex items-baseline justify-between gap-2"}>
        <p data-q-label className={`shrink-0 ${labelClass}`}>
          선호지역
          {star}
        </p>
        {hasSelection ? (
          <p className={navy ? "text-[12px] font-medium leading-[1.45] text-[#52647C] [word-break:keep-all]" : reselectHintClass}>
            {addPreferredHint}
          </p>
        ) : null}
      </div>
      {invalid ? (
        <p className={`text-xs ${invalidHintClass} ${navy && !hasSelection ? "order-last col-span-2" : ""}`}>미입력</p>
      ) : null}

      {hasSelection
        ? resultGus.map((gu) => {
            const dongs = grouped[gu] ?? [];
            const whole = navy && dongs.length > 0 && (SEOUL_DONG_BY_GU[gu] ?? []).every((d) => dongs.includes(d));
            return (
              <div
                key={gu}
                className={[
                  navy ? "flex min-h-[46px] w-full items-center rounded-xl pl-3 text-[15px]" : "flex min-h-[36px] w-full items-center gap-2 rounded-xl px-4 text-[15px]",
                  controlStatusClass({ filled: true }),
                ].join(" ")}
              >
                <button
                  type="button"
                  className={navy ? "min-h-[46px] min-w-0 flex-1 break-keep py-2.5 text-left leading-[1.45] [overflow-wrap:anywhere]" : "min-w-0 flex-1 truncate text-left"}
                  onClick={() => {
                    setEditingGu(gu);
                    setBoxGu(gu);
                    setDraftDongs(encodedDongsForGu(gu, dongs));
                    setDongOpen(true);
                  }}
                >
                  {gu}
                  {dongs.length > 0 ? ` · ${whole ? "전체" : dongs.join(", ")}` : ""}
                </button>
                <button
                  type="button"
                  className={navy ? "flex min-h-[44px] w-[70px] shrink-0 items-center justify-center gap-[5px] text-[13px] font-medium text-white before:mr-1 before:h-[17px] before:w-px before:bg-white/40" : "shrink-0 text-[11px] font-normal text-white/80"}
                  onClick={() => removeGu(gu)}
                >
                  {navy ? <RegIcon name="trash" className="h-[15px] w-[15px]" /> : null}
                  삭제
                </button>
              </div>
            );
          })
        : null}

      <button
        type="button"
        data-pick
        data-testid={
          hasSelection ? "preferred-region-add" : "preferred-region-label"
        }
        onClick={openPicker}
        className={[
          "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px]",
          controlStatusClass({ invalid: Boolean(invalid) && !hasSelection, filled: false }),
          "active:scale-95 transition-all duration-150",
        ].join(" ")}
      >
        {navy && !hasSelection ? <RegIcon name="map" className="h-[19px] w-[19px]" /> : null}
        {hasSelection ? "+ 선호지역 (구) 추가" : "선호지역선택"}
      </button>

      <Modal
        open={guOpen}
        onClose={() => setGuOpen(false)}
        title="구 선택"
        description="구를 고른 뒤 동을 선택합니다."
        position="center"
        dense
        footer={
          <Button fullWidth variant="secondary" onClick={() => setGuOpen(false)}>
            닫기
          </Button>
        }
      >
        <div data-gu-grid className="grid max-h-[55vh] grid-cols-3 gap-1.5 overflow-y-auto pb-1">
          {SEOUL_GU_LIST.map((gu) => {
            const inResult = resultGus.includes(gu);
            return (
              <button
                key={gu}
                type="button"
                data-pick
                data-round="area"
                data-on={inResult || undefined}
                onClick={() => pickGu(gu)}
                className={[
                  "min-h-[44px] rounded-xl text-[13px] font-bold transition-all active:scale-95",
                  inResult
                    ? "border border-transparent bg-[#3182F6] text-white"
                    : `${idleChoiceClass} text-gray-700`,
                ].join(" ")}
              >
                {gu}
                {navy && inResult ? <RegTick /> : null}
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal
        open={dongOpen}
        onClose={closeDongModal}
        title={`${activeGu} · 동 선택`}
        description="원하는 동을 모두 고른 뒤, 아래 선택완료를 눌러 주세요"
        position="center"
        dense
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={closeDongModal}>
              취소
            </Button>
            <Button onClick={confirmDongs} disabled={draftDongs.length === 0}>
              선택완료
            </Button>
          </div>
        }
      >
        <div className="grid max-h-[55vh] grid-cols-3 gap-1.5 overflow-y-auto pb-1">
          {dongList.map((dong) => {
            const key = encodePreferredDong(activeGu, dong);
            const kept =
              editingGu !== activeGu && savedDongs.includes(dong);
            const active = draftDongs.includes(key) || kept;
            return (
              <button
                key={dong}
                type="button"
                data-pick
                data-round="area"
                data-on={active || undefined}
                onClick={() => toggleDong(dong)}
                className={[
                  "min-h-[44px] rounded-xl text-[13px] font-bold transition-all active:scale-95",
                  active
                    ? "border border-transparent bg-[#3182F6] text-white"
                    : `${idleChoiceClass} text-gray-700`,
                ].join(" ")}
              >
                {dong}
                {navy && active ? <RegTick /> : null}
              </button>
            );
          })}
          <button
            type="button"
            data-pick
            data-round="area"
            data-on={allDraftSelected || undefined}
            onClick={toggleAllDongs}
            className={[
              "min-h-[44px] rounded-xl text-[13px] font-bold transition-all active:scale-95",
              allDraftSelected
                ? "border border-transparent bg-[#3182F6] text-white"
                : `${idleChoiceClass} text-gray-700`,
            ].join(" ")}
          >
            전체
            {navy && allDraftSelected ? <RegTick /> : null}
          </button>
        </div>
      </Modal>
    </div>
  );
}
