"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import {
  composeUnitAddress,
  defaultUnitAddress,
  normalizeDongId,
  normalizeHoInput,
  parseUnitFromFree,
  validateUnitAddress,
} from "@/lib/propertyRoomNo";
import type { PropertyUnitAddress, UnitFloorKind } from "@/lib/types";

function Choice({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        "w-full min-w-0 whitespace-normal break-words rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold leading-snug transition-all duration-150 active:scale-[0.99]",
        active
          ? "bg-[#3182F6] text-white"
          : "bg-gray-100 text-gray-600 hover:bg-gray-200",
      ].join(" ")}
    >
      {label}
    </button>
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
}: PropertyUnitAddressFieldProps) {
  const current = unit ?? defaultUnitAddress();
  const [hoText, setHoText] = useState(current.ho);
  const [floorExplicit, setFloorExplicit] = useState(false);
  const [conflict, setConflict] = useState(false);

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
    if (unit) return;
    onChange(
      extBuilding || extRoom
        ? parseUnitFromFree(extBuilding, extRoom)
        : defaultUnitAddress()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit]);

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

  return (
    <div className="min-w-0 space-y-3">
      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-gray-600">건물명</p>
        <Choice
          label="건물명 없음"
          active={current.buildingNameNone}
          onClick={() => patch({ buildingNameNone: true, buildingName: "" })}
        />
        <Choice
          label={
            !current.buildingNameNone && current.buildingName.trim()
              ? current.buildingName.trim()
              : "건물명 입력"
          }
          active={!current.buildingNameNone}
          onClick={() => patch({ buildingNameNone: false })}
        />
        {!current.buildingNameNone && (
          <Input
            label="건물명"
            value={current.buildingName}
            onChange={(e) => patch({ buildingName: e.target.value })}
            placeholder="예) 힐스테이트 OO"
          />
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-gray-600">동</p>
        <Choice
          label="단일 건물 (동 없음)"
          active={current.dongMode === "single"}
          onClick={() => patch({ dongMode: "single", dong: "" })}
        />
        <Choice
          label={
            current.dongMode === "dong" && current.dong
              ? `${current.dong}동`
              : "동 입력"
          }
          active={current.dongMode === "dong"}
          onClick={() => patch({ dongMode: "dong" })}
        />
        {current.dongMode === "dong" && (
          <Input
            label="동"
            value={current.dong}
            onChange={(e) => patch({ dong: normalizeDongId(e.target.value) })}
            placeholder="예) 101 또는 A"
            invalid={Boolean(dongError)}
          />
        )}
        {current.dongMode === "unset" && (
          <p className="text-[12px] font-semibold text-amber-700">
            가져온 주소에서 동을 확인하지 못했어요. 단일 건물이면 위 버튼을, 아니면 동을 입력해 주세요.
          </p>
        )}
        {dongError && current.dongMode !== "dong" ? (
          <p className="text-[12px] font-semibold text-red-500">{dongError}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-gray-600">지상 / 지하</p>
        <div className="grid grid-cols-2 gap-2">
          <Choice
            label="지상"
            active={current.floorKind === "above"}
            onClick={() => setFloor("above")}
          />
          <Choice
            label="지하"
            active={current.floorKind === "basement"}
            onClick={() => setFloor("basement")}
          />
        </div>
        <Input
          label="호"
          value={hoText}
          onChange={(e) => onHoChange(e.target.value)}
          placeholder="예) 101 또는 A (없으면 비워 두세요)"
        />
        {conflict || current.floorConflict ? (
          <p className="text-[12px] font-semibold text-red-500">
            입력한 호에 지하 표기가 있어요. 지하로 바꾸거나 호 입력을 정리해 주세요.
          </p>
        ) : null}
      </div>
    </div>
  );
}
