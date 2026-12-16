"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { formatCardAddress } from "@/lib/seoulRegions";

/** 단어/지번/동호수 중간 분리 방지. 한 단어가 화면보다 길 때만 내부에서 줄바꿈한다. */
export function PropertyAddressText({ text }: { text: string }) {
  const tokens = text.match(/(?:산|지하)\s+[^\s]+|[^\s]+/g) ?? [];
  return <>{tokens.map((token, index) => {
    const identifier = /^(?:산\s+|지하\s+)?(?:\d+(?:-\d+)?(?:번지)?|[0-9A-Za-z]+(?:동|호|층))$/.test(token);
    return <span key={index}>{index ? " " : ""}{identifier ? (
      <span className="inline-block max-w-full whitespace-normal align-top [overflow-wrap:anywhere]">{token}</span>
    ) : token}</span>;
  })}</>;
}

/** 인가된 내/팀 목록에서만 사용한다. 비공개 호실을 외부 매칭에 전달하지 않는다. */
export function PropertyListPlace({ place, done = false }: { place: string; done?: boolean }) {
  if (!place) return null;
  return <p data-testid="property-card-place" className={`min-w-0 break-keep text-[12.5px] font-bold leading-[1.2] [overflow-wrap:anywhere] max-[340px]:text-[12px] ${done ? "text-gray-500" : "text-gray-700"}`}><PropertyAddressText text={place}/></p>;
}

const ADDRESS_TEXT_CLASS = "min-w-0 break-keep text-[16px] font-extrabold leading-[1.2] max-[340px]:text-[15px] [overflow-wrap:anywhere]";
function addressLabel(address?: string | null) {
  return formatCardAddress(propertyListBaseAddress(address) || (address ?? "").trim()) || "주소 미입력";
}

/** 카드 본문 주소는 표시하고 네비는 별도 액션에서 연다. */
export function PropertyListAddress({
  address,
  done = false,
  inline = false,
  listCard = false,
}: {
  address?: string | null;
  done?: boolean;
  inline?: boolean;
  listCard?: boolean;
}) {
  const label = addressLabel(address);
  return (
    <p
      data-testid="property-card-address"
      title={label}
      className={`${listCard ? "min-w-0 break-keep text-[17px] font-extrabold leading-[1.15] [overflow-wrap:anywhere]" : ADDRESS_TEXT_CLASS} ${inline ? "inline-block max-w-full align-top" : "block w-full"} ${done ? "text-gray-500" : "text-gray-900"}`}
    >
      <PropertyAddressText text={label} />
    </p>
  );
}

/** 실제 글자 폭과 액션 폭이 동시에 들어갈 때만 주소 첫 줄 옆으로 올린다.
 * SSR/측정 전에는 전폭 주소로 안전하게 렌더하고, 글꼴/화면 변화에도 다시 계산한다.
 */
export function PropertyCardAddressActions({ address, done = false, actions, children }: {
  address?: string | null; done?: boolean;
  actions: ReactNode; children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(false);
  const label = addressLabel(address);
  useLayoutEffect(() => {
    const element = root.current, marker = measure.current, buttons = controls.current;
    if (!element || !marker || !buttons) return;
    const update = () => {
      const width = buttons.getBoundingClientRect().width;
      setTop(width > 0 && marker.getBoundingClientRect().width + width + 6 <= element.clientWidth);
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    observer?.observe(marker);
    observer?.observe(buttons);
    window.addEventListener("resize", update);
    return () => { observer?.disconnect(); window.removeEventListener("resize", update); };
  }, [label]);
  const action = <div key="actions" ref={controls} data-testid="property-card-actions"
    className="float-right ml-1 flex items-start">{actions}</div>;
  const heading = <PropertyListAddress key="address" address={address} done={done} inline={top} />;
  return <div ref={root} data-testid="property-card-address-layout" data-actions-top={top ? "true" : "false"} className="relative flow-root min-w-0 leading-none">
    <span aria-hidden="true" className="pointer-events-none invisible absolute inset-0 overflow-hidden">
      <span ref={measure} data-label={label} className={`${ADDRESS_TEXT_CLASS} inline-block w-max whitespace-nowrap before:content-[attr(data-label)]`} />
    </span>
    {top ? [action, heading] : [heading, action]}
    <div className="min-w-0 space-y-px">{children}</div>
  </div>;
}
