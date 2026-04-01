import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
  Tooltip,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Zap,
  Clock,
  Target,
  Activity,
  Info,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

interface NegGammaCeiling {
  strike: number;
  gex: number;
  label: string;
}

interface CallWall {
  strike: number;
  gex: number;
}

interface StrikeData {
  strike: number;
  net_gex: number;
  call_gex: number;
  put_gex: number;
}

interface SqueezeSetup {
  expiration: string;
  dte: number;
  negGammaCeiling: NegGammaCeiling | null;
  callWall: CallWall | null;
  gammaFlip: number;
  spotBelow: boolean;
  distanceToTrigger: number;
  squeezeScore: number;
  condition: "loaded_spring" | "at_trigger" | "post_break" | "no_setup";
  dealerAction: "selling_rallies" | "chasing_higher";
  pcRatio: number;
  gexAboveCeiling: number;
  allStrikes: StrikeData[];
}

interface QuarterlyOpex {
  nextDate: string | null;
  label: string;
  daysAway: number;
  isToday: boolean;
}

interface JpmCollar {
  putStrike: number | null;
  callStrike: number | null;
  estimatedFromOI: boolean;
}

interface ScannerData {
  symbol: string;
  spot: number;
  scanTime: string;
  regime: "negative" | "positive";
  gammaFlip: number;
  setups: SqueezeSetup[];
  allSetups: SqueezeSetup[];
  quarterlyOpex: QuarterlyOpex;
  jpmCollarEstimate: JpmCollar;
}

// ─── Helper formatters ────────────────────────────────────────────────────────

function fmtPrice(v: number): string {
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtGex(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "+";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtPct(v: number): string {
  return (v * 100).toFixed(2) + "%";
}

// ─── Score gauge ──────────────────────────────────────────────────────────────

function ScoreGauge({ score }: { score: number }) {
  const color =
    score >= 70
      ? "#ef4444"
      : score >= 45
      ? "#f59e0b"
      : "#6b7280";

  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const progress = (score / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-0.5" data-testid="score-gauge">
      <svg width="52" height="52" viewBox="0 0 52 52">
        {/* Background track */}
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          className="text-muted/30"
        />
        {/* Score arc */}
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeDasharray={`${progress} ${circumference}`}
          strokeLinecap="round"
          transform="rotate(-90 26 26)"
          style={{ transition: "stroke-dasharray 0.5s ease" }}
        />
        <text x="26" y="30" textAnchor="middle" fontSize="11" fontWeight="700" fill={color} fontFamily="monospace">
          {score}
        </text>
      </svg>
      <span className="text-[9px] text-muted-foreground uppercase tracking-wider">Score</span>
    </div>
  );
}

// ─── Condition badge ──────────────────────────────────────────────────────────

function ConditionBadge({ condition }: { condition: SqueezeSetup["condition"] }) {
  if (condition === "loaded_spring") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 animate-pulse"
        data-testid="badge-condition-loaded-spring"
      >
        <Zap className="h-2.5 w-2.5" /> Loaded Spring
      </span>
    );
  }
  if (condition === "at_trigger") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 animate-pulse"
        data-testid="badge-condition-at-trigger"
      >
        <AlertTriangle className="h-2.5 w-2.5" /> At Trigger
      </span>
    );
  }
  if (condition === "post_break") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-400"
        data-testid="badge-condition-post-break"
      >
        <TrendingUp className="h-2.5 w-2.5" /> Post Break
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-wider bg-muted/50 text-muted-foreground"
      data-testid="badge-condition-no-setup"
    >
      No Setup
    </span>
  );
}

// ─── Distance thermometer ─────────────────────────────────────────────────────

function DistanceBar({
  spot,
  ceiling,
  putWall,
  callWall,
}: {
  spot: number;
  ceiling: number;
  putWall: number;
  callWall: number;
}) {
  // Compute the range to display
  const low = Math.min(putWall, spot) * 0.99;
  const high = Math.max(callWall, ceiling, spot) * 1.005;
  const range = high - low;
  if (range <= 0) return null;

  const pct = (v: number) => Math.max(0, Math.min(100, ((v - low) / range) * 100));

  const spotPct = pct(spot);
  const ceilingPct = pct(ceiling);
  const callWallPct = pct(callWall);
  const putWallPct = pct(putWall);

  return (
    <div className="relative h-6 w-full" data-testid="distance-bar">
      {/* Track */}
      <div className="absolute inset-y-[10px] inset-x-0 rounded-full bg-muted/40 h-[4px] top-1/2 -translate-y-1/2" />

      {/* Zone between put wall and call wall — light green */}
      <div
        className="absolute h-[4px] bg-emerald-500/20 top-1/2 -translate-y-1/2"
        style={{ left: `${putWallPct}%`, width: `${callWallPct - putWallPct}%` }}
      />

      {/* Put wall marker */}
      {putWall > 0 && (
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-3.5 rounded-sm bg-red-500/40"
          style={{ left: `${putWallPct}%` }}
          title={`Put Wall: ${fmtPrice(putWall)}`}
        />
      )}

      {/* Call wall marker */}
      {callWall > 0 && (
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-3.5 rounded-sm bg-emerald-500/60"
          style={{ left: `${callWallPct}%` }}
          title={`Call Wall: ${fmtPrice(callWall)}`}
        />
      )}

      {/* Ceiling marker — red dashed line */}
      <div
        className="absolute top-0 bottom-0 w-[2px] bg-amber-500/70"
        style={{ left: `${ceilingPct}%`, transform: "translateX(-50%)" }}
        title={`Neg Ceiling: ${fmtPrice(ceiling)}`}
      />

      {/* Spot dot */}
      <div
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-primary border-2 border-background shadow-md z-10"
        style={{ left: `${spotPct}%` }}
        title={`Spot: ${fmtPrice(spot)}`}
        data-testid="spot-dot"
      />

      {/* Labels */}
      <div className="absolute -bottom-4 text-[9px] text-amber-400 font-mono tabular-nums" style={{ left: `${ceilingPct}%`, transform: "translateX(-50%)" }}>
        ⌃
      </div>
    </div>
  );
}

// ─── Mini GEX bar chart ───────────────────────────────────────────────────────

function MiniGexChart({
  strikes,
  spot,
  ceiling,
}: {
  strikes: StrikeData[];
  spot: number;
  ceiling: number | null;
}) {
  // Only show strikes within ±5% of spot
  const filtered = strikes.filter(
    (s) => s.strike >= spot * 0.95 && s.strike <= spot * 1.05
  );
  if (filtered.length === 0) return null;

  const fmt = (v: number) => {
    const abs = Math.abs(v);
    if (abs >= 1e9) return `${v < 0 ? "-" : ""}${(abs / 1e9).toFixed(1)}B`;
    if (abs >= 1e6) return `${v < 0 ? "-" : ""}${(abs / 1e6).toFixed(0)}M`;
    if (abs >= 1e3) return `${v < 0 ? "-" : ""}${(abs / 1e3).toFixed(0)}K`;
    return `${v}`;
  };

  return (
    <div className="h-[120px] w-full" data-testid="mini-gex-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={filtered} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
          <XAxis
            dataKey="strike"
            tick={{ fontSize: 8, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis hide />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as StrikeData;
              return (
                <div className="bg-popover border border-border rounded p-1.5 text-[10px]">
                  <div className="font-mono font-semibold">{fmtPrice(d.strike)}</div>
                  <div className={d.net_gex >= 0 ? "text-emerald-400" : "text-red-400"}>
                    Net: {fmt(d.net_gex)}
                  </div>
                </div>
              );
            }}
          />
          {/* Zero reference */}
          <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1} />
          {/* Spot reference */}
          <ReferenceLine
            x={
              filtered.reduce((prev, curr) =>
                Math.abs(curr.strike - spot) < Math.abs(prev.strike - spot) ? curr : prev
              ).strike
            }
            stroke="hsl(var(--primary))"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          {/* Ceiling reference */}
          {ceiling && (
            <ReferenceLine
              x={ceiling}
              stroke="#f59e0b"
              strokeWidth={1.5}
              strokeDasharray="2 2"
            />
          )}
          <Bar dataKey="net_gex" radius={[1, 1, 0, 0]}>
            {filtered.map((entry, i) => {
              const isCeiling = ceiling !== null && entry.strike === ceiling;
              const color = isCeiling
                ? "#f59e0b"
                : entry.net_gex >= 0
                ? "#10b981"
                : "#ef4444";
              return <Cell key={i} fill={color} fillOpacity={isCeiling ? 1 : 0.7} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Confirmation signals panel ────────────────────────────────────────────────

function SignalsPanel({
  setup,
  spot,
  gammaFlip,
}: {
  setup: SqueezeSetup;
  spot: number;
  gammaFlip: number;
}) {
  // 1. P/C flow
  const pcRatio = setup.pcRatio;
  const pcStatus =
    pcRatio > 1.5
      ? { label: "Put-heavy (bearish positioning)", color: "text-red-400", icon: "red" }
      : pcRatio < 0.7
      ? { label: "Call-heavy (bullish flow)", color: "text-emerald-400", icon: "green" }
      : { label: "Neutral flow", color: "text-muted-foreground", icon: "gray" };

  // 2. GEX profile above ceiling
  const gexAbove = setup.gexAboveCeiling;
  const gexAboveStatus =
    gexAbove > 0
      ? { label: "Positive gamma above ceiling (squeeze fuel)", color: "text-emerald-400", icon: "green" }
      : { label: "Negative gamma above ceiling (amplifying)", color: "text-amber-400", icon: "amber" };

  // 3. Regime proximity to flip
  const flipDist = (spot - gammaFlip) / spot; // positive = above flip
  const regimeStatus =
    flipDist > 0
      ? { label: "Positive gamma regime", color: "text-emerald-400", icon: "green" }
      : Math.abs(flipDist) <= 0.005
      ? { label: "Near flip zone (regime change imminent)", color: "text-amber-400 animate-pulse", icon: "amber" }
      : { label: "Deep in negative gamma", color: "text-red-400", icon: "red" };

  const dot = (type: string) =>
    cn("inline-block w-2 h-2 rounded-full shrink-0", {
      "bg-emerald-400": type === "green",
      "bg-amber-400": type === "amber",
      "bg-red-400": type === "red",
      "bg-muted-foreground": type === "gray",
    });

  return (
    <div className="space-y-1.5" data-testid="signals-panel">
      <div className="flex items-start gap-2 text-[11px]">
        <span className={dot(pcStatus.icon) + " mt-0.5"} />
        <span>
          <span className="text-muted-foreground mr-1">P/C Flow:</span>
          <span className={pcStatus.color}>{pcStatus.label}</span>
          <span className="text-muted-foreground ml-1 font-mono">({pcRatio.toFixed(2)})</span>
        </span>
      </div>
      <div className="flex items-start gap-2 text-[11px]">
        <span className={dot(gexAboveStatus.icon) + " mt-0.5"} />
        <span>
          <span className="text-muted-foreground mr-1">GEX Above:</span>
          <span className={gexAboveStatus.color}>{gexAboveStatus.label}</span>
          <span className="text-muted-foreground ml-1 font-mono">({fmtGex(gexAbove)})</span>
        </span>
      </div>
      <div className="flex items-start gap-2 text-[11px]">
        <span className={dot(regimeStatus.icon) + " mt-0.5"} />
        <span>
          <span className="text-muted-foreground mr-1">Regime:</span>
          <span className={regimeStatus.color}>{regimeStatus.label}</span>
        </span>
      </div>
    </div>
  );
}

// ─── Setup card ───────────────────────────────────────────────────────────────

function SetupCard({ setup, spot, gammaFlip }: { setup: SqueezeSetup; spot: number; gammaFlip: number }) {
  const [expanded, setExpanded] = useState(false);
  const ceiling = setup.negGammaCeiling;
  const callWall = setup.callWall;

  return (
    <Card
      className={cn(
        "transition-colors",
        setup.condition === "at_trigger" && "border-red-500/40",
        setup.condition === "loaded_spring" && "border-amber-500/30",
        setup.condition === "post_break" && "border-emerald-500/25",
      )}
      data-testid={`setup-card-${setup.expiration}`}
    >
      <CardHeader className="p-3 pb-2">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-semibold text-sm tabular-nums" data-testid={`text-expiration-${setup.expiration}`}>
              {setup.expiration}
            </span>
            <Badge variant="outline" className="text-[10px] font-mono h-[18px]" data-testid={`badge-dte-${setup.expiration}`}>
              {setup.dte}d
            </Badge>
            <ConditionBadge condition={setup.condition} />
          </div>
          <ScoreGauge score={setup.squeezeScore} />
        </div>
      </CardHeader>

      <CardContent className="p-3 pt-0 space-y-3">
        {/* Key levels row */}
        <div className="grid grid-cols-3 gap-2 text-center">
          {ceiling ? (
            <div className="space-y-0.5" data-testid={`key-level-ceiling-${setup.expiration}`}>
              <div className="text-[9px] text-amber-400/70 uppercase tracking-wider">Neg Ceiling</div>
              <div className="font-mono font-semibold text-sm text-amber-400 tabular-nums">
                {fmtPrice(ceiling.strike)}
              </div>
              <div className="font-mono text-[10px] text-red-400/80 tabular-nums">{ceiling.label}</div>
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="text-[9px] text-muted-foreground uppercase tracking-wider">Neg Ceiling</div>
              <div className="text-xs text-muted-foreground">—</div>
            </div>
          )}

          <div className="space-y-0.5 border-x border-border/40" data-testid={`key-level-flip-${setup.expiration}`}>
            <div className="text-[9px] text-muted-foreground uppercase tracking-wider">Gamma Flip</div>
            <div className="font-mono font-semibold text-sm tabular-nums">
              {fmtPrice(setup.gammaFlip)}
            </div>
            <div className={cn("text-[10px] font-mono tabular-nums", spot < setup.gammaFlip ? "text-red-400/70" : "text-emerald-400/70")}>
              {spot < setup.gammaFlip ? "↑ above" : "↓ below"}
            </div>
          </div>

          {callWall ? (
            <div className="space-y-0.5" data-testid={`key-level-callwall-${setup.expiration}`}>
              <div className="text-[9px] text-emerald-400/70 uppercase tracking-wider">Call Wall</div>
              <div className="font-mono font-semibold text-sm text-emerald-400 tabular-nums">
                {fmtPrice(callWall.strike)}
              </div>
              <div className="font-mono text-[10px] text-emerald-400/70 tabular-nums">{fmtGex(callWall.gex)}</div>
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="text-[9px] text-muted-foreground uppercase tracking-wider">Call Wall</div>
              <div className="text-xs text-muted-foreground">—</div>
            </div>
          )}
        </div>

        {/* Distance bar */}
        {ceiling && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span>Distance to trigger</span>
              <span
                className={cn(
                  "font-mono tabular-nums font-semibold",
                  setup.distanceToTrigger <= 0.005 ? "text-red-400" :
                  setup.distanceToTrigger <= 0.02 ? "text-amber-400" : "text-muted-foreground"
                )}
                data-testid={`text-distance-${setup.expiration}`}
              >
                {setup.distanceToTrigger >= 0
                  ? `${fmtPct(setup.distanceToTrigger)} below`
                  : `${fmtPct(Math.abs(setup.distanceToTrigger))} above`}
              </span>
            </div>
            <DistanceBar
              spot={spot}
              ceiling={ceiling.strike}
              putWall={ceiling.strike * 0.97}
              callWall={callWall?.strike || ceiling.strike * 1.02}
            />
            <div className="flex justify-between text-[9px] text-muted-foreground font-mono mt-5">
              <span>Put Wall</span>
              <span className="text-amber-400/70">⌃ Ceiling</span>
              <span>Call Wall</span>
            </div>
          </div>
        )}

        {/* Dealer action */}
        <div
          className={cn(
            "flex items-center gap-2 px-2.5 py-1.5 rounded text-xs font-medium",
            setup.dealerAction === "selling_rallies"
              ? "bg-red-500/10 text-red-400"
              : "bg-emerald-500/10 text-emerald-400"
          )}
          data-testid={`dealer-action-${setup.expiration}`}
        >
          {setup.dealerAction === "selling_rallies" ? (
            <TrendingDown className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
          )}
          {setup.dealerAction === "selling_rallies"
            ? "Dealers selling rallies approaching ceiling"
            : "Dealers chasing price higher — squeeze active"}
        </div>

        {/* Expandable section: mini chart + signals */}
        <button
          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors w-full"
          onClick={() => setExpanded((v) => !v)}
          data-testid={`btn-expand-${setup.expiration}`}
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? "Less detail" : "GEX chart + signals"}
        </button>

        {expanded && (
          <div className="space-y-3 pt-1 border-t border-border/40">
            {/* Mini GEX chart */}
            <div>
              <div className="text-[10px] text-muted-foreground mb-1">GEX by strike (±5% of spot)</div>
              <MiniGexChart
                strikes={setup.allStrikes}
                spot={spot}
                ceiling={ceiling?.strike ?? null}
              />
              <div className="flex items-center gap-3 text-[9px] text-muted-foreground mt-1">
                <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-emerald-500/70" /> Positive GEX</span>
                <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-red-500/70" /> Negative GEX</span>
                <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-amber-400" /> Ceiling strike</span>
              </div>
            </div>

            {/* Confirmation signals */}
            <div>
              <div className="text-[10px] text-muted-foreground mb-1.5">Confirmation Signals</div>
              <SignalsPanel setup={setup} spot={spot} gammaFlip={gammaFlip} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Mechanics reference panel ────────────────────────────────────────────────

function MechanicsPanel() {
  const [open, setOpen] = useState(false);

  return (
    <div className="border border-border/50 rounded-lg overflow-hidden" data-testid="mechanics-panel">
      <button
        className="w-full flex items-center justify-between p-3 text-sm font-medium hover:bg-muted/30 transition-colors"
        onClick={() => setOpen((v) => !v)}
        data-testid="btn-mechanics-toggle"
      >
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-primary" />
          How Gamma Squeezes Work
        </div>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-border/40 pt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                icon: <Target className="h-4 w-4 text-amber-400" />,
                title: "The Negative Gamma Ceiling",
                text: "When dealers are net short gamma at a strike — the largest negative GEX bar — they must sell into every rally approaching it. This acts as a ceiling on price.",
              },
              {
                icon: <Zap className="h-4 w-4 text-red-400" />,
                title: "The Trigger: Breaking Through",
                text: "When price breaks cleanly above the ceiling strike, dealers flip from selling to buying. The very traders who were capping price must now chase it higher.",
              },
              {
                icon: <Activity className="h-4 w-4 text-primary" />,
                title: "Loaded Spring = Setup",
                text: "Price grinding up toward the ceiling from below while negative GEX is large relative to other strikes. The spring is coiled — any catalyst can release it.",
              },
              {
                icon: <Clock className="h-4 w-4 text-emerald-400" />,
                title: "Quarterly OpEx Matters Most",
                text: "The biggest squeezes often happen at quarterly expirations when large collar positions (like the JPM collar) roll off. All that dealer hedging unwinds simultaneously.",
              },
              {
                icon: <CheckCircle className="h-4 w-4 text-emerald-400" />,
                title: "Positive Gamma Above Ceiling",
                text: "If the GEX profile is positive above the ceiling, breaking through puts dealers into positive gamma — they stabilize the move higher by buying dips, not just chasing.",
              },
              {
                icon: <XCircle className="h-4 w-4 text-muted-foreground" />,
                title: "Confirmation Signals",
                text: "Look for: call-heavy P/C flow (bullish positioning), VIX breaking below support, and price holding above the former ceiling after the break.",
              },
            ].map((item, i) => (
              <div key={i} className="flex gap-2.5 text-[11px]">
                <div className="mt-0.5 shrink-0">{item.icon}</div>
                <div>
                  <div className="font-semibold text-foreground/90 mb-0.5">{item.title}</div>
                  <div className="text-muted-foreground leading-relaxed">{item.text}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="text-[10px] text-muted-foreground/60 border-t border-border/30 pt-2">
            Methodology based on KASM Capital's analysis of the March 31, 2026 SPX gamma squeeze. Not financial advice.
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Market regime banner ─────────────────────────────────────────────────────

function RegimeBanner({
  data,
}: {
  data: ScannerData;
}) {
  const { spot, regime, gammaFlip, quarterlyOpex } = data;
  const flipDist = ((spot - gammaFlip) / gammaFlip) * 100;
  const isNeg = regime === "negative";
  const nearOpEx = quarterlyOpex.daysAway <= 30;

  const bannerClass = cn(
    "rounded-lg p-3 sm:p-4 border",
    isNeg
      ? nearOpEx
        ? "bg-red-500/8 border-red-500/30"
        : "bg-amber-500/8 border-amber-500/25"
      : "bg-emerald-500/8 border-emerald-500/25"
  );

  const regimeColor = isNeg
    ? nearOpEx ? "text-red-400" : "text-amber-400"
    : "text-emerald-400";

  return (
    <div className={bannerClass} data-testid="regime-banner">
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-0 justify-between">
        {/* Left: regime */}
        <div className="flex items-center gap-3">
          <div className={cn("w-2.5 h-2.5 rounded-full shrink-0", isNeg ? "bg-amber-400" : "bg-emerald-400", nearOpEx && isNeg && "bg-red-400 animate-pulse")} />
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Overall Regime</div>
            <div className={cn("font-bold text-sm tabular-nums font-mono", regimeColor)} data-testid="text-regime">
              {isNeg ? "⚠ Negative Gamma" : "✓ Positive Gamma"}
            </div>
          </div>
        </div>

        {/* Center: gamma flip */}
        <div className="text-center sm:mx-auto">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Gamma Flip Level</div>
          <div className="font-mono font-bold text-sm tabular-nums" data-testid="text-gamma-flip-banner">
            {fmtPrice(gammaFlip)}
          </div>
          <div className={cn("text-[10px] font-mono tabular-nums", flipDist < 0 ? "text-red-400/80" : "text-emerald-400/80")}>
            {flipDist < 0 ? `${Math.abs(flipDist).toFixed(2)}% below` : `${flipDist.toFixed(2)}% above`} flip
          </div>
        </div>

        {/* Right: quarterly OpEx countdown */}
        <div className="text-right">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Next Quarterly OpEx</div>
          {quarterlyOpex.nextDate ? (
            <>
              <div
                className={cn(
                  "font-mono font-bold text-sm tabular-nums",
                  quarterlyOpex.isToday ? "text-red-400 animate-pulse" : nearOpEx ? "text-amber-400" : "text-muted-foreground"
                )}
                data-testid="text-opex-date"
              >
                {quarterlyOpex.isToday ? "TODAY" : `${quarterlyOpex.daysAway}d away`}
              </div>
              <div className="text-[10px] text-muted-foreground">{quarterlyOpex.label}</div>
            </>
          ) : (
            <div className="text-xs text-muted-foreground">—</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center space-y-3" data-testid="empty-state">
      <Activity className="h-10 w-10 text-muted-foreground/30" />
      <div className="text-sm font-medium text-muted-foreground">No active squeeze setups detected</div>
      <div className="text-xs text-muted-foreground/60 max-w-xs leading-relaxed">
        No expirations currently show a loaded spring or trigger condition. The scanner checks for large negative GEX bars with spot approaching from below.
      </div>
    </div>
  );
}

// ─── Loading skeleton ─────────────────────────────────────────────────────────

function ScannerSkeleton() {
  return (
    <div className="space-y-4" data-testid="scanner-skeleton">
      <Skeleton className="h-20 w-full rounded-lg" />
      <div className="grid gap-3 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <Skeleton key={i} className="h-48 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

// ─── JPM Collar estimate section ──────────────────────────────────────────────

function JpmCollarInfo({ jpm, symbol }: { jpm: JpmCollar; symbol: string }) {
  if (!jpm.putStrike && !jpm.callStrike) return null;

  return (
    <div className="border border-border/40 rounded-lg p-3 bg-muted/20" data-testid="jpm-collar-panel">
      <div className="flex items-start gap-2">
        <Info className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
        <div className="space-y-1">
          <div className="text-[11px] font-semibold">
            Estimated Large-OI Collar ({symbol})
          </div>
          <div className="text-[10px] text-muted-foreground">
            Largest round-number put OI on monthly expirations — estimated collar anchor from open interest concentration.
          </div>
          <div className="flex gap-4 mt-1">
            {jpm.putStrike && (
              <div>
                <div className="text-[9px] text-muted-foreground uppercase tracking-wider">Put Strike</div>
                <div className="font-mono text-sm font-semibold text-red-400" data-testid="text-jpm-put">
                  {fmtPrice(jpm.putStrike)}
                </div>
              </div>
            )}
            {jpm.callStrike && (
              <div>
                <div className="text-[9px] text-muted-foreground uppercase tracking-wider">Call Strike</div>
                <div className="font-mono text-sm font-semibold text-emerald-400" data-testid="text-jpm-call">
                  {fmtPrice(jpm.callStrike)}
                </div>
              </div>
            )}
          </div>
          <div className="text-[9px] text-muted-foreground/50">
            * Estimated from open interest only. Not confirmed as JPM collar.
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main SqueezeScanner component ───────────────────────────────────────────

interface SqueezeScannerProps {
  symbol: "SPY" | "SPX";
  demoMode: boolean;
}

export function SqueezeScanner({ symbol, demoMode }: SqueezeScannerProps) {
  const {
    data,
    isLoading,
    error,
  } = useQuery<ScannerData>({
    queryKey: ["/api/squeeze-scanner", symbol],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/squeeze-scanner/${symbol}`);
      return res.json();
    },
    staleTime: 60 * 1000,
    retry: false,
    // Always fetch from live endpoint — squeeze scanner uses CBOE data directly,
    // same as the demo chain. No separate demo endpoint needed.
  });

  if (isLoading) return <ScannerSkeleton />;

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 flex items-start gap-3" data-testid="scanner-error">
        <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5 shrink-0" />
        <div>
          <div className="text-sm font-semibold text-red-500">Scanner Error</div>
          <div className="text-xs text-muted-foreground mt-1">
            {(error as Error).message || "Failed to run squeeze scan. CBOE data may be unavailable."}
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { spot, setups, regime, gammaFlip } = data;

  return (
    <div className="space-y-4" data-testid="squeeze-scanner">
      {/* Regime Banner */}
      <RegimeBanner data={data} />

      {/* Scan metadata */}
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="font-mono tabular-nums">
          Spot: <span className="text-foreground font-semibold">{fmtPrice(spot)}</span>
          {" "}· Scanned {data.setups.length} setup{data.setups.length !== 1 ? "s" : ""}
        </span>
        <span className="font-mono tabular-nums">
          {new Date(data.scanTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>

      {/* JPM Collar estimate */}
      <JpmCollarInfo jpm={data.jpmCollarEstimate} symbol={symbol} />

      {/* Active Squeeze Setups */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground" data-testid="heading-setups">
            Active Squeeze Setups
          </h3>
          {setups.length > 0 && (
            <span className="text-[10px] text-muted-foreground">{setups.length} found</span>
          )}
        </div>

        {setups.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {setups.map((setup) => (
              <SetupCard
                key={setup.expiration}
                setup={setup}
                spot={spot}
                gammaFlip={gammaFlip}
              />
            ))}
          </div>
        )}
      </div>

      {/* Mechanics reference */}
      <MechanicsPanel />

      {/* Footer note */}
      <div className="text-[10px] text-muted-foreground/50 text-center">
        Scanner uses CBOE 15-min delayed data · Negative GEX ceilings computed per expiration · For informational purposes only
      </div>
    </div>
  );
}
