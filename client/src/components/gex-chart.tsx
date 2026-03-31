import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatGexValue, formatCurrency, formatNumber } from "@/lib/format";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from "recharts";

interface GexChartProps {
  gexData: any;
  isLoading: boolean;
}

interface StrikeData {
  strike: number;
  net_gex: number;
  call_gex: number;
  put_gex: number;
  call_oi?: number;
  put_oi?: number;
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;

  const data = payload[0]?.payload;
  if (!data) return null;

  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-lg text-sm">
      <p className="font-mono tabular-nums font-semibold text-foreground mb-2">
        Strike: {formatCurrency(data.strike, 0)}
      </p>
      <div className="space-y-1">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Net GEX</span>
          <span className={`font-mono tabular-nums font-medium ${data.net_gex >= 0 ? "text-emerald-500" : "text-red-500"}`}>
            {formatGexValue(data.net_gex)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Call GEX</span>
          <span className="font-mono tabular-nums text-emerald-500">
            {formatGexValue(data.call_gex)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Put GEX</span>
          <span className="font-mono tabular-nums text-red-500">
            {formatGexValue(data.put_gex)}
          </span>
        </div>
        {data.call_oi != null && (
          <div className="flex justify-between gap-4 pt-1 border-t border-border">
            <span className="text-muted-foreground">Call OI</span>
            <span className="font-mono tabular-nums">{formatNumber(data.call_oi)}</span>
          </div>
        )}
        {data.put_oi != null && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Put OI</span>
            <span className="font-mono tabular-nums">{formatNumber(data.put_oi)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function GexChart({ gexData, isLoading }: GexChartProps) {
  const chartData = useMemo(() => {
    if (!gexData?.strikes) return [];
    return (gexData.strikes as StrikeData[])
      .filter((s: StrikeData) => s.net_gex !== 0)
      .sort((a: StrikeData, b: StrikeData) => a.strike - b.strike);
  }, [gexData]);

  if (isLoading) {
    return (
      <Card className="p-4 bg-card border-border">
        <Skeleton className="h-3 w-40 mb-4" />
        <Skeleton className="h-[350px] w-full" />
      </Card>
    );
  }

  if (!chartData.length) {
    return (
      <Card className="p-6 bg-card border-border text-center" data-testid="gex-chart-empty">
        <p className="text-muted-foreground text-sm">
          No GEX data available. Configure your API key to fetch data.
        </p>
      </Card>
    );
  }

  const spotPrice = gexData?.underlying_price;
  const gammaFlip = gexData?.gamma_flip;

  return (
    <Card className="p-4 bg-card border-border" data-testid="gex-chart">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          GEX by Strike
        </h3>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            Positive
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
            Negative
          </span>
          {spotPrice != null && (
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-primary" style={{ borderTop: "2px dashed hsl(217, 91%, 60%)" }} />
              Spot
            </span>
          )}
          {gammaFlip != null && (
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-amber-500" />
              Flip
            </span>
          )}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={380}>
        <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
          <XAxis
            dataKey="strike"
            tick={{ fontSize: 11, fill: "hsl(215, 20%, 55%)" }}
            tickLine={false}
            axisLine={{ stroke: "hsl(217, 33%, 15%)" }}
            interval="preserveStartEnd"
            tickFormatter={(v: number) => v.toFixed(0)}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "hsl(215, 20%, 55%)" }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => formatGexValue(v)}
            width={70}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ fill: "hsl(217, 33%, 14%)", opacity: 0.5 }}
          />

          {spotPrice != null && (
            <ReferenceLine
              x={spotPrice}
              stroke="hsl(217, 91%, 60%)"
              strokeDasharray="6 3"
              strokeWidth={1.5}
              label={{
                value: "Spot",
                position: "top",
                fill: "hsl(217, 91%, 60%)",
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}

          {gammaFlip != null && (
            <ReferenceLine
              x={gammaFlip}
              stroke="hsl(38, 92%, 50%)"
              strokeWidth={2}
              label={{
                value: "Flip",
                position: "top",
                fill: "hsl(38, 92%, 50%)",
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}

          <Bar dataKey="net_gex" radius={[2, 2, 0, 0]} maxBarSize={16}>
            {chartData.map((entry: StrikeData, index: number) => (
              <Cell
                key={`cell-${index}`}
                fill={
                  entry.net_gex >= 0
                    ? "hsl(142, 71%, 45%)"
                    : "hsl(0, 84%, 60%)"
                }
                fillOpacity={0.85}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}

export function CallPutBreakdownChart({ gexData, isLoading }: GexChartProps) {
  const chartData = useMemo(() => {
    if (!gexData?.strikes) return [];
    return (gexData.strikes as StrikeData[])
      .filter((s: StrikeData) => s.call_gex !== 0 || s.put_gex !== 0)
      .sort((a: StrikeData, b: StrikeData) => a.strike - b.strike);
  }, [gexData]);

  if (isLoading) {
    return (
      <Card className="p-4 bg-card border-border">
        <Skeleton className="h-3 w-44 mb-4" />
        <Skeleton className="h-[280px] w-full" />
      </Card>
    );
  }

  if (!chartData.length) return null;

  return (
    <Card className="p-4 bg-card border-border" data-testid="callput-chart">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          Call / Put GEX Breakdown
        </h3>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 opacity-70" />
            Call GEX
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500 opacity-70" />
            Put GEX
          </span>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
          <XAxis
            dataKey="strike"
            tick={{ fontSize: 11, fill: "hsl(215, 20%, 55%)" }}
            tickLine={false}
            axisLine={{ stroke: "hsl(217, 33%, 15%)" }}
            interval="preserveStartEnd"
            tickFormatter={(v: number) => v.toFixed(0)}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "hsl(215, 20%, 55%)" }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => formatGexValue(v)}
            width={70}
          />
          <Tooltip
            content={<CustomTooltip />}
            cursor={{ fill: "hsl(217, 33%, 14%)", opacity: 0.5 }}
          />
          <Bar
            dataKey="call_gex"
            stackId="stack"
            fill="hsl(142, 71%, 45%)"
            fillOpacity={0.7}
            radius={[0, 0, 0, 0]}
            maxBarSize={16}
          />
          <Bar
            dataKey="put_gex"
            stackId="stack"
            fill="hsl(0, 84%, 60%)"
            fillOpacity={0.7}
            radius={[2, 2, 0, 0]}
            maxBarSize={16}
          />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}
