import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice } from "@/lib/format";
import { ArrowUp, ArrowDown, Target, Zap, BarChart3, Magnet } from "lucide-react";

interface KeyLevelsProps {
  levelsData: any;
  spotPrice: number;
  isLoading: boolean;
}

interface LevelItem {
  label: string;
  value: number | null;
  icon: any;
  color: string;
}

export function KeyLevels({ levelsData, spotPrice, isLoading }: KeyLevelsProps) {
  if (isLoading) {
    return (
      <Card className="p-4 border-card-border">
        <Skeleton className="h-4 w-24 mb-3" />
        <div className="flex flex-wrap gap-2">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-8 w-32" />)}
        </div>
      </Card>
    );
  }

  if (!levelsData) return null;

  const levels: LevelItem[] = [
    { label: "Call Wall", value: levelsData.call_wall, icon: ArrowUp, color: "text-green-500" },
    { label: "Put Wall", value: levelsData.put_wall, icon: ArrowDown, color: "text-red-500" },
    { label: "Max +Gamma", value: levelsData.max_positive_gamma, icon: BarChart3, color: "text-green-400" },
    { label: "Max -Gamma", value: levelsData.max_negative_gamma, icon: BarChart3, color: "text-red-400" },
    { label: "Highest OI", value: levelsData.highest_oi_strike, icon: Target, color: "text-blue-400" },
    { label: "0DTE Magnet", value: levelsData.zero_dte_magnet, icon: Magnet, color: "text-amber-400" },
  ];

  return (
    <Card className="p-4 border-card-border">
      <div className="flex items-center gap-2 mb-3">
        <Zap className="h-4 w-4 text-amber-400" />
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Key Levels</h2>
      </div>
      <div className="flex flex-wrap gap-2">
        {levels.map((level) => {
          if (!level.value) return null;
          const Icon = level.icon;
          const aboveSpot = spotPrice ? level.value > spotPrice : false;
          return (
            <div
              key={level.label}
              className="flex items-center gap-2 bg-muted/50 rounded-md px-3 py-1.5 border border-border/50"
              data-testid={`level-${level.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              <Icon className={`h-3.5 w-3.5 ${level.color}`} />
              <span className="text-xs text-muted-foreground">{level.label}</span>
              <span className="font-mono text-sm font-medium tabular-nums">{formatPrice(level.value)}</span>
              {spotPrice ? (
                <span className={`text-[10px] font-mono tabular-nums ${aboveSpot ? "text-green-500" : "text-red-500"}`}>
                  {aboveSpot ? "▲" : "▼"}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
