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
/** 버튼 바깥 오른쪽 위 안내 — 버튼에 붙인다. 윗선 이름표와는 좌우로 나뉜다 */
export const detailContactHint =
  "mb-0.5 block text-right text-[10px] font-medium leading-tight text-orange-600";

/** 고객·매물 상세 전용 — 왼쪽 윗선에 역할 이름표, 가운데에 전화번호 */
export function DetailPhoneRow({
  role,
  dong,
  phone,
  outerHint = false,
}: {
  role: string;
  dong?: string;
  phone?: string;
  /** 버튼 안 «전화» 대신 바깥 오른쪽 위에 안내 문구 표시 */
  outerHint?: boolean;
}) {
  const content = (
    <>
      {/* 안내가 붙는 행은 긴 상호가 안내 쪽으로 넘어가지 않게 줄인다 */}
      <span className={`${detailContactLabel}${outerHint && phone ? " !max-w-[calc(100%-10rem)]" : ""}`} title={role}>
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
      {phone && !outerHint ? <span className={detailContactAction}>전화</span> : null}
    </>
  );
  const link = phone ? (
    <PhoneLink
      phone={phone}
      showIcon={false}
      className={detailContactBox}
    >
      {content}
    </PhoneLink>
  ) : null;
  if (link && outerHint) {
    return (
      <div>
        <span className={detailContactHint}>아래 번호를 누르면 전화앱으로 이동</span>
        {link}
      </div>
    );
  }
  return link ? (
    link
  ) : (
    <div className="relative flex min-h-[48px] w-full items-center justify-center rounded-xl border border-gray-200 bg-white px-2 pb-1.5 pt-2.5">
      {content}
    </div>
  );
}
