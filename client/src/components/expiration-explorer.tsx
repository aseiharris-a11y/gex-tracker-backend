import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { GexChart } from "@/components/gex-chart";
import { formatCompactGex, formatPrice } from "@/lib/format";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  Activity,
  Crosshair,
  BarChart2,
  Clock,
  History,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ExpirationSummary {
  date: string;
  dte: number;
  callOI: number;
  putOI: number;
  totalVolume: number;
  pcRatio: number;
  netGex: number;
  gammaFlip: number;
}

interface ExpirationSummaryResponse {
  symbol: string;
  spot: number;
  expirations: ExpirationSummary[];
}

interface ExpirationDetailResponse {
  gexData: any;
  levelsData: any;
  summary: {
    totalCallOI: number;
    totalPutOI: number;
    pcRatio: number;
    totalVolume: number;
    dte: number;
    numStrikes: number;
  };
  spot: number;
}

interface ExpirationExplorerProps {
  symbol: "SPY" | "SPX";
  demoMode: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return n.toLocaleString();
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function getDteGroup(dte: number): string {
  if (dte <= 0) return "Expired";
  if (dte <= 5) return "This Week";
  if (dte <= 12) return "Next Week";
  if (dte <= 45) return "Monthly";
  return "Long-Dated";
}

function getDteColor(dte: number): string {
  if (dte <= 0) return "bg-muted text-muted-foreground";
  if (dte <= 2) return "bg-red-500/15 text-red-400 border border-red-500/30";
  if (dte <= 7) return "bg-amber-500/15 text-amber-400 border border-amber-500/30";
  if (dte <= 30) return "bg-blue-500/15 text-blue-400 border border-blue-500/30";
  return "bg-muted/60 text-muted-foreground border border-border/50";
}

// ─── OI Distribution Chart ───────────────────────────────────────────────────

function OiChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-md px-3 py-2 shadow-lg text-xs">
      <div className="font-semibold mb-1 text-foreground font-mono">
        Strike: {formatPrice(label)}
      </div>
      <div className="space-y-0.5 font-mono tabular-nums">
        {payload.map((p: any) => (
          <div key={p.dataKey} className="flex justify-between gap-4">
            <span className="text-muted-foreground capitalize">{p.name}</span>
            <span style={{ color: p.color }}>{Number(p.value).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function OiDistributionChart({
  gexData,
  spot,
}: {
  gexData: any;
  spot: number;
}) {
  const chartData = useMemo(() => {
    if (!gexData?.strikes) return [];
    const range = spot * 0.1; // ±10% range
    return gexData.strikes
      .filter((s: any) => s.strike >= spot - range && s.strike <= spot + range)
      .map((s: any) => ({
        strike: s.strike,
        callOI: s.call_oi,
        putOI: s.put_oi,
      }));
  }, [gexData, spot]);

  if (!chartData.length) return null;

  const strikes = chartData.map((d: any) => d.strike);
  const nearestStrike = (val: number) =>
    strikes.reduce((prev: number, curr: number) =>
      Math.abs(curr - val) < Math.abs(prev - val) ? curr : prev
    );
  const spotStrike = nearestStrike(spot);

  return (
    <Card className="p-4 border-card-border">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          OI Distribution by Strike
        </h3>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-sm bg-green-500/60" />
            Call OI
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-sm bg-red-500/60" />
            Put OI
          </div>
        </div>
      </div>
      <div className="h-[240px]" data-testid="chart-oi-distribution">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 8, right: 10, left: 10, bottom: 8 }}>
            <defs>
              <linearGradient id="callOIGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#22c55e" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#22c55e" stopOpacity={0.05} />
              </linearGradient>
              <linearGradient id="putOIGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#ef4444" stopOpacity={0.05} />
              </linearGradient>
            </defs>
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
              tickFormatter={(v) => formatNumber(v)}
              width={55}
            />
            <Tooltip content={<OiChartTooltip />} cursor={{ stroke: "rgba(255,255,255,0.08)" }} />
            {spot && spotStrike && (
              <ReferenceLine
                x={spotStrike}
                stroke="#3b82f6"
                strokeDasharray="5 3"
                strokeWidth={1.5}
                label={{
                  value: `Spot ${formatPrice(spot)}`,
                  position: "top",
                  style: {
                    fontSize: 9,
                    fill: "#3b82f6",
                    fontFamily: "'JetBrains Mono', monospace",
                  },
                }}
              />
            )}
            <Area
              type="monotone"
              dataKey="callOI"
              name="Call OI"
              stroke="#22c55e"
              strokeWidth={1.5}
              fill="url(#callOIGradient)"
              dot={false}
            />
            <Area
              type="monotone"
              dataKey="putOI"
              name="Put OI"
              stroke="#ef4444"
              strokeWidth={1.5}
              fill="url(#putOIGradient)"
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ─── Strike Table ─────────────────────────────────────────────────────────────

function StrikeTable({ gexData, spot }: { gexData: any; spot: number }) {
  const rows = useMemo(() => {
    if (!gexData?.strikes) return [];
    return [...gexData.strikes]
      .sort((a: any, b: any) => Math.abs(b.net_gex) - Math.abs(a.net_gex))
      .slice(0, 20);
  }, [gexData]);

  if (!rows.length) return null;

  return (
    <Card className="border-card-border">
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Top Strikes by |Net GEX|
        </h3>
        <span className="text-[11px] text-muted-foreground">Top 20</span>
      </div>
      <div className="overflow-x-auto" data-testid="table-strike-gex">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border/50">
              {["Strike", "Call GEX", "Put GEX", "Net GEX", "Call OI", "Put OI"].map(
                (h) => (
                  <th
                    key={h}
                    className="px-4 py-2 text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wide"
                  >
                    {h}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row: any, idx: number) => {
              const isNearSpot = Math.abs(row.strike - spot) / spot < 0.005;
              return (
                <tr
                  key={row.strike}
                  data-testid={`row-strike-${idx}`}
                  className={`border-b border-border/20 hover:bg-muted/30 transition-colors ${
                    isNearSpot ? "bg-blue-500/5" : ""
                  }`}
                >
                  <td className="px-4 py-2 font-mono tabular-nums font-medium">
                    {formatPrice(row.strike)}
                    {isNearSpot && (
                      <span className="ml-1.5 text-[9px] text-blue-400 uppercase">spot</span>
                    )}
                  </td>
                  <td className="px-4 py-2 font-mono tabular-nums text-green-500">
                    {formatCompactGex(row.call_gex)}
                  </td>
                  <td className="px-4 py-2 font-mono tabular-nums text-red-500">
                    {formatCompactGex(row.put_gex)}
                  </td>
                  <td
                    className={`px-4 py-2 font-mono tabular-nums font-semibold ${
                      row.net_gex >= 0 ? "text-green-500" : "text-red-500"
                    }`}
                  >
                    {formatCompactGex(row.net_gex)}
                  </td>
                  <td className="px-4 py-2 font-mono tabular-nums text-muted-foreground">
                    {Number(row.call_oi).toLocaleString()}
                  </td>
                  <td className="px-4 py-2 font-mono tabular-nums text-muted-foreground">
                    {Number(row.put_oi).toLocaleString()}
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

// ─── Term Structure Compare Chart ─────────────────────────────────────────────

function TermStructureChart({
  expirations,
  selectedDate,
  onSelect,
}: {
  expirations: ExpirationSummary[];
  selectedDate: string | null;
  onSelect: (date: string) => void;
}) {
  // Take nearest 8 expirations for the chart
  const chartData = useMemo(
    () =>
      expirations
        .filter((e) => e.dte >= 0)
        .slice(0, 8)
        .map((e) => ({
          date: formatShortDate(e.date),
          fullDate: e.date,
          netGex: e.netGex,
          dte: e.dte,
        })),
    [expirations]
  );

  if (chartData.length < 2) return null;

  return (
    <Card className="p-4 border-card-border">
      <div className="flex items-center gap-2 mb-4">
        <BarChart2 className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Term Structure — Net GEX
        </h3>
        <span className="text-[11px] text-muted-foreground ml-auto">Nearest 8 expirations</span>
      </div>
      <div className="h-[180px]" data-testid="chart-term-structure">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 6, right: 8, left: 8, bottom: 4 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="hsl(217 33% 15%)"
              strokeOpacity={0.5}
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: "hsl(215 20% 55%)" }}
              tickLine={false}
              axisLine={{ stroke: "hsl(217 33% 15%)" }}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "hsl(215 20% 55%)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatCompactGex(v)}
              width={65}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload;
                return (
                  <div className="bg-card border border-border rounded-md px-3 py-2 shadow-lg text-xs">
                    <div className="font-semibold mb-1 font-mono">{formatDate(d.fullDate)}</div>
                    <div className="flex justify-between gap-4 font-mono tabular-nums">
                      <span className="text-muted-foreground">Net GEX</span>
                      <span className={d.netGex >= 0 ? "text-green-500" : "text-red-500"}>
                        {formatCompactGex(d.netGex)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 font-mono tabular-nums">
                      <span className="text-muted-foreground">DTE</span>
                      <span className="text-foreground">{d.dte}d</span>
                    </div>
                  </div>
                );
              }}
              cursor={{ fill: "rgba(255,255,255,0.03)" }}
            />
            <ReferenceLine y={0} stroke="hsl(217 33% 25%)" strokeWidth={1} />
            <Bar
              dataKey="netGex"
              radius={[3, 3, 0, 0]}
              maxBarSize={32}
              onClick={(d) => onSelect(d.fullDate)}
              style={{ cursor: "pointer" }}
            >
              {chartData.map((entry, index) => (
                <rect
                  key={`cell-${index}`}
                  fill={
                    entry.fullDate === selectedDate
                      ? "#a78bfa"
                      : entry.netGex >= 0
                      ? "#22c55e"
                      : "#ef4444"
                  }
                  fillOpacity={entry.fullDate === selectedDate ? 1 : 0.75}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ─── KPI Strip ────────────────────────────────────────────────────────────────

function KpiStrip({
  summary,
  gexData,
  spot,
}: {
  summary: ExpirationDetailResponse["summary"];
  gexData: any;
  spot: number;
}) {
  const isPositiveGamma = spot > gexData?.gamma_flip;
  const kpis = [
    {
      label: "DTE",
      value: `${summary.dte}d`,
      icon: <Clock className="h-3.5 w-3.5" />,
      color: getDteColor(summary.dte).includes("red")
        ? "text-red-400"
        : getDteColor(summary.dte).includes("amber")
        ? "text-amber-400"
        : "text-foreground",
    },
    {
      label: "Spot",
      value: formatPrice(spot),
      icon: <Activity className="h-3.5 w-3.5" />,
      color: "text-foreground",
      mono: true,
    },
    {
      label: "Gamma Flip",
      value: gexData?.gamma_flip ? formatPrice(gexData.gamma_flip) : "—",
      icon: <Crosshair className="h-3.5 w-3.5" />,
      color: "text-amber-400",
      mono: true,
    },
    {
      label: "Net GEX",
      value: gexData?.net_gex ? formatCompactGex(gexData.net_gex) : "—",
      icon: <TrendingUp className="h-3.5 w-3.5" />,
      color: gexData?.net_gex >= 0 ? "text-green-500" : "text-red-500",
      mono: true,
    },
    {
      label: "Regime",
      value: spot && gexData?.gamma_flip ? (isPositiveGamma ? "Positive" : "Negative") : "—",
      icon: isPositiveGamma ? (
        <TrendingDown className="h-3.5 w-3.5" />
      ) : (
        <TrendingUp className="h-3.5 w-3.5" />
      ),
      color: isPositiveGamma ? "text-green-500" : "text-red-500",
    },
    {
      label: "Call OI",
      value: formatNumber(summary.totalCallOI),
      icon: <BarChart2 className="h-3.5 w-3.5" />,
      color: "text-green-500",
      mono: true,
    },
    {
      label: "Put OI",
      value: formatNumber(summary.totalPutOI),
      icon: <BarChart2 className="h-3.5 w-3.5" />,
      color: "text-red-500",
      mono: true,
    },
    {
      label: "P/C Ratio",
      value: summary.pcRatio.toFixed(2),
      icon: <Activity className="h-3.5 w-3.5" />,
      color:
        summary.pcRatio > 1.2
          ? "text-red-400"
          : summary.pcRatio < 0.8
          ? "text-green-400"
          : "text-foreground",
      mono: true,
    },
  ];

  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2"
      data-testid="kpi-strip"
    >
      {kpis.map((kpi) => (
        <Card
          key={kpi.label}
          className="px-3 py-2.5 border-card-border"
          data-testid={`kpi-${kpi.label.toLowerCase().replace(/\s/g, "-")}`}
        >
          <div className="flex items-center gap-1 text-muted-foreground mb-1">
            {kpi.icon}
            <span className="text-[10px] font-medium uppercase tracking-wide">{kpi.label}</span>
          </div>
          <div
            className={`text-sm font-semibold ${kpi.color} ${kpi.mono ? "font-mono tabular-nums" : ""}`}
          >
            {kpi.value}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ─── Detail Skeleton ──────────────────────────────────────────────────────────

function DetailSkeleton() {
  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {[...Array(8)].map((_, i) => (
          <Card key={i} className="px-3 py-2.5">
            <Skeleton className="h-3 w-14 mb-2" />
            <Skeleton className="h-4 w-20" />
          </Card>
        ))}
      </div>
      {/* GEX chart */}
      <Card className="p-4">
        <Skeleton className="h-4 w-48 mb-4" />
        <Skeleton className="h-[350px] w-full" />
      </Card>
      {/* OI chart */}
      <Card className="p-4">
        <Skeleton className="h-4 w-48 mb-4" />
        <Skeleton className="h-[240px] w-full" />
      </Card>
      {/* Table */}
      <Card className="p-4">
        <Skeleton className="h-4 w-48 mb-4" />
        <Skeleton className="h-[200px] w-full" />
      </Card>
    </div>
  );
}

// ─── Expiration Row ───────────────────────────────────────────────────────────

function ExpirationRow({
  exp,
  isSelected,
  onClick,
}: {
  exp: ExpirationSummary;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      data-testid={`row-expiration-${exp.date}`}
      onClick={onClick}
      className={`w-full text-left px-3 py-2.5 rounded-md transition-colors text-xs border ${
        isSelected
          ? "bg-primary/15 border-primary/40 text-foreground"
          : "bg-transparent border-transparent hover:bg-muted/60 text-muted-foreground hover:text-foreground"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${getDteColor(exp.dte)}`}>
            {exp.dte >= 0 ? `${exp.dte}d` : "exp"}
          </span>
          <span className={`font-mono tabular-nums text-[11px] shrink-0 ${isSelected ? "text-foreground" : ""}`}>
            {formatShortDate(exp.date)}
          </span>
        </div>
        <span
          className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
            exp.netGex >= 0 ? "text-green-500" : "text-red-500"
          }`}
        >
          {formatCompactGex(exp.netGex)}
        </span>
      </div>
      <div className="flex items-center justify-between mt-1.5 gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-green-500/70 font-mono">C:{formatNumber(exp.callOI)}</span>
          <span className="text-[10px] text-red-500/70 font-mono">P:{formatNumber(exp.putOI)}</span>
        </div>
        <span className="text-[10px] text-muted-foreground font-mono">
          P/C: {exp.pcRatio.toFixed(2)}
        </span>
      </div>
    </button>
  );
}

// ─── History Indicator ────────────────────────────────────────────────────────

function HistoryIndicator({ symbol, expiration }: { symbol: string; expiration: string }) {
  const { data: historyData } = useQuery<any[]>({
    queryKey: ["/api/history/expiration", symbol, expiration],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/history/expiration/${symbol}/${expiration}`);
      return res.json();
    },
    staleTime: 60 * 1000,
    retry: false,
  });

  if (!historyData || historyData.length === 0) return null;

  // Build sparkline from net_gex values
  const sparkData = historyData
    .map((s: any) => ({
      date: s.snapshotDate,
      value: parseFloat(s.netGex) || 0,
    }))
    .reverse();

  const minV = Math.min(...sparkData.map((d) => d.value));
  const maxV = Math.max(...sparkData.map((d) => d.value));
  const range = maxV - minV || 1;

  return (
    <div
      className="flex items-center gap-3 px-3 py-2 bg-muted/30 rounded-md border border-border/30"
      data-testid="history-indicator"
    >
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <History className="h-3.5 w-3.5" />
        <span className="text-xs">History</span>
        <Badge
          variant="secondary"
          className="text-[10px] h-4 px-1.5"
          data-testid="history-count"
        >
          {historyData.length}
        </Badge>
      </div>
      {sparkData.length > 1 && (
        <div className="h-8 w-24" data-testid="chart-history-sparkline">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparkData}>
              <Line
                type="monotone"
                dataKey="value"
                stroke={sparkData[sparkData.length - 1].value >= 0 ? "#22c55e" : "#ef4444"}
                strokeWidth={1.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <span className="text-[10px] text-muted-foreground font-mono">
        Latest: {formatCompactGex(sparkData[sparkData.length - 1]?.value || 0)}
      </span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function ExpirationExplorer({ symbol, demoMode }: ExpirationExplorerProps) {
  const [selectedExpiration, setSelectedExpiration] = useState<string | null>(null);

  // ── Expiration summary list ──────────────────────────────────────────────────
  const {
    data: summaryData,
    isLoading: summaryLoading,
    error: summaryError,
  } = useQuery<ExpirationSummaryResponse>({
    queryKey: ["/api/gex-by-expiration", symbol],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/gex-by-expiration/${symbol}`);
      return res.json();
    },
    staleTime: 60 * 1000,
    retry: false,
    enabled: !demoMode,
  });

  // ── Per-expiration detail ────────────────────────────────────────────────────
  const {
    data: detailData,
    isLoading: detailLoading,
  } = useQuery<ExpirationDetailResponse>({
    queryKey: ["/api/gex-by-expiration", symbol, selectedExpiration],
    queryFn: async () => {
      const res = await apiRequest(
        "GET",
        `/api/gex-by-expiration/${symbol}/${selectedExpiration}`
      );
      return res.json();
    },
    enabled: !!selectedExpiration && !demoMode,
    staleTime: 60 * 1000,
    retry: false,
  });

  // ── Group expirations ────────────────────────────────────────────────────────
  const groupedExpirations = useMemo(() => {
    if (!summaryData?.expirations) return {};
    const groups: Record<string, ExpirationSummary[]> = {};
    for (const exp of summaryData.expirations) {
      const group = getDteGroup(exp.dte);
      if (!groups[group]) groups[group] = [];
      groups[group].push(exp);
    }
    return groups;
  }, [summaryData]);

  const groupOrder = ["This Week", "Next Week", "Monthly", "Long-Dated", "Expired"];

  // ── Demo mode message ────────────────────────────────────────────────────────
  if (demoMode) {
    return (
      <div
        className="flex flex-col items-center justify-center py-16 gap-4 text-center"
        data-testid="expiration-explorer-demo-notice"
      >
        <Calendar className="h-12 w-12 text-muted-foreground/40" />
        <div>
          <h3 className="text-sm font-semibold text-foreground mb-1">Live Data Required</h3>
          <p className="text-xs text-muted-foreground max-w-xs">
            The Expiration Explorer uses live CBOE chain data. Demo mode only simulates 3
            expirations. Switch to live mode to explore all 36+ expirations.
          </p>
        </div>
      </div>
    );
  }

  // ── Error state ──────────────────────────────────────────────────────────────
  if (summaryError) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
        <Activity className="h-10 w-10 text-red-500/40" />
        <div>
          <h3 className="text-sm font-semibold text-red-500 mb-1">Failed to Load Expirations</h3>
          <p className="text-xs text-muted-foreground">
            {(summaryError as Error).message || "Could not fetch CBOE chain data."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col lg:flex-row gap-4"
      data-testid="expiration-explorer"
    >
      {/* ── Left: Expiration selector ─────────────────────────────────────────── */}
      <div className="w-full lg:w-72 shrink-0 space-y-2">
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Expirations
            </span>
          </div>
          {summaryData?.spot && (
            <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
              Spot: {formatPrice(summaryData.spot)}
            </span>
          )}
        </div>

        {summaryLoading ? (
          <div className="space-y-2">
            {[...Array(10)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-md" />
            ))}
          </div>
        ) : (
          <ScrollArea className="h-[calc(100vh-220px)] lg:h-[calc(100vh-200px)] pr-1">
            <div className="space-y-4 pb-4">
              {groupOrder.map((group) => {
                const exps = groupedExpirations[group];
                if (!exps || exps.length === 0) return null;
                return (
                  <div key={group}>
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60 px-1">
                        {group}
                      </span>
                      <div className="flex-1 h-px bg-border/30" />
                      <span className="text-[10px] text-muted-foreground/40">{exps.length}</span>
                    </div>
                    <div className="space-y-0.5">
                      {exps.map((exp) => (
                        <ExpirationRow
                          key={exp.date}
                          exp={exp}
                          isSelected={selectedExpiration === exp.date}
                          onClick={() => setSelectedExpiration(exp.date)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {!summaryLoading && !summaryData?.expirations?.length && (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  No expirations available.
                </div>
              )}
            </div>
          </ScrollArea>
        )}
      </div>

      {/* ── Right: Detail panel ───────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 space-y-4">
        {!selectedExpiration ? (
          /* Placeholder when nothing is selected */
          <div
            className="flex flex-col items-center justify-center py-20 gap-3 text-center"
            data-testid="expiration-detail-empty"
          >
            <Crosshair className="h-12 w-12 text-muted-foreground/30" />
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-1">
                Select an Expiration
              </h3>
              <p className="text-xs text-muted-foreground/60">
                Click any row on the left to load the detailed GEX breakdown for that expiry.
              </p>
            </div>
          </div>
        ) : detailLoading ? (
          <DetailSkeleton />
        ) : detailData ? (
          <>
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-2" data-testid="detail-header">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  {symbol} — {formatDate(selectedExpiration)}
                </h2>
                <Badge
                  variant="outline"
                  className={`text-[10px] h-5 px-1.5 font-mono ${getDteColor(detailData.summary.dte)}`}
                  data-testid="badge-dte"
                >
                  {detailData.summary.dte}d DTE
                </Badge>
              </div>
              <HistoryIndicator symbol={symbol} expiration={selectedExpiration} />
            </div>

            {/* KPI Strip */}
            <KpiStrip
              summary={detailData.summary}
              gexData={detailData.gexData}
              spot={detailData.spot}
            />

            {/* GEX by Strike Chart */}
            <GexChart gexData={detailData.gexData} isLoading={false} />

            {/* OI Distribution Chart */}
            <OiDistributionChart gexData={detailData.gexData} spot={detailData.spot} />

            {/* Strike Table */}
            <StrikeTable gexData={detailData.gexData} spot={detailData.spot} />

            {/* Term Structure Comparison */}
            {summaryData && (
              <TermStructureChart
                expirations={summaryData.expirations}
                selectedDate={selectedExpiration}
                onSelect={setSelectedExpiration}
              />
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Activity className="h-10 w-10 text-muted-foreground/30 mb-3" />
            <p className="text-sm text-muted-foreground">Could not load expiration detail.</p>
          </div>
        )}
      </div>
    </div>
  );
}
