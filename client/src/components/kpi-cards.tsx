import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatCompactCurrency, formatPercent } from "@/lib/format";
import { TrendingUp, TrendingDown, ArrowUpDown, Activity } from "lucide-react";

interface KpiCardsProps {
  gexData: any;
  levelsData: any;
  isLoading: boolean;
}

export function KpiCards({ gexData, levelsData, isLoading }: KpiCardsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="p-4 bg-card border-border">
            <Skeleton className="h-3 w-20 mb-3" />
            <Skeleton className="h-7 w-28 mb-2" />
            <Skeleton className="h-3 w-16" />
          </Card>
        ))}
      </div>
    );
  }

  const price = gexData?.underlying_price;
  const gammaFlip = gexData?.gamma_flip ?? levelsData?.gamma_flip;
  const netGex = gexData?.net_gex;
  const isPositiveGamma = gammaFlip != null && price != null ? price > gammaFlip : null;
  const flipDistance =
    gammaFlip != null && price != null && price !== 0
      ? ((gammaFlip - price) / price) * 100
      : null;

  const cards = [
    {
      label: "Current Price",
      value: price != null ? formatCurrency(price) : "—",
      sub: gexData?.as_of ? `As of ${new Date(gexData.as_of).toLocaleDateString()}` : null,
      icon: <Activity className="h-4 w-4" />,
      color: "text-primary",
    },
    {
      label: "Gamma Flip",
      value: gammaFlip != null ? formatCurrency(gammaFlip) : "—",
      sub: flipDistance != null ? `${formatPercent(flipDistance)} from spot` : null,
      icon: <ArrowUpDown className="h-4 w-4" />,
      color: "text-amber-500",
    },
    {
      label: "Net GEX",
      value: netGex != null ? formatCompactCurrency(netGex) : "—",
      sub: netGex != null ? (netGex > 0 ? "Dealer long gamma" : "Dealer short gamma") : null,
      icon: netGex != null && netGex > 0
        ? <TrendingUp className="h-4 w-4" />
        : <TrendingDown className="h-4 w-4" />,
      color: netGex != null ? (netGex > 0 ? "text-emerald-500" : "text-red-500") : "text-muted-foreground",
    },
    {
      label: "Gamma Regime",
      value: isPositiveGamma != null
        ? isPositiveGamma
          ? "POSITIVE"
          : "NEGATIVE"
        : "—",
      sub: isPositiveGamma != null
        ? isPositiveGamma
          ? "Low volatility expected"
          : "High volatility expected"
        : null,
      icon: isPositiveGamma != null
        ? isPositiveGamma
          ? <TrendingUp className="h-4 w-4" />
          : <TrendingDown className="h-4 w-4" />
        : <Activity className="h-4 w-4" />,
      color: isPositiveGamma != null
        ? isPositiveGamma
          ? "text-emerald-500"
          : "text-red-500"
        : "text-muted-foreground",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => (
        <Card
          key={card.label}
          className="p-4 bg-card border-border hover:border-primary/20 transition-colors"
          data-testid={`kpi-${card.label.toLowerCase().replace(/\s+/g, "-")}`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              {card.label}
            </span>
            <span className={card.color}>{card.icon}</span>
          </div>
          <div className={`text-xl font-semibold font-mono tabular-nums ${card.color}`}>
            {card.value}
          </div>
          {card.sub && (
            <p className="text-xs text-muted-foreground mt-1">{card.sub}</p>
          )}
        </Card>
      ))}
    </div>
  );
}
