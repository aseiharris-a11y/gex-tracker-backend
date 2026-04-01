import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatGex, formatPercent } from "@/lib/format";
import { TrendingUp, TrendingDown, Activity, Crosshair, DollarSign, Gauge } from "lucide-react";

interface KpiCardsProps {
  gexData: any;
  levelsData: any;
  isLoading: boolean;
  barchartData?: { gamma_flip: number | null; call_wall: number | null; put_wall: number | null; iv: number | null } | null;
}

export function KpiCards({ gexData, levelsData, isLoading, barchartData }: KpiCardsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="p-4">
            <Skeleton className="h-3 w-20 mb-3" />
            <Skeleton className="h-6 w-28 mb-1" />
            <Skeleton className="h-3 w-16" />
          </Card>
        ))}
      </div>
    );
  }

  const spotPrice = gexData?.underlying_price || levelsData?.underlying_price || 0;
  const gammaFlip = gexData?.gamma_flip || levelsData?.gamma_flip || 0;
  const netGex = gexData?.net_gex || 0;
  const flipDistance = spotPrice && gammaFlip ? ((spotPrice - gammaFlip) / spotPrice) * 100 : 0;
  const isPositiveGamma = spotPrice > gammaFlip;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {/* Spot Price */}
      <Card className="p-4 border-card-border">
        <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
          <DollarSign className="h-3.5 w-3.5" />
          <span className="text-xs font-medium uppercase tracking-wide">Spot Price</span>
        </div>
        <div className="font-mono text-lg font-semibold tabular-nums" data-testid="text-spot-price">
          {spotPrice ? formatPrice(spotPrice) : "—"}
        </div>
      </Card>

      {/* Gamma Flip */}
      <Card className="p-4 border-card-border">
        <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
          <Crosshair className="h-3.5 w-3.5" />
          <span className="text-xs font-medium uppercase tracking-wide">Gamma Flip</span>
        </div>
        <div className="font-mono text-lg font-semibold tabular-nums" data-testid="text-gamma-flip">
          {gammaFlip ? formatPrice(gammaFlip) : "—"}
        </div>
        {spotPrice && gammaFlip ? (
          <div className={`text-xs font-mono tabular-nums mt-0.5 ${flipDistance >= 0 ? "text-green-500" : "text-red-500"}`}>
            {formatPercent(flipDistance)} from spot
          </div>
        ) : null}
        {barchartData?.gamma_flip ? (
          <div className="text-[10px] text-muted-foreground mt-1 font-mono" data-testid="text-barchart-flip">
            Barchart: {formatPrice(barchartData.gamma_flip)}
          </div>
        ) : null}
      </Card>

      {/* Net GEX */}
      <Card className="p-4 border-card-border">
        <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
          <Activity className="h-3.5 w-3.5" />
          <span className="text-xs font-medium uppercase tracking-wide">Net GEX</span>
        </div>
        <div className={`font-mono text-lg font-semibold tabular-nums ${netGex >= 0 ? "text-green-500" : "text-red-500"}`} data-testid="text-net-gex">
          {netGex ? formatGex(netGex) : "—"}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">per 1% move</div>
      </Card>

      {/* Regime */}
      <Card className="p-4 border-card-border">
        <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
          <Gauge className="h-3.5 w-3.5" />
          <span className="text-xs font-medium uppercase tracking-wide">Regime</span>
        </div>
        <div className="flex items-center gap-2" data-testid="text-regime">
          <div className={`w-2.5 h-2.5 rounded-full regime-pulse ${isPositiveGamma ? "bg-green-500" : "bg-red-500"}`} />
          <span className={`text-lg font-semibold ${isPositiveGamma ? "text-green-500" : "text-red-500"}`}>
            {spotPrice && gammaFlip ? (isPositiveGamma ? "Positive" : "Negative") : "—"}
          </span>
        </div>
        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
          {isPositiveGamma ? (
            <>
              <TrendingDown className="h-3 w-3" />
              Stabilizing (dealers sell rips, buy dips)
            </>
          ) : spotPrice && gammaFlip ? (
            <>
              <TrendingUp className="h-3 w-3" />
              Amplifying (dealers accelerate moves)
            </>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
