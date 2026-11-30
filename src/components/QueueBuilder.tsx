import { ChevronDown, Dices, Play, Search, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { DEFAULT_QUEUE, type QueueConfig } from "../lib/types";
import { cn } from "../lib/utils";
import { Badge, Button, Input, Kbd, Label, Select, Switch } from "./ui";

interface QueueBuilderProps {
  config: QueueConfig;
  onChange: (patch: Partial<QueueConfig>) => void;
  onReset: () => void;
  categories: string[];
  matchCount: number;
  totalCount: number;
  sessionActive: boolean;
  onStartSession: () => void;
}

export function QueueBuilder({
  config,
  onChange,
  onReset,
  categories,
  matchCount,
  totalCount,
  sessionActive,
  onStartSession,
}: QueueBuilderProps) {
  const [open, setOpen] = useState(false);

  const activeFilters = [
    config.category !== "all",
    config.minRating !== "",
    config.maxRating !== "",
    config.minReviews !== "",
    config.maxReviews !== "",
    config.claimed !== "any",
    config.location !== "",
    config.search !== "",
    config.includeFlagged,
    config.includeSnoozed,
  ].filter(Boolean).length;

  return (
    <div className="rounded-xl border border-border/80 bg-card shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="group flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground group-hover:text-foreground">
            <SlidersHorizontal className="h-4 w-4" />
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium">Queue settings</span>
            {activeFilters > 0 ? (
              <Badge variant="default">{activeFilters} active</Badge>
            ) : (
              <span className="hidden text-xs text-muted-foreground sm:inline">Default order</span>
            )}
            <ChevronDown
              className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")}
            />
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-muted-foreground tabular">
            <span className="font-semibold text-foreground">{matchCount.toLocaleString()}</span>
            <span className="hidden sm:inline"> of {totalCount.toLocaleString()}</span> leads
          </span>
          {activeFilters > 0 && (
            <Button variant="ghost" size="xs" onClick={onReset} className="text-muted-foreground">
              <X /> Clear
            </Button>
          )}
          <Button size="sm" onClick={onStartSession} disabled={matchCount === 0}>
            <Play /> {sessionActive ? "Rebuild queue" : "Start session"}
          </Button>
        </div>
      </div>

      {open && (
        <div className="space-y-5 border-t border-border/70 px-4 py-5 sm:px-5">
          <div>
            <Label htmlFor="queue-search">
              Search <Kbd className="ml-1">/</Kbd>
            </Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="queue-search"
                value={config.search}
                onChange={(event) => onChange({ search: event.target.value })}
                placeholder="Business name, phone, city…"
                className="pl-9"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>Category</Label>
              <Select value={config.category} onChange={(event) => onChange({ category: event.target.value })}>
                <option value="all">All categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Claimed</Label>
              <Select
                value={config.claimed}
                onChange={(event) => onChange({ claimed: event.target.value as QueueConfig["claimed"] })}
              >
                <option value="any">Any</option>
                <option value="claimed">Claimed</option>
                <option value="unclaimed">Unclaimed</option>
              </Select>
            </div>
            <div>
              <Label>Neighborhood / ZIP</Label>
              <Input
                value={config.location}
                onChange={(event) => onChange({ location: event.target.value })}
                placeholder="South Lamar, 78704…"
              />
            </div>
            <div>
              <Label>Order by</Label>
              <div className="flex gap-2">
                <Select
                  value={config.sort}
                  onChange={(event) => {
                    const sort = event.target.value as QueueConfig["sort"];
                    onChange({ sort, ...(sort === "random" ? { randomSeed: Date.now() % 1000000 } : {}) });
                  }}
                >
                  <option value="rank">Spreadsheet rank</option>
                  <option value="rating">Rating (high → low)</option>
                  <option value="reviews">Review count</option>
                  <option value="random">Random</option>
                </Select>
                {config.sort === "random" && (
                  <Button
                    variant="outline"
                    size="icon"
                    title="Reshuffle"
                    onClick={() => onChange({ randomSeed: Date.now() % 1000000 })}
                  >
                    <Dices />
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>Min rating</Label>
              <Input
                type="number"
                min={0}
                max={5}
                step={0.1}
                placeholder="0"
                value={config.minRating}
                onChange={(event) => onChange({ minRating: event.target.value })}
              />
            </div>
            <div>
              <Label>Max rating</Label>
              <Input
                type="number"
                min={0}
                max={5}
                step={0.1}
                placeholder="5"
                value={config.maxRating}
                onChange={(event) => onChange({ maxRating: event.target.value })}
              />
            </div>
            <div>
              <Label>Min reviews</Label>
              <Input
                type="number"
                min={0}
                placeholder="0"
                value={config.minReviews}
                onChange={(event) => onChange({ minReviews: event.target.value })}
              />
            </div>
            <div>
              <Label>Max reviews</Label>
              <Input
                type="number"
                min={0}
                placeholder="∞"
                value={config.maxReviews}
                onChange={(event) => onChange({ maxReviews: event.target.value })}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border/70 pt-4">
            <label className="flex items-center gap-2.5 text-[13px] text-muted-foreground">
              <Switch
                checked={config.includeFlagged}
                onCheckedChange={(includeFlagged) => onChange({ includeFlagged })}
                label="Include flagged leads"
              />
              Include flagged
            </label>
            <label className="flex items-center gap-2.5 text-[13px] text-muted-foreground">
              <Switch
                checked={config.includeSnoozed}
                onCheckedChange={(includeSnoozed) => onChange({ includeSnoozed })}
                label="Include snoozed leads"
              />
              Include snoozed
            </label>
            <span className="text-[11px] text-muted-foreground/70">
              DNC is always excluded · default order: {DEFAULT_QUEUE.sort}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
