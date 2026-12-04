import { SourceProvenanceChips } from "../ui/SourceSelector";
import type { SourceProvenance } from "../../lib/types";

interface Props {
  sources: SourceProvenance[];
  className?: string;
}

/**
 * One provenance strip per panel. The numbers in a panel are only as good as
 * the sources behind them, so every panel says where they came from instead of
 * showing them only once for the whole page.
 */
export function ProvenanceRow({ sources, className }: Props) {
  if (sources.length === 0) return null;
  return (
    <div className={className}>
      <SourceProvenanceChips sources={sources} />
    </div>
  );
}
