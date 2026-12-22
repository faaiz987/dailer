import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Globe,
  Loader2,
  Mail,
  MailCheck,
  MailX,
  Search,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { lastEmailLog, leadEmail } from "../lib/email";
import { formatDateTime, formatPhone } from "../lib/format";
import { flagsFor, statusLabel } from "../lib/queue";
import type { Lead, WebsiteAudit } from "../lib/types";
import { cn } from "../lib/utils";
import { websiteDomain, websiteKind } from "../lib/website";
import { StatusBadge } from "./status";
import { Badge, Button, Dialog, Input, Kbd, Select } from "./ui";
import { WebsiteAnalysis, WebsiteStatusBadge } from "./WebsiteAnalysis";

function flagBadge(flags: ReturnType<typeof flagsFor>): string | null {
  if (flags.dnc) return "DNC";
  if (flags.closed) return "Closed";
  if (flags.noPhone) return "No phone";
  if (flags.area) return "Area";
  return null;
}

type SortKey = "rank" | "title" | "category" | "rating" | "reviews" | "claimed" | "status" | "attempts" | "lastCalled";
type SortDir = "asc" | "desc";

const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 52;
const MOBILE_LIMIT = 150;

interface ListViewProps {
  leads: Lead[];
  onSelect: (lead: Lead) => void;
  audits: Record<string, WebsiteAudit>;
  analyzingId: string | null;
  onAnalyze: (lead: Lead) => void;
  emailingIds: string[];
  onEmail: (lead: Lead) => void;
}

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "queue", label: "Dialable" },
  { value: "new", label: "New" },
  { value: "attempted", label: "Called at least once" },
  { value: "callback", label: "Callback" },
  { value: "interested", label: "Interested" },
  { value: "flagged", label: "Flagged / excluded" },
  { value: "dnc", label: "Do not call" },
];

export function ListView({ leads, onSelect, audits, analyzingId, onAnalyze, emailingIds, onEmail }: ListViewProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("rank");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);
  const [analysisLead, setAnalysisLead] = useState<Lead | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => setViewportHeight(element.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setScrollTop(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [search, status, sortKey, sortDir]);

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = leads.filter((lead) => {
      const flags = flagsFor(lead);
      if (status === "new" && lead.status !== "new") return false;
      if (status === "callback" && lead.status !== "callback") return false;
      if (status === "interested" && lead.status !== "interested") return false;
      if (status === "attempted" && lead.attempts === 0) return false;
      if (status === "dnc" && lead.status !== "dnc") return false;
      if (status === "flagged" && !(flags.flagged || flags.dnc)) return false;
      if (status === "queue" && (flags.dnc || flags.flagged)) return false;
      if (query) {
        const haystack = `${lead.title} ${lead.categoryName} ${lead.phone} ${lead.city} ${lead.state} ${lead.postalCode} ${lead.neighborhood} ${formatPhone(lead.phone)} ${leadEmail(lead)}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    const value = (lead: Lead): string | number => {
      switch (sortKey) {
        case "title":
          return lead.title.toLowerCase();
        case "category":
          return (lead.categoryName || "").toLowerCase();
        case "rating":
          return lead.totalScore ?? -1;
        case "reviews":
          return lead.reviewsCount ?? -1;
        case "claimed":
          return lead.claimThisBusiness ? 1 : 0;
        case "status":
          return statusLabel(lead.status).toLowerCase();
        case "attempts":
          return lead.attempts;
        case "lastCalled":
          return lead.lastCalledAt ? new Date(lead.lastCalledAt).getTime() : -1;
        case "rank":
        default:
          return lead.rank ?? Number.MAX_SAFE_INTEGER;
      }
    };

    filtered.sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      let result = 0;
      if (typeof va === "string" && typeof vb === "string") result = va.localeCompare(vb);
      else result = Number(va) - Number(vb);
      if (result === 0) result = a.title.localeCompare(b.title);
      return sortDir === "asc" ? result : -result;
    });
    return filtered;
  }, [leads, search, status, sortKey, sortDir]);

  const start = Math.max(0, Math.floor(Math.max(0, scrollTop - HEADER_HEIGHT) / ROW_HEIGHT) - 6);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + 12;
  const visible = rows.slice(start, start + visibleCount);
  const totalHeight = rows.length * ROW_HEIGHT;

  const sortBy = (key: SortKey) => {
    if (key === sortKey) setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "title" || key === "category" || key === "rank" || key === "status" ? "asc" : "desc");
    }
  };

  const sortIcon = (key: SortKey) => {
    if (key !== sortKey) return <ArrowUpDown className="h-3 w-3 opacity-30" />;
    return sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />;
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-soft">
      <div className="space-y-3 border-b border-border/70 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-[13px] font-semibold">Leads</span>
            <Badge variant="secondary" className="tabular">
              {rows.length.toLocaleString()} shown
            </Badge>
            <span className="hidden text-[11px] text-muted-foreground sm:inline">
              {leads.length.toLocaleString()} total
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search all leads…"
              className="pl-9"
            />
          </div>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} className="sm:w-[190px]">
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Mobile: card rows instead of a wide table */}
      <div className="divide-y divide-border/60 md:hidden">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <Search className="mb-3 h-6 w-6 text-muted-foreground/40" />
            <div className="text-sm font-medium">No leads match these filters</div>
            <div className="mt-1 text-xs text-muted-foreground">Try a different search or status.</div>
          </div>
        ) : (
          rows.slice(0, MOBILE_LIMIT).map((lead) => {
            const flags = flagsFor(lead);
            const flag = flagBadge(flags);
            return (
              <div
                key={lead.placeId}
                className={cn("flex items-center gap-1.5 py-1 pl-2 pr-3", flags.dnc && "opacity-60")}
              >
                <button
                  type="button"
                  onClick={() => onSelect(lead)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors active:bg-accent/60"
                >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium">{lead.title}</span>
                    {flag && (
                      <Badge
                        variant={flags.dnc ? "destructive" : "warning"}
                        className="shrink-0 px-1.5 py-0.5 text-[9px]"
                        title={flags.reason ?? "Excluded from queue"}
                      >
                        {flag}
                      </Badge>
                    )}
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {lead.categoryName || "Uncategorized"}
                    <span className="mx-1.5 text-border">·</span>
                    {lead.phone ? formatPhone(lead.phone) : "No phone"}
                  </span>
                  <span className="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="text-amber-400">★</span>
                    {lead.totalScore?.toFixed(1) ?? "—"}
                    <span className="text-border">·</span>
                    {lead.attempts || 0} {lead.attempts === 1 ? "try" : "tries"}
                    {lead.lastCalledAt && (
                      <>
                        <span className="text-border">·</span>
                        {formatDateTime(lead.lastCalledAt)}
                      </>
                    )}
                    <span className="text-border">·</span>
                    {websiteKind(lead) === "none" ? (
                      <span className="text-amber-500/90">No website</span>
                    ) : audits[lead.placeId]?.score != null ? (
                      <span>Site {audits[lead.placeId].score}</span>
                    ) : (
                      <span className="text-muted-foreground/70">Site not checked</span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-2">
                  <StatusBadge status={lead.status} />
                  <ChevronRight className="h-4 w-4 text-muted-foreground/40" />
                </span>
                </button>
                <EmailButton lead={lead} sending={emailingIds.includes(lead.placeId)} onEmail={onEmail} />
              </div>
            );
          })
        )}
        {rows.length > MOBILE_LIMIT && (
          <div className="px-4 py-3 text-center text-[11px] text-muted-foreground">
            Showing the first {MOBILE_LIMIT} of {rows.length.toLocaleString()} — narrow the filters to see more.
          </div>
        )}
      </div>

      {/* Desktop: virtualized table */}
      <div
        ref={scrollRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        className="hidden max-h-[calc(100vh-300px)] min-h-[420px] overflow-auto md:block"
      >
        <div className="sticky top-0 z-10 min-w-[1310px] border-b border-border/70 bg-card/95 backdrop-blur">
          <div className="grid-table h-[44px] items-center px-4 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <SortHeader label="Business" active={sortKey === "title"} onClick={() => sortBy("title")} icon={sortIcon("title")} />
            <SortHeader label="Category" active={sortKey === "category"} onClick={() => sortBy("category")} icon={sortIcon("category")} />
            <span>Phone</span>
            <SortHeader label="Rating" active={sortKey === "rating"} onClick={() => sortBy("rating")} icon={sortIcon("rating")} />
            <SortHeader label="Reviews" active={sortKey === "reviews"} onClick={() => sortBy("reviews")} icon={sortIcon("reviews")} />
            <SortHeader label="Claimed" active={sortKey === "claimed"} onClick={() => sortBy("claimed")} icon={sortIcon("claimed")} />
            <span>Website</span>
            <span>Email</span>
            <SortHeader label="Status" active={sortKey === "status"} onClick={() => sortBy("status")} icon={sortIcon("status")} />
            <SortHeader label="Tries" active={sortKey === "attempts"} onClick={() => sortBy("attempts")} icon={sortIcon("attempts")} />
            <SortHeader label="Last called" active={sortKey === "lastCalled"} onClick={() => sortBy("lastCalled")} icon={sortIcon("lastCalled")} />
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-24 text-center">
            <Search className="mb-3 h-6 w-6 text-muted-foreground/40" />
            <div className="text-sm font-medium">No leads match these filters</div>
            <div className="mt-1 text-xs text-muted-foreground">Try a different search or status filter.</div>
          </div>
        ) : (
          <div className="relative min-w-[1310px]" style={{ height: totalHeight }}>
            <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
              {visible.map((lead) => {
                const flags = flagsFor(lead);
                return (
                  <div
                    key={lead.placeId}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelect(lead)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        onSelect(lead);
                      }
                    }}
                    style={{ height: ROW_HEIGHT }}
                    className={cn(
                      "grid-table cursor-pointer items-center border-b border-border/50 px-4 text-xs transition-colors hover:bg-accent/50 focus-visible:bg-accent/60 focus-visible:outline-none",
                      flags.dnc && "opacity-60",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-1.5 pr-3">
                      <span className="truncate font-medium text-foreground">{lead.title}</span>
                      {flagBadge(flags) && (
                        <Badge
                          variant={flags.dnc ? "destructive" : "warning"}
                          className="h-4 shrink-0 px-1 py-0 text-[9px]"
                          title={flags.reason ?? "Excluded from queue"}
                        >
                          {flagBadge(flags)}
                        </Badge>
                      )}
                      {lead.notes && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" title="Has notes" />}
                    </div>
                    <div className="truncate pr-3 text-muted-foreground">{lead.categoryName || "—"}</div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">
                      {lead.phone ? formatPhone(lead.phone) : <span className="text-amber-500/80">No phone</span>}
                    </div>
                    <div className="flex items-center gap-1 tabular">
                      <span className={cn(lead.totalScore != null ? "text-amber-400" : "text-muted-foreground")}>★</span>
                      {lead.totalScore?.toFixed(1) ?? "—"}
                    </div>
                    <div className="tabular text-muted-foreground">{lead.reviewsCount?.toLocaleString() ?? "—"}</div>
                    <div>
                      <span className={lead.claimThisBusiness ? "text-emerald-500" : "text-amber-500"}>
                        {lead.claimThisBusiness ? "Claimed" : "Unclaimed"}
                      </span>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setAnalysisLead(lead);
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                        title={
                          lead.website
                            ? `${websiteDomain(lead.website)} — view website analysis`
                            : "No website — view website-development suggestions"
                        }
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors hover:border-primary/50 hover:text-foreground",
                          websiteKind(lead) === "none"
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : audits[lead.placeId]?.score != null
                              ? "border-border/70 bg-background/40 text-muted-foreground"
                              : "border-border/70 bg-background/40 text-muted-foreground/80",
                        )}
                      >
                        <Globe className="h-3 w-3" />
                        {websiteKind(lead) === "none"
                          ? "No site"
                          : websiteKind(lead) === "social"
                            ? "Social"
                            : audits[lead.placeId]?.score != null
                              ? audits[lead.placeId].score
                              : "Analyze"}
                      </button>
                    </div>
                    <div>
                      <EmailButton
                        lead={lead}
                        sending={emailingIds.includes(lead.placeId)}
                        onEmail={onEmail}
                      />
                    </div>
                    <div>
                      <StatusBadge status={lead.status} />
                    </div>
                    <div className="tabular text-muted-foreground">{lead.attempts || "—"}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {lead.lastCalledAt ? formatDateTime(lead.lastCalledAt) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-2.5 text-[11px] text-muted-foreground sm:px-5">
        <span className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" /> {rows.length.toLocaleString()} rows · tap to open in the dialer
        </span>
        <span className="hidden items-center gap-1.5 md:flex">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          scroll
        </span>
      </div>

      {analysisLead && (
        <Dialog
          open
          onClose={() => setAnalysisLead(null)}
          title={
            <span className="flex flex-wrap items-center gap-2">
              Website analysis
              <WebsiteStatusBadge lead={analysisLead} audit={audits[analysisLead.placeId] ?? null} />
            </span>
          }
          description={
            analysisLead.website
              ? `${analysisLead.title} · ${websiteDomain(analysisLead.website)}`
              : `${analysisLead.title} · no website on file`
          }
          size="lg"
          footer={
            <Button variant="outline" onClick={() => setAnalysisLead(null)}>
              Close
            </Button>
          }
        >
          <WebsiteAnalysis
            lead={analysisLead}
            audit={audits[analysisLead.placeId] ?? null}
            analyzing={analyzingId === analysisLead.placeId}
            onAnalyze={() => onAnalyze(analysisLead)}
          />
        </Dialog>
      )}
    </div>
  );
}

function EmailButton({
  lead,
  sending,
  onEmail,
}: {
  lead: Lead;
  sending: boolean;
  onEmail: (lead: Lead) => void;
}) {
  const email = leadEmail(lead);
  const last = lastEmailLog(lead);
  const state = sending
    ? "sending"
    : !email
      ? "none"
      : last?.status === "failed"
        ? "failed"
        : last?.status === "sent"
          ? "sent"
          : "idle";
  const label =
    state === "sending"
      ? "Sending"
      : state === "none"
        ? "No email"
        : state === "failed"
          ? "Retry"
          : state === "sent"
            ? "Sent"
            : "Email";
  const title = !email
    ? "No email address on file"
    : sending
      ? `Writing and sending a personalized email to ${email}…`
      : last
        ? `${last.status === "sent" ? "Last sent" : "Last attempt failed"} ${formatDateTime(last.at)} to ${email}${
            last.subject ? ` · ${last.subject}` : ""
          }${last.error ? ` · ${last.error}` : ""}. Click to send again.`
        : `Write and send a personalized AI email to ${email}`;
  const Icon = sending
    ? Loader2
    : !email
      ? Mail
      : last?.status === "failed"
        ? MailX
        : last?.status === "sent"
          ? MailCheck
          : Mail;

  return (
    <button
      type="button"
      disabled={!email || sending}
      onClick={(event) => {
        event.stopPropagation();
        onEmail(lead);
      }}
      onKeyDown={(event) => event.stopPropagation()}
      title={title}
      aria-label={title}
      className={cn(
        "inline-flex h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 text-[10.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed",
        state === "none" && "border-border/60 bg-background/40 text-muted-foreground/60",
        state === "idle" &&
          "border-primary/35 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15",
        state === "sending" && "border-primary/35 bg-primary/10 text-primary",
        state === "sent" &&
          "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400",
        state === "failed" &&
          "border-amber-500/40 bg-amber-500/10 text-amber-600 hover:bg-amber-500/15 dark:text-amber-400",
      )}
    >
      <Icon className={cn("h-3 w-3", sending && "animate-spin")} />
      <span>{label}</span>
    </button>
  );
}

function SortHeader({
  label,
  active,
  onClick,
  icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-1 text-left uppercase tracking-wider transition-colors hover:text-foreground",
        active && "text-foreground",
      )}
    >
      {label}
      {icon}
    </button>
  );
}
