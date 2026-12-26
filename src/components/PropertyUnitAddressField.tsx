"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { useRegLook } from "@/lib/regLookContext";
import { CircleCheck } from "@/components/ui/CircleCheck";
import {
  composeUnitAddress,
  defaultUnitAddress,
  normalizeDongId,
  normalizeHoInput,
  parseUnitFromFree,
  validateUnitAddress,
} from "@/lib/propertyRoomNo";
import type { PropertyUnitAddress, UnitFloorKind } from "@/lib/types";

/** 입력칸 옆에 두는 작은 동그라미 체크 — 큰 선택 버튼 대신 쓴다 */
function SideCheck({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-gray-700 active:scale-95 transition-all duration-150">
      <CircleCheck checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

interface PropertyUnitAddressFieldProps {
  unit: PropertyUnitAddress | undefined;
  /** 표시용 buildingName·roomNo 가 구조 값과 다르면(붙여넣기·인테이크) 구조 값을 다시 만든다 */
  buildingName?: string;
  roomNo?: string;
  onChange: (unit: PropertyUnitAddress) => void;
  /** 저장·다음 검증 중 오류 표시 */
  validationActive?: boolean;
  /** 신규 등록의 동·호에서 문자와 숫자를 같은 키보드로 입력한다. */
  alwaysTextKeyboard?: boolean;
  keepDongInPlace?: boolean;
}

/**
 * 기본 주소 다음에 오는 구조화 입력: 건물명 → 동 → 지상/지하 → 호.
 * 신규 매물 등록(및 구조 데이터가 있는 매물 수정)에서만 쓴다.
 */
export function PropertyUnitAddressField({
  unit,
  buildingName,
  roomNo,
  onChange,
  validationActive = false,
  alwaysTextKeyboard = false,
  keepDongInPlace = false,
}: PropertyUnitAddressFieldProps) {
  const navy = useRegLook();
  // 공용 주소 파서의 구형 데이터 기본값은 유지하고, 편집을 시작할 때만 빈 건물명을 닫는다.
  const [openedEmpty, setOpenedEmpty] = useState(false);
  const current = unit ?? { ...defaultUnitAddress(), buildingNameNone: true };
  const buildingNone = !current.buildingName.trim() && !openedEmpty;
  const [hoText, setHoText] = useState(current.ho);
  const [floorExplicit, setFloorExplicit] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [textKeyboardOn, setTextKeyboardOn] = useState(false);

  // 외부(붙여넣기·인테이크)가 buildingName·roomNo 를 바꾼 경우 구조 값으로 반영
  const composed = composeUnitAddress(current);
  const extBuilding = (buildingName ?? "").trim();
  const extRoom = (roomNo ?? "").trim();
  const externalChanged =
    unit !== undefined &&
    (extBuilding !== composed.buildingName || extRoom !== composed.roomNo);
  useEffect(() => {
    if (!externalChanged) return;
    const parsed = parseUnitFromFree(extBuilding, extRoom);
    setHoText(parsed.ho);
    setConflict(false);
    onChange(parsed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalChanged, extBuilding, extRoom]);

  // 첫 렌더에 구조 값이 없으면 현재 표시 값에서 만들거나 기본값으로 시작
  useEffect(() => {
    if (externalChanged) return;
    if (!unit && (extBuilding || extRoom)) {
      onChange(parseUnitFromFree(extBuilding, extRoom));
    } else if (!unit || current.buildingNameNone !== buildingNone) {
      onChange({ ...current, buildingNameNone: buildingNone });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, buildingNone]);

  const patch = (next: Partial<PropertyUnitAddress>) =>
    onChange({ ...current, ...next });

  const setFloor = (kind: UnitFloorKind) => {
    setFloorExplicit(true);
    const parsed = normalizeHoInput(hoText, kind, true);
    setConflict(parsed.conflict);
    patch({
      floorKind: parsed.conflict ? kind : parsed.floorKind,
      ho: parsed.ho,
      floorConflict: parsed.conflict,
    });
  };

  const onHoChange = (raw: string) => {
    setHoText(raw);
    const parsed = normalizeHoInput(raw, current.floorKind, floorExplicit);
    setConflict(parsed.conflict);
    // 충돌은 데이터에 남겨 해결 전 저장·호실 비교를 막는다
    patch({
      ho: parsed.ho,
      floorKind: parsed.conflict ? current.floorKind : parsed.floorKind,
      floorConflict: parsed.conflict,
    });
  };

  const unitError = validationActive ? validateUnitAddress(current) : null;
  const dongError =
    unitError && !current.floorConflict ? unitError : null;

  // 제목+체크 줄과 텍스트 입력은 서로 독립된 형제 요소다(체크가 입력 label 안에 중첩되지 않는다)
  const heading = (text: string, check: React.ReactNode, invalid = false) => (
    <div className="flex items-center justify-between gap-2">
      <p
        data-q-label
        className={[
          "text-[13px] font-semibold",
          invalid ? "text-red-500" : "text-gray-600",
        ].join(" ")}
      >
        {text}
      </p>
      {check}
    </div>
  );

  // 영문(A/B동·문자 호)이 이미 있으면 문자 키패드, 아니면 기본 숫자 키패드 — 사용자가 직접 전환할 수도 있다
  const hasLetters = /[A-Za-z가-힣]/.test(`${current.dong}${hoText}`);
  const textKeyboard = alwaysTextKeyboard || textKeyboardOn || hasLetters;
  const kbMode = textKeyboard ? "text" : "numeric";
  const single = current.dongMode === "single";

  const dongHeading = heading(
    "동",
    <SideCheck
      label="동 없음"
      checked={single}
      onChange={(on) =>
        patch(on ? { dongMode: "single", dong: "" } : { dongMode: "dong" })
      }
    />,
    Boolean(dongError) && !single
  );

  const hoBlock = (
    <div className="min-w-0 space-y-1.5" data-q data-done={current.ho.trim() ? true : undefined}>
      {heading(
        "호",
        <SideCheck
          label="지하"
          checked={current.floorKind === "basement"}
          onChange={(on) => setFloor(on ? "basement" : "above")}
        />
      )}
      <Input
        label=""
        aria-label="호"
        inputMode={kbMode}
        value={hoText}
        onChange={(e) => onHoChange(e.target.value)}
        placeholder="예) 101 또는 A"
      />
    </div>
  );

  return (
    <div className="min-w-0 space-y-3">
      <div className="space-y-1.5" data-q data-done={buildingNone || current.buildingName.trim() ? true : undefined}>
        {heading(
          "건물명",
          <SideCheck
            label="없음"
            checked={buildingNone}
            onChange={(on) => {
              setOpenedEmpty(!on);
              patch({ buildingNameNone: on, buildingName: "" });
            }}
          />
        )}
        {!buildingNone && (
          <Input
            label=""
            aria-label="건물명"
            value={current.buildingName}
            onChange={(e) => {
              setOpenedEmpty(true);
              patch({ buildingName: e.target.value });
            }}
            placeholder="예) 힐스테이트 OO"
          />
        )}
      </div>

      {single && !keepDongInPlace ? (
        // 동 없음 — 동 입력은 숨기고(해제는 제목 줄 체크로) 호를 전폭으로 넓힌다
        <div className="space-y-3">
          <div className="space-y-1.5" data-q data-done>{dongHeading}</div>
          {hoBlock}
        </div>
      ) : (
        // 동·호 동일 폭 한 줄
        <div className={`grid grid-cols-2 items-start ${navy ? "gap-3" : "gap-2"}`} data-q-wait={buildingNone || current.buildingName.trim() ? undefined : true}>
          <div className="min-w-0 space-y-1.5" data-q data-done={single || current.dong.trim() ? true : undefined}>
            {dongHeading}
            <Input
              label=""
              aria-label="동"
              inputMode={kbMode}
              value={single ? "동 없음" : current.dong}
              readOnly={single}
              tabIndex={single ? -1 : undefined}
              onChange={(e) =>
                patch({ dongMode: "dong", dong: normalizeDongId(e.target.value) })
              }
              placeholder="예) 101 또는 A"
              invalid={!single && Boolean(dongError)}
            />
          </div>
          {hoBlock}
        </div>
      )}

      {current.dongMode === "unset" && (
        <p className="text-[12px] font-semibold text-amber-700">
          가져온 주소에서 동을 확인하지 못했어요. 단일 건물이면 `동 없음`을 체크하고, 아니면 동을 입력해 주세요.
        </p>
      )}
      {dongError && current.dongMode !== "dong" ? (
        <p className="text-[12px] font-semibold text-red-500">{dongError}</p>
      ) : null}
      {conflict || current.floorConflict ? (
        <p className="text-[12px] font-semibold text-red-500">
          입력한 호에 지하 표기가 있어요. `지하` 체크와 호 입력을 맞춰 주세요.
        </p>
      ) : null}

      {!alwaysTextKeyboard && !hasLetters ? (
        <button
          type="button"
          onClick={() => setTextKeyboardOn((v) => !v)}
          className="min-h-[36px] text-[12px] font-semibold text-[color:var(--pick,#3182F6)] underline underline-offset-2"
        >
          {textKeyboardOn ? "숫자 키보드로 전환" : "A·B동, 문자 호는 문자 키보드로 전환"}
        </button>
      ) : null}
    </div>
  );
}
