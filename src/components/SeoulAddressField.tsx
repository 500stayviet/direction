"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  SEOUL_DONG_BY_GU,
  SEOUL_GU_LIST,
  composeJibunDetail,
  composeSeoulAddress,
  parseJibunDetail,
  parseSeoulAddress,
} from "@/lib/seoulRegions";
import { reselectHint, reselectHintClass } from "@/lib/choiceHint";
import { useRegLook } from "@/lib/regLookContext";
import { RegIcon, RegTick } from "@/components/RegIcons";
import {
  requiredStarClass,
  invalidHintClass,
  invalidLabelClass,
  controlStatusClass, idleChoiceClass,
} from "@/lib/uiInvalid";

interface SeoulAddressFieldProps {
  value: string;
  onChange: (address: string) => void;
  onDongChange?: (dong: string) => void;
  /** 실제 본번(숫자) 상태 — 부번만 입력한 것을 본번으로 보지 않도록 부모가 이 값을 쓴다 */
  onJibunMainChange?: (main: string) => void;
  required?: boolean;
  /** false면 동 필수 표시/검증 UI 제외. 기본 true */
  requireDong?: boolean;
  invalid?: boolean;
  /** 라벨 우측 경고 (동일 매물 등) */
  labelRight?: React.ReactNode;
}

export function SeoulAddressField({
  value,
  onChange,
  onDongChange,
  onJibunMainChange,
  required,
  requireDong = true,
  invalid,
  labelRight,
}: SeoulAddressFieldProps) {
  const navy = useRegLook();
  const parsed = useMemo(() => parseSeoulAddress(value), [value]);
  const initialJibun = parseJibunDetail(parsed.detail);
  const [gu, setGu] = useState(parsed.gu);
  const [dong, setDong] = useState(parsed.dong);
  const [jibunMain, setJibunMain] = useState(initialJibun.main);
  const [jibunSub, setJibunSub] = useState(initialJibun.sub);
  const [guOpen, setGuOpen] = useState(false);
  const [dongOpen, setDongOpen] = useState(false);
  const [draftGu, setDraftGu] = useState("");

  // 본번이 없으면 부번은 주소 문자열에 싣지 않는다(저장된 "45"가 본번으로 읽히는 것을 막는다)
  const detailOf = (main: string, sub: string) =>
    main.trim() ? composeJibunDetail(main, sub) : "";

  useEffect(() => {
    const next = parseSeoulAddress(value);
    setGu(next.gu);
    setDong(next.dong || "");
    // 화면의 본번·부번이 이미 이 주소를 만든 값이면(부번만 입력 중 포함) 덮어쓰지 않는다
    if (detailOf(jibunMain, jibunSub) !== next.detail.trim()) {
      const jibun = parseJibunDetail(next.detail);
      setJibunMain(jibun.main);
      setJibunSub(jibun.sub);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    onJibunMainChange?.(jibunMain.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jibunMain]);

  const hasSelection = requireDong ? Boolean(gu && dong) : Boolean(gu);
  const selectedLabel = dong ? `${gu} · ${dong}` : gu;
  const dongList = SEOUL_DONG_BY_GU[draftGu] ?? [];
  const addressInvalid = Boolean(invalid);

  const emitAddress = (
    nextGu: string,
    nextDong: string,
    nextMain: string,
    nextSub: string
  ) => {
    if (!nextGu) {
      onChange("");
      onDongChange?.("");
      return;
    }
    onChange(
      composeSeoulAddress(nextGu, nextDong, detailOf(nextMain, nextSub))
    );
    onDongChange?.(nextDong);
  };

  const pickGu = (nextGu: string) => {
    setDraftGu(nextGu);
    setGuOpen(false);
    if (!requireDong) {
      setGu(nextGu);
      setDong("");
      emitAddress(nextGu, "", jibunMain, jibunSub);
      return;
    }
    setDongOpen(true);
  };

  const pickDong = (nextDong: string) => {
    const nextGu = draftGu;
    if (!nextGu) return;
    setGu(nextGu);
    setDong(nextDong);
    emitAddress(nextGu, nextDong, jibunMain, jibunSub);
    setDongOpen(false);
    setDraftGu("");
  };

  const closeDongModal = () => {
    setDongOpen(false);
    setDraftGu("");
    setGuOpen(true);
  };

  const openPicker = () => {
    setDraftGu(gu);
    setGuOpen(true);
  };

  const addressButton = (
    <button
      type="button"
      data-testid={hasSelection ? "property-address-chip" : "property-address-select"}
      data-pick
      data-on={hasSelection || undefined}
      data-invalid={(addressInvalid && !hasSelection) || undefined}
      onClick={openPicker}
      className={[
        "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px]",
        "active:scale-95 transition-all duration-150",
        controlStatusClass(hasSelection ? { filled: true } : { invalid: addressInvalid, filled: false }),
      ].join(" ")}
    >
      {navy ? <RegIcon name="map" className="h-5 w-5 max-[345px]:hidden" /> : null}
      {hasSelection ? selectedLabel : "매물주소선택"}
      {navy && hasSelection ? <RegTick /> : null}
    </button>
  );

  return (
    <div className={navy ? "space-y-2.5" : "space-y-1"}>
      {navy ? (
        <div data-q data-done={hasSelection || undefined}>
          <div className="grid grid-cols-[minmax(108px,1fr)_minmax(0,2fr)] items-center gap-2 max-[345px]:grid-cols-[100px_minmax(0,1fr)]">
            <div className="min-w-0">
              <p data-q-label className={addressInvalid ? invalidLabelClass : undefined}>
                매물 주소
                {required ? <span className={requiredStarClass}>*</span> : null}
              </p>
              <p className="whitespace-nowrap text-[12px] font-semibold leading-[18px] tracking-[-0.04em] text-[#C32D31]">도로명 주소 사용불가</p>
            </div>
            {addressButton}
          </div>
          {addressInvalid ? (
            <p className={`mt-1 text-xs ${invalidHintClass}`}>미입력</p>
          ) : hasSelection ? (
            <p className="mt-1.5 text-right text-[12px] font-medium leading-snug text-[#235AAB] [word-break:keep-all]">
              {reselectHint("매물주소", selectedLabel)}
            </p>
          ) : null}
        </div>
      ) : (
      <>
      <div className="flex items-baseline justify-between gap-2">
        <p
          className={[
            "flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[13px] font-semibold",
            addressInvalid ? invalidLabelClass : "text-gray-600",
          ].join(" ")}
        >
          <span className="shrink-0">
            매물 주소
            {required && (
              <span className={requiredStarClass}>
                *
              </span>
            )}
          </span>
          <span className="text-[11px] font-bold text-red-500">
            도로명 주소 사용불가
          </span>
        </p>
        {!hasSelection && labelRight ? (
          <span className="shrink-0 text-[12px] font-bold text-red-500">
            {labelRight}
          </span>
        ) : null}
      </div>
      {addressInvalid && (
        <p className={`text-xs ${invalidHintClass}`}>미입력</p>
      )}
      {hasSelection ? (
        <p className={reselectHintClass}>
          {reselectHint("매물주소", selectedLabel)}
        </p>
      ) : null}

      {addressButton}
      </>
      )}

      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5" data-q-wait={hasSelection ? undefined : true}>
          <Input
            label="본번"
            required={required}
            invalid={Boolean(invalid && !jibunMain.trim())}
            inputMode="numeric"
            value={jibunMain}
            onChange={(e) => {
              const next = e.target.value.replace(/[^\d]/g, "");
              setJibunMain(next);
              if (hasSelection) emitAddress(gu, dong, next, jibunSub);
            }}
            placeholder="123"
          />
          <span className={`flex items-center text-[18px] font-bold text-gray-400 ${navy ? "h-[46px]" : "h-[36px]"}`}>
            -
          </span>
          <div className="min-w-0" data-q-wait>
          <Input
            label="부번"
            inputMode="numeric"
            value={jibunSub}
            onChange={(e) => {
              const next = e.target.value.replace(/[^\d]/g, "");
              setJibunSub(next);
              if (hasSelection) emitAddress(gu, dong, jibunMain, next);
            }}
            placeholder="45"
          />
          </div>
      </div>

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
          {SEOUL_GU_LIST.map((item) => {
            const active = (draftGu || gu) === item;
            return (
              <button
                key={item}
                type="button"
                data-pick
                data-round="area"
                data-on={active || undefined}
                onClick={() => pickGu(item)}
                className={[
                  "min-h-[44px] rounded-xl text-[13px] font-bold transition-all active:scale-95",
                  active
                    ? "border border-transparent bg-[#3182F6] text-white"
                    : `${idleChoiceClass} text-gray-700`,
                ].join(" ")}
              >
                {item}
                {navy && active ? <RegTick /> : null}
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal
        open={dongOpen}
        onClose={closeDongModal}
        title={`${draftGu} · 동 선택`}
        description="동을 누르면 바로 선택됩니다"
        position="center"
        dense
        footer={
          <Button fullWidth variant="secondary" onClick={closeDongModal}>
            취소
          </Button>
        }
      >
        <div className="grid max-h-[55vh] grid-cols-3 gap-1.5 overflow-y-auto pb-1">
          {dongList.map((item) => {
            const active = draftGu === gu && dong === item;
            return (
              <button
                key={item}
                type="button"
                data-pick
                data-round="area"
                data-on={active || undefined}
                onClick={() => pickDong(item)}
                className={[
                  "min-h-[44px] rounded-xl text-[13px] font-bold transition-all active:scale-95",
                  active
                    ? "border border-transparent bg-[#3182F6] text-white"
                    : `${idleChoiceClass} text-gray-700`,
                ].join(" ")}
              >
                {item}
                {navy && active ? <RegTick /> : null}
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
