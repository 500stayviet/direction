"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { SELECTABLE_NAVI_APPS, isSelectableNaviApp, openNavi } from "@/lib/navi";
import { readLastNaviApp, rememberLastNaviApp } from "@/lib/naviLastApp";
import type { NaviApp } from "@/lib/types";

interface NaviAppModalProps {
  open: boolean;
  address: string;
  onClose: () => void;
  /** true면 선택창에 전체 목적지 주소를 보여 준다 */
  showAddress?: boolean;
}

/** 사용자와 주소가 바뀌거나 닫히면 이전 요청을 폐기하고 새 선택창으로 시작한다. */
export function NaviAppModal({ open, address, onClose, showAddress }: NaviAppModalProps) {
  if (!open) return null;
  return <AccountNaviAppPicker address={address} onClose={onClose} showAddress={showAddress} />;
}

function AccountNaviAppPicker({ address, onClose, showAddress }: Omit<NaviAppModalProps, "open">) {
  const userId = useAuthUserId();
  return <NaviAppPicker key={JSON.stringify([userId, address])} userId={userId} address={address} onClose={onClose} showAddress={showAddress} />;
}

function NaviAppPicker({ userId, address, onClose, showAddress }: Omit<NaviAppModalProps, "open"> & { userId: string | null }) {
  const [selected, setSelected] = useState<NaviApp>(() => readLastNaviApp(userId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  const close = () => {
    pending.current?.abort();
    onClose();
  };

  const handleOpen = async () => {
    if (pending.current || !address.trim() || !isSelectableNaviApp(selected)) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const attempted = await openNavi(selected, address, controller.signal);
      if (controller.signal.aborted) return;
      if (!attempted) {
        setError("앱을 열지 못했습니다. 다른 앱을 선택해 주세요.");
        return;
      }
      rememberLastNaviApp(userId, selected);
      onClose();
    } catch {
      if (!controller.signal.aborted) setError("앱을 열지 못했습니다. 설치 상태를 확인하거나 다른 앱을 선택해 주세요.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  };

  return (
    <Modal open onClose={close} dense>
      <div data-testid="navi-app-picker">
        <h2 className="text-lg font-bold leading-tight text-gray-900">네비 앱 선택</h2>
        {showAddress ? (
          <p
            data-testid="navi-app-address"
            className="mt-1 text-[14px] font-bold leading-snug text-gray-900 [overflow-wrap:anywhere]"
          >
            {address}
          </p>
        ) : null}
        <p className="mt-px text-[11px] font-medium leading-tight text-[#EA580C]">
          미설치 앱은 다운로드 후 이용해 주세요.
        </p>

        <div className="mt-2 flex flex-col gap-[3px]" role="group" aria-label="네비 앱">
          {SELECTABLE_NAVI_APPS.map((app) => {
            const isSelected = selected === app.id;
            // 기존 780×112 배너에서 아이콘만 36×36에 맞춰 표시. 앱명은 접근 가능한 실제 텍스트.
            const center = app.iconCenterX ?? 390;
            return (
              <button
                key={app.id}
                type="button"
                disabled={busy}
                aria-pressed={isSelected}
                onClick={() => { setSelected(app.id); setError(""); }}
                className={[
                  "flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#3182F6]",
                  isSelected ? "border-[#3182F6] bg-[#EFF6FF]" : "border-gray-200 bg-white",
                  busy ? "opacity-70" : "active:scale-[0.99]",
                ].join(" ")}
              >
                <span
                  data-testid={`navi-icon-${app.id}`}
                  aria-hidden
                  className="h-9 w-9 shrink-0 rounded-lg bg-no-repeat"
                  style={{
                    backgroundImage: `url("${app.image}")`,
                    backgroundSize: "250.714px 36px",
                    backgroundPosition: `${18 - center * 36 / 112}px center`,
                  }}
                />
                <span className="min-w-0 flex-1 text-[15px] font-bold text-gray-900">{app.label}</span>
                <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  className={`h-5 w-5 shrink-0 ${isSelected ? "text-[#3182F6]" : "text-gray-300"}`}>
                  <circle cx="12" cy="12" r="9"/>
                  {isSelected ? <path strokeLinecap="round" strokeLinejoin="round" d="m8 12 2.5 2.5L16 9"/> : null}
                </svg>
              </button>
            );
          })}
        </div>

        {error ? <p role="alert" className="mt-2 text-[12px] font-semibold leading-tight text-red-600">{error}</p> : null}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" className="!min-h-11 !rounded-xl !py-2" onClick={close}>취소</Button>
          <Button className="!min-h-11 !rounded-xl !py-2" disabled={busy || !address.trim()} onClick={() => void handleOpen()}>
            {busy ? "연결 중…" : "연결하기"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
