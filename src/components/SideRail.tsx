import { AlarmClock, ArrowRight, CalendarClock, ChevronRight, Clock, Keyboard, PhoneCall } from "lucide-react";
import { formatDateTime, formatPhone } from "../lib/format";
import type { Lead } from "../lib/types";
import { cn } from "../lib/utils";
import { Badge, Button, Card, Kbd } from "./ui";

interface SideRailProps {
  dueCallbacks: Lead[];
  upcomingCallbacks: number;
  queue: Lead[];
  currentId: string | null;
  completed: boolean;
  onSelect: (lead: Lead) => void;
  onSnooze: (lead: Lead) => void;
  onOpenAllLeads: () => void;
  onOpenShortcuts: () => void;
}

export function SideRail({
  dueCallbacks,
  upcomingCallbacks,
  queue,
  currentId,
  completed,
  onSelect,
  onSnooze,
  onOpenAllLeads,
  onOpenShortcuts,
}: SideRailProps) {
  const currentIndex = currentId ? queue.findIndex((lead) => lead.placeId === currentId) : -1;
  const upNext = completed
    ? []
    : queue.slice(Math.max(0, currentIndex + 1), Math.max(0, currentIndex + 1) + 7);

  return (
    <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
      <DueCallbacksCard
        dueCallbacks={dueCallbacks}
        onSelect={onSelect}
        onSnooze={onSnooze}
        className="hidden xl:block"
      />

      <Card className="overflow-hidden shadow-soft">
        <div className="flex items-center justify-between gap-2 px-4 pb-2.5 pt-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <Clock className="h-4 w-4 text-muted-foreground" /> Up next
          </div>
          <span className="text-[11px] tabular text-muted-foreground">
            {completed ? 0 : queue.length} in queue
          </span>
        </div>
        {upNext.length ? (
          <div className="divide-y divide-border/60 border-y border-border/60">
            {upNext.map((lead, index) => (
              <button
                key={lead.placeId}
                type="button"
                onClick={() => onSelect(lead)}
                className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/50"
              >
                <span className="w-4 shrink-0 text-right text-[11px] tabular text-muted-foreground/70">
                  {(currentIndex >= 0 ? currentIndex + 2 : 0) + index}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium group-hover:text-primary">{lead.title}</span>
                  <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                    {lead.totalScore ? `${lead.totalScore.toFixed(1)}★` : "—"}
                    <span className="text-border">·</span>
                    {lead.categoryName || "Uncategorized"}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/40 group-hover:text-foreground" />
              </button>
            ))}
          </div>
        ) : (
          <div className="border-y border-border/60 px-4 py-8 text-center text-xs text-muted-foreground">
            {completed
              ? "Queue complete — start a new session."
              : queue.length
                ? "You're at the end of this queue."
                : "No leads in the active queue."}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <span className="text-[11px] text-muted-foreground">
            {upcomingCallbacks > 0
              ? `${upcomingCallbacks} upcoming callback${upcomingCallbacks === 1 ? "" : "s"}`
              : "No upcoming callbacks"}
          </span>
          <Button variant="ghost" size="xs" onClick={onOpenAllLeads} className="text-muted-foreground">
            All leads <ArrowRight />
          </Button>
        </div>
      </Card>

      <Card className="hidden px-4 py-3.5 xl:block">
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
            <Keyboard className="h-4 w-4" /> Keyboard-first
          </span>
          <span className="flex items-center gap-1">
            <Kbd>1</Kbd>
            <Kbd>4</Kbd>
            <Kbd>9</Kbd>
            <Kbd>?</Kbd>
          </span>
        </button>
        <div className="mt-2.5 flex items-center gap-2 text-[11px] leading-relaxed text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
          Callback leads resurface automatically in this rail.
        </div>
      </Card>
    </aside>
  );
}

export function DueCallbacksCard({
  dueCallbacks,
  onSelect,
  onSnooze,
  className,
}: {
  dueCallbacks: Lead[];
  onSelect: (lead: Lead) => void;
  onSnooze: (lead: Lead) => void;
  className?: string;
}) {
  if (!dueCallbacks.length) return null;
  return (
    <Card className={cn("overflow-hidden border-violet-500/30 shadow-soft", className)}>
      <div className="flex items-center justify-between gap-2 bg-violet-500/[0.08] px-4 py-3">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-violet-300">
          <AlarmClock className="h-4 w-4" />
          Due callbacks
        </div>
        <Badge variant="violet">{dueCallbacks.length}</Badge>
      </div>
      <div className="max-h-72 divide-y divide-border/60 overflow-y-auto border-t border-violet-500/20">
        {dueCallbacks.map((lead) => (
          <div key={lead.placeId} className="px-4 py-3">
            <button type="button" onClick={() => onSelect(lead)} className="group w-full text-left">
              <div className="truncate text-[13px] font-medium group-hover:text-primary">{lead.title}</div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="truncate">{formatPhone(lead.phone) || "No phone"}</span>
                <span className="shrink-0 text-violet-400">{formatDateTime(lead.nextCallbackAt)}</span>
              </div>
            </button>
            <div className="mt-2 flex items-center gap-1">
              <Button variant="outline" size="xs" onClick={() => onSelect(lead)}>
                <PhoneCall /> Call now
              </Button>
              <Button variant="ghost" size="xs" onClick={() => onSnooze(lead)} className="text-muted-foreground">
                Snooze 1h
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
