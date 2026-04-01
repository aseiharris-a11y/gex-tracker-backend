import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { KpiCards } from "@/components/kpi-cards";
import { KeyLevels } from "@/components/key-levels";
import { GexChart } from "@/components/gex-chart";
import { HistoryTable } from "@/components/history-table";
import { SettingsModal } from "@/components/settings-modal";
import { OptionChain } from "@/components/option-chain";
import { ExpirationFilter } from "@/components/expiration-filter";
import { ExpirationExplorer } from "@/components/expiration-explorer";
import { SqueezeScanner } from "@/components/squeeze-scanner";
import { computeGexFromChain } from "@/lib/compute-gex";
import { RefreshCw, Sun, Moon, AlertTriangle, Key, Play } from "lucide-react";
import { timeAgo } from "@/lib/format";
import { PushNotifications } from "@/components/push-notifications";
import { InstallPrompt } from "@/components/install-prompt";

interface ChainOption {
  expiration: string;
  type: "C" | "P";
  strike: number;
  gamma: number;
  openInterest: number;
  volume: number;
  delta: number;
}

interface ChainResponse {
  symbol: string;
  spot: number;
  iv30: number;
  expirations: string[];
  options: ChainOption[];
  lastUpdate: string;
}

export default function Dashboard() {
  const [symbol, setSymbol] = useState<"SPY" | "SPX">("SPY");
  const [isDark, setIsDark] = useState(true);
  const [lastFetched, setLastFetched] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [selectedExpiration, setSelectedExpiration] = useState<string | null>(null);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [isDark]);

  // Reset expiration filter when symbol changes
  useEffect(() => {
    setSelectedExpiration(null);
  }, [symbol]);

  // Check if API key is set
  const { data: apiKeySetting } = useQuery<{ key: string; value: string | null; isSet?: boolean }>({
    queryKey: ["/api/settings/flashalpha_api_key"],
  });

  const hasApiKey = apiKeySetting?.isSet;
  const dataEnabled = !!hasApiKey || demoMode;
  const apiPrefix = demoMode ? "/api/demo" : "/api";

  // GEX data (aggregate — used when "All" is selected)
  const {
    data: gexData,
    isLoading: gexLoading,
    isFetching: gexFetching,
    refetch: refetchGex,
    error: gexError,
  } = useQuery({
    queryKey: [apiPrefix + "/gex", symbol],
    queryFn: async () => {
      const res = await apiRequest("GET", `${apiPrefix}/gex/${symbol}`);
      const data = await res.json();
      setLastFetched(new Date().toISOString());
      return data;
    },
    enabled: dataEnabled,
    staleTime: demoMode ? Infinity : 5 * 60 * 1000,
    retry: false,
  });

  // Levels data (aggregate)
  const {
    data: levelsData,
    isLoading: levelsLoading,
    isFetching: levelsFetching,
    refetch: refetchLevels,
    error: levelsError,
  } = useQuery({
    queryKey: [apiPrefix + "/levels", symbol],
    queryFn: async () => {
      const res = await apiRequest("GET", `${apiPrefix}/levels/${symbol}`);
      return res.json();
    },
    enabled: dataEnabled,
    staleTime: demoMode ? Infinity : 5 * 60 * 1000,
    retry: false,
  });

  // Chain data — fetch for expiration picker and per-expiration GEX computation
  const chainUrl = demoMode
    ? `/api/demo/chain/${symbol}`
    : `/api/chain/${symbol}`;

  const {
    data: chainData,
    isLoading: chainLoading,
  } = useQuery<ChainResponse>({
    queryKey: [chainUrl],
    queryFn: async () => {
      const res = await apiRequest("GET", chainUrl);
      return res.json();
    },
    staleTime: demoMode ? Infinity : 60 * 1000,
    retry: false,
  });

  // Available expirations from chain data
  const expirations = useMemo(() => chainData?.expirations ?? [], [chainData]);

  // Compute expiration-specific GEX when a specific expiration is selected
  const computedData = useMemo(() => {
    if (!selectedExpiration || !chainData || !chainData.options.length) return null;
    return computeGexFromChain(
      chainData.options,
      selectedExpiration,
      chainData.spot,
      symbol,
    );
  }, [selectedExpiration, chainData, symbol]);

  // Decide which data to use for the dashboard
  const activeGexData = selectedExpiration && computedData ? computedData.gexData : gexData;
  const activeLevelsData = selectedExpiration && computedData ? computedData.levelsData : levelsData;

  // Barchart reference data (supplementary)
  const { data: barchartData } = useQuery<{ gamma_flip: number | null; call_wall: number | null; put_wall: number | null; iv: number | null }>({
    queryKey: ["/api/barchart", symbol],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/barchart/${symbol}`);
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // History
  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ["/api/history", symbol],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/history/${symbol}`);
      return res.json();
    },
    staleTime: 60 * 1000,
  });

  const isLoading = (gexLoading || levelsLoading) && !selectedExpiration;
  const isFetching = gexFetching || levelsFetching;
  const hasError = !demoMode && (gexError || levelsError) && !selectedExpiration;

  const handleRefresh = () => {
    refetchGex();
    refetchLevels();
    queryClient.invalidateQueries({ queryKey: [chainUrl] });
    queryClient.invalidateQueries({ queryKey: ["/api/history", symbol] });
    queryClient.invalidateQueries({ queryKey: ["/api/barchart", symbol] });
  };

  const spotPrice = activeGexData?.underlying_price || activeLevelsData?.underlying_price || 0;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* Logo */}
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-label="GEX Tracker logo">
              <rect width="32" height="32" rx="6" className="fill-primary/10" />
              <path
                d="M6 20 C10 10, 14 26, 18 14 C20 8, 22 22, 26 12"
                className="stroke-primary"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="18" cy="14" r="2.5" className="fill-amber-400" />
            </svg>
            <div>
              <h1 className="text-base font-semibold tracking-tight">GEX Tracker</h1>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest">
                Gamma Exposure Dashboard
                {demoMode && <span className="ml-2 text-amber-400">(Demo)</span>}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Symbol toggle */}
            <div className="flex items-center bg-muted rounded-md p-0.5">
              {(["SPY", "SPX"] as const).map((s) => (
                <button
                  key={s}
                  data-testid={`btn-symbol-${s.toLowerCase()}`}
                  onClick={() => setSymbol(s)}
                  className={`px-3 py-1 text-xs font-semibold rounded-sm transition-colors ${
                    symbol === s
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Refresh */}
            <Button
              variant="ghost"
              size="icon"
              onClick={handleRefresh}
              disabled={isFetching || !dataEnabled}
              data-testid="btn-refresh"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>

            {/* Last updated */}
            {lastFetched && (
              <span className="text-[10px] text-muted-foreground font-mono tabular-nums hidden sm:inline">
                {timeAgo(lastFetched)}
              </span>
            )}

            {/* Push notifications */}
            <PushNotifications />

            {/* Theme toggle */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsDark(!isDark)}
              data-testid="btn-theme-toggle"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            <SettingsModal />
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 py-4">
        <Tabs defaultValue="dashboard" className="space-y-4">
          {/* Tab bar */}
          <TabsList
            className="h-8 bg-muted/50 border border-border/50 p-0.5"
            data-testid="main-tabs-list"
          >
            <TabsTrigger
              value="dashboard"
              className="h-7 px-4 text-xs font-medium"
              data-testid="tab-dashboard"
            >
              Dashboard
            </TabsTrigger>
            <TabsTrigger
              value="option-chain"
              className="h-7 px-4 text-xs font-medium"
              data-testid="tab-option-chain"
            >
              Option Chain
            </TabsTrigger>
            <TabsTrigger
              value="expirations"
              className="h-7 px-4 text-xs font-medium"
              data-testid="tab-expirations"
            >
              Expirations
            </TabsTrigger>
            <TabsTrigger
              value="squeeze"
              className="h-7 px-4 text-xs font-medium"
              data-testid="tab-squeeze"
            >
              Squeeze Scanner
            </TabsTrigger>
          </TabsList>

          {/* Dashboard tab */}
          <TabsContent value="dashboard" className="space-y-4 mt-0">
            {/* Setup prompt if no API key */}
            {!hasApiKey && !demoMode && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex items-start gap-3">
                <Key className="h-5 w-5 text-amber-400 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-amber-400">API Key Required</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Click the gear icon above to enter your FlashAlpha API key.
                    Get a free key at{" "}
                    <a href="https://flashalpha.com/pricing" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                      flashalpha.com
                    </a>{" "}
                    — no credit card required (5 requests/day).
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={() => setDemoMode(true)}
                    data-testid="btn-load-demo"
                  >
                    <Play className="h-3 w-3 mr-1.5" />
                    Preview with Demo Data
                  </Button>
                </div>
              </div>
            )}

            {/* Error display */}
            {hasError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-red-500">Error Fetching Data</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {(gexError as Error)?.message || (levelsError as Error)?.message || "Failed to load data. Check your API key and try again."}
                  </p>
                </div>
              </div>
            )}

            {/* Expiration Filter — shown when data is available */}
            {dataEnabled && expirations.length > 0 && (
              <ExpirationFilter
                expirations={expirations}
                selectedExpiration={selectedExpiration}
                onSelect={setSelectedExpiration}
              />
            )}

            {/* Active expiration indicator */}
            {selectedExpiration && (
              <div className="flex items-center gap-2 text-[11px] text-amber-400/80 font-mono">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                Filtered to {selectedExpiration} expiry — GEX computed from CBOE chain data
              </div>
            )}

            {/* KPI Cards */}
            <KpiCards gexData={activeGexData} levelsData={activeLevelsData} isLoading={isLoading && dataEnabled} barchartData={barchartData} />

            {/* Key Levels */}
            <KeyLevels levelsData={activeLevelsData} spotPrice={spotPrice} isLoading={levelsLoading && dataEnabled && !selectedExpiration} />

            {/* GEX Chart */}
            <GexChart gexData={activeGexData} isLoading={gexLoading && dataEnabled && !selectedExpiration} />

            {/* History */}
            <HistoryTable snapshots={historyData || []} isLoading={historyLoading} />

            {/* Footer */}
            <div className="text-center py-4 text-[10px] text-muted-foreground">
              Data powered by{" "}
              <a href="https://flashalpha.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                FlashAlpha
              </a>
              {" "}· Options data via{" "}
              <a href="https://cboe.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                CBOE
              </a>
              {" "}· Reference levels via{" "}
              <a href="https://barchart.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Barchart
              </a>
              {" "}· For informational purposes only · Not financial advice
            </div>
          </TabsContent>

          {/* Option Chain tab */}
          <TabsContent value="option-chain" className="mt-0">
            <OptionChain
              symbol={symbol}
              demoMode={demoMode}
              apiPrefix={apiPrefix}
            />
          </TabsContent>

          {/* Expirations tab */}
          <TabsContent value="expirations" className="mt-0">
            <ExpirationExplorer symbol={symbol} demoMode={demoMode} />
          </TabsContent>

          {/* Squeeze Scanner tab */}
          <TabsContent value="squeeze" className="mt-0">
            <SqueezeScanner symbol={symbol} demoMode={demoMode} />
          </TabsContent>
        </Tabs>
      </main>

      {/* iOS / Android install prompt */}
      <InstallPrompt />
    </div>
  );
}
