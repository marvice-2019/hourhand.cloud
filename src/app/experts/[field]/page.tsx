import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { expertsMetadata, ExpertsView, type ExpertsSearchParams } from "@/components/experts/ExpertsView";
import { isListingField } from "@/lib/marketplace/fields";

// B35: one field of the directory, with its own title and description for search engines.
type Props = { params: Promise<{ field: string }>; searchParams: ExpertsSearchParams };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { field } = await params;
  return isListingField(field) ? expertsMetadata(field, searchParams) : {};
}

export default async function ExpertsFieldPage({ params, searchParams }: Props) {
  const { field } = await params;
  if (!isListingField(field)) notFound();
  return <ExpertsView field={field} searchParams={searchParams} />;
}
