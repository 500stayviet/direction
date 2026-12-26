"use client";

import {
  bathroomCountOptionsForType,
  defaultRoomBathCounts,
  isRoomCountFixed,
  needsRoomBathCounts,
  roomCountOptionsForType,
} from "@/lib/constants";
import {
  invalidHintClass,
  invalidLabelClass,
  requiredStarClass,
  controlStatusClass, idleChoiceClass,
} from "@/lib/uiInvalid";
import { useRegLook } from "@/lib/regLookContext";
import { CountGlyph, RegTick, ShowerGlyph } from "@/components/RegIcons";

export function FixedRoomCount({ count, required = false }: { count: number; required?: boolean }) {
  const navy = useRegLook();
  return (
    <div className="space-y-1.5">
      <p data-q-label className="text-[13px] font-semibold text-gray-600">방 수{required ? <span className={requiredStarClass}>*</span> : null}</p>
      <p data-pick data-on className={`flex min-h-11 items-center justify-center rounded-xl px-2 text-[14px] font-bold ${controlStatusClass({ filled: true })}`}>
        방 {count}개
        {navy ? <RegTick /> : null}
      </p>
    </div>
  );
}

type Props = {
  roomType?: string | null;
  roomCount?: number;
  bathroomCount?: number;
  onChange: (next: { roomCount: number; bathroomCount: number }) => void;
  invalidRoomCount?: boolean;
  requireBathCount?: boolean;
  invalidBathCount?: boolean;
  /** true면 유형 모달 안에 숫자 칸을 바로 보여 줌 */
  embedded?: boolean;
  /** 폼의 방/화장실 버튼을 누르면 유형 모달을 염 */
  onEdit?: () => void;
  /** true면 방·화장실 수의 기본 선택을 표시하지 않는다 (고른 값만 보여 준다) */
  noBathDefault?: boolean;
};

function countsFor(
  roomType?: string | null,
  roomCount?: number,
  bathroomCount?: number,
  noBathDefault = false
) {
  const fixedRooms = isRoomCountFixed(roomType);
  const minRooms = roomType === "3룸+" ? 3 : 1;
  const defaults = roomType ? defaultRoomBathCounts(roomType) : null;
  const rooms = fixedRooms
    ? 2
    : roomCount && roomCount >= minRooms
      ? roomCount
      : !noBathDefault && defaults && needsRoomBathCounts(roomType)
        ? defaults.roomCount
        : 0;
  const baths =
    bathroomCount && bathroomCount > 0
      ? bathroomCount
      : noBathDefault
        ? 0
        : defaults && needsRoomBathCounts(roomType)
        ? defaults.bathroomCount
        : 0;
  return {
    fixedRooms,
    roomOptions: roomCountOptionsForType(roomType),
    bathOptions: bathroomCountOptionsForType(roomType),
    rooms,
    baths,
  };
}

export function RoomBathCountGrids({
  roomType,
  roomCount,
  bathroomCount,
  onChange,
  invalidRoomCount,
  noBathDefault,
}: Props) {
  const navy = useRegLook();
  if (!needsRoomBathCounts(roomType)) return null;
  const { fixedRooms, roomOptions, bathOptions, rooms, baths } = countsFor(
    roomType,
    roomCount,
    bathroomCount,
    noBathDefault
  );

  return (
    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-gray-100 pt-3">
      <div className="min-w-0 space-y-1">
        <p
          data-q-label
          className={[
            "text-[13px] font-semibold",
            invalidRoomCount && !fixedRooms
              ? invalidLabelClass
              : "text-gray-600",
          ].join(" ")}
        >
          방 수
          <span className={requiredStarClass}>*</span>
        </p>
        <div className="grid grid-cols-3 gap-1.5" data-testid="room-count-options">
          {roomOptions.map((opt) => {
            const active = String(rooms) === opt;
            return (
              <button
                key={opt}
                type="button"
                disabled={fixedRooms}
                data-pick
                data-tile="count"
                data-on={active || undefined}
                onClick={() =>
                  onChange({ roomCount: Number(opt), bathroomCount: baths })
                }
                className={[
                  "min-h-[40px] rounded-xl text-[14px] font-bold",
                  "active:scale-95 transition-all duration-150",
                  fixedRooms ? "cursor-default" : "",
                  active
                    ? "border border-transparent bg-[#3182F6] text-white shadow-sm"
                    : `${idleChoiceClass} text-gray-600`,
                ].join(" ")}
              >
                {navy ? <CountGlyph count={Number(opt)} /> : null}
                {opt}개
                {navy && active ? <RegTick /> : null}
              </button>
            );
          })}
        </div>
      </div>
      <div className="min-w-0 space-y-1">
        <p data-q-label className="text-[13px] font-semibold text-gray-600">화장실 수</p>
        <div className="grid grid-cols-3 gap-1.5" data-testid="bathroom-count-options">
          {bathOptions.map((opt) => {
            const active = String(baths) === opt;
            return (
              <button
                key={opt}
                type="button"
                data-pick
                data-tile="count"
                data-on={active || undefined}
                onClick={() =>
                  onChange({
                    roomCount: fixedRooms ? 2 : rooms,
                    bathroomCount: Number(opt),
                  })
                }
                className={[
                  "min-h-[40px] rounded-xl text-[14px] font-bold",
                  "active:scale-95 transition-all duration-150",
                  active
                    ? "border border-transparent bg-[#3182F6] text-white shadow-sm"
                    : `${idleChoiceClass} text-gray-600`,
                ].join(" ")}
              >
                {navy ? <ShowerGlyph /> : null}
                {opt}개
                {navy && active ? <RegTick /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CountButton({
  label,
  required,
  invalid,
  valueLabel,
  onClick,
}: {
  label: string;
  required?: boolean;
  invalid?: boolean;
  valueLabel: string;
  onClick: () => void;
}) {
  const empty = !valueLabel;
  return (
    <div className="min-w-0 space-y-1">
      <p
        className={[
          "text-[13px] font-semibold",
          invalid ? invalidLabelClass : "text-gray-600",
        ].join(" ")}
      >
        {label}
        {required ? (
          <span className={requiredStarClass}>
            *
          </span>
        ) : null}
      </p>
      {invalid ? (
        <p className={`text-xs ${invalidHintClass}`}>미입력</p>
      ) : null}
      <button
        type="button"
        onClick={onClick}
        className={[
          "flex min-h-[36px] w-full items-center justify-center rounded-xl px-3 text-[15px]",
          "transition-all duration-150 active:scale-95",
          empty
            ? controlStatusClass({ invalid, filled: false })
            : controlStatusClass({ filled: true }),
        ].join(" ")}
      >
        {empty ? `${label} 선택` : valueLabel}
      </button>
    </div>
  );
}

export function RoomBathCountFields({
  roomType,
  roomCount,
  bathroomCount,
  onChange,
  invalidRoomCount,
  requireBathCount,
  invalidBathCount,
  noBathDefault,
  embedded,
  onEdit,
}: Props) {
  if (!needsRoomBathCounts(roomType)) return null;

  if (embedded) {
    return (
      <RoomBathCountGrids
        roomType={roomType}
        roomCount={roomCount}
        bathroomCount={bathroomCount}
        invalidRoomCount={invalidRoomCount}
        onChange={onChange}
      />
    );
  }

  const { fixedRooms, rooms, baths } = countsFor(
    roomType,
    roomCount,
    bathroomCount,
    noBathDefault
  );
  const openEdit = () => onEdit?.();

  return (
    <div className="grid grid-cols-2 gap-2">
      <CountButton
        label="방 수"
        required
        invalid={!fixedRooms && Boolean(invalidRoomCount)}
        valueLabel={rooms > 0 ? `${rooms}개` : ""}
        onClick={openEdit}
      />
      <CountButton
        label="화장실 수"
        required={requireBathCount}
        invalid={invalidBathCount}
        valueLabel={baths > 0 ? `${baths}개` : ""}
        onClick={openEdit}
      />
    </div>
  );
}
