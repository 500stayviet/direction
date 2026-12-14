import { notFound } from "next/navigation";
import { UpdatesList } from "@/components/HomeUpdatesCarousel";
import { isUpdateCategory } from "@/lib/homeUpdates";
import { getPublicHomeUpdates } from "@/lib/serverHomeUpdates";

export default async function UpdatesPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!isUpdateCategory(category)) notFound();
  const items = await getPublicHomeUpdates();
  return <UpdatesList key={category} category={category} items={items} />;
}
