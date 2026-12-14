import { notFound } from "next/navigation";
import { UpdatesList } from "@/components/HomeUpdatesCarousel";
import { isUpdateCategory, isValidDate } from "@/lib/homeUpdates";
import { getLegalSourceStatus, getNewsPage, getPublicHomeUpdates } from "@/lib/serverHomeUpdates";

export default async function UpdatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const { category } = await params;
  if (!isUpdateCategory(category)) notFound();
  if (category === "legal") {
    const [items, lastSuccessAt] = await Promise.all([getPublicHomeUpdates(), getLegalSourceStatus()]);
    return <UpdatesList key={category} category={category} items={items} lastSuccessAt={lastSuccessAt} />;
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
