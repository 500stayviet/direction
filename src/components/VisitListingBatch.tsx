"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PropertyRegistrationFlow } from "@/components/PropertyRegistrationFlow";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { peekCurrentUser } from "@/lib/auth";
import { assertVisitRegistrationSource, readVisitRegistrationListings, upsertListedProperty } from "@/lib/storage";
import { propertyUnitError } from "@/lib/registrationReview";
import { visitAddressLabel } from "@/lib/visitScheduleProperties";
import { isDirectVisitProperty, ownsVisitDraft, visitListingCheck, visitListingDraft,
  visitListingId, visitRegistrationPreview } from "@/lib/visitPropertyRegistration";
import { saveVisitLink } from "@/lib/visitPropertyLinkSave";
import type { ListedProperty, Property, Schedule } from "@/lib/types";

type Props = { schedule: Schedule; ids: string[]; userId: string; onClose: () => void };
type Entry = { visit: Property; id: string; saved?: ListedProperty; skipped?: boolean; unlinked?: boolean };

export function VisitListingBatch({ schedule, ids, userId, onClose }: Props) {
  const [rows, setRows] = useState<Entry[]>();
  const [selected, setSelected] = useState<Entry>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  // 연결 저장은 한 번에 하나씩 한다(같은 일정을 고친다)
  const linking = useRef(Promise.resolve());
  const link = useCallback((visitId: string, saved: ListedProperty) => {
    const done = linking.current.then(() => saveVisitLink(schedule.id, visitId, saved))
      .then(() => true, () => false);
    linking.current = done.then(() => undefined);
    return done.then(ok => setRows(prev => prev?.map(row => row.visit.id === visitId ? { ...row, unlinked: !ok } : row)));
  }, [schedule.id]);
  useEffect(() => {
    let active = true;
    async function load() {
      if (!ownsVisitDraft(userId, schedule)) throw new Error();
      const listings = await readVisitRegistrationListings(userId);
      if (!listings) throw new Error();
      const visits = schedule.properties.filter(v => ids.includes(v.id));
      const entries = (await Promise.all(visits.map(async visit => {
        const id = await visitListingId(userId, schedule.id, visit.id);
        const saved = listings.find(p => p.id === id && p.ownerUserId === userId);
        // 방금 연결한 칸도 "등록 완료"로 남겨 둔다
        return isDirectVisitProperty(visit) || visit.listedFromId === id ? { visit, id, saved } : null;
      }))).filter(entry => entry !== null);
      if (!active) return;
      setRows(prev => entries.map(entry => ({ ...entry, skipped: prev?.find(row => row.id === entry.id)?.skipped })));
      // 전에 등록만 하고 잇지 못한 칸
      for (const entry of entries) if (entry.saved && isDirectVisitProperty(entry.visit)) void link(entry.visit.id, entry.saved);
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId, schedule, ids, attempt, link]);

  if (selected) return <VisitListingReview entry={selected} userId={userId} scheduleId={schedule.id}
    onClose={saved => {
      if (saved) {
        setRows(prev => prev?.map(row => row.id === selected.id ? { ...row, saved } : row));
        void link(selected.visit.id, saved);
      }
      setSelected(undefined);
    }} />;

  return <main className="space-y-3 break-keep">
    <h1 className="text-lg font-bold">내 매물 등록</h1>
    <p className="text-sm text-slate-600">일정은 저장됐어요. 부족한 정보를 채우고 확인한 매물만 비공개로 등록하고 일정과 연결해요. 나중에 일정 상세에서 이어갈 수 있어요.</p>
    {failed ? <div role="alert">기존 매물을 확인하지 못했어요.
      <Button variant="secondary" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>다시 확인</Button>
    </div> : !rows ? <p role="status">기존 매물을 확인하고 있어요.</p> : rows.map(row =>
      <section key={row.id} className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm [overflow-wrap:anywhere]">
        <h2 className="font-bold">{visitAddressLabel(row.visit)}</h2>
        {row.saved ? <>
          <Link className="flex min-h-11 items-center font-bold text-[#1D62C9]" href={"/properties/" + encodeURIComponent(row.id)}>등록 완료 · 매물 보기</Link>
          {row.unlinked ? <div role="alert" className="space-y-1 text-orange-600">일정과 연결하지 못했어요.
            <Button variant="secondary" onClick={() => void link(row.visit.id, row.saved!)}>다시 연결</Button></div> : null}
        </>
          : <div className="flex items-center gap-2">
            {!row.skipped && <Button variant="secondary" onClick={() => setRows(rows.map(r => r === row ? { ...r, skipped: true } : r))}>건너뛰기</Button>}
            <Button onClick={() => setSelected(row)}>{row.skipped ? "다시 확인" : "정보 확인"}</Button>
          </div>}
      </section>)}
    <Button fullWidth variant="secondary" onClick={onClose}>일정으로 돌아가기</Button>
  </main>;
}

function VisitListingReview({ entry, userId, scheduleId, onClose }: {
  entry: Entry; userId: string; scheduleId: string; onClose: (saved?: ListedProperty) => void;
}) {
  const [preview] = useState(() => visitRegistrationPreview(entry.visit)!);
  const [draft, setDraft] = useState<Property>(preview.draft);
  const [duplicates, setDuplicates] = useState<ReturnType<typeof visitListingCheck>>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function register(separate = false) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError("");
    setDuplicates(undefined);
    try {
      const issue = propertyUnitError(draft);
      if (issue) throw new Error(issue);
      await assertVisitRegistrationSource(userId, scheduleId, entry.visit.id);
      const check = visitListingCheck(await readVisitRegistrationListings(userId), userId, entry.id, draft);
      if (!mounted.current || userId !== peekCurrentUser()?.id) return;
      if (check.saved) return onClose(check.saved);
      if (check.matches.length && !(separate && check.canSeparate &&
          check.matches.every(m => duplicates?.matches.some(p => p.id === m.id && p.dealType === m.dealType)))) {
        setDuplicates(check);
        return;
      }
      const item = visitListingDraft(draft, entry.id, new Date().toISOString());
      try {
        await upsertListedProperty(item, { createForVisit: userId });
      } catch (cause) {
        // 응답이 유실되거나 다른 탭의 INSERT가 먼저 끝났으면 저장한 원본을 확인한다.
        const found = (await readVisitRegistrationListings(userId))?.find(row =>
          row.id === entry.id && row.ownerUserId === userId);
        if (!found) throw cause;
        if (mounted.current) onClose(found);
        return;
      }
      if (mounted.current) onClose(item);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error && e.message.includes("permanently deleted")
        ? "이미 삭제한 매물이에요. 다시 등록하지 않았어요."
        : "등록을 확인하지 못했어요. 일정은 그대로예요. 연결과 기존 매물을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return <main>
    <PropertyRegistrationFlow property={draft} onChange={setDraft} structuredAddress
      visitReview={preview} saving={saving} registerLabel="비공개로 등록"
      onRegister={() => void register()} onExit={() => onClose()}
      header={<div className="flex items-center justify-between gap-2 text-sm">
        <h1 className="font-bold">내 매물 등록</h1>
        <button className="min-h-11 font-bold text-slate-600" disabled={saving} onClick={() => onClose()}>나중에 하기</button>
      </div>} />
    <Modal open={!!duplicates} title="기존 매물을 확인해 주세요" dense onClose={() => setDuplicates(undefined)}>
      {duplicates?.matches.map(m => <Link key={m.id} href={"/properties/" + encodeURIComponent(m.id)}
        className="flex min-h-11 items-center text-sm font-bold text-[#1D62C9] [overflow-wrap:anywhere]">
        {m.ownerUserId === userId ? "내 매물" : "팀원 매물"} · {visitAddressLabel(m)} · {m.dealType} 보기
      </Link>)}
      <Button variant="secondary" fullWidth onClick={() => setDuplicates(undefined)}>돌아가기</Button>
      {duplicates?.canSeparate && <Button fullWidth disabled={saving} onClick={() => void register(true)}>다른 거래로 별도 등록</Button>}
    </Modal>
    <Modal open={!!error} title="매물 등록 확인" dense onClose={() => setError("")}>
      <p role="alert" className="mb-3 text-sm">{error}</p>
      <Button fullWidth onClick={() => setError("")}>확인</Button>
    </Modal>
  </main>;
}
