import { PhoneLink } from "@/components/PhoneLink";
import { detailLabelBadgeClass } from "@/components/DetailDealBadge";
import { formatPhone } from "@/lib/format";

/** 상세 전용 주소·전화 버튼 — 고객 상세 번호 버튼과 같은 흰 배경·청록 테두리 */
export const detailContactBox =
  "relative !flex !min-h-[48px] !w-full !items-center !justify-center !rounded-xl !border-[1.5px] !border-[#0E7490] !bg-white !px-2 !pb-1.5 !pt-2.5 !text-[#0E7490] active:!bg-[#ECFEFF]";
export const detailContactLabel =
  `${detailLabelBadgeClass} absolute left-2 top-0 max-w-[90%] -translate-y-1/2 truncate`;
/** 누르면 일어나는 동작 문구 — 본문은 좌우 px-7 로 비워 가운데 정렬을 유지한다 */
export const detailContactAction =
  "absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold leading-none";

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
      <span className="flex w-full min-w-0 flex-col items-center px-7 text-center">
        {phone ? (
          <span className="whitespace-nowrap text-[18px] font-extrabold tabular-nums tracking-tight">
            {formatPhone(phone)}
          </span>
        ) : (
          <span className="text-[13px] font-semibold text-gray-400">전화번호 미입력</span>
        )}
        {dong ? <span className="text-[11px] font-bold text-gray-500">{dong}</span> : null}
      </span>
      {phone ? <span className={detailContactAction}>전화</span> : null}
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
