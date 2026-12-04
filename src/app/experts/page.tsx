import type { Metadata } from "next";
import { expertsMetadata, ExpertsView, type ExpertsSearchParams } from "@/components/experts/ExpertsView";

// B35: the public "find an expert" directory; hosts appear here only after switching it on under Dashboard > Your page.
type Props = { searchParams: ExpertsSearchParams };

export const generateMetadata = ({ searchParams }: Props): Promise<Metadata> => expertsMetadata(null, searchParams);

export default function ExpertsPage({ searchParams }: Props) {
  return <ExpertsView field={null} searchParams={searchParams} />;
}
