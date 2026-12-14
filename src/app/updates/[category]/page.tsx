import { notFound } from "next/navigation";
import { LegalUpdatesList, UpdatesList } from "@/components/HomeUpdatesCarousel";
import { isUpdateCategory, isValidDate, parseLegalAgency, parseLegalStatus } from "@/lib/homeUpdates";
import { getLegalSourceStatus, getNewsPage, getLegalPage } from "@/lib/serverHomeUpdates";

export default async function UpdatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ before?: string | string[]; status?: string | string[]; agency?: string | string[] }>;
}) {
  const { category } = await params;
  if (!isUpdateCategory(category)) notFound();
  if (category === "legal") {
    const params = await searchParams;
    const status = parseLegalStatus(params.status);
    const agency = parseLegalAgency(params.agency);
    const [page, lastSuccessAt] = await Promise.all([getLegalPage(status, agency), getLegalSourceStatus()]);
    return <LegalUpdatesList key={JSON.stringify([status, agency])} status={status} agency={agency} initial={page} lastSuccessAt={lastSuccessAt} />;
  }
  const { before } = await searchParams;
  const cursor = isValidDate(before) ? before : undefined;
  const { items, nextBefore, lastSuccessAt } = await getNewsPage(cursor);
  return (
    <UpdatesList
      key={category}
      category={category}
      items={items}
      paging={{ before: cursor, nextBefore }}
      lastSuccessAt={lastSuccessAt}
    />
  );
}
