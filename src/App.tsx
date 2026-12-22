import {
  Ban,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Grid3x3,
  List,
  Moon,
  Phone,
  PhoneCall,
  Settings,
  Sun,
  Upload,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialer } from "./components/Dialer";
import { Dialpad } from "./components/Dialpad";
import { DncView } from "./components/DncView";
import { ImportDialog } from "./components/ImportDialog";
import { ListView } from "./components/ListView";
import { QueueBuilder } from "./components/QueueBuilder";
import { SessionBar } from "./components/SessionBar";
import { SettingsDialog } from "./components/SettingsDialog";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { DueCallbacksCard, SideRail } from "./components/SideRail";
import { SourceFiles } from "./components/SourceFiles";
import { Button, Kbd, useToast } from "./components/ui";
import {
  loadImportHeaders,
  loadImports,
  loadLeads,
  loadSession,
  loadSettings,
  loadWebsiteAudits,
  putLead,
  putLeads,
  saveImportHeaders,
  saveImports,
  saveSession,
  saveSettings,
  saveWebsiteAudits,
  wipeAll,
} from "./lib/db";
import { buildCallTarget, type CallTarget } from "./lib/call";
import {
  callElapsedMs,
  endCall,
  endCallOnReturn,
  formatCallDuration,
  markCallHidden,
  startCall,
  type CallSession,
} from "./lib/call-session";
import { contactNameFromRaw, emailFromRaw, leadEmail } from "./lib/email";
import { buildCallLogCsv, buildWorkingCsv, downloadCsv, exportStamp, mergeHeaderNames } from "./lib/export";
import { formatPhone } from "./lib/format";
import { buildLeads, parseFile } from "./lib/parse";
import { buildQueue, categoriesOf, isDueCallback, isSnoozed, sessionStats } from "./lib/queue";
import { createSampleCsv } from "./lib/sample";
import { analyzeWebsite } from "./lib/website";
import type {
  AppSettings,
  Disposition,
  EmailLogEntry,
  HistoryEntry,
  ImportRecord,
  ImportSummary,
  Lead,
  QueueConfig,
  SessionState,
  WebsiteAudit,
} from "./lib/types";
import { DEFAULT_QUEUE, DEFAULT_SETTINGS, DISPOSITIONS } from "./lib/types";
import { uid } from "./lib/utils";
import { cn } from "./lib/utils";

type View = "dialer" | "leads" | "dnc";

const CALL_STORAGE_KEY = "lead-dialer-call";

/**
 * A handoff can reload the page (common on phones), so the call timer lives in
 * sessionStorage and is restored on load.
 */
function readStoredCall(): CallSession | null {
  try {
    const raw = sessionStorage.getItem(CALL_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CallSession> | null;
    if (!value || typeof value.startedAt !== "number" || typeof value.phone !== "string") return null;
    return {
      placeId: typeof value.placeId === "string" ? value.placeId : null,
      phone: value.phone,
      label: typeof value.label === "string" ? value.label : "your dialer",
      startedAt: value.startedAt,
      hiddenAt: typeof value.hiddenAt === "number" ? value.hiddenAt : null,
      endedAt: typeof value.endedAt === "number" ? value.endedAt : null,
      endReason: value.endReason === "returned" || value.endReason === "manual" ? value.endReason : null,
    };
  } catch {
    return null;
  }
}

const EMPTY_STATS = { calls: 0, connects: 0, interested: 0, callbacks: 0, dnc: 0, avgMs: 0 };

export default function App() {
  const { push } = useToast();
  const [ready, setReady] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]);
  const leadsRef = useRef<Lead[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [audits, setAudits] = useState<Record<string, WebsiteAudit>>({});
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [emailingIds, setEmailingIds] = useState<string[]>([]);
  const [queueConfig, setQueueConfig] = useState<QueueConfig>(DEFAULT_QUEUE);
  const [session, setSessionState] = useState<SessionState | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [queueFinished, setQueueFinished] = useState(false);
  const [view, setView] = useState<View>("dialer");
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [dialpadOpen, setDialpadOpen] = useState(false);
  const [dialpadSeed, setDialpadSeed] = useState<string | undefined>(undefined);
  const [exportOpen, setExportOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [call, setCall] = useState<CallSession | null>(null);
  const endedCallRef = useRef<number | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const notifiedRef = useRef<Set<string>>(new Set());

  /* ---------------------------------- Load --------------------------------- */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [storedLeads, storedSettings, headers, storedSession, storedImports, storedAudits] = await Promise.all([
          loadLeads(),
          loadSettings(),
          loadImportHeaders(),
          loadSession(),
          loadImports(),
          loadWebsiteAudits(),
        ]);
        if (cancelled) return;
        const normalizedLeads = storedLeads.map((lead) => ({
          ...lead,
          email: lead.email || emailFromRaw(lead.raw),
          contactName: lead.contactName || contactNameFromRaw(lead.raw),
          emailLog: lead.emailLog ?? [],
        }));
        leadsRef.current = normalizedLeads;
        setLeads(normalizedLeads);
        setImports(storedImports);
        setAudits(storedAudits);
        setSettings({ ...DEFAULT_SETTINGS, ...(storedSettings ?? {}) });
        const fullHeaders = mergeHeaderNames(headers, ...storedLeads.map((lead) => Object.keys(lead.raw)));
        setImportHeaders(fullHeaders);
        if (fullHeaders.length !== headers.length) void saveImportHeaders(fullHeaders);
        if (storedSession && storedSession.queue?.length) {
          const ids = new Set(storedLeads.map((lead) => lead.placeId));
          const queue = storedSession.queue.filter((id) => ids.has(id));
          if (queue.length) {
            const restored: SessionState = {
              ...storedSession,
              queue,
              index: Math.min(storedSession.index, queue.length),
              totalPausedMs: storedSession.totalPausedMs ?? 0,
            };
            sessionRef.current = restored;
            setSessionState(restored);
          }
        }
      } catch (error) {
        console.error(error);
        push("Could not open the local database. Private browsing may block IndexedDB.", "error");
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);

  /* ----------------------------- Call tracking ----------------------------- */

  useEffect(() => {
    const stored = readStoredCall();
    if (!stored) return;
    // A fresh page load after a handoff means the call was already handed over.
    setCall(stored.endedAt !== null ? stored : { ...stored, hiddenAt: null, endedAt: Date.now(), endReason: "returned" });
  }, []);

  useEffect(() => {
    try {
      if (call) sessionStorage.setItem(CALL_STORAGE_KEY, JSON.stringify(call));
      else sessionStorage.removeItem(CALL_STORAGE_KEY);
    } catch {
      /* storage can be blocked; tracking still works in memory */
    }
  }, [call]);

  // Handing the number to Zoom or the phone app leaves this tab. Coming back is the
  // only end-of-call signal a browser gets without Zoom's Marketplace webhooks, so
  // treat a return after a real handoff as the end of the call.
  useEffect(() => {
    const onVisibilityChange = () => {
      setCall((session) => {
        if (!session) return session;
        return document.hidden ? markCallHidden(session, Date.now()) : endCallOnReturn(session, Date.now());
      });
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    if (!call?.endedAt) {
      endedCallRef.current = null;
      return;
    }
    if (endedCallRef.current === call.startedAt) return;
    endedCallRef.current = call.startedAt;
    push(
      `Call ended · ${formatCallDuration(callElapsedMs(call, call.endedAt))} — log the outcome to load the next lead`,
      "info",
    );
  }, [call, push]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
    try {
      localStorage.setItem("lead-dialer-theme", settings.theme);
    } catch {
      /* ignore */
    }
    if (ready) void saveSettings(settings);
  }, [settings, ready]);

  useEffect(() => {
    if (!exportOpen) return;
    const handler = (event: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(event.target as Node)) setExportOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [exportOpen]);

  /* ------------------------------ Persistence ------------------------------ */

  const persistSession = (next: SessionState | null) => {
    sessionRef.current = next;
    setSessionState(next);
    if (ready) void saveSession(next);
  };

  const replaceLead = (updated: Lead) => {
    const next = leadsRef.current.map((lead) => (lead.placeId === updated.placeId ? updated : lead));
    leadsRef.current = next;
    setLeads(next);
    void putLead(updated).catch(() => push("Could not save this lead locally", "error"));
  };

  const mutateLead = (placeId: string, patch: Partial<Lead> | ((lead: Lead) => Partial<Lead>)) => {
    const current = leadsRef.current.find((lead) => lead.placeId === placeId);
    if (!current) return null;
    const changes = typeof patch === "function" ? patch(current) : patch;
    const updated = { ...current, ...changes };
    replaceLead(updated);
    return updated;
  };

  /* --------------------------------- Queue --------------------------------- */

  const previewQueue = useMemo(() => buildQueue(leads, queueConfig, now), [leads, queueConfig, now]);
  const categories = useMemo(() => categoriesOf(leads), [leads]);
  const leadsMap = useMemo(() => new Map(leads.map((lead) => [lead.placeId, lead])), [leads]);

  const activeQueueIds = session ? session.queue : previewQueue.map((lead) => lead.placeId);
  const defaultId = session
    ? (session.queue[session.index] ?? null)
    : queueFinished
      ? null
      : (previewQueue[0]?.placeId ?? null);
  const effectiveId = currentId ?? defaultId;
  const currentLead = effectiveId ? (leadsMap.get(effectiveId) ?? null) : null;
  const queueIndex = currentLead ? activeQueueIds.indexOf(currentLead.placeId) : -1;
  const position =
    currentLead && queueIndex >= 0 ? { index: queueIndex, total: activeQueueIds.length } : null;
  const completed = !!session && session.index >= session.queue.length;
  const stats = session ? sessionStats(leads, session.startedAt, now) : EMPTY_STATS;
  const dueCallbacks = useMemo(
    () =>
      leads
        .filter((lead) => isDueCallback(lead, now))
        .sort((a, b) => (a.nextCallbackAt ?? "").localeCompare(b.nextCallbackAt ?? "")),
    [leads, now],
  );
  const upcomingCallbacks = useMemo(
    () =>
      leads.filter(
        (lead) =>
          lead.status === "callback" &&
          !!lead.nextCallbackAt &&
          new Date(lead.nextCallbackAt).getTime() > now,
      ).length,
    [leads, now],
  );
  const attemptCount = useMemo(() => leads.reduce((sum, lead) => sum + lead.history.length, 0), [leads]);
  const activeQueue = activeQueueIds
    .map((id) => leadsMap.get(id))
    .filter((lead): lead is Lead => !!lead && lead.status !== "dnc");
  const dncCount = leads.filter((lead) => lead.status === "dnc").length;

  useEffect(() => {
    if (!sessionRef.current) {
      setCurrentId(null);
      setQueueFinished(false);
    }
  }, [queueConfig]);

  /* -------------------------------- Actions -------------------------------- */

  const startSession = () => {
    const queue = buildQueue(leadsRef.current, queueConfig, Date.now());
    if (!queue.length) {
      push("No leads match the current queue filters", "error");
      return;
    }
    const fresh: SessionState = {
      active: true,
      queue: queue.map((lead) => lead.placeId),
      index: 0,
      startedAt: new Date().toISOString(),
      pausedAt: null,
      totalPausedMs: 0,
    };
    persistSession(fresh);
    setCurrentId(queue[0].placeId);
    setQueueFinished(false);
    setView("dialer");
    push(`Session started · ${queue.length} leads in queue`, "success");
  };

  const pauseResume = () => {
    const active = sessionRef.current;
    if (!active) {
      startSession();
      return;
    }
    if (active.index >= active.queue.length) {
      startSession();
      return;
    }
    if (active.active) {
      persistSession({ ...active, active: false, pausedAt: new Date().toISOString() });
    } else {
      const pausedMs = active.pausedAt
        ? Math.max(0, Date.now() - new Date(active.pausedAt).getTime())
        : 0;
      persistSession({
        ...active,
        active: true,
        pausedAt: null,
        totalPausedMs: (active.totalPausedMs ?? 0) + pausedMs,
      });
    }
  };

  const findNextIndex = (ids: string[], startIndex: number): number => {
    const byId = new Map(leadsRef.current.map((lead) => [lead.placeId, lead]));
    for (let i = Math.max(0, startIndex); i < ids.length; i++) {
      const lead = byId.get(ids[i]);
      if (!lead) continue;
      if (lead.status === "dnc") continue;
      if (isSnoozed(lead)) continue;
      return i;
    }
    return -1;
  };

  const advanceFrom = (leadId: string | null, mode: "next" | "back" = "next"): Lead | null => {
    setCall(null);
    const activeSession = sessionRef.current;
    const ids = activeSession ? activeSession.queue : previewQueue.map((lead) => lead.placeId);
    const from = leadId ? ids.indexOf(leadId) : -1;
    let target = -1;

    if (mode === "back") {
      const start = from >= 0 ? from - 1 : Math.min(ids.length - 1, (activeSession?.index ?? 0) - 1);
      for (let i = start; i >= 0; i--) {
        const lead = leadsMap.get(ids[i]);
        if (lead && lead.status !== "dnc") {
          target = i;
          break;
        }
      }
      if (target < 0) {
        push("You're at the start of the queue", "info");
        return null;
      }
    } else {
      if (!leadId && queueFinished && !activeSession) {
        push("Queue complete — start a new session to call again", "info");
        return null;
      }
      const start = from >= 0 ? from + 1 : activeSession ? activeSession.index : 0;
      target = findNextIndex(ids, start);
    }

    if (target < 0) {
      setCurrentId(null);
      setQueueFinished(true);
      if (activeSession) {
        persistSession({ ...activeSession, index: ids.length, active: false, pausedAt: null });
      } else {
        push("Queue complete", "success");
      }
      return null;
    }

    const nextLead = leadsMap.get(ids[target]) ?? null;
    setCurrentId(nextLead?.placeId ?? null);
    setQueueFinished(false);
    if (activeSession) persistSession({ ...activeSession, index: target });
    return nextLead;
  };

  const skip = () => {
    if (!currentLead) {
      if (queueFinished) {
        push("Queue complete — start a new session", "info");
        return;
      }
      const ids = sessionRef.current?.queue ?? previewQueue.map((lead) => lead.placeId);
      const target = findNextIndex(ids, 0);
      if (target >= 0) {
        setCurrentId(ids[target]);
        setQueueFinished(false);
        const activeSession = sessionRef.current;
        if (activeSession) persistSession({ ...activeSession, index: target });
      }
      return;
    }
    advanceFrom(currentLead.placeId);
  };

  const back = () => advanceFrom(currentLead?.placeId ?? null, "back");

  /** Start timing a call the moment its destination is opened for this lead. */
  const beginCall = (lead: Lead | null, phone: string, label: string) => {
    setCall(startCall({ placeId: lead?.placeId ?? null, phone, label }, Date.now()));
  };

  const dispose = (
    lead: Lead,
    disposition: Disposition,
    opts?: { callbackAt?: string; note?: string },
  ) => {
    const at = new Date().toISOString();
    const entry: HistoryEntry = {
      id: uid(),
      at,
      disposition,
      ...(opts?.note ? { note: opts.note } : {}),
      ...(disposition === "callback" && opts?.callbackAt ? { callbackAt: opts.callbackAt } : {}),
    };
    const updated: Lead = {
      ...lead,
      status: disposition,
      attempts: lead.attempts + 1,
      lastCalledAt: at,
      nextCallbackAt: disposition === "callback" ? (opts?.callbackAt ?? null) : null,
      snoozeUntil: null,
      notes: opts?.note !== undefined ? opts.note : lead.notes,
      history: [...lead.history, entry],
    };
    replaceLead(updated);

    // DNC is a hard exclusion — drop it from the live session snapshot as well.
    if (disposition === "dnc") {
      const activeSession = sessionRef.current;
      if (activeSession) {
        const removedAt = activeSession.queue.indexOf(lead.placeId);
        if (removedAt >= 0) {
          const queue = activeSession.queue.filter((id) => id !== lead.placeId);
          const index = removedAt < activeSession.index ? activeSession.index - 1 : activeSession.index;
          persistSession({ ...activeSession, queue, index });
        }
      }
    }

    push(
      `${DISPOSITIONS[disposition]} · ${lead.title}`,
      disposition === "interested" ? "success" : disposition === "dnc" ? "info" : "info",
    );

    const nextLead = advanceFrom(lead.placeId);
    if (settings.dialerMode && nextLead?.phone) {
      const target = buildCallTarget(nextLead.phone, settings);
      if (openCallTarget(target, nextLead.phone)) beginCall(nextLead, nextLead.phone, target.label);
    }
  };

  const snooze = (lead: Lead) => {
    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    mutateLead(lead.placeId, { snoozeUntil: until });
    push(`${lead.title} snoozed for 1 hour`, "info");
    if (currentLead?.placeId === lead.placeId) {
      setCurrentId(null);
      advanceFrom(lead.placeId);
    }
  };

  const selectLead = (lead: Lead) => {
    setCall(null);
    setCurrentId(lead.placeId);
    setQueueFinished(false);
    const activeSession = sessionRef.current;
    if (activeSession) {
      const index = activeSession.queue.indexOf(lead.placeId);
      if (index >= 0) persistSession({ ...activeSession, index });
    }
    setView("dialer");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const restoreDnc = (lead: Lead) => {
    mutateLead(lead.placeId, { status: "new", nextCallbackAt: null, snoozeUntil: null });
    push(`${lead.title} restored from DNC`, "success");
  };

  const saveNotes = (placeId: string, notes: string) => mutateLead(placeId, { notes });

  const updateSettings = (patch: Partial<AppSettings>) => setSettings((prev) => ({ ...prev, ...patch }));

  const toggleNotifications = async (enabled: boolean) => {
    if (!enabled) {
      updateSettings({ notifications: false });
      return;
    }
    if (typeof Notification === "undefined") {
      push("This browser does not support notifications", "error");
      return;
    }
    let permission = Notification.permission;
    if (permission === "default") permission = await Notification.requestPermission();
    if (permission !== "granted") {
      updateSettings({ notifications: false });
      push("Notification permission was not granted", "error");
      return;
    }
    updateSettings({ notifications: true });
    push("Callback notifications enabled", "success");
  };

  useEffect(() => {
    if (!ready || !settings.notifications) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const check = () => {
      leadsRef.current
        .filter((lead) => isDueCallback(lead, Date.now()))
        .forEach((lead) => {
          if (notifiedRef.current.has(lead.placeId)) return;
          notifiedRef.current.add(lead.placeId);
          try {
            new Notification("Callback due", {
              body: `${lead.title} · ${formatPhone(lead.phone)}`,
              tag: `callback-${lead.placeId}`,
            });
          } catch {
            /* notifications can fail in some contexts */
          }
        });
    };
    check();
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, [ready, settings.notifications]);

  /* -------------------------------- Import --------------------------------- */

  const handleImported = async (newLeads: Lead[], summary: ImportSummary, headers: string[]) => {
    await putLeads(newLeads);
    const merged = [...leadsRef.current, ...newLeads];
    leadsRef.current = merged;
    setLeads(merged);
    const mergedHeaders = mergeHeaderNames(importHeaders, headers);
    setImportHeaders(mergedHeaders);
    await saveImportHeaders(mergedHeaders);

    const record: ImportRecord = {
      id: uid(),
      fileName: summary.fileName,
      at: summary.at,
      totalRows: summary.totalRows,
      imported: summary.imported,
      withPhone: summary.withPhone,
      noPhone: summary.noPhone,
      duplicates: summary.duplicates,
    };
    setImports((prev) => {
      const next = [record, ...prev].slice(0, 25);
      void saveImports(next);
      return next;
    });

    push(
      `${summary.imported.toLocaleString()} lead${summary.imported === 1 ? "" : "s"} imported${
        summary.duplicates ? ` · ${summary.duplicates} duplicate${summary.duplicates === 1 ? "" : "s"} skipped` : ""
      }`,
      "success",
    );
  };

  const loadSample = async () => {
    try {
      const file = new File([createSampleCsv()], "sample-google-maps-leads.csv", { type: "text/csv" });
      const table = await parseFile(file);
      const existing = new Set(leadsRef.current.map((lead) => lead.placeId));
      const result = buildLeads(
        table,
        { importNoPhone: true, importClosed: true },
        existing,
        settings.defaultCountry,
      );
      if (!result.leads.length) {
        push("Sample leads are already loaded", "info");
        setImportOpen(false);
        return;
      }
      await handleImported(result.leads, result.summary, table.headers);
      setImportOpen(false);
      setView("dialer");
      push(`Sample data ready · ${result.summary.duplicates} duplicate skipped on import`, "success");
    } catch (error) {
      console.error(error);
      push("Could not load the sample data", "error");
    }
  };

  /* ---------------------------- Website analysis --------------------------- */

  const analyzeLead = async (lead: Lead) => {
    if (analyzingId) return;
    setAnalyzingId(lead.placeId);
    try {
      const audit = await analyzeWebsite(lead);
      setAudits((prev) => {
        const next = { ...prev, [lead.placeId]: audit };
        void saveWebsiteAudits(next);
        return next;
      });
      if (audit.status === "error") {
        push(audit.error ?? "Could not read that website", "error");
      } else if (audit.status === "none") {
        push("No website — website pitch is ready", "info");
      } else {
        push(`Website analysis ready · ${audit.score}/100`, "success");
      }
    } finally {
      setAnalyzingId(null);
    }
  };

  /* ------------------------------ AI email ------------------------------- */

  const sendLeadEmail = async (lead: Lead) => {
    const to = leadEmail(lead);
    if (!to) {
      push(`${lead.title} has no email address on file`, "error");
      return;
    }
    if (emailingIds.includes(lead.placeId)) return;
    setEmailingIds((prev) => [...prev, lead.placeId]);

    const logEmail = (entry: EmailLogEntry) =>
      mutateLead(lead.placeId, (current) => ({
        email: current.email || to,
        emailLog: [...(current.emailLog ?? []), entry],
      }));

    const audit = audits[lead.placeId];
    try {
      const response = await fetch("/api/leads/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead: {
            placeId: lead.placeId,
            title: lead.title,
            categoryName: lead.categoryName,
            website: lead.website,
            city: lead.city,
            state: lead.state,
            email: to,
            contactName: lead.contactName,
            totalScore: lead.totalScore,
            reviewsCount: lead.reviewsCount,
            claimThisBusiness: lead.claimThisBusiness,
            audit: audit
              ? {
                  status: audit.status,
                  score: audit.score,
                  issues: audit.issues.slice(0, 3).map((issue) => issue.title),
                  services: audit.recommendations.slice(0, 3).map((rec) => rec.service),
                }
              : null,
          },
        }),
      });
      const raw = await response.text();
      let data: Record<string, unknown> | null = null;
      try {
        data = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      } catch {
        /* non-JSON error from the server */
      }
      if (!response.ok || !data?.ok) {
        const message =
          typeof data?.error === "string" && data.error
            ? data.error
            : `Email request failed (${response.status}). Is the local server running?`;
        throw new Error(message);
      }
      const subject = typeof data.subject === "string" ? data.subject : "Personalized email";
      logEmail({
        id: uid(),
        at: typeof data.sentAt === "string" ? data.sentAt : new Date().toISOString(),
        to: typeof data.to === "string" ? data.to : to,
        subject,
        status: "sent",
        provider: typeof data.provider === "string" ? data.provider : undefined,
        model: typeof data.model === "string" ? data.model : undefined,
      });
      push(`Email sent to ${lead.title} · ${subject}`, "success");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not send the email";
      logEmail({
        id: uid(),
        at: new Date().toISOString(),
        to,
        subject: "",
        status: "failed",
        error: message.slice(0, 300),
      });
      push(`Email failed · ${message}`, "error");
    } finally {
      setEmailingIds((prev) => prev.filter((id) => id !== lead.placeId));
    }
  };

  const clearAllData = async () => {
    try {
      await wipeAll();
      leadsRef.current = [];
      setLeads([]);
      persistSession(null);
      setCurrentId(null);
      setQueueFinished(false);
      setImportHeaders([]);
      setImports([]);
      setAudits({});
      setQueueConfig(DEFAULT_QUEUE);
      setSettings((prev) => ({ ...DEFAULT_SETTINGS, theme: prev.theme }));
      setSettingsOpen(false);
      push("All local lead data deleted", "success");
    } catch {
      push("Could not clear local data", "error");
    }
  };

  /* -------------------------------- Export --------------------------------- */

  const exportWorking = () => {
    const currentLeads = leadsRef.current;
    if (!currentLeads.length) {
      push("No leads to export yet", "error");
      return;
    }
    const csv = buildWorkingCsv(currentLeads, importHeaders);
    downloadCsv(`lead-dialer-working-${exportStamp()}.csv`, csv);
    push(`${currentLeads.length.toLocaleString()} leads exported`, "success");
    setExportOpen(false);
  };

  const exportCallLog = () => {
    const currentLeads = leadsRef.current;
    const calls = currentLeads.reduce((sum, lead) => sum + lead.history.length, 0);
    if (!calls) {
      push("No calls logged yet — the call log is empty", "error");
      return;
    }
    downloadCsv(`lead-dialer-call-log-${exportStamp()}.csv`, buildCallLogCsv(currentLeads));
    push(`${calls.toLocaleString()} call attempts exported`, "success");
    setExportOpen(false);
  };

  /** Hand the number to whichever destination is configured in Settings. */
  const openCallTarget = (target: CallTarget, phone: string): boolean => {
    if (!target.href) {
      push("Add your dialer URL in Settings → Where calls open", "error");
      return false;
    }
    if (!target.newTab) {
      window.location.href = target.href;
      return true;
    }
    if (target.copyNumber && phone) {
      void navigator.clipboard?.writeText(phone).catch(() => undefined);
    }
    const opened = window.open(target.href, "_blank", "noopener,noreferrer");
    if (!opened) {
      push("Pop-up blocked — allow pop-ups for this site, or tap the number", "error");
      return false;
    }
    return true;
  };

  const callWebhook = (phone: string) => {
    const configured = settings.webhookUrl.trim();
    if (!configured) return;
    const replaced = configured.includes("{phone}")
      ? configured.replaceAll("{phone}", encodeURIComponent(phone))
      : `${configured}${configured.includes("?") ? "&" : "?"}phone=${encodeURIComponent(phone)}`;

    if (settings.webhookMethod === "GET") {
      window.open(replaced, "_blank", "noopener,noreferrer");
      push("Opening cloud phone system…", "info");
      return;
    }
    void fetch(replaced, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: phone, Phone: phone }).toString(),
    })
      .then(() => push(`Click-to-call sent · ${formatPhone(phone)}`, "success"))
      .catch(() => push("Click-to-call request failed", "error"));
  };

  const focusSearch = () => {
    setView("dialer");
    window.setTimeout(() => document.getElementById("queue-search")?.focus(), 60);
  };

  const openDialpad = (seed?: string) => {
    setDialpadSeed(seed);
    setDialpadOpen(true);
  };

  /* ------------------------------- Shortcuts ------------------------------- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const typing =
        tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable === true;
      const modalOpen = !!document.querySelector('[role="dialog"][aria-modal="true"]');
      if (event.metaKey || event.ctrlKey) {
        if (event.key.toLowerCase() === "k" && !modalOpen) {
          event.preventDefault();
          focusSearch();
        }
        return;
      }
      if (typing) return;
      if (event.key === "/" && !modalOpen) {
        event.preventDefault();
        focusSearch();
      } else if (event.key === "?" && !modalOpen) {
        event.preventDefault();
        setShortcutsOpen(true);
      } else if (event.key.toLowerCase() === "d" && !modalOpen) {
        event.preventDefault();
        setDialpadSeed(undefined);
        setDialpadOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const queueConfigChange = (patch: Partial<QueueConfig>) =>
    setQueueConfig((prev) => ({ ...prev, ...patch }));

  const resetQueue = () => {
    setQueueConfig(DEFAULT_QUEUE);
    if (!sessionRef.current) {
      setCurrentId(null);
      setQueueFinished(false);
    }
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border/80 bg-card shadow-soft">
          <PhoneCall className="h-5 w-5 animate-pulse text-primary" />
        </div>
        <div className="text-sm text-muted-foreground">Opening local lead database…</div>
      </div>
    );
  }

  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <div aria-hidden className="ambient-bg pointer-events-none fixed inset-0 -z-10" />
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <PhoneCall className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-tight tracking-tight">Lead Dialer</div>
              <div className="hidden truncate text-[11px] leading-tight text-muted-foreground sm:block">
                Local calling workspace
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-1 rounded-full border border-border/70 bg-muted/40 p-1 md:flex">
            <Tab active={view === "dialer"} onClick={() => setView("dialer")} icon={<Phone className="h-4 w-4" />}>
              Dialer
            </Tab>
            <Tab active={view === "leads"} onClick={() => setView("leads")} icon={<List className="h-4 w-4" />}>
              Leads <span className="tabular text-muted-foreground">{leads.length}</span>
            </Tab>
            <Tab active={view === "dnc"} onClick={() => setView("dnc")} icon={<Ban className="h-4 w-4" />}>
              DNC {dncCount > 0 && <span className="tabular text-red-400">{dncCount}</span>}
            </Tab>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} className="hidden sm:inline-flex">
              <Upload /> Import
            </Button>
            <Button
              variant="outline"
              size="iconSm"
              onClick={() => setImportOpen(true)}
              className="sm:hidden"
              aria-label="Import leads"
            >
              <Upload />
            </Button>
            <div className="relative flex" ref={exportRef}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setExportOpen((open) => !open)}
                aria-label="Export leads"
                aria-expanded={exportOpen}
                className="gap-1.5"
              >
                <Download /> <span className="hidden sm:inline">Export</span>
                <ChevronDown className="!h-3.5 !w-3.5 opacity-60" />
              </Button>
              {exportOpen && (
                <div className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-xl border border-border/80 bg-popover p-1.5 shadow-xl">
                  <MenuItem
                    icon={<FileSpreadsheet />}
                    title="Working leads CSV"
                    subtitle="Original columns + status, attempts, notes"
                    onClick={exportWorking}
                  />
                  <MenuItem
                    icon={<Download />}
                    title="Call log CSV"
                    subtitle="One row per attempt"
                    onClick={exportCallLog}
                  />
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => openDialpad()}
              title="Open the dialpad (D)"
              aria-label="Open the dialpad"
              className="hidden sm:inline-flex"
            >
              <Grid3x3 />
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" })}
              title={settings.theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {settings.theme === "dark" ? <Sun /> : <Moon />}
            </Button>
            <Button variant="ghost" size="iconSm" onClick={() => setSettingsOpen(true)} title="Settings">
              <Settings />
            </Button>
          </div>
        </div>

        <nav className="flex items-center gap-1 border-t border-border/70 px-3 py-2 md:hidden">
          <Tab active={view === "dialer"} onClick={() => setView("dialer")} icon={<Phone className="h-4 w-4" />}>
            Dialer
          </Tab>
          <Tab active={view === "leads"} onClick={() => setView("leads")} icon={<List className="h-4 w-4" />}>
            Leads <span className="tabular text-muted-foreground">{leads.length}</span>
          </Tab>
          <Tab active={view === "dnc"} onClick={() => setView("dnc")} icon={<Ban className="h-4 w-4" />}>
            DNC {dncCount > 0 && <span className="tabular text-red-400">{dncCount}</span>}
          </Tab>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
        <div key={view} className="animate-view">
        {view === "dialer" && (
          <div className="space-y-4 sm:space-y-5">
            {(leads.length > 0 || imports.length > 0) && (
              <SourceFiles imports={imports} leadCount={leads.length} onImport={() => setImportOpen(true)} />
            )}
            {leads.length > 0 && (
              <QueueBuilder
                config={queueConfig}
                onChange={queueConfigChange}
                onReset={resetQueue}
                categories={categories}
                matchCount={previewQueue.length}
                totalCount={leads.length}
                sessionActive={!!session}
                onStartSession={startSession}
              />
            )}
            {leads.length > 0 && session && (
              <SessionBar
                session={session}
                stats={stats}
                queueLength={completed ? 0 : activeQueueIds.length}
                completed={completed}
                onStart={startSession}
                onPauseResume={pauseResume}
                onRestart={startSession}
              />
            )}

            {leads.length > 0 && dueCallbacks.length > 0 && (
              <div className="xl:hidden">
                <DueCallbacksCard dueCallbacks={dueCallbacks} onSelect={selectLead} onSnooze={snooze} />
              </div>
            )}

            <div
              className={cn(
                "grid gap-4 sm:gap-5",
                leads.length > 0 && "xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start",
              )}
            >
              <Dialer
                lead={currentLead}
                position={position}
                hasLeads={leads.length > 0}
                queueCount={previewQueue.length}
                activeFilteredCount={previewQueue.length}
                sessionActive={!!session?.active}
                sessionPaused={!!session && !session.active && !completed}
                settings={settings}
                call={call && call.placeId === currentLead?.placeId ? call : null}
                onCallStarted={(phone, label) => beginCall(currentLead, phone, label)}
                onCallEnded={() => setCall((session) => (session ? endCall(session, Date.now()) : session))}
                onDispose={dispose}
                onSkip={skip}
                onBack={back}
                onSnooze={snooze}
                onSaveNotes={saveNotes}
                onToggleDialerMode={() => updateSettings({ dialerMode: !settings.dialerMode })}
                onStartSession={startSession}
                onClearFilters={resetQueue}
                onImport={() => setImportOpen(true)}
                onLoadSample={() => void loadSample()}
                onOpenShortcuts={() => setShortcutsOpen(true)}
                onOpenSettings={() => setSettingsOpen(true)}
                onWebhookCall={callWebhook}
                onOpenDialpad={openDialpad}
                onFocusSearch={focusSearch}
                websiteAudit={currentLead ? audits[currentLead.placeId] ?? null : null}
                analyzingWebsite={!!currentLead && analyzingId === currentLead.placeId}
                onAnalyzeWebsite={() => {
                  if (currentLead) void analyzeLead(currentLead);
                }}
              />
              {leads.length > 0 && (
                <SideRail
                  dueCallbacks={dueCallbacks}
                  upcomingCallbacks={upcomingCallbacks}
                  queue={activeQueue}
                  currentId={currentLead?.placeId ?? null}
                  completed={completed}
                  onSelect={selectLead}
                  onSnooze={snooze}
                  onOpenAllLeads={() => setView("leads")}
                  onOpenShortcuts={() => setShortcutsOpen(true)}
                />
              )}
            </div>

            <div className="flex flex-col gap-2 pt-1 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                100% local · {leads.length.toLocaleString()} leads · {attemptCount.toLocaleString()} attempts logged
              </span>
              <span className="hidden items-center gap-1.5 sm:flex">
                <Kbd>/</Kbd> search <span className="mx-0.5">·</span> <Kbd>1</Kbd>–<Kbd>6</Kbd> outcomes{" "}
                <span className="mx-0.5">·</span> <Kbd>?</Kbd> help
              </span>
            </div>
          </div>
        )}

        {view === "leads" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                  <Users className="h-5 w-5 text-primary" /> All leads
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Every imported lead, including flagged and DNC records. Open one to call it from the dialer.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload /> Import
                </Button>
                <Button variant="outline" size="sm" onClick={exportWorking}>
                  <Download /> Export
                </Button>
              </div>
            </div>
            {leads.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-card/50 px-6 py-20 text-center">
                <Users className="mb-4 h-8 w-8 text-muted-foreground/40" />
                <div className="text-base font-medium">No leads yet</div>
                <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
                  Import your Google Maps spreadsheet or load the sample dataset to see the list.
                </p>
                <div className="mt-5 flex gap-2">
                  <Button onClick={() => setImportOpen(true)}>Import leads</Button>
                  <Button variant="outline" onClick={() => void loadSample()}>
                    Load sample data
                  </Button>
                </div>
              </div>
            ) : (
              <ListView
                leads={leads}
                onSelect={selectLead}
                audits={audits}
                analyzingId={analyzingId}
                onAnalyze={(lead) => void analyzeLead(lead)}
                emailingIds={emailingIds}
                onEmail={(lead) => void sendLeadEmail(lead)}
              />
            )}
          </div>
        )}

        {view === "dnc" && (
          <DncView leads={leads} onRestore={restoreDnc} onSelect={selectLead} />
        )}
        </div>
      </main>

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        existingIds={new Set(leads.map((lead) => lead.placeId))}
        defaultCountry={settings.defaultCountry}
        onImported={handleImported}
        onLoadSample={() => void loadSample()}
      />
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdate={updateSettings}
        onToggleNotifications={(enabled) => void toggleNotifications(enabled)}
        leadCount={leads.length}
        attemptCount={attemptCount}
        onExportWorking={exportWorking}
        onExportCallLog={exportCallLog}
        onOpenImport={() => {
          setSettingsOpen(false);
          setImportOpen(true);
        }}
        onClearAll={() => void clearAllData()}
        onOpenShortcuts={() => {
          setSettingsOpen(false);
          setShortcutsOpen(true);
        }}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <Dialpad
        open={dialpadOpen}
        onClose={() => setDialpadOpen(false)}
        initialNumber={dialpadSeed}
        settings={settings}
        lead={currentLead}
        onWebhookCall={callWebhook}
      />
    </div>
  );
}

function Tab({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors md:flex-none",
        active
          ? "bg-card text-foreground shadow-sm ring-1 ring-border/60 md:ring-0"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function MenuItem({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent"
    >
      <span className="mt-0.5 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      <span>
        <span className="block text-[13px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{subtitle}</span>
      </span>
    </button>
  );
}
