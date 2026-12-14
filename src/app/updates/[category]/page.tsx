import { notFound } from "next/navigation";
import { UpdatesList } from "@/components/HomeUpdatesCarousel";
import { isUpdateCategory } from "@/lib/homeUpdates";

export default async function UpdatesPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!isUpdateCategory(category)) notFound();
  return <UpdatesList key={category} category={category} />;
}
