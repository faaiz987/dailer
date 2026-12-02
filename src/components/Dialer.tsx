import {
  ArrowLeft,
  Ban,
  Building2,
  CalendarClock,
  Check,
  ClipboardCopy,
  Clock,
  ExternalLink,
  Globe,
  Grid3x3,
  Keyboard,
  MapPin,
  MessageSquare,
  Phone,
  PhoneOff,
  SkipForward,
  Star,
  StickyNote,
  Voicemail,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildCallTarget, describeCallTarget } from "../lib/call";
import { callElapsedMs, type CallSession, formatCallDuration } from "../lib/call-session";
import {
  buildAddress,
  formatDateTime,
  formatPhone,
  getOpenState,
  todayInChicago,
} from "../lib/format";
import { flagsFor } from "../lib/queue";
import type { AppSettings, Disposition, HistoryEntry, Lead, WebsiteAudit } from "../lib/types";
import { DAY_NAMES, DISPOSITIONS, DISPOSITION_KEYS } from "../lib/types";
import { cn } from "../lib/utils";
import { ClaimedBadge, StatusBadge } from "./status";
import { WebsiteAnalysis, WebsiteStatusBadge } from "./WebsiteAnalysis";
import { Badge, Button, Collapsible, Dialog, Input, Kbd, Label, RatingStars, Switch, Textarea, useToast } from "./ui";

interface DialerProps {
  lead: Lead | null;
  position: { index: number; total: number } | null;
  hasLeads: boolean;
  queueCount: number;
  activeFilteredCount: number;
  sessionActive: boolean;
  sessionPaused: boolean;
  settings: AppSettings;
  /** Call being tracked for this lead, once its number was handed off. */
  call: CallSession | null;
  /** Cached live website audit for this lead, if one was run. */
  websiteAudit: WebsiteAudit | null;
  analyzingWebsite: boolean;
  onAnalyzeWebsite: () => void;
  onCallStarted: (phone: string, label: string) => void;
  onCallEnded: () => void;
  onDispose: (lead: Lead, disposition: Disposition, opts?: { callbackAt?: string; note?: string }) => void;
  onSkip: () => void;
  onBack: () => void;
  onSnooze: (lead: Lead) => void;
  onSaveNotes: (placeId: string, notes: string) => void;
  onToggleDialerMode: () => void;
  onStartSession: () => void;
  onClearFilters: () => void;
  onImport: () => void;
  onLoadSample: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
  onWebhookCall: (phone: string) => void;
  onOpenDialpad: (seed?: string) => void;
  onFocusSearch: () => void;
}

const DISPOSITION_UI: Array<{
  key: string;
  disposition: Disposition;
  icon: typeof Phone;
  className: string;
}> = [
  { key: "1", disposition: "no_answer", icon: PhoneOff, className: "hover:border-zinc-400/60 hover:bg-zinc-500/10" },
  {
    key: "2",
    disposition: "voicemail",
    icon: Voicemail,
    className: "hover:border-sky-400/60 hover:bg-sky-500/10",
  },
  {
    key: "3",
    disposition: "callback",
    icon: CalendarClock,
    className: "hover:border-violet-400/60 hover:bg-violet-500/10",
  },
  {
    key: "4",
    disposition: "interested",
    icon: Star,
    className: "hover:border-emerald-400/60 hover:bg-emerald-500/10",
  },
  {
    key: "5",
    disposition: "not_interested",
    icon: Ban,
    className: "hover:border-amber-400/60 hover:bg-amber-500/10",
  },
  {
    key: "6",
    disposition: "wrong_number",
    icon: Building2,
    className: "hover:border-slate-400/60 hover:bg-slate-500/10",
  },
  {
    key: "9",
    disposition: "dnc",
    icon: Ban,
    className: "text-red-400 hover:border-red-400/60 hover:bg-red-500/10",
  },
];

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

function nextHour(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

function tomorrowMorning(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function Dialer({
  lead,
  position,
  hasLeads,
  queueCount,
  activeFilteredCount,
  sessionActive,
  sessionPaused,
  settings,
  call,
  onCallStarted,
  onCallEnded,
  onDispose,
  onSkip,
  onBack,
  onSnooze,
  onSaveNotes,
  onToggleDialerMode,
  onStartSession,
  onClearFilters,
  onImport,
  onLoadSample,
  onOpenShortcuts,
  onOpenSettings,
  onWebhookCall,
  onOpenDialpad,
  onFocusSearch,
  websiteAudit,
  analyzingWebsite,
  onAnalyzeWebsite,
}: DialerProps) {
  const { push } = useToast();
  const now = useNow();
  const [notes, setNotes] = useState(lead?.notes ?? "");
  const [notesDirty, setNotesDirty] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [callbackOpen, setCallbackOpen] = useState(false);
  const [callbackValue, setCallbackValue] = useState(toLocalInput(nextHour()));
  const [dncOpen, setDncOpen] = useState(false);
  const [callClock, setCallClock] = useState(() => Date.now());
  const notesTimer = useRef<number | undefined>(undefined);

  // Tick the on-call timer once a second while a call is live.
  useEffect(() => {
    if (!call || call.endedAt !== null) return;
    setCallClock(Date.now());
    const timer = window.setInterval(() => setCallClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.startedAt, call?.endedAt]);

  useEffect(() => {
    setNotes(lead?.notes ?? "");
    setNotesDirty(false);
    setNotesSaved(false);
  }, [lead?.placeId, lead?.notes]);

  useEffect(() => () => window.clearTimeout(notesTimer.current), []);

  const flags = lead ? flagsFor(lead) : null;
  const openState = lead ? getOpenState(lead.hours, now) : null;
  const today = todayInChicago(now).day;
  const address = lead ? lead.formattedAddress || buildAddress(lead) : "";
  const mapsUrl = lead
    ? lead.url ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lead.title} ${address}`)}`
    : "";
  const callTarget = lead?.phone ? buildCallTarget(lead.phone, settings) : null;
  const callElapsed = call ? callElapsedMs(call, call.endedAt ?? callClock) : 0;

  const distribution = useMemo(() => {
    if (!lead) return [];
    const values = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: lead.reviewsDistribution[String(star) as "1" | "2" | "3" | "4" | "5"] ?? 0,
    }));
    const max = Math.max(1, ...values.map((v) => v.count));
    const total = values.reduce((sum, v) => sum + v.count, 0) || lead.reviewsCount || 0;
    return values.map((v) => ({
      ...v,
      width: Math.round((v.count / max) * 100),
      percent: total ? Math.round((v.count / total) * 100) : 0,
    }));
  }, [lead]);

  const saveNotes = () => {
    if (!lead || !notesDirty) return;
    onSaveNotes(lead.placeId, notes);
    setNotesDirty(false);
    setNotesSaved(true);
    window.clearTimeout(notesTimer.current);
    notesTimer.current = window.setTimeout(() => setNotesSaved(false), 2000);
  };

  const copyPhone = async () => {
    if (!lead?.phone) return;
    try {
      await navigator.clipboard.writeText(lead.phone);
      push("Phone number copied", "success");
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = lead.phone;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
      push("Phone number copied", "success");
    }
  };

  const openCallback = () => {
    setCallbackValue(toLocalInput(nextHour()));
    setCallbackOpen(true);
  };

  const confirmCallback = () => {
    if (!lead) return;
    const date = new Date(callbackValue);
    if (Number.isNaN(date.getTime())) {
      push("Pick a valid callback date and time", "error");
      return;
    }
    setCallbackOpen(false);
    onDispose(lead, "callback", {
      callbackAt: date.toISOString(),
      note: notes.trim() ? notes.trim() : undefined,
    });
  };

  const runAction = (disposition: Disposition) => {
    if (!lead) return;
    if (disposition === "callback") {
      openCallback();
      return;
    }
    if (disposition === "dnc") {
      setDncOpen(true);
      return;
    }
    onDispose(lead, disposition, { note: notes.trim() ? notes.trim() : undefined });
  };

  // Keyboard-first dialing: dispositions, skip/next, back. Inputs and dialogs are excluded.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (!lead || callbackOpen || dncOpen) return;

      if (event.key === " " || event.key === "ArrowRight") {
        event.preventDefault();
        onSkip();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onBack();
        return;
      }
      const disposition = DISPOSITION_KEYS[event.key];
      if (disposition && lead.status !== "dnc" && !sessionPaused) {
        event.preventDefault();
        runAction(disposition);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead, notes, callbackOpen, dncOpen, sessionPaused, onSkip, onBack]);

  const todayHours = lead?.hours[today.toLowerCase()];

  if (!lead) {
    return (
      <CardShell>
        <EmptyDialer
          hasLeads={hasLeads}
          queueCount={queueCount}
          activeFilteredCount={activeFilteredCount}
          onStartSession={onStartSession}
          onClearFilters={onClearFilters}
          onImport={onImport}
          onLoadSample={onLoadSample}
          onOpenDialpad={() => onOpenDialpad()}
          onFocusSearch={onFocusSearch}
        />
      </CardShell>
    );
  }

  return (
    <CardShell>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {position ? (
            <Badge variant="outline" className="tabular">
              Lead {position.index + 1} of {position.total}
            </Badge>
          ) : (
            <Badge variant="warning">Off-queue lead</Badge>
          )}
          <StatusBadge status={lead.status} />
          {lead.attempts > 0 && (
            <span className="text-[11px] text-muted-foreground">
              {lead.attempts} attempt{lead.attempts === 1 ? "" : "s"}
            </span>
          )}
          {lead.nextCallbackAt && lead.status === "callback" && (
            <Badge variant="violet">
              <CalendarClock className="h-3 w-3" /> {formatDateTime(lead.nextCallbackAt)}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
            Auto-dial
            <Switch checked={settings.dialerMode} onCheckedChange={onToggleDialerMode} label="Auto dial on advance" />
          </label>
          <Button variant="ghost" size="iconSm" onClick={onOpenShortcuts} title="Keyboard shortcuts (?)">
            <Keyboard />
          </Button>
          <Button variant="ghost" size="iconSm" onClick={onOpenSettings} title="Settings">
            <Zap />
          </Button>
        </div>
      </div>

      {position && position.total > 0 && (
        <div className="h-0.5 w-full bg-muted">
          <div
            className="h-full bg-primary/70 transition-all"
            style={{ width: `${Math.min(100, ((position.index + 1) / position.total) * 100)}%` }}
          />
        </div>
      )}

      {sessionPaused && (
        <div className="border-b border-amber-500/20 bg-amber-500/[0.08] px-5 py-2.5 text-xs text-amber-300 sm:px-6">
          <span className="font-medium">Session paused</span>
          <span className="text-current/80"> · Resume to log dispositions. Notes and navigation still work.</span>
        </div>
      )}

      {flags?.reason && (
        <div
          className={cn(
            "border-b px-5 py-2.5 text-xs sm:px-6",
            flags.dnc
              ? "border-red-500/20 bg-red-500/10 text-red-300"
              : "border-amber-500/20 bg-amber-500/10 text-amber-300",
          )}
        >
          <span className="font-medium">{flags.dnc ? "Do not call" : "Excluded from dial queue"}</span>
          <span className="text-current/80"> · {flags.reason}</span>
        </div>
      )}

      <div className="space-y-6 p-5 sm:p-6">
        {/* Identity */}
        <div>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-pretty text-[1.65rem] font-semibold leading-[1.15] tracking-tight sm:text-[2rem]">
                {lead.title}
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5" />
                  {lead.categoryName || "Uncategorized"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <RatingStars value={lead.totalScore} />
                  <span className="font-medium text-foreground">{lead.totalScore?.toFixed(1) ?? "—"}</span>
                  <span>({lead.reviewsCount?.toLocaleString() ?? 0})</span>
                </span>
                {lead.price && <span className="font-medium text-foreground">{lead.price}</span>}
                <ClaimedBadge claimed={lead.claimThisBusiness} />
              </div>
            </div>
            <div className="flex flex-col items-start gap-1.5 sm:items-end">
              <Badge
                variant={openState?.open ? "success" : "secondary"}
                className="px-2.5 py-1 text-xs"
                title={openState?.detail}
              >
                <span
                  className={cn("h-1.5 w-1.5 rounded-full", openState?.open ? "bg-emerald-400" : "bg-zinc-500")}
                />
                {openState?.label ?? "Hours unavailable"}
              </Badge>
              {openState?.detail && <span className="text-[11px] text-muted-foreground">{openState.detail}</span>}
            </div>
          </div>
        </div>

        {/* Phone */}
        <div className="rounded-2xl border border-primary/20 bg-primary/[0.05] p-4 transition-colors duration-300 hover:border-primary/30 hover:bg-primary/[0.07] sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            {lead.phone && callTarget ? (
              <a
                href={callTarget.href}
                target={callTarget.newTab ? "_blank" : undefined}
                rel={callTarget.newTab ? "noreferrer" : undefined}
                onClick={() => {
                  if (callTarget.copyNumber) void copyPhone();
                  onCallStarted(lead.phone, callTarget.label);
                }}
                className="group inline-flex max-w-full items-center gap-3 rounded-md text-[clamp(1.4rem,6.2vw,2.4rem)] font-semibold tracking-tight text-primary transition-colors hover:text-primary/80"
                title={describeCallTarget(callTarget)}
                data-testid="lead-call-button"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform group-hover:scale-105 sm:h-12 sm:w-12">
                  <Phone className="h-5 w-5 sm:h-6 sm:w-6" />
                </span>
                <span className="tabular leading-none">{formatPhone(lead.phone)}</span>
              </a>
            ) : (
              <div className="flex items-center gap-2 text-lg text-muted-foreground">
                <PhoneOff className="h-5 w-5" /> No phone number
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenDialpad(lead.phone || undefined)}
                title="Open the dialpad to type or paste a number"
              >
                <Grid3x3 /> Dialpad
              </Button>
              {lead.phone && (
                <Button variant="outline" size="sm" onClick={copyPhone} title="Copy E.164 number">
                  <ClipboardCopy /> Copy number
                </Button>
              )}
              {lead.phone && settings.webhookUrl && (
                <Button variant="outline" size="sm" onClick={() => onWebhookCall(lead.phone)} title="Send to cloud phone system">
                  <Zap /> Click-to-call
                </Button>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-relaxed text-muted-foreground">
            <span className="font-mono">{lead.phone || "—"}</span>
            <span className="text-border">|</span>
            <span>
              {callTarget ? describeCallTarget(callTarget) : "No number on file"}
            </span>
          </div>
        </div>

        {/* Call tracking — the browser can't see inside Zoom, so this stands in for call events */}
        {call && call.endedAt === null && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span className="font-medium">Call in progress</span>
              <span className="text-muted-foreground">{call.label}</span>
              <span className="tabular font-semibold">{formatCallDuration(callElapsed)}</span>
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={onCallEnded}
              title="Mark this call finished and return to logging"
            >
              <PhoneOff /> Call ended
            </Button>
          </div>
        )}

        {call && call.endedAt !== null && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Check className="h-3.5 w-3.5 text-emerald-500" /> Call ended ·{" "}
                <span className="tabular">{formatCallDuration(callElapsed)}</span>
              </span>
              <span className="text-[11px] text-muted-foreground">
                {settings.dialerMode
                  ? "Log an outcome and the next lead dials automatically"
                  : "Log an outcome to load the next lead"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                ["no_answer", "voicemail", "interested", "not_interested", "callback"] as Disposition[]
              ).map((disposition) => (
                <Button
                  key={disposition}
                  variant="outline"
                  size="sm"
                  disabled={lead.status === "dnc" || sessionPaused}
                  onClick={() => runAction(disposition)}
                >
                  {DISPOSITIONS[disposition]}
                </Button>
              ))}
              <Button variant="ghost" size="sm" onClick={onSkip} disabled={sessionPaused}>
                Skip <SkipForward />
              </Button>
            </div>
          </div>
        )}

        {/* Log outcome — the core action, kept right under the call */}
        <section className="rounded-xl border border-border/70 bg-muted/20 p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Log outcome</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {settings.dialerMode ? "The next lead dials as soon as you log this one." : "The next lead loads as soon as you log this one."}
              </p>
            </div>
            <div className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
              <Kbd>1</Kbd>–<Kbd>6</Kbd> <span className="mx-1 text-border">·</span> <Kbd>9</Kbd> DNC
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <Label className="mb-0 flex items-center gap-1.5">
                <StickyNote className="h-3.5 w-3.5" /> Notes
              </Label>
              <span className="text-[11px] text-muted-foreground">
                {notesSaved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-500">
                    <Check className="h-3 w-3" /> Saved
                  </span>
                ) : notesDirty ? (
                  "Unsaved · saves on blur"
                ) : (
                  "Autosaves on blur"
                )}
              </span>
            </div>
            <Textarea
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setNotesDirty(true);
              }}
              onBlur={saveNotes}
              placeholder="Gatekeeper name, best time to reach, objection notes…"
              rows={2}
              className="min-h-[68px] bg-background/70 text-sm"
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DISPOSITION_UI.map(({ key, disposition, icon: Icon, className }) => (
              <button
                key={key}
                type="button"
                disabled={lead.status === "dnc" || sessionPaused}
                onClick={() => runAction(disposition)}
                className={cn(
                  "group flex min-h-[52px] items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2.5 text-left text-xs font-medium leading-tight transition-colors disabled:pointer-events-none disabled:opacity-40",
                  className,
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 opacity-70 group-hover:opacity-100" />
                  {DISPOSITIONS[disposition]}
                </span>
                <Kbd className="hidden border-border/60 bg-muted/60 sm:inline-flex">{key}</Kbd>
              </button>
            ))}
          </div>
        </section>

        {/* Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={onBack}>
              <ArrowLeft /> Back <Kbd className="ml-1">←</Kbd>
            </Button>
            <Button variant="outline" size="sm" onClick={onSkip}>
              Skip <SkipForward /> <Kbd className="ml-1">Space</Kbd>
            </Button>
            <Button variant="outline" size="sm" onClick={() => onSnooze(lead)}>
              Snooze 1h
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={onOpenShortcuts} className="text-muted-foreground">
            <Keyboard /> Shortcuts <Kbd className="ml-1">?</Kbd>
          </Button>
        </div>

        {/* Website analysis — online presence and outreach angles */}
        <Collapsible
          className="rounded-2xl border-border/60 bg-card/50"
          title={
            <span className="flex flex-wrap items-center gap-2">
              <Globe className="h-3.5 w-3.5" /> Website analysis
              <WebsiteStatusBadge lead={lead} audit={websiteAudit} />
            </span>
          }
        >
          <WebsiteAnalysis
            lead={lead}
            audit={websiteAudit}
            analyzing={analyzingWebsite}
            onAnalyze={onAnalyzeWebsite}
          />
        </Collapsible>

        {/* Business details — secondary information, collapsed by default */}
        <section className="space-y-4 border-t border-border/70 pt-5">
          <h2 className="text-sm font-semibold">Business details</h2>

          <div className="flex items-start gap-3 text-sm">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="leading-relaxed">{address || "No address on file"}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                {lead.neighborhood && <span>{lead.neighborhood}</span>}
                {lead.city && <span>{lead.city}, {lead.state}</span>}
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  Open in Google Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            {lead.website ? (
              <a
                href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-[280px] items-center gap-1.5 truncate text-muted-foreground hover:text-foreground hover:underline"
              >
                <Globe className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{lead.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Globe className="h-3.5 w-3.5" /> No website
              </span>
            )}
            {lead.price && <span className="text-muted-foreground">Price: {lead.price}</span>}
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Collapsible
              title={
                <span className="flex flex-wrap items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> Hours
                  <span className="text-[11px] text-foreground/70">{today}: {todayHours ?? "Not listed"}</span>
                </span>
              }
            >
              <div className="divide-y divide-border/60">
                {DAY_NAMES.map((day) => {
                  const raw = lead.hours[day.toLowerCase()];
                  const isToday = day === today;
                  return (
                    <div
                      key={day}
                      className={cn(
                        "flex items-center justify-between gap-4 px-1 py-1.5 text-xs",
                        isToday ? "font-medium text-foreground" : "text-muted-foreground",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        {isToday && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                        {day}
                      </span>
                      <span className="tabular">{raw || "—"}</span>
                    </div>
                  );
                })}
              </div>
            </Collapsible>

            <Collapsible
              title={
                <span className="flex flex-wrap items-center gap-1.5">
                  <Star className="h-3.5 w-3.5" /> Reviews
                  <span className="text-[11px] text-foreground/70">
                    {lead.totalScore?.toFixed(1) ?? "—"} · {lead.reviewsCount?.toLocaleString() ?? 0} ratings
                  </span>
                </span>
              }
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-baseline gap-2">
                    <span className="text-2xl font-semibold">{lead.totalScore?.toFixed(1) ?? "—"}</span>
                    <RatingStars value={lead.totalScore} />
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {lead.reviewsCount?.toLocaleString() ?? 0} reviews
                  </span>
                </div>
                <div className="space-y-1.5">
                  {distribution.map((row) => (
                    <div key={row.star} className="flex items-center gap-2 text-[11px]">
                      <span className="w-3 text-right tabular text-muted-foreground">{row.star}</span>
                      <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-amber-400/80"
                          style={{ width: `${row.width}%` }}
                          title={`${row.count} reviews (${row.percent}%)`}
                        />
                      </div>
                      <span className="w-9 text-right tabular text-muted-foreground">{row.count.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Collapsible>
          </div>
        </section>

        {/* About */}
        {(lead.description || lead.ownerDescription) && (
          <Collapsible
            title={
              <span className="flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5" /> About
              </span>
            }
          >
            <div className="space-y-4">
              {lead.description && <p className="leading-relaxed text-muted-foreground">{lead.description}</p>}
              {lead.ownerDescription && (
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                    From the owner
                  </div>
                  <p className="leading-relaxed text-muted-foreground">{lead.ownerDescription}</p>
                </div>
              )}
            </div>
          </Collapsible>
        )}

        {lead.history.length > 0 && (
          <Collapsible
            title={`Activity history (${lead.history.length})`}
            badge={
              sessionActive && !sessionPaused ? (
                <Badge variant="success" className="ml-1">
                  Session active
                </Badge>
              ) : undefined
            }
          >
            <div className="space-y-2">
              {[...lead.history].reverse().map((entry: HistoryEntry) => (
                <div key={entry.id} className="flex items-start justify-between gap-3 text-xs">
                  <div>
                    <span className="font-medium">{DISPOSITIONS[entry.disposition]}</span>
                    {entry.note && <span className="text-muted-foreground"> — {entry.note}</span>}
                    {entry.callbackAt && (
                      <span className="text-violet-400"> · due {formatDateTime(entry.callbackAt)}</span>
                    )}
                  </div>
                  <span className="shrink-0 tabular text-muted-foreground">{formatDateTime(entry.at)}</span>
                </div>
              ))}
            </div>
          </Collapsible>
        )}
      </div>

      {/* Callback dialog */}
      <Dialog
        open={callbackOpen}
        onClose={() => setCallbackOpen(false)}
        title="Schedule a callback"
        description={`${lead.title} · ${formatPhone(lead.phone)}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCallbackOpen(false)}>
              Cancel
            </Button>
            <Button onClick={confirmCallback}>
              <CalendarClock /> Schedule callback
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="callback-at">Callback date &amp; time</Label>
            <Input
              id="callback-at"
              type="datetime-local"
              data-dialog-autofocus
              value={callbackValue}
              onChange={(event) => setCallbackValue(event.target.value)}
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Stored in local time. It will surface in Due callbacks when the time arrives.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const d = new Date();
                d.setHours(d.getHours() + 1);
                d.setMinutes(0, 0, 0);
                setCallbackValue(toLocalInput(d));
              }}
            >
              In 1 hour
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCallbackValue(toLocalInput(tomorrowMorning()))}>
              Tomorrow 9 AM
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() + 3);
                d.setHours(9, 0, 0, 0);
                setCallbackValue(toLocalInput(d));
              }}
            >
              In 3 days, 9 AM
            </Button>
          </div>
          {notes.trim() && (
            <div className="rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">
              Note will be attached: <span className="text-foreground">{notes.trim()}</span>
            </div>
          )}
        </div>
      </Dialog>

      {/* DNC confirm */}
      <Dialog
        open={dncOpen}
        onClose={() => setDncOpen(false)}
        title="Add to Do Not Call?"
        description="This is a hard exclusion. The lead will never appear in a dial queue again."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDncOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDncOpen(false);
                onDispose(lead, "dnc", { note: notes.trim() ? notes.trim() : undefined });
              }}
            >
              <Ban /> Add to DNC
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{lead.title}</span> will be moved to the DNC list and excluded
          from all queues. You can still see it in the DNC view and in exports.
        </p>
      </Dialog>
    </CardShell>
  );
}

function CardShell({ children }: { children: React.ReactNode }) {
  return <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">{children}</div>;
}

function EmptyDialer({
  hasLeads,
  queueCount,
  activeFilteredCount,
  onStartSession,
  onClearFilters,
  onImport,
  onLoadSample,
  onOpenDialpad,
  onFocusSearch,
}: {
  hasLeads: boolean;
  queueCount: number;
  activeFilteredCount: number;
  onStartSession: () => void;
  onClearFilters: () => void;
  onImport: () => void;
  onLoadSample: () => void;
  onOpenDialpad: () => void;
  onFocusSearch: () => void;
}) {
  if (!hasLeads) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-20 text-center sm:py-24">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-border/80 bg-muted/40">
          <Phone className="h-6 w-6 text-primary" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight">Start your first calling session</h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
          Import a Google Maps CSV or XLSX export, or load sample leads to explore the dialer. Everything stays in this
          browser — nothing is uploaded.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={onImport}>
            <ClipboardCopy /> Import leads
          </Button>
          <Button variant="outline" onClick={onLoadSample}>
            Load sample data
          </Button>
          <Button variant="outline" onClick={onOpenDialpad}>
            <Grid3x3 /> Open dialpad
          </Button>
        </div>
        <div className="mt-6 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Local-only · IndexedDB · No account
        </div>
      </div>
    );
  }

  if (activeFilteredCount === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-border/80 bg-muted/40">
          <SkipForward className="h-5 w-5 text-muted-foreground" />
        </div>
        <h2 className="text-lg font-semibold tracking-tight">Queue is empty</h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          No leads match the current filters. Widen the queue filters, include flagged leads, or rebuild the session
          after importing more data.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
          <Button variant="outline" onClick={onFocusSearch}>
            Edit search
          </Button>
          <Button onClick={onStartSession} disabled={queueCount === 0}>
            Start new session
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
        <Check className="h-5 w-5 text-emerald-500" />
      </div>
      <h2 className="text-lg font-semibold tracking-tight">Queue complete</h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
        You've reached the end of this session queue. Nice work. Start a new session with the current filters, or review
        your leads.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button onClick={onStartSession}>Start new session</Button>
        <Button variant="outline" onClick={onClearFilters}>
          Clear filters
        </Button>
      </div>
    </div>
  );
}
