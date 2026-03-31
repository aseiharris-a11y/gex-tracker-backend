import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";

interface KeyLevelsProps {
  levelsData: any;
  isLoading: boolean;
}

interface LevelItem {
  label: string;
  value: number | null | undefined;
  color: string;
}

export function KeyLevels({ levelsData, isLoading }: KeyLevelsProps) {
  if (isLoading) {
    return (
      <Card className="p-4 bg-card border-border">
        <Skeleton className="h-3 w-24 mb-3" />
        <div className="flex flex-wrap gap-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-8 w-32" />
          ))}
        </div>
      </Card>
    );
  }

  if (!levelsData) return null;

  const levels: LevelItem[] = [
    {
      label: "Call Wall",
      value: levelsData.call_wall,
      color: "bg-emerald-500/15 text-emerald-500 border-emerald-500/20",
    },
    {
      label: "Put Wall",
      value: levelsData.put_wall,
      color: "bg-red-500/15 text-red-500 border-red-500/20",
    },
    {
      label: "Max +Gamma",
      value: levelsData.max_positive_gamma,
      color: "bg-emerald-500/15 text-emerald-500 border-emerald-500/20",
    },
    {
      label: "Max -Gamma",
      value: levelsData.max_negative_gamma,
      color: "bg-red-500/15 text-red-500 border-red-500/20",
    },
    {
      label: "Highest OI",
      value: levelsData.highest_oi_strike,
      color: "bg-primary/15 text-primary border-primary/20",
    },
    {
      label: "0DTE Magnet",
      value: levelsData.zero_dte_magnet,
      color: "bg-amber-500/15 text-amber-500 border-amber-500/20",
    },
  ];

  const hasAnyData = levels.some((l) => l.value != null);
  if (!hasAnyData) return null;

  return (
    <Card className="p-4 bg-card border-border" data-testid="key-levels-panel">
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">
        Key Levels
      </h3>
      <div className="flex flex-wrap gap-2">
        {levels.map((level) =>
          level.value != null ? (
            <Badge
              key={level.label}
              variant="outline"
              className={`${level.color} border px-3 py-1.5 font-normal text-sm`}
              data-testid={`level-${level.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              <span className="text-xs opacity-70 mr-1.5">{level.label}</span>
              <span className="font-mono tabular-nums font-medium">
                {formatCurrency(level.value, 0)}
              </span>
            </Badge>
          ) : null
        )}
      </div>
    </Card>
  );
}
