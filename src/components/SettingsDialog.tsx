import {
  AlertTriangle,
  Bell,
  Database,
  Download,
  FileSpreadsheet,
  Keyboard,
  PhoneCall,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { CALL_METHOD_OPTIONS } from "../lib/call";
import type { AppSettings } from "../lib/types";
import { Badge, Button, Dialog, Input, Label, Select, Switch } from "./ui";

const COUNTRIES = [
  ["US", "United States (+1)"],
  ["CA", "Canada (+1)"],
  ["GB", "United Kingdom (+44)"],
  ["AU", "Australia (+61)"],
  ["NZ", "New Zealand (+64)"],
  ["IE", "Ireland (+353)"],
  ["DE", "Germany (+49)"],
  ["FR", "France (+33)"],
  ["ES", "Spain (+34)"],
  ["IT", "Italy (+39)"],
  ["NL", "Netherlands (+31)"],
  ["SE", "Sweden (+46)"],
  ["MX", "Mexico (+52)"],
  ["BR", "Brazil (+55)"],
  ["IN", "India (+91)"],
  ["JP", "Japan (+81)"],
  ["SG", "Singapore (+65)"],
  ["ZA", "South Africa (+27)"],
  ["AE", "United Arab Emirates (+971)"],
] as const;

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onToggleNotifications: (enabled: boolean) => void;
  leadCount: number;
  attemptCount: number;
  onExportWorking: () => void;
  onExportCallLog: () => void;
  onOpenImport: () => void;
  onClearAll: () => void;
  onOpenShortcuts: () => void;
}

export function SettingsDialog({
  open,
  onClose,
  settings,
  onUpdate,
  onToggleNotifications,
  leadCount,
  attemptCount,
  onExportWorking,
  onExportCallLog,
  onOpenImport,
  onClearAll,
  onOpenShortcuts,
}: SettingsDialogProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [permission, setPermission] = useState<string>("default");

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    if (typeof Notification !== "undefined") setPermission(Notification.permission);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Settings"
      description="Local preferences. Saved on this device only."
      size="lg"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-7">
        <Section icon={PhoneCall} title="Calling">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Default country for phone numbers</Label>
              <Select value={settings.defaultCountry} onChange={(event) => onUpdate({ defaultCountry: event.target.value })}>
                {COUNTRIES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Theme</Label>
              <Select
                value={settings.theme}
                onChange={(event) => onUpdate({ theme: event.target.value as AppSettings["theme"] })}
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Where calls open</Label>
            <Select
              value={settings.callMethod}
              onChange={(event) => onUpdate({ callMethod: event.target.value as AppSettings["callMethod"] })}
            >
              {CALL_METHOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {CALL_METHOD_OPTIONS.find((option) => option.value === settings.callMethod)?.hint}
            </p>
            {settings.callMethod === "zoom" && (
              <div className="mt-2.5 space-y-2 rounded-lg bg-muted/40 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                <p>
                  The call button opens a <span className="font-mono">zoomphonecall://</span> link, which launches the
                  Zoom desktop or mobile app and dials the number straight away using the Zoom Phone line on whichever
                  account is signed in there. This app never sees your Zoom number or places the call itself.
                </p>
                <p>
                  If nothing opens, install Zoom and sign in first. Android blocks this scheme, so on Android use
                  Copy on the dialpad and paste into the Zoom app.
                </p>
                <p>
                  Zoom only reports call events to a Marketplace app's public webhook endpoint, which this local-only app
                  doesn't have — so the dialer times the call itself and treats coming back to this tab as the call
                  ending.
                </p>
              </div>
            )}
            {settings.callMethod === "google-voice" && (
              <div className="mt-2.5 space-y-2 rounded-lg bg-muted/40 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                <p>
                  The link only carries the number to <em>call</em>. Your caller ID and voice line come from whichever
                  Google account is signed in to Voice in the tab that opens — this app never sees or sends your Voice
                  number. Landing on Google's sign-up page means that browser isn't signed in to a Google account with
                  Voice set up.
                </p>
                <a
                  href="https://voice.google.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
                >
                  <PhoneCall className="h-3 w-3" /> Sign in to Voice and check the account
                </a>
                <p>
                  On a phone, the Voice web dialer is unreliable. Set this to <strong>Phone app</strong> and let Voice
                  handle the call (Android: Voice → Settings → Making calls → Use your Google Voice number), or use
                  "Use the phone app instead" on the dialpad.
                </p>
              </div>
            )}
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              Every call is timed from the moment the number is handed off. The dialer marks it ended when you come
              back to this tab or press <em>Call ended</em>, then loads the next lead as soon as you log the outcome —
              and dials it too when dialer mode is on.
            </p>
          </div>
          {settings.callMethod === "custom" && (
            <div>
              <Label>Custom dialer URL</Label>
              <Input
                value={settings.callUrlTemplate}
                onChange={(event) => onUpdate({ callUrlTemplate: event.target.value })}
                placeholder="https://your-dialer.example/call?number={phone}"
                spellCheck={false}
                inputMode="url"
              />
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                <code className="rounded bg-muted px-1 py-0.5 text-foreground">{"{phone}"}</code> is replaced with the
                E.164 number (e.g. <span className="font-mono">%2B15122801680</span>) and opened in a new tab. Without
                the placeholder the number is appended as <span className="font-mono">?phone=</span>. Leave empty to keep
                using your phone app.
              </p>
            </div>
          )}
          <ToggleRow
            title="Dialer mode"
            description={
              settings.callMethod === "tel"
                ? "Automatically open the tel: link for the next lead after every disposition. Your softphone must be the default handler."
                : "Automatically open the chosen call destination for the next lead after every disposition."
            }
            checked={settings.dialerMode}
            onChange={(dialerMode) => onUpdate({ dialerMode })}
          />
          <ToggleRow
            title="Callback notifications"
            description={
              permission === "denied"
                ? "Browser notifications are blocked for this site. Enable them in your browser settings."
                : "Show a browser notification when a scheduled callback becomes due."
            }
            checked={settings.notifications}
            onChange={onToggleNotifications}
          />
          {permission === "denied" && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-500">
              <Bell className="h-3 w-3" /> Notification permission denied.
            </div>
          )}
        </Section>

        <Section icon={Zap} title="Cloud phone click-to-call (optional)">
          <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
            Add a webhook URL from Twilio, Aircall, or your dialer. Use{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-foreground">{"{phone}"}</code> where the E.164 number
            should go. POST requests send a form body with <code className="text-foreground">To</code> and{" "}
            <code className="text-foreground">Phone</code>. Nothing is sent until you press Click-to-call.
          </p>
          <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
            <div>
              <Label>Webhook URL</Label>
              <Input
                value={settings.webhookUrl}
                onChange={(event) => onUpdate({ webhookUrl: event.target.value })}
                placeholder="https://api.example.com/calls?to={phone}"
                spellCheck={false}
              />
            </div>
            <div>
              <Label>Method</Label>
              <Select
                value={settings.webhookMethod}
                onChange={(event) => onUpdate({ webhookMethod: event.target.value as AppSettings["webhookMethod"] })}
              >
                <option value="POST">POST</option>
                <option value="GET">GET</option>
              </Select>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            {settings.webhookUrl.includes("{phone}") ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Placeholder detected — Click-to-call button
                is active in the dialer.
              </>
            ) : settings.webhookUrl ? (
              <>
                <AlertTriangle className="h-3 w-3 text-amber-500" /> Add{" "}
                <code className="text-foreground">{"{phone}"}</code> to the URL, or it will be appended as a query
                parameter.
              </>
            ) : (
              "No webhook configured. The call button still uses the destination set above."
            )}
          </div>
        </Section>

        <Section icon={Database} title="Data">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border/70 bg-background/50 px-4 py-3">
              <div className="text-xl font-semibold tabular">{leadCount.toLocaleString()}</div>
              <div className="mt-1 text-[11px] text-muted-foreground">Leads in IndexedDB</div>
            </div>
            <div className="rounded-lg border border-border/70 bg-background/50 px-4 py-3">
              <div className="text-xl font-semibold tabular">{attemptCount.toLocaleString()}</div>
              <div className="mt-1 text-[11px] text-muted-foreground">Logged attempts</div>
            </div>
          </div>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={onOpenImport}>
              <Upload /> Import more leads
            </Button>
            <Button variant="outline" size="sm" onClick={onExportWorking}>
              <FileSpreadsheet /> Working CSV
            </Button>
            <Button variant="outline" size="sm" onClick={onExportCallLog}>
              <Download /> Call log CSV
            </Button>
            <Button variant="ghost" size="sm" onClick={onOpenShortcuts}>
              <Keyboard /> Shortcuts
            </Button>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            All lead data, notes and call history live in this browser. No network requests are made with your leads.
          </p>
          <div className="mt-4 border-t border-border/70 pt-4">
            {!confirmClear ? (
              <Button variant="ghost" size="sm" className="text-red-400 hover:text-red-300" onClick={() => setConfirmClear(true)}>
                <Trash2 /> Clear all local data
              </Button>
            ) : (
              <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-4">
                <div className="flex items-center gap-1.5 text-xs font-medium text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5" /> Delete every lead and call log?
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  This removes all {leadCount.toLocaleString()} leads, notes and history from IndexedDB. Export first if
                  you need a copy. This cannot be undone.
                </p>
                <div className="mt-2 flex gap-2">
                  <Button variant="outline" size="xs" onClick={() => setConfirmClear(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    size="xs"
                    onClick={() => {
                      setConfirmClear(false);
                      onClearAll();
                    }}
                  >
                    <Trash2 /> Delete everything
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Section>

        <div className="flex items-center justify-between border-t border-border/70 pt-4 text-[11px] text-muted-foreground">
          <span>Lead Dialer · local-first · v1.0</span>
          <Badge variant="outline">No account · no tracking</Badge>
        </div>
      </div>
    </Dialog>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Database;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-border/70 pt-6 first:border-t-0 first:pt-0">
      <h3 className="mb-3.5 flex items-center gap-2 text-[13px] font-semibold text-foreground">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
          <Icon className="h-3.5 w-3.5" />
        </span>
        {title}
      </h3>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border/70 bg-background/50 p-3.5">
      <div>
        <div className="text-[13px] font-medium">{title}</div>
        <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} label={title} />
    </div>
  );
}
