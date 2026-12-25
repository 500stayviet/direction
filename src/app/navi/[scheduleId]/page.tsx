"use client";

import { visitAddressLabel, visitCanNavigate, visitContact, visitMapAddress, visitPriceLabel } from "@/lib/visitScheduleProperties";
import { agendaCustomerTitle, agendaCustomerContact } from "@/lib/scheduleAgenda";
import { propertyAddressView } from "@/lib/propertyRoomNo";
import { AppLoading } from "@/components/AppLoading";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PropertyBrief } from "@/components/PropertyBrief";
import { RouteSummaryCard } from "@/components/RouteSummaryCard";
import { NaviAppModal } from "@/components/NaviAppModal";
import { PhoneChip } from "@/components/PhoneLink";
import { StickyActionBar } from "@/components/StickyActionBar";
import { useNaviLaunch } from "@/hooks/useNaviLaunch";
import { useCustomersList } from "@/hooks/useEntityList";
import { useLiveVisitSchedule } from "@/hooks/useLiveVisitSchedule";
import { getScheduleById } from "@/lib/storage";
import type { Property, PropertyWithUnit, Schedule } from "@/lib/types";

export default function FieldLeadPage() {
  const params = useParams<{ scheduleId: string }>();
  const router = useRouter();
  const [stored, setSchedule] = useState<Schedule | null>(null);
  const live = useLiveVisitSchedule();
  const schedule = useMemo(() => (stored ? live(stored) : null), [stored, live]);
  const { items: customers } = useCustomersList();
  const customer = schedule?.customerId
    ? customers.find((c) => c.id === schedule.customerId) ?? null
    : null;
  const [step, setStep] = useState(0);
  const { launch, pendingAddress, modalOpen, closeModal } = useNaviLaunch();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found = await getScheduleById(params.scheduleId);
      if (cancelled) return;
      if (!found || found.properties.length === 0) {
        router.replace("/schedules");
        return;
      }
      setSchedule(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [params.scheduleId, router]);

  const property = schedule?.properties[step];
  const nextProperty = schedule?.properties[step + 1];
  const leg = useMemo(() => {
    if (!schedule) return null;
    return schedule.routeSummary.find((r) => r.fromIndex === step) ?? null;
  }, [schedule, step]);

  if (!schedule || !property) {
    return (
      <AppLoading/>
    );
  }

  const contact = agendaCustomerContact(schedule, customer);
  // 지도에는 지번까지의 기본 주소만 넘기고, 건물명·동·호는 표시용 세부로만 쓴다.
  const briefOf = (p: Property): Property => {
    const view = propertyAddressView(p as PropertyWithUnit);
    return { ...p, address: view.base, buildingName: view.detail, roomNo: "" };
  };

  const goNextWithNavi = () => {
    if (!nextProperty) return;
    if (visitCanNavigate(nextProperty)) launch(visitMapAddress(nextProperty));
    setStep((s) => s + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openCurrentNavi = () => {
    if (visitCanNavigate(property)) launch(visitMapAddress(property));
  };

  return (
    <main>
      <PageHeader
        title={`${step + 1}번 매물`}
        backHref="/schedules"
        subtitle={`${agendaCustomerTitle(contact.name,contact.phone)} · ${step + 1}/${schedule.properties.length}`}
      />

      <div className="mb-3 flex gap-1.5">
        {schedule.properties.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setStep(i)}
            className={[
              "h-1.5 flex-1 rounded-full transition-all duration-150",
              i === step ? "bg-[#3182F6]" : i < step ? "bg-blue-200" : "bg-gray-200",
            ].join(" ")}
            aria-label={`${i + 1}번 매물`}
          />
        ))}
      </div>

      {contact.show && (
        <Card className="mb-3 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-gray-500">현장 고객</p>
              <p className="truncate font-bold">{agendaCustomerTitle(contact.name,contact.phone)}</p>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <span className="shrink-0 text-[12px] font-semibold text-gray-500">
                고객
              </span>
              <PhoneChip
                phone={contact.phone}
                emptyLabel="전화번호 미입력"
                emptyClassName="!text-[10px] !font-semibold"
                className="!ml-0 !px-1.5 !py-1 !text-[20px] sm:!text-[18px]"
              />
            </div>
          </div>
        </Card>
      )}

      <div className="space-y-3">
        {property.visitScheduleOnly?<Card><p className="text-sm font-bold text-[#3182F6]">{property.arriveTime||"시간 미정"}</p><p className="font-semibold">{visitAddressLabel(property)}</p>{visitPriceLabel(property)?<p className="text-sm text-slate-600">{visitPriceLabel(property)}</p>:null}{!visitCanNavigate(property)?<p className="text-xs text-orange-600">정확한 주소 입력 후 네비를 사용할 수 있습니다.</p>:null}{property.hasPartnerAgency?<p className="text-sm">공동중개 · {property.partnerAgency.name}</p>:null}{visitContact(property)?<PhoneChip phone={visitContact(property)}/>:null}{property.notes?<p className="text-sm whitespace-pre-wrap">{property.notes}</p>:null}</Card>:<PropertyBrief index={step} property={briefOf(property)} showArriveTime />}

        <Button variant="outline" fullWidth disabled={!visitCanNavigate(property)} onClick={openCurrentNavi}>
          📍 현재 매물 네비 열기
        </Button>

        {leg && <RouteSummaryCard summary={leg} />}
      </div>

      <StickyActionBar aboveTab={false}>
        {nextProperty ? (
          <Button fullWidth size="lg" onClick={goNextWithNavi}>
            {step + 2}번 매물 {visitCanNavigate(nextProperty)?"네비 시작하기":"보기"}
          </Button>
        ) : (
          <Button
            fullWidth
            size="lg"
            variant="secondary"
            onClick={() => router.push("/")}
          >
            현장 리드 완료
          </Button>
        )}
      </StickyActionBar>

      <NaviAppModal
        open={modalOpen}
        address={pendingAddress ?? ""}
        onClose={closeModal}
      />
    </main>
  );
}
