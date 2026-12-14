import { notFound } from "next/navigation";
import { UpdateDetail } from "@/components/HomeUpdatesCarousel";
import { findUpdate } from "@/lib/homeUpdates";
import { getPublicHomeUpdates } from "@/lib/serverHomeUpdates";

export default async function UpdateDetailPage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>;
}) {
  const { category, slug } = await params;
  const item = findUpdate(category, slug, await getPublicHomeUpdates());
  if (!item) notFound();
  return <UpdateDetail item={item} />;
}
