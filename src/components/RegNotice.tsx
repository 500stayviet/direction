import { RegIcon } from "@/components/RegIcons";

export type NoticeTone = "warn" | "done" | "mic" | "camera";

/** 고객 등록·수정 안내 창 위의 동그란 그림. 뜻은 아래 문구가 전달한다. */
export function NoticeIcon({ tone }: { tone: NoticeTone }) {
  const large = tone === "mic" || tone === "camera";
  return (
    <span
      aria-hidden="true"
      className={`mx-auto mb-[13px] flex shrink-0 items-center justify-center rounded-full border-[1.8px] ${
        large ? "h-9 w-9" : "h-[29px] w-[29px]"
      } ${tone === "warn" ? "border-[#FFDD95] text-[#FFDD95]" : "border-[#96EBCF] text-[#96EBCF]"}`}
    >
      {tone === "warn" ? (
        <span className="text-[18px] font-bold leading-none">!</span>
      ) : (
        <RegIcon name={tone === "done" ? "check" : tone} className={large ? "h-5 w-5" : "h-4 w-4"} strokeWidth={tone === "done" ? 2.4 : 1.8} />
      )}
    </span>
  );
}
