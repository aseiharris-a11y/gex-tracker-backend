import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { Calendar } from "lucide-react";

interface ExpirationFilterProps {
  expirations: string[];
  selectedExpiration: string | null; // null = "All"
  onSelect: (exp: string | null) => void;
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

export function ExpirationFilter({ expirations, selectedExpiration, onSelect }: ExpirationFilterProps) {
  if (expirations.length === 0) return null;

  return (
    <div className="flex items-center gap-2" data-testid="dashboard-exp-filter">
      <div className="flex items-center gap-1.5 text-muted-foreground shrink-0">
        <Calendar className="h-3 w-3" />
        <span className="text-[10px] font-medium uppercase tracking-wider">Expiry</span>
      </div>
      <div
        className="flex gap-1.5 overflow-x-auto pb-0.5"
        style={{ scrollbarWidth: "none" }}
      >
        {/* "All" pill */}
        <button
          data-testid="btn-exp-all"
          onClick={() => onSelect(null)}
          className={cn(
            "flex-shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors whitespace-nowrap",
            selectedExpiration === null
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-muted/50 text-muted-foreground border-border hover:border-primary/50 hover:text-foreground",
          )}
        >
          All
        </button>

        {/* Per-expiration pills */}
        {expirations.map((exp) => {
          const dte = calcDTE(exp);
          const isActive = exp === selectedExpiration;
          return (
            <button
              key={exp}
              data-testid={`btn-dash-exp-${exp}`}
              onClick={() => onSelect(exp)}
              className={cn(
                "flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors whitespace-nowrap",
                isActive
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted/50 text-muted-foreground border-border hover:border-primary/50 hover:text-foreground",
              )}
            >
              <span>{fmtExpLabel(exp)}</span>
              <span
                className={cn(
                  "text-[9px] font-mono tabular-nums",
                  isActive ? "text-primary-foreground/80" : "text-muted-foreground/60",
                  dte === 0 && "text-amber-400",
                )}
              >
                {dte === 0 ? "0DTE" : `${dte}d`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
