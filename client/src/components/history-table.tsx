import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatCompactCurrency, formatDate } from "@/lib/format";

interface HistoryTableProps {
  symbol: string;
}

interface SnapshotRow {
  id: number;
  symbol: string;
  snapshotDate: string;
  netGex: number | null;
  gammaFlip: number | null;
  underlyingPrice: number | null;
  createdAt: string;
}

export function HistoryTable({ symbol }: HistoryTableProps) {
  const { data: history, isLoading } = useQuery<SnapshotRow[]>({
    queryKey: ["/api/history", symbol],
    queryFn: async ({ queryKey }) => {
      const { apiRequest } = await import("@/lib/queryClient");
      const res = await apiRequest("GET", `/api/history/${queryKey[1]}`);
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <Card className="p-4 bg-card border-border">
        <Skeleton className="h-3 w-36 mb-4" />
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </Card>
    );
  }

  if (!history?.length) {
    return (
      <Card className="p-4 bg-card border-border" data-testid="history-empty">
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">
          Historical Snapshots
        </h3>
        <p className="text-sm text-muted-foreground">
          No historical snapshots yet. Data is cached daily when you fetch GEX data.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-4 bg-card border-border" data-testid="history-table">
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">
        Historical Snapshots
      </h3>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="text-xs text-muted-foreground font-medium">Date</TableHead>
              <TableHead className="text-xs text-muted-foreground font-medium">Symbol</TableHead>
              <TableHead className="text-xs text-muted-foreground font-medium text-right">Price</TableHead>
              <TableHead className="text-xs text-muted-foreground font-medium text-right">Gamma Flip</TableHead>
              <TableHead className="text-xs text-muted-foreground font-medium text-right">Net GEX</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {history.map((row) => (
              <TableRow key={row.id} className="border-border" data-testid={`history-row-${row.id}`}>
                <TableCell className="font-mono tabular-nums text-sm">
                  {formatDate(row.snapshotDate)}
                </TableCell>
                <TableCell className="text-sm font-medium">{row.symbol}</TableCell>
                <TableCell className="font-mono tabular-nums text-sm text-right">
                  {formatCurrency(row.underlyingPrice)}
                </TableCell>
                <TableCell className="font-mono tabular-nums text-sm text-right text-amber-500">
                  {formatCurrency(row.gammaFlip)}
                </TableCell>
                <TableCell className={`font-mono tabular-nums text-sm text-right ${
                  row.netGex != null ? (row.netGex > 0 ? "text-emerald-500" : "text-red-500") : ""
                }`}>
                  {formatCompactCurrency(row.netGex)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
