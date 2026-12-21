export function AgendaCustomerName({ name, linked }: { name: string; linked: boolean }) {
  if (!linked) return <>{name}</>;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
      <span className="min-w-0 break-keep [overflow-wrap:anywhere]">{name}</span>
      <span className="shrink-0 whitespace-nowrap rounded-md border border-[#BFD3EA] bg-[#EEF4FC] px-1.5 py-0.5 text-[11px] font-bold leading-snug text-[#2B5C99]">
        내 고객
      </span>
    </span>
  );
}
