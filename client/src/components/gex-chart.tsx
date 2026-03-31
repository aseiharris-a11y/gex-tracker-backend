import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCompactGex, formatPrice } from "@/lib/format";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
} from "recharts";

interface GexChartProps {
  gexData: any;
  isLoading: boolean;
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="bg-card border border-border rounded-md px-3 py-2 shadow-lg text-sm">
      <div className="font-semibold mb-1 text-foreground">Strike: {formatPrice(d.strike)}</div>
      <div className="space-y-0.5 font-mono text-xs tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Net GEX</span>
          <span className={d.net_gex >= 0 ? "text-green-500" : "text-red-500"}>
            {formatCompactGex(d.net_gex)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Call GEX</span>
          <span className="text-green-500">{formatCompactGex(d.call_gex)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Put GEX</span>
          <span className="text-red-500">{formatCompactGex(d.put_gex)}</span>
        </div>
        {d.call_oi !== undefined && (
          <div className="flex justify-between gap-4 border-t border-border/50 pt-0.5 mt-0.5">
            <span className="text-muted-foreground">Call OI</span>
            <span className="text-foreground">{Number(d.call_oi).toLocaleString()}</span>
          </div>
        )}
        {d.put_oi !== undefined && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Put OI</span>
            <span className="text-foreground">{Number(d.put_oi).toLocaleString()}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function GexChart({ gexData, isLoading }: GexChartProps) {
  const chartData = useMemo(() => {
    if (!gexData?.strikes) return [];
    // Filter to strikes within a reasonable range of spot
    const spot = gexData.underlying_price;
    const range = spot * 0.08; // ±8% range
    return gexData.strikes
      .filter((s: any) => s.strike >= spot - range && s.strike <= spot + range)
      .map((s: any) => ({
        strike: s.strike,
        net_gex: s.net_gex,
        call_gex: s.call_gex,
        put_gex: s.put_gex,
        call_oi: s.call_oi,
        put_oi: s.put_oi,
      }));
  }, [gexData]);

  if (isLoading) {
    return (
      <Card className="p-4 border-card-border">
        <Skeleton className="h-4 w-48 mb-4" />
        <Skeleton className="h-[350px] w-full" />
      </Card>
    );
  }

  if (!gexData || chartData.length === 0) {
    return (
      <Card className="p-4 border-card-border">
        <div className="h-[350px] flex items-center justify-center text-muted-foreground text-sm">
          No GEX data available. Fetch data to see the chart.
        </div>
      </Card>
    );
  }

  const spotPrice = gexData.underlying_price;
  const gammaFlip = gexData.gamma_flip;

  // Round to nearest strike value so ReferenceLine x= matches a data point
  const strikes = chartData.map((d: any) => d.strike);
  const nearestStrike = (val: number) => {
    if (!strikes.length || !val) return val;
    return strikes.reduce((prev: number, curr: number) =>
      Math.abs(curr - val) < Math.abs(prev - val) ? curr : prev
    );
  };
  const spotStrike = nearestStrike(spotPrice);
  const flipStrike = nearestStrike(gammaFlip);
  const netGexLabel = gexData.net_gex_label || formatCompactGex(gexData.net_gex);

  return (
    <Card className="p-4 border-card-border">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          GEX by Strike — Net: {netGexLabel}
        </h2>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-sm bg-green-500" />
            Positive
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-sm bg-red-500" />
            Negative
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-0.5 bg-blue-500" />
            Spot
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-0.5 bg-amber-400" />
            Flip
          </div>
        </div>
      </div>
      <div className="h-[350px]" data-testid="chart-gex-by-strike">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="hsl(217 33% 15%)"
              strokeOpacity={0.5}
              vertical={false}
            />
            <XAxis
              dataKey="strike"
              tick={{ fontSize: 10, fill: "hsl(215 20% 55%)" }}
              tickLine={false}
              axisLine={{ stroke: "hsl(217 33% 15%)" }}
              tickFormatter={(v) => v.toFixed(0)}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 10, fill: "hsl(215 20% 55%)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatCompactGex(v)}
              width={70}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
            
            {/* Spot price line */}
            {spotPrice && spotStrike && (
              <ReferenceLine
                x={spotStrike}
                stroke="#3b82f6"
                strokeDasharray="6 3"
                strokeWidth={1.5}
                label={{
                  value: `Spot ${formatPrice(spotPrice)}`,
                  position: "top",
                  style: { fontSize: 10, fill: "#3b82f6", fontFamily: "'JetBrains Mono', monospace" },
                }}
              />
            )}

            {/* Gamma flip line */}
            {gammaFlip && flipStrike && (
              <ReferenceLine
                x={flipStrike}
                stroke="#f59e0b"
                strokeWidth={2}
                label={{
                  value: `Flip ${formatPrice(gammaFlip)}`,
                  position: "top",
                  style: { fontSize: 10, fill: "#f59e0b", fontFamily: "'JetBrains Mono', monospace" },
                }}
              />
            )}

            {/* Zero line */}
            <ReferenceLine y={0} stroke="hsl(217 33% 20%)" />

            <Bar dataKey="net_gex" radius={[2, 2, 0, 0]} maxBarSize={12}>
              {chartData.map((entry: any, index: number) => (
                <Cell
                  key={`cell-${index}`}
                  fill={entry.net_gex >= 0 ? "#22c55e" : "#ef4444"}
                  fillOpacity={0.85}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
