"use client";

import { useEffect, useState } from "react";
import { createEmptyProperty } from "@/lib/constants";
import { readVisitRegistrationListings } from "@/lib/storage";
import { visitAddressLabel } from "@/lib/visitScheduleProperties";
import { visitRegistrationCandidates, visitRegistrationPreview } from "@/lib/visitPropertyRegistration";
import type { ListedProperty, Property } from "@/lib/types";

const labels: Record<string, string> = {
  contacts: "연락처", partnerName: "상호", partnerDong: "중개사무소 동", partnerPhone: "연락처",
  address: "주소", roomType: "유형", roomCount: "방 수", bathroomCount: "화장실 수",
  usableArea: "평형", buildingKind: "건물 종류", dealType: "거래", deposit: "보증금",
  monthlyRent: "월세", moveIn: "입주 가능일", loan: "대출", insurance: "전세보증보험",
  parking: "주차", elevator: "엘리베이터", options: "옵션",
};

export function VisitPropertyRegistration({ visit, userId }: { visit: Property; userId: string }) {
  const [empty] = useState(createEmptyProperty);
  const [attempt, setAttempt] = useState(0);
  const [list, setList] = useState<ListedProperty[] | null>();
  useEffect(() => {
    let active = true;
    void readVisitRegistrationListings(userId).then(
      rows => { if (active) setList(rows); },
      () => { if (active) setList(null); }
    );
    return () => { active = false; };
  }, [userId, attempt]);

  const preview = visitRegistrationPreview(visit, empty);
  if (!preview) return null;
  const { draft, missing, unitError } = preview;
  const needed = [...new Set(missing.map(key =>
    key === "deposit" && draft.dealType === "매매" ? "매매가" : labels[key] ?? key
  ))];
  const candidates = list ? visitRegistrationCandidates(draft, list) : [];
  return (
    <section aria-label="내 매물 등록 전 확인" className="space-y-2 break-keep rounded-xl bg-slate-50 p-3 text-[13px] leading-5 text-slate-700 [overflow-wrap:anywhere]">
      <h3 className="font-semibold text-slate-900">내 매물 등록 전 확인</h3>
      {needed.length ? <p>추가 정보 · {needed.join(" · ")}</p> : null}
      {unitError ? <p>{unitError}</p> : null}
      {list === undefined ? <p role="status">기존 매물을 확인하고 있어요.</p>
        : list === null ? (
          <div role="alert">
            <p>기존 매물을 모두 확인하지 못했어요.</p>
            <button type="button" className="min-h-11 font-semibold text-[#1D62C9]"
              onClick={() => { setList(undefined); setAttempt(n => n + 1); }}>다시 확인</button>
          </div>
        ) : !draft.address ? <p>주소를 입력하면 기존 매물을 확인해요.</p>
        : candidates.length ? (
          <>
            <p className="font-semibold">같은 매물인지 확인해 주세요.</p>
            <ul className="space-y-1">
              {candidates.map(row => {
                const owner = row.ownerUserId || row.createdBy;
                const origin = !owner ? "기존 매물" : owner === userId ? "내 매물" : "팀원 매물";
                return <li key={row.id}>{[origin, visitAddressLabel(row), row.dealType].filter(Boolean).join(" · ")}</li>;
              })}
            </ul>
          </>
        ) : <p>일치하는 매물 후보가 없어요.</p>}
      <p className="text-slate-500">일정을 저장한 뒤 정보를 확인하면 비공개로 등록해요. 기존 매물은 바뀌지 않아요.</p>
    </section>
  );
}
