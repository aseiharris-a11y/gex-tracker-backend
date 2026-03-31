import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatGex } from "@/lib/format";
import { History } from "lucide-react";

interface HistoryTableProps {
  snapshots: any[];
  isLoading: boolean;
}

export function HistoryTable({ snapshots, isLoading }: HistoryTableProps) {
  if (isLoading) {
    return (
      <Card className="p-4 border-card-border">
        <Skeleton className="h-4 w-36 mb-3" />
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
        </div>
      </Card>
    );
  }

  if (!snapshots || snapshots.length === 0) {
    return (
      <Card className="p-4 border-card-border">
        <div className="flex items-center gap-2 mb-3">
          <History className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">History</h2>
        </div>
        <p className="text-sm text-muted-foreground">No snapshots yet. Data is cached each time you fetch.</p>
      </Card>
    );
  }

  return (
    <Card className="p-4 border-card-border">
      <div className="flex items-center gap-2 mb-3">
        <History className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Daily Snapshots ({snapshots.length})
        </h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="table-history">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground uppercase tracking-wide">
              <th className="text-left py-2 pr-4 font-medium">Date</th>
              <th className="text-left py-2 pr-4 font-medium">Symbol</th>
              <th className="text-right py-2 pr-4 font-medium">Spot Price</th>
              <th className="text-right py-2 pr-4 font-medium">Gamma Flip</th>
              <th className="text-right py-2 pr-4 font-medium">Net GEX</th>
              <th className="text-right py-2 font-medium">Regime</th>
            </tr>
          </thead>
          <tbody>
            {snapshots.map((snap: any) => {
              const price = snap.underlyingPrice ? parseFloat(snap.underlyingPrice) : null;
              const flip = snap.gammaFlip ? parseFloat(snap.gammaFlip) : null;
              const gex = snap.netGex ? parseFloat(snap.netGex) : null;
              const isPositive = price && flip ? price > flip : null;
              return (
                <tr key={snap.id} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                  <td className="py-2 pr-4 font-mono text-xs tabular-nums">{snap.snapshotDate}</td>
                  <td className="py-2 pr-4 font-semibold">{snap.symbol}</td>
                  <td className="py-2 pr-4 text-right font-mono tabular-nums">
                    {price ? formatPrice(price) : "—"}
                  </td>
                  <td className="py-2 pr-4 text-right font-mono tabular-nums text-amber-400">
                    {flip ? formatPrice(flip) : "—"}
                  </td>
                  <td className={`py-2 pr-4 text-right font-mono tabular-nums ${gex && gex >= 0 ? "text-green-500" : "text-red-500"}`}>
                    {gex ? formatGex(gex) : "—"}
                  </td>
                  <td className="py-2 text-right">
                    {isPositive !== null ? (
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                        isPositive ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isPositive ? "bg-green-500" : "bg-red-500"}`} />
                        {isPositive ? "Positive" : "Negative"}
                      </span>
                    ) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
