import { PhoneLink, PhoneHandsetIcon } from "@/components/PhoneLink";
import { detailLabelBadgeClass } from "@/components/DetailDealBadge";
import { formatPhone } from "@/lib/format";

/** 상세 전용 주소·전화 버튼 — 고객 상세 번호 버튼과 같은 흰 배경·청록 테두리 */
export const detailContactBox =
  "relative !flex !min-h-[48px] !w-full !items-center !justify-center !rounded-xl !border-[1.5px] !border-[#0E7490] !bg-white !px-2 !pb-1.5 !pt-2.5 !text-[#0E7490] active:!bg-[#ECFEFF]";
export const detailContactLabel =
  `${detailLabelBadgeClass} absolute left-2 top-0 max-w-[90%] -translate-y-1/2 truncate`;

/** 고객·매물 상세 전용 — 왼쪽 윗선에 역할 이름표, 가운데에 전화번호 */
export function DetailPhoneRow({
  role,
  dong,
  phone,
}: {
  role: string;
  dong?: string;
  phone?: string;
}) {
  const content = (
    <>
      <span className={detailContactLabel} title={role}>
        {role}
      </span>
      <span className="flex min-w-0 flex-col items-center text-center">
        {phone ? (
          <span className="flex items-center gap-1.5">
            <PhoneHandsetIcon className="h-4 w-4" />
            <span className="whitespace-nowrap text-[18px] font-extrabold tabular-nums tracking-tight">
              {formatPhone(phone)}
            </span>
          </span>
        ) : (
          <span className="text-[13px] font-semibold text-gray-400">전화번호 미입력</span>
        )}
        {dong ? <span className="text-[11px] font-bold text-gray-500">{dong}</span> : null}
      </span>
    </>
  );
  return phone ? (
    <PhoneLink
      phone={phone}
      showIcon={false}
      className={detailContactBox}
    >
      {content}
    </PhoneLink>
  ) : (
    <div className="relative flex min-h-[48px] w-full items-center justify-center rounded-xl border border-gray-200 bg-white px-2 pb-1.5 pt-2.5">
      {content}
    </div>
  );
}
