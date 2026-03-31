import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { KpiCards } from "@/components/kpi-cards";
import { KeyLevels } from "@/components/key-levels";
import { GexChart, CallPutBreakdownChart } from "@/components/gex-chart";
import { HistoryTable } from "@/components/history-table";
import { SettingsModal } from "@/components/settings-modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatTimestamp } from "@/lib/format";
import {
  Settings,
  Sun,
  Moon,
  RefreshCw,
  AlertTriangle,
  KeyRound,
} from "lucide-react";

interface DashboardProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

export default function Dashboard({ isDark, onToggleTheme }: DashboardProps) {
  const [symbol, setSymbol] = useState<"SPY" | "SPX">("SPY");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const { data: apiKeyStatus } = useQuery<{
    key: string;
    value: string | null;
    hasKey?: boolean;
  }>({
    queryKey: ["/api/settings/flashalpha_api_key"],
  });

  const hasApiKey = apiKeyStatus?.hasKey === true;

  const {
    data: gexData,
    isLoading: gexLoading,
    error: gexError,
    refetch: refetchGex,
  } = useQuery({
    queryKey: ["/api/gex", symbol],
    queryFn: async ({ queryKey }) => {
      const res = await apiRequest("GET", `/api/gex/${queryKey[1]}`);
      return res.json();
    },
    enabled: hasApiKey,
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: levelsData,
    isLoading: levelsLoading,
    error: levelsError,
    refetch: refetchLevels,
  } = useQuery({
    queryKey: ["/api/levels", symbol],
    queryFn: async ({ queryKey }) => {
      const res = await apiRequest("GET", `/api/levels/${queryKey[1]}`);
      return res.json();
    },
    enabled: hasApiKey,
    staleTime: 5 * 60 * 1000,
  });

  const isLoading = gexLoading || levelsLoading;
  const hasError = gexError || levelsError;

  const handleRefresh = () => {
    refetchGex();
    refetchLevels();
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* SVG Logo: gamma wave pulse */}
            <svg
              viewBox="0 0 32 32"
              fill="none"
              className="h-7 w-7 text-primary shrink-0"
              aria-label="GEX Tracker logo"
            >
              <path
                d="M2 20 L8 20 L11 8 L15 26 L19 12 L22 20 L26 20 L30 20"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="15" cy="16" r="14" stroke="currentColor" strokeWidth="1.5" opacity="0.2" />
            </svg>
            <h1 className="text-base font-semibold tracking-tight">
              GEX Tracker
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Symbol selector */}
            <div className="flex items-center bg-muted rounded-md p-0.5" data-testid="symbol-selector">
              {(["SPY", "SPX"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setSymbol(s)}
                  data-testid={`button-symbol-${s.toLowerCase()}`}
                  className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                    symbol === s
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Last updated */}
            {gexData?.as_of && (
              <span className="hidden sm:block text-xs text-muted-foreground ml-2" data-testid="text-last-updated">
                Updated {formatTimestamp(gexData.as_of)}
              </span>
            )}

            {/* Refresh */}
            {hasApiKey && (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleRefresh}
                disabled={isLoading}
                data-testid="button-refresh"
                className="h-8 w-8"
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              </Button>
            )}

            {/* Settings */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSettingsOpen(true)}
              data-testid="button-settings"
              className="h-8 w-8"
            >
              <Settings className="h-4 w-4" />
            </Button>

            {/* Theme toggle */}
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleTheme}
              data-testid="button-theme-toggle"
              className="h-8 w-8"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* No API Key Warning */}
        {!hasApiKey && (
          <div
            className="flex items-center gap-3 bg-amber-500/10 border border-amber-500/20 rounded-lg p-4"
            data-testid="alert-no-api-key"
          >
            <KeyRound className="h-5 w-5 text-amber-500 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-amber-500">API key required</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Configure your FlashAlpha API key to fetch live gamma exposure data.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSettingsOpen(true)}
              data-testid="button-setup-api-key"
              className="border-amber-500/30 text-amber-500 hover:bg-amber-500/10"
            >
              Setup
            </Button>
          </div>
        )}

        {/* Error State */}
        {hasError && hasApiKey && (
          <div className="flex items-center gap-3 bg-destructive/10 border border-destructive/20 rounded-lg p-4">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-destructive">Error fetching data</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {(gexError as Error)?.message || (levelsError as Error)?.message || "Unknown error"}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={handleRefresh}>
              Retry
            </Button>
          </div>
        )}

        {/* KPI Cards */}
        <KpiCards
          gexData={gexData}
          levelsData={levelsData}
          isLoading={isLoading && hasApiKey}
        />

        {/* Key Levels */}
        <KeyLevels levelsData={levelsData} isLoading={levelsLoading && hasApiKey} />

        {/* GEX Chart */}
        <GexChart gexData={gexData} isLoading={gexLoading && hasApiKey} />

        {/* Call/Put Breakdown */}
        <CallPutBreakdownChart gexData={gexData} isLoading={gexLoading && hasApiKey} />

        {/* History Table */}
        <HistoryTable symbol={symbol} />
      </main>

      {/* Settings Modal */}
      <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}
