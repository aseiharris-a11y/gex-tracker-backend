import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, Layers } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ChainOption {
  symbol: string;
  expiration: string;
  type: "C" | "P";
  strike: number;
  bid: number;
  ask: number;
  mid: number;
  iv: number;
  volume: number;
  openInterest: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
  change: number;
  percentChange: number;
  lastPrice: number;
}

interface ChainResponse {
  symbol: string;
  spot: number;
  iv30: number;
  expirations: string[];
  options: ChainOption[];
  lastUpdate: string;
}

interface OptionChainProps {
  symbol: "SPY" | "SPX";
  demoMode: boolean;
  apiPrefix: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtNum(n: number, decimals = 2): string {
  if (n === 0) return "—";
  return n.toFixed(decimals);
}

function fmtVol(n: number): string {
  if (n === 0) return "—";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(0) + "K";
  return String(n);
}

function fmtIv(n: number): string {
  if (n === 0) return "—";
  return (n * 100).toFixed(1) + "%";
}

function calcDTE(expiration: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiration + "T00:00:00");
  const diff = Math.round((exp.getTime() - today.getTime()) / 86_400_000);
  return Math.max(0, diff);
}

function fmtExpLabel(expiration: string): string {
  const [, mm, dd] = expiration.split("-");
  return `${mm}/${dd}`;
}

// ─── Skeleton rows ────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="border-b border-border/40">
      {Array.from({ length: 17 }).map((_, i) => (
        <td key={i} className="px-1 py-1">
          <Skeleton className="h-3 w-full rounded" />
        </td>
      ))}
    </tr>
  );
}

// ─── Cell components ─────────────────────────────────────────────────────────

function ChangeCell({ value }: { value: number }) {
  if (value === 0) return <span className="text-muted-foreground">—</span>;
  const color = value > 0 ? "text-green-400" : "text-red-400";
  return (
    <span className={color}>
      {value > 0 ? "+" : ""}
      {value.toFixed(2)}
    </span>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function OptionChain({ symbol, demoMode, apiPrefix }: OptionChainProps) {
  const [selectedExp, setSelectedExp] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const chainUrl = demoMode
    ? `/api/demo/chain/${symbol}`
    : `/api/chain/${symbol}`;

  const {
    data: chain,
    isLoading,
    error,
  } = useQuery<ChainResponse>({
    queryKey: [chainUrl],
    queryFn: async () => {
      const res = await apiRequest("GET", chainUrl);
      return res.json();
    },
    staleTime: demoMode ? Infinity : 60 * 1000,
    retry: false,
  });

  // Default to first expiration once data loads
  const activeExp = useMemo(() => {
    if (!chain) return null;
    if (selectedExp && chain.expirations.includes(selectedExp)) return selectedExp;
    return chain.expirations[0] ?? null;
  }, [chain, selectedExp]);

  // Filter options for selected expiration
  const filteredOptions = useMemo(() => {
    if (!chain || !activeExp) return [];
    const spot = chain.spot;
    const allForExp = chain.options.filter((o) => o.expiration === activeExp);
    if (showAll) return allForExp;
    // ±10% of spot
    return allForExp.filter(
      (o) => o.strike >= spot * 0.9 && o.strike <= spot * 1.1,
    );
  }, [chain, activeExp, showAll]);

  // Build strike-keyed rows pairing calls and puts
  const strikeRows = useMemo(() => {
    const callMap = new Map<number, ChainOption>();
    const putMap = new Map<number, ChainOption>();
    for (const o of filteredOptions) {
      if (o.type === "C") callMap.set(o.strike, o);
      else putMap.set(o.strike, o);
    }
    const strikes = Array.from(
      new Set([...Array.from(callMap.keys()), ...Array.from(putMap.keys())]),
    ).sort((a, b) => a - b);
    return strikes.map((strike) => ({
      strike,
      call: callMap.get(strike) ?? null,
      put: putMap.get(strike) ?? null,
    }));
  }, [filteredOptions]);

  // Summary stats
  const summaryStats = useMemo(() => {
    if (!chain || !activeExp) return null;
    const forExp = chain.options.filter((o) => o.expiration === activeExp);
    const callVol = forExp
      .filter((o) => o.type === "C")
      .reduce((s, o) => s + o.volume, 0);
    const putVol = forExp
      .filter((o) => o.type === "P")
      .reduce((s, o) => s + o.volume, 0);
    const pcRatio = callVol > 0 ? putVol / callVol : 0;
    return { callVol, putVol, pcRatio };
  }, [chain, activeExp]);

  // ATM strike (closest to spot)
  const atmStrike = useMemo(() => {
    if (!chain) return null;
    const spot = chain.spot;
    let closest = Infinity;
    let atm: number | null = null;
    for (const { strike } of strikeRows) {
      const d = Math.abs(strike - spot);
      if (d < closest) {
        closest = d;
        atm = strike;
      }
    }
    return atm;
  }, [chain, strikeRows]);

  // ─── Render: loading ───────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="option-chain-loading">
        <div className="flex gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-20 rounded-full" />
          ))}
        </div>
        <div className="rounded-lg border border-border overflow-hidden">
          <table className="w-full text-xs">
            <tbody>
              {Array.from({ length: 12 }).map((_, i) => (
                <SkeletonRow key={i} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ─── Render: error ─────────────────────────────────────────────────────

  if (error || !chain) {
    return (
      <div
        className="flex flex-col items-center justify-center py-16 text-center"
        data-testid="option-chain-error"
      >
        <Layers className="h-10 w-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm font-medium text-muted-foreground">
          Option chain unavailable
        </p>
        <p className="text-xs text-muted-foreground/60 mt-1 max-w-xs">
          {(error as Error)?.message || "Could not load option chain data. CBOE delayed data may be temporarily unavailable."}
        </p>
      </div>
    );
  }

  // ─── Render: no data for expiration ────────────────────────────────────

  if (strikeRows.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center py-16 text-center"
        data-testid="option-chain-empty"
      >
        <Layers className="h-10 w-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm font-medium text-muted-foreground">No options data</p>
        <p className="text-xs text-muted-foreground/60 mt-1">
          No strikes found for this expiration and range.
        </p>
      </div>
    );
  }

  // ─── Render: full chain ────────────────────────────────────────────────

  return (
    <div className="space-y-3" data-testid="option-chain-container">

      {/* Expiration pills */}
      <div
        className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin"
        data-testid="expiration-selector"
        style={{ scrollbarWidth: "none" }}
      >
        {chain.expirations.map((exp) => {
          const dte = calcDTE(exp);
          const isActive = exp === activeExp;
          return (
            <button
              key={exp}
              data-testid={`btn-exp-${exp}`}
              onClick={() => setSelectedExp(exp)}
              className={cn(
                "flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap",
                isActive
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted/50 text-muted-foreground border-border hover:border-primary/50 hover:text-foreground",
              )}
            >
              <span>{fmtExpLabel(exp)}</span>
              <span
                className={cn(
                  "text-[10px] font-mono tabular-nums",
                  isActive ? "text-primary-foreground/80" : "text-muted-foreground/70",
                  dte === 0 && "text-amber-400",
                )}
              >
                {dte === 0 ? "0DTE" : `${dte}d`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Summary bar */}
      {summaryStats && (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 rounded-lg bg-muted/30 border border-border/50 text-[11px] font-mono tabular-nums"
          data-testid="chain-summary-bar"
        >
          <span className="text-muted-foreground">
            Spot:{" "}
            <span className="text-foreground font-semibold" data-testid="summary-spot">
              ${chain.spot.toFixed(2)}
            </span>
          </span>
          <span className="hidden sm:inline text-border">|</span>
          <span className="text-muted-foreground">
            IV30:{" "}
            <span className="text-foreground" data-testid="summary-iv30">
              {chain.iv30.toFixed(1)}%
            </span>
          </span>
          <span className="hidden sm:inline text-border">|</span>
          <span className="text-muted-foreground">
            <span className="text-green-400" data-testid="summary-call-vol">{fmtVol(summaryStats.callVol)}C</span>
            {" / "}
            <span className="text-red-400" data-testid="summary-put-vol">{fmtVol(summaryStats.putVol)}P</span>
          </span>
          <span className="hidden sm:inline text-border">|</span>
          <span className="text-muted-foreground">
            P/C:{" "}
            <span
              className={cn(
                summaryStats.pcRatio > 1 ? "text-red-400" : "text-green-400",
              )}
              data-testid="summary-pc-ratio"
            >
              {summaryStats.pcRatio.toFixed(2)}
            </span>
          </span>
          <span className="hidden sm:inline text-border">|</span>
          <span className="text-amber-400/80 text-[10px]">15-min delayed</span>
        </div>
      )}

      {/* Strike range toggle */}
      <div className="flex items-center justify-between">
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
          {strikeRows.length} strikes · {showAll ? "all" : "±10% of spot"}
        </p>
        <button
          data-testid="btn-toggle-strikes"
          onClick={() => setShowAll((v) => !v)}
          className="flex items-center gap-1 text-[11px] text-primary hover:text-primary/80 transition-colors"
        >
          {showAll ? (
            <>
              <ChevronUp className="h-3 w-3" /> Show ±10%
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" /> Show All
            </>
          )}
        </button>
      </div>

      {/* Option chain table */}
      <div
        className="rounded-lg border border-border overflow-x-auto"
        data-testid="chain-table-wrapper"
      >
        <table className="w-full min-w-[780px] border-collapse text-xs">
          {/* Header */}
          <thead>
            <tr className="border-b border-border bg-muted/60">
              {/* Calls header */}
              <th
                colSpan={8}
                className="py-1.5 text-center text-[10px] font-semibold uppercase tracking-widest text-green-400/80 border-r border-border"
              >
                Calls
              </th>
              {/* Strike */}
              <th className="py-1.5 text-center text-[10px] font-semibold uppercase tracking-widest text-muted-foreground w-16">
                Strike
              </th>
              {/* Puts header */}
              <th
                colSpan={8}
                className="py-1.5 text-center text-[10px] font-semibold uppercase tracking-widest text-red-400/80 border-l border-border"
              >
                Puts
              </th>
            </tr>
            <tr className="border-b border-border bg-muted/40">
              {/* Call columns */}
              {["Last", "Chg", "Bid", "Ask", "Vol", "OI", "IV", "Δ"].map(
                (h) => (
                  <th
                    key={`c-${h}`}
                    className="py-1 px-1.5 text-right text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide border-r border-border/30 last-of-type:border-r-0"
                  >
                    {h}
                  </th>
                ),
              )}
              {/* Strike col */}
              <th className="py-1 px-1.5 text-center text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide border-x border-border/50" />
              {/* Put columns */}
              {["Last", "Chg", "Bid", "Ask", "Vol", "OI", "IV", "Δ"].map(
                (h) => (
                  <th
                    key={`p-${h}`}
                    className="py-1 px-1.5 text-right text-[10px] font-medium text-muted-foreground/70 uppercase tracking-wide border-l border-border/30 first-of-type:border-l-0"
                  >
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>

          <tbody>
            {strikeRows.map(({ strike, call, put }, idx) => {
              const isAtm = strike === atmStrike;
              const isItmCall = chain.spot > strike; // calls are ITM if spot > strike
              const isItmPut = chain.spot < strike;  // puts are ITM if spot < strike

              return (
                <tr
                  key={strike}
                  data-testid={`chain-row-${strike}`}
                  className={cn(
                    "border-b border-border/30 transition-colors",
                    isAtm
                      ? "bg-amber-500/10 dark:bg-amber-500/10"
                      : idx % 2 === 0
                        ? "bg-transparent"
                        : "bg-muted/20",
                    "hover:bg-muted/40",
                  )}
                >
                  {/* ── Call side ── */}
                  {/* Last */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall
                        ? "bg-green-500/5"
                        : "",
                    )}
                    data-testid={`call-last-${strike}`}
                  >
                    {fmtNum(call?.lastPrice ?? 0)}
                  </td>
                  {/* Change */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                  >
                    {call ? <ChangeCell value={call.change} /> : <span className="text-muted-foreground/40">—</span>}
                  </td>
                  {/* Bid */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                  >
                    {fmtNum(call?.bid ?? 0)}
                  </td>
                  {/* Ask */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                  >
                    {fmtNum(call?.ask ?? 0)}
                  </td>
                  {/* Vol */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                    data-testid={`call-vol-${strike}`}
                  >
                    {fmtVol(call?.volume ?? 0)}
                  </td>
                  {/* OI */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                  >
                    {fmtVol(call?.openInterest ?? 0)}
                  </td>
                  {/* IV */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border/20",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                  >
                    {call ? fmtIv(call.iv) : "—"}
                  </td>
                  {/* Delta */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-r border-border",
                      isItmCall ? "bg-green-500/5" : "",
                    )}
                  >
                    {fmtNum(call?.delta ?? 0, 3)}
                  </td>

                  {/* ── Strike ── */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-center font-mono font-semibold border-x border-border/50",
                      isAtm
                        ? "text-amber-400 text-xs"
                        : "text-muted-foreground text-[11px]",
                    )}
                    data-testid={`strike-label-${strike}`}
                  >
                    {strike % 1 === 0 ? strike.toFixed(0) : strike.toFixed(2)}
                    {isAtm && (
                      <span className="ml-0.5 text-[8px] text-amber-500 align-super">ATM</span>
                    )}
                  </td>

                  {/* ── Put side ── */}
                  {/* Last */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                    data-testid={`put-last-${strike}`}
                  >
                    {fmtNum(put?.lastPrice ?? 0)}
                  </td>
                  {/* Change */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                  >
                    {put ? <ChangeCell value={put.change} /> : <span className="text-muted-foreground/40">—</span>}
                  </td>
                  {/* Bid */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                  >
                    {fmtNum(put?.bid ?? 0)}
                  </td>
                  {/* Ask */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                  >
                    {fmtNum(put?.ask ?? 0)}
                  </td>
                  {/* Vol */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                    data-testid={`put-vol-${strike}`}
                  >
                    {fmtVol(put?.volume ?? 0)}
                  </td>
                  {/* OI */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                  >
                    {fmtVol(put?.openInterest ?? 0)}
                  </td>
                  {/* IV */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                  >
                    {put ? fmtIv(put.iv) : "—"}
                  </td>
                  {/* Delta */}
                  <td
                    className={cn(
                      "px-1.5 py-[5px] text-right font-mono text-xs border-l border-border/20",
                      isItmPut ? "bg-red-500/5" : "",
                    )}
                  >
                    {fmtNum(put?.delta ?? 0, 3)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Last update footnote */}
      <p className="text-[10px] text-muted-foreground/50 text-right font-mono">
        Last update:{" "}
        {new Date(chain.lastUpdate).toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })}
        {" · "}
        <span className="text-amber-500/70">CBOE 15-min delayed · Not financial advice</span>
      </p>
    </div>
  );
}
