import { AlertTriangle, Copy, ExternalLink, Globe, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { formatDateTime } from "../lib/format";
import type { Lead, WebsiteAudit, WebsiteStatus } from "../lib/types";
import { buildNoWebsiteAudit, buildSocialAudit, websiteDomain, websiteKind, websiteUrl } from "../lib/website";
import { cn } from "../lib/utils";
import { Badge, Button, useToast } from "./ui";

interface WebsiteAnalysisProps {
  lead: Lead;
  audit: WebsiteAudit | null;
  analyzing: boolean;
  onAnalyze: () => void;
}

const SEVERITY_DOT: Record<string, string> = {
  high: "bg-red-500",
  medium: "bg-amber-500",
  low: "bg-sky-400",
};

function scoreTone(score: number | null): string {
  if (score === null) return "text-muted-foreground";
  if (score >= 70) return "text-emerald-500";
  if (score >= 45) return "text-amber-500";
  return "text-red-400";
}

export function WebsiteStatusBadge({
  lead,
  audit,
  className,
}: {
  lead: Pick<Lead, "website">;
  audit?: WebsiteAudit | null;
  className?: string;
}) {
  const status: WebsiteStatus = audit?.status ?? websiteKind(lead);
  let label = "Not analyzed";
  let variant: "secondary" | "success" | "warning" | "destructive" = "secondary";

  if (status === "none") {
    label = "No website";
    variant = "warning";
  } else if (status === "social") {
    label = "Social only";
    variant = "warning";
  } else if (status === "error") {
    label = "Check failed";
    variant = "destructive";
  } else if (audit?.score != null) {
    label = `Site ${audit.score}/100`;
    variant = audit.score >= 70 ? "success" : audit.score >= 45 ? "warning" : "destructive";
  }

  return (
    <Badge variant={variant} className={cn("gap-1 px-2 py-0.5 text-[10px]", className)}>
      <Globe className="h-2.5 w-2.5" />
      {label}
    </Badge>
  );
}

export function WebsiteAnalysis({ lead, audit, analyzing, onAnalyze }: WebsiteAnalysisProps) {
  const { push } = useToast();
  const kind = websiteKind(lead);

  const effective = useMemo(
    () => audit ?? (kind === "none" ? buildNoWebsiteAudit(lead) : kind === "social" ? buildSocialAudit(lead) : null),
    [audit, kind, lead],
  );

  const copyPitch = async () => {
    if (!effective) return;
    const lines = [
      `${lead.title} — ${effective.domain || "no website on file"}`,
      effective.score != null ? `Online presence: ${effective.score}/100` : "No website listed",
      "",
      "Issues found:",
      ...effective.issues.slice(0, 3).map((issue) => `• ${issue.title}`),
      "",
      "Services we can pitch:",
      ...effective.recommendations.slice(0, 4).map((rec) => `• ${rec.service}: ${rec.title}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      push("Website pitch copied", "success");
    } catch {
      push("Could not copy — clipboard blocked", "error");
    }
  };

  if (kind === "site" && !audit && !analyzing) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href={websiteUrl(lead.website)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{websiteDomain(lead.website)}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
          <Button variant="outline" size="sm" onClick={onAnalyze}>
            <Sparkles /> Analyze website
          </Button>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Read the live site and check its mobile setup, calls to action, booking path, contact options and content,
          then match the gaps to services worth pitching.
        </p>
        <p className="text-[11px] leading-relaxed text-muted-foreground/70">
          The public page is read through Jina Reader. Only the business website URL is sent — leads and call history
          never leave this browser.
        </p>
      </div>
    );
  }

  if (analyzing) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 px-4 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <div>
          <div className="font-medium text-foreground">Reading the live website…</div>
          <div className="mt-0.5 text-xs">This usually takes 5–30 seconds.</div>
        </div>
      </div>
    );
  }

  if (!effective) return null;

  const status = effective.status;
  const heading =
    status === "none" ? "No website" : status === "social" ? "Social profile only" : status === "error" ? "Could not check the site" : websiteDomain(lead.website);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {status === "none" ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          ) : (
            <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate text-xs font-medium">{heading}</span>
          {effective.url && (
            <a
              href={effective.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground hover:underline"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {kind !== "none" && (
            <Button variant="outline" size="sm" onClick={onAnalyze}>
              <RefreshCw /> {audit ? "Re-analyze" : "Analyze"}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => void copyPitch()}>
            <Copy /> Copy pitch
          </Button>
        </div>
      </div>

      {status === "none" && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-3 text-xs leading-relaxed text-amber-600 dark:text-amber-300">
          <span className="font-medium">No website — a website-development opportunity.</span> The suggestions below are
          tailored to this business type.
        </div>
      )}

      {status === "social" && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-3 text-xs leading-relaxed text-amber-600 dark:text-amber-300">
          <span className="font-medium">Only a social profile is listed.</span> There is no owned site to book, quote or
          rank for services.
        </div>
      )}

      {status === "error" && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3.5 py-3 text-xs leading-relaxed text-red-500">
          <div className="font-medium">Live check unavailable</div>
          <div className="mt-0.5 text-red-500/80">{effective.error}</div>
        </div>
      )}

      {effective.scores && effective.score != null && (
        <div className="rounded-xl border border-border/60 bg-background/40 p-3.5">
          <div className="flex items-center gap-4">
            <div className="w-16 shrink-0 text-center">
              <div className={cn("text-3xl font-semibold leading-none tabular", scoreTone(effective.score))}>
                {effective.score}
              </div>
              <div className="mt-1 text-[9.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Presence
              </div>
            </div>
            <div className="grid flex-1 gap-x-4 gap-y-2 sm:grid-cols-2">
              {[
                { label: "Mobile setup", value: effective.scores.mobile },
                { label: "Conversion", value: effective.scores.conversion },
                { label: "Content & SEO", value: effective.scores.content },
                { label: "Trust", value: effective.scores.trust },
              ].map((row) => (
                <div key={row.label}>
                  <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
                    <span>{row.label}</span>
                    <span className="tabular text-foreground">{row.value}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-500",
                        row.value >= 70 ? "bg-emerald-500/80" : row.value >= 45 ? "bg-amber-500/80" : "bg-red-500/70",
                      )}
                      style={{ width: `${row.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {effective.issues.length > 0 && (
        <div>
          <div className="eyebrow mb-2">Issues found</div>
          <ul className="space-y-1.5">
            {effective.issues.slice(0, 4).map((issue) => (
              <li
                key={issue.id}
                className="flex gap-2.5 rounded-lg border border-border/50 bg-background/30 px-3 py-2"
              >
                <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", SEVERITY_DOT[issue.severity])} />
                <div className="min-w-0">
                  <div className="text-xs font-medium leading-snug">{issue.title}</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{issue.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-primary" />
          <span className="eyebrow">What we could offer</span>
        </div>
        <ul className="space-y-1.5">
          {effective.recommendations.slice(0, 6).map((rec) => (
            <li key={rec.id} className="rounded-lg border border-border/60 bg-card/60 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="text-xs font-medium leading-snug">{rec.title}</span>
                <Badge variant={rec.priority === "high" ? "success" : "secondary"} className="px-1.5 py-0.5 text-[9.5px]">
                  {rec.service}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{rec.detail}</p>
            </li>
          ))}
        </ul>
      </div>

      {effective.facts.length > 0 && status === "site" && (
        <details className="group rounded-lg border border-border/50 bg-background/20">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[11px] font-medium text-muted-foreground hover:text-foreground">
            What we checked
            <span className="text-[10px] group-open:hidden">Show</span>
            <span className="hidden text-[10px] group-open:inline">Hide</span>
          </summary>
          <ul className="space-y-1 border-t border-border/50 px-3 py-2.5">
            {effective.facts.map((fact) => (
              <li key={fact} className="text-[11px] leading-relaxed text-muted-foreground">
                {fact}
              </li>
            ))}
          </ul>
        </details>
      )}

      {status === "site" && audit && (
        <p className="text-[10.5px] leading-relaxed text-muted-foreground/70">
          Checked {formatDateTime(audit.checkedAt)} · page read via Jina Reader · only the public website URL is sent
        </p>
      )}
    </div>
  );
}
