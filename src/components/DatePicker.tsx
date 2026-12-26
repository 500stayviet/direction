"use client";

import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  WEEKDAYS,
  addMonths,
  currentYear,
  formatDisplayDate,
  formatMonthTitle,
  getCalendarCells,
  parseISODate,
  todayISO,
} from "@/lib/date";
import { useRegLook } from "@/lib/regLookContext";
import { RegIcon } from "@/components/RegIcons";
import { controlStatusClass, requiredStarClass, invalidHintClass, invalidLabelClass } from "@/lib/uiInvalid";

interface DatePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
  /** 기본: 오늘. 이 날짜 이전은 선택 불가 */
  minDate?: string;
  placeholder?: string;
  invalid?: boolean;
  /** 일정 단계형 일시 선택에만 사용. 기본 등록 화면의 동작은 유지한다. */
  controlledOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  selectImmediately?: boolean;
  compactMonth?: boolean;
}

export function DatePicker({
  label,
  value,
  onChange,
  required,
  hint,
  minDate = todayISO(),
  placeholder = "년월일 선택",
  invalid,
  controlledOpen,
  onOpenChange,
  hideTrigger = false,
  selectImmediately = false,
  compactMonth = false,
}: DatePickerProps) {
  const navy = useRegLook();
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (next:boolean) => { if(controlledOpen===undefined)setLocalOpen(next);onOpenChange?.(next); };
  const now = new Date();
  const [viewYear, setViewYear] = useState(currentYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!open) return;
    // 선택된 날짜가 있으면 그 년월, 없으면 올해·이번 달 기준
    const base = parseISODate(value) ?? (compactMonth ? parseISODate(todayISO()) : null);
    setViewYear(base?.getFullYear() ?? currentYear());
    setViewMonth(base?.getMonth() ?? new Date().getMonth());
    setDraft(value);
  }, [open, value, compactMonth]);

  const cells = useMemo(
    () => getCalendarCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const canGoPrev = useMemo(() => {
    const min = parseISODate(minDate);
    if (!min) return true;
    const prevMonthEnd = new Date(viewYear, viewMonth, 0);
    return prevMonthEnd >= min;
  }, [minDate, viewYear, viewMonth]);

  const confirm = () => {
    if (!draft) return;
    onChange(draft);
    setOpen(false);
  };

  const openPicker = () => {
    setOpen(true);
  };

  const wrapInvalid = Boolean(invalid && label);

  return (
    <div className={hideTrigger?"contents":"space-y-1"}>
      {!hideTrigger?<>{label ? (
        <p
          className={[
            "text-[13px] font-semibold",
            invalid ? invalidLabelClass : "text-gray-600",
          ].join(" ")}
        >
          {label}
          {required && (
            <span className={requiredStarClass}>
              *
            </span>
          )}
        </p>
      ) : null}
      {wrapInvalid ? (
        <p className={`text-xs ${invalidHintClass}`}>미입력</p>
      ) : hint ? (
        <p className="text-xs text-gray-400">{hint}</p>
      ) : null}
      <button
        type="button"
        data-pick
        data-on={value ? true : undefined}
        onClick={openPicker}
        className={[
          "flex min-h-[36px] w-full items-center justify-center rounded-xl px-4 text-[15px]",
          "active:scale-95 transition-all duration-150",
          controlStatusClass({ invalid: Boolean(invalid && !value), filled: Boolean(value) }),
        ].join(" ")}
      >
        {navy ? <RegIcon name="calendar" className="h-5 w-5" /> : null}
        <span className="text-center leading-snug">
          {value ? formatDisplayDate(value) : placeholder}
        </span>
      </button>

      </>:null}
      <Modal
        open={open}
        dismissOnDrag={selectImmediately}
        scheduleBackDismiss={selectImmediately}
        onClose={() => setOpen(false)}
        title={label || "날짜 선택"}
        description={selectImmediately?undefined:`${currentYear()}년 기준으로 오늘부터 선택해요`}
      >
        <div data-cal className="rounded-2xl bg-gray-50 p-3">
          <div className="mb-3 flex items-center justify-between px-1">
            <button
              type="button"
              disabled={!canGoPrev}
              onClick={() => {
                const next = addMonths(viewYear, viewMonth, -1);
                setViewYear(next.year);
                setViewMonth(next.monthIndex);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-gray-700 shadow-sm disabled:opacity-30 active:scale-95 transition-all duration-150"
              aria-label="이전 달"
            >
              ‹
            </button>
            <p className="text-[17px] font-bold text-gray-900">
              {compactMonth && viewYear===Number(todayISO().slice(0,4)) ? `${viewMonth+1}월` : formatMonthTitle(viewYear, viewMonth)}
            </p>
            <button
              type="button"
              onClick={() => {
                const next = addMonths(viewYear, viewMonth, 1);
                setViewYear(next.year);
                setViewMonth(next.monthIndex);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-gray-700 shadow-sm active:scale-95 transition-all duration-150"
              aria-label="다음 달"
            >
              ›
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7">
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className={[
                  "py-2 text-center text-[12px] font-semibold",
                  d === "일"
                    ? "text-red-400"
                    : d === "토"
                      ? "text-[#3182F6]"
                      : "text-gray-400",
                ].join(" ")}
              >
                {d}
              </div>
            ))}
          </div>

          <div className={navy ? "grid grid-cols-7" : "grid grid-cols-7 gap-y-1"}>
            {cells.map((cell, idx) => {
              if (!cell.iso || cell.day == null) {
                return <div key={`empty-${idx}`} className={selectImmediately?"h-10":"h-11"} />;
              }
              const disabled = cell.iso < minDate;
              const selected = draft === cell.iso;
              const weekday = idx % 7;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={disabled}
                  data-cal-day={selected ? "on" : cell.isToday ? "today" : ""}
                  aria-label={selectImmediately?cell.iso:undefined}
                  aria-pressed={selectImmediately?selected:undefined}
                  onClick={() => {
                    const iso=cell.iso!;
                    if(selectImmediately){
                      onChange(iso);
                      if(controlledOpen===undefined)setOpen(false);
                    }else setDraft(iso);
                  }}
                  className={[
                    selectImmediately?"mx-auto flex h-10 w-full max-w-11 items-center justify-center rounded-full text-[15px] font-semibold":"mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-semibold",
                    "active:scale-95 transition-all duration-150",
                    disabled
                      ? "text-gray-300"
                      : selected
                        ? "bg-[#3182F6] text-white shadow-sm"
                        : cell.isToday
                          ? "bg-blue-50 text-[#3182F6]"
                          : weekday === 0
                            ? "text-red-500"
                            : weekday === 6
                              ? "text-[#3182F6]"
                              : "text-gray-800",
                  ].join(" ")}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        <div className={`mt-4 grid gap-2 ${selectImmediately?"grid-cols-1":"grid-cols-2"}`}>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            취소
          </Button>
          {!selectImmediately?<Button onClick={confirm} disabled={!draft || draft < minDate}>
            선택하기
          </Button>:null}
        </div>
      </Modal>
    </div>
  );
}
