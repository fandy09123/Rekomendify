import { AlertTriangle, Volume2 } from "lucide-react";

interface IncidentTickerProps {
  text?: string | null;
  active?: boolean | null;
}

export function IncidentTicker({ text, active }: IncidentTickerProps) {
  if (!active || !text) return null;

  return (
    <aside
      aria-label="Informasi Darurat atau Situasi Desa"
      className="relative z-20 flex items-center gap-2.5 overflow-hidden bg-amber-500/15 border-y border-amber-500/30 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 backdrop-blur-sm"
    >
      <div className="flex items-center gap-1 shrink-0 font-semibold uppercase tracking-wider text-[10px] bg-amber-500 text-white dark:text-zinc-900 px-1.5 py-0.5 rounded shadow-xs">
        <Volume2 className="h-3 w-3 animate-pulse" />
        <span>Kabar Warga</span>
      </div>
      <div className="overflow-hidden whitespace-nowrap w-full">
        <div className="inline-block animate-marquee font-medium">{text}</div>
      </div>
    </aside>
  );
}
