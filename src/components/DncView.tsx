import { Ban, RotateCcw, Search, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { formatDateTime, formatPhone } from "../lib/format";
import type { Lead } from "../lib/types";
import { Badge, Button, Dialog, Input } from "./ui";

interface DncViewProps {
  leads: Lead[];
  onRestore: (lead: Lead) => void;
  onSelect: (lead: Lead) => void;
}

export function DncView({ leads, onRestore, onSelect }: DncViewProps) {
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<Lead | null>(null);

  const dnc = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leads
      .filter((lead) => lead.status === "dnc")
      .filter((lead) =>
        query
          ? `${lead.title} ${lead.phone} ${lead.city} ${lead.categoryName}`.toLowerCase().includes(query)
          : true,
      )
      .sort((a, b) => {
        const aDate = a.history.filter((h) => h.disposition === "dnc").at(-1)?.at ?? "";
        const bDate = b.history.filter((h) => h.disposition === "dnc").at(-1)?.at ?? "";
        return bDate.localeCompare(aDate);
      });
  }, [leads, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldAlert className="h-5 w-5 text-red-400" /> Do Not Call list
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Hard-excluded from every queue and session. Kept for compliance and exports.
          </p>
        </div>
        <Badge variant="destructive" className="tabular">{dnc.length} on list</Badge>
      </div>

      <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-soft">
        <div className="border-b border-border/70 px-4 py-4 sm:px-5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search the DNC list…"
              className="pl-9"
            />
          </div>
        </div>

        {dnc.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-border/80 bg-muted/40">
              <Ban className="h-5 w-5 text-muted-foreground" />
            </div>
            <div className="text-base font-medium">No leads on the DNC list</div>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Log “Do not call” (shortcut 9) on a lead and it will land here, permanently excluded from dialing.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="divide-y divide-border/60 md:hidden">
              {dnc.map((lead) => {
                const dncEntry = lead.history.filter((entry) => entry.disposition === "dnc").at(-1);
                return (
                  <div key={lead.placeId} className="px-4 py-3.5">
                    <button type="button" onClick={() => onSelect(lead)} className="w-full text-left">
                      <div className="text-[13px] font-medium">{lead.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {formatPhone(lead.phone) || "No phone"}
                        <span className="mx-1.5 text-border">·</span>
                        {lead.categoryName || "Uncategorized"}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Added {formatDateTime(dncEntry?.at ?? null)}
                      </div>
                    </button>
                    <Button variant="outline" size="xs" className="mt-2.5" onClick={() => setPending(lead)}>
                      <RotateCcw /> Restore
                    </Button>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left text-xs">
                <thead className="border-b border-border/70 bg-muted/30 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Business</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Attempts</th>
                    <th className="px-4 py-3 font-semibold">Added to DNC</th>
                    <th className="px-4 py-3 font-semibold">Note</th>
                    <th className="px-5 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {dnc.map((lead) => {
                    const dncEntry = lead.history.filter((entry) => entry.disposition === "dnc").at(-1);
                    return (
                      <tr key={lead.placeId} className="transition-colors hover:bg-accent/40">
                        <td className="px-5 py-3">
                          <button type="button" onClick={() => onSelect(lead)} className="text-left font-medium hover:text-primary">
                            {lead.title}
                          </button>
                          <div className="mt-0.5 text-[10px] text-muted-foreground">
                            {[lead.city, lead.state].filter(Boolean).join(", ")}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{lead.categoryName || "—"}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          {formatPhone(lead.phone) || "—"}
                        </td>
                        <td className="px-4 py-3 tabular text-muted-foreground">{lead.attempts}</td>
                        <td className="px-4 py-3 text-muted-foreground">{formatDateTime(dncEntry?.at ?? null)}</td>
                        <td className="max-w-[240px] truncate px-4 py-3 text-muted-foreground" title={dncEntry?.note || lead.notes}>
                          {dncEntry?.note || lead.notes || "—"}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Button variant="ghost" size="xs" onClick={() => setPending(lead)}>
                            <RotateCcw /> Restore
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Dialog
        open={!!pending}
        onClose={() => setPending(null)}
        title="Remove from Do Not Call?"
        description="Only do this if the request was logged in error or the lead explicitly re-consented."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (pending) onRestore(pending);
                setPending(null);
              }}
            >
              <RotateCcw /> Restore lead
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">{pending?.title}</span> will return to the dialable pool with
          status “New”. Its DNC history entry is retained for audit purposes.
        </p>
      </Dialog>
    </div>
  );
}
