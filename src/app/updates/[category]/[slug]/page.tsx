import { notFound } from "next/navigation";
import { UpdateDetail } from "@/components/HomeUpdatesCarousel";
import { findUpdate } from "@/lib/homeUpdates";

export default async function UpdateDetailPage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>;
}) {
  const { category, slug } = await params;
  const item = findUpdate(category, slug);
  if (!item) notFound();
  return <UpdateDetail item={item} />;
}
