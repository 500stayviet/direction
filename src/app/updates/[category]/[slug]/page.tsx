import { notFound } from "next/navigation";
import { UpdateDetail } from "@/components/HomeUpdatesCarousel";
import { isUpdateCategory } from "@/lib/homeUpdates";
import { getPublicUpdate } from "@/lib/serverHomeUpdates";

export default async function UpdateDetailPage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>;
}) {
  const { category, slug } = await params;
  if (!isUpdateCategory(category)) notFound();
  const found = await getPublicUpdate(category, slug);
  if (!found) notFound();
  return <UpdateDetail item={found.item} related={found.related} />;
}
