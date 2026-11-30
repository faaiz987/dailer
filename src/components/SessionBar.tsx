import { Clock, Coffee, Pause, Play, RotateCcw, Sparkles, Target, ThumbsUp, Users, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDuration } from "../lib/format";
import type { SessionState } from "../lib/types";
import type { SessionStats } from "../lib/queue";
import { cn } from "../lib/utils";
import { Badge, Button } from "./ui";

interface SessionBarProps {
  session: SessionState | null;
  stats: SessionStats;
  queueLength: number;
  completed: boolean;
  onStart: () => void;
  onPauseResume: () => void;
  onRestart: () => void;
}

function useElapsed(session: SessionState | null, completed: boolean): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!session?.active && !completed) return;
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [session?.active, completed]);
  if (!session) return 0;
  const end =
    session.active || completed
      ? Date.now()
      : new Date(session.pausedAt ?? session.startedAt).getTime();
  return Math.max(0, end - new Date(session.startedAt).getTime() - (session.totalPausedMs ?? 0));
}

export function SessionBar({ session, stats, queueLength, completed, onStart, onPauseResume, onRestart }: SessionBarProps) {
  const elapsed = useElapsed(session, completed);

  if (!session) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border/80 bg-card/50 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 text-xs text-muted-foreground">
          <Coffee className="h-4 w-4 shrink-0" />
          <span className="leading-relaxed">
            No session yet. Queue settings above decide who gets called — stats start when you do.
          </span>
        </div>
        <Button size="sm" onClick={onStart} disabled={queueLength === 0}>
          <Play /> Start session
        </Button>
      </div>
    );
  }

  const paused = !session.active && !completed;

  return (
    <div className="rounded-xl border border-border/80 bg-card px-4 py-3.5 shadow-soft sm:px-5 sm:py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Badge variant={completed ? "success" : paused ? "warning" : "default"} className="px-2.5 py-1">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                completed ? "bg-emerald-400" : paused ? "bg-amber-400" : "animate-pulse bg-emerald-400",
              )}
            />
            {completed ? "Session complete" : paused ? "Paused" : "Session live"}
          </Badge>
          <span className="text-xs text-muted-foreground tabular">
            <Clock className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px" />
            {formatDuration(elapsed)} elapsed
            <span className="mx-1.5 text-border">·</span>
            {queueLength} in queue
          </span>
          {completed && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Queue finished
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {!completed && (
            <Button variant={paused ? "default" : "outline"} size="sm" onClick={onPauseResume}>
              {paused ? <Play /> : <Pause />} {paused ? "Resume" : "Pause"}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onRestart} title="Start a fresh session from the current filters">
            <RotateCcw /> New session
          </Button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-border/70 pt-4 sm:grid-cols-3 lg:grid-cols-6">
        <Metric icon={Target} label="Calls" value={stats.calls} />
        <Metric icon={Users} label="Connects" value={stats.connects} />
        <Metric icon={ThumbsUp} label="Interested" value={stats.interested} tone="success" />
        <Metric icon={Clock} label="Callbacks" value={stats.callbacks} tone="violet" />
        <Metric icon={XCircle} label="DNC" value={stats.dnc} tone="danger" />
        <Metric
          icon={Clock}
          label="Avg / call"
          value={stats.calls ? formatDuration(elapsed / stats.calls) : "—"}
          mono
        />
      </div>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  tone,
  mono,
}: {
  icon: typeof Target;
  label: string;
  value: number | string;
  tone?: "success" | "violet" | "danger";
  mono?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted/60",
          tone === "success"
            ? "text-emerald-500"
            : tone === "violet"
              ? "text-violet-400"
              : tone === "danger"
                ? "text-red-400"
                : "text-muted-foreground",
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <div className={cn("text-base font-semibold leading-none tabular", mono && "text-sm")}>{value}</div>
        <div className="mt-1 truncate text-[11px] text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}
