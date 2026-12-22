# Lead Dialer

A local-first, single-page cold-calling workspace for a Google Maps lead export. Leads stay in the browser (IndexedDB). An optional local API server handles one-click AI email sending.

![stack](https://img.shields.io/badge/React-18-149eca) ![stack](https://img.shields.io/badge/TypeScript-5-3178c6) ![stack](https://img.shields.io/badge/Vite-6-646cff)

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. Other scripts:

```bash
npm run build      # typecheck + production build
npm run typecheck
npm test           # parser / queue / export tests (Vitest)
npm run preview
```

Click **Load sample data** to demo without a file. The sample exercises all 73 columns, duplicate handling, flagged leads, hours, review distributions and a full queue. Sample emails use the reserved `.example` domain, so they never reach a real inbox.

## One-click AI email

The **Leads** table has an **Email** button on every row (desktop and mobile). On click it sends the lead's details to the local API, which writes a personalized email with an LLM and sends it immediately to the lead's stored address. There is no preview step.

- The lead's email comes from its imported row (`email`, `e-mail`, `email address`, `contact email`, `business email`, `owner email`, and similar headers, or any cell that looks like an email). Older stored leads are read from their original row too.
- If a lead has no email, the button is disabled and says **No email**.
- While sending, the button shows **Sending**. On success it shows **Sent**; on failure it shows **Retry** and the error in a toast. Every attempt is logged on the lead (`emailLog`) and in the `email_log` export column.
- Personalization uses the business name, category, city/state, contact name, website and any website analysis already run for that lead.

The persona is a professional web developer with 7+ years of experience, pitching a new website or an upgrade with advanced features. The LLM is asked for a short, confident, non-spammy email with one low-pressure question and an opt-out line.

### Email setup (environment variables)

Copy `.env.example` to `.env`, fill in the values, and restart the dev or preview server. `.env` is gitignored.

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | Yes | API key for the AI email writer. |
| `OPENAI_MODEL` | No | Model name. Default `gpt-4o-mini`. |
| `OPENAI_BASE_URL` | No | Any OpenAI-compatible endpoint. Default `https://api.openai.com/v1`. |
| `EMAIL_FROM` | Yes | Sender address, e.g. `you@yourdomain.com` or `Your Name <you@yourdomain.com>`. The domain must be verified with your email provider. |
| `EMAIL_FROM_NAME` | No | Sender name used in the signature and `From` header. |
| `EMAIL_REPLY_TO` | No | Reply-to address. Defaults to the address in `EMAIL_FROM`. |
| `RESEND_API_KEY` | Email option A | Sends through the Resend API. |
| `SMTP_HOST` | Email option B | Sends through SMTP when `RESEND_API_KEY` is not set. |
| `SMTP_PORT` | No | Default `587`. |
| `SMTP_SECURE` | No | `true` for implicit TLS (port 465). Defaults to `true` when the port is 465. |
| `SMTP_USER`, `SMTP_PASS` | No | SMTP login when your server needs authentication. |

If the LLM or email settings are missing, the API returns a clear error that lists the missing variable names, and nothing is sent.

The endpoint is `POST /api/leads/email` with `{ "lead": { ... } }`. It is served by `npm run dev` and `npm run preview` (the Vite server). A static-only deploy of `dist/` does not include it; keep the app behind a Node process for email sending.

**Important:** the button sends immediately and cannot be recalled. Test with your own email address first and check your provider's sending rules and local cold-email laws.

## What it does

- **Import** `.csv`, `.xlsx` or `.xls` by drag-and-drop or file picker. Every cell is read as text: scientific-notation ids (`4.09416862714352e+18`) stay text and are expanded without floating-point rounding. Headers match exactly, case-insensitively.
- **Dedupe** on `placeId`; rows without one fall back to `cid` or a content hash. Duplicate counts are reported.
- **Normalize phones** to E.164 with `libphonenumber-js`, using `countryCode` / the Settings default country. Falls back to the formatted `phone` column.
- **Hours** are pivoted from `openingHours/0..6` into a per-day map and evaluated in `America/Chicago` for a live Open/Closed/Opens-at pill.
- **Flags** permanently closed, temporarily closed, Area/empty category and no-phone leads. They remain visible in the list with a badge but are excluded from the dial queue unless “Include flagged” is enabled. DNC is never in a queue.
- **Dialer** shows one lead at a time with click-to-call, copy, maps link, website, claimed badge, price, weekly hours, review bars, about text, notes and queue position. Click-to-call opens whatever destination you set under Settings → **Where calls open** (phone app, Google Voice web, Zoom Phone, MightyCall, Rynga, or a custom URL).
- **Dialpad** (the button beside the number, the header button, or `D`) types or pastes any number, shows the E.164 preview and dials through the same call destination — prefilled with the current lead's number when opened from the lead card. Useful when your softphone needs DTMF-style entry or the number isn't in your list.
- **Dispositions** `1`–`6` and `9`: timestamp, attempts++, per-lead history, callback date, DNC confirmation, auto-advance, optional auto-dial. Notes autosave on blur.
- **Call tracking**: handing the number off starts a call timer, shown above the lead details. Returning to this tab (or pressing **Call ended**) stops it and offers one-tap outcomes that log the call and load — and with dialer mode, dial — the next lead.
- **Queue builder** filters by category, rating range, review range, claimed, location/zip and text; orders by rank, rating, reviews or a deterministic random seed. Session snapshots keep their own queue and stats.
- **List view** is a sortable, filterable, virtualized table of every lead (including flagged/DNC), with a website status chip and a one-click AI **Email** button per row.
- **Website analysis** fetches a lead's site when asked, scores mobile/conversion/content/trust, lists issues and suggests services to pitch. Leads without a site are marked **No website**. Results are cached in IndexedDB.
- **Due callbacks** surface in the rail, with optional browser notifications. DNC has its own list and an explicit restore flow.
- **Export** the working CSV (original columns + `status`, `attempts`, `last_called_at`, `next_callback_at`, `notes`, `disposition_history`) or a call-log CSV with one row per attempt.
- **Keyboard-first**: `Space`/`→` next, `←` back, `1`–`6`/`9` dispositions, `D` dialpad, `/` search, `?` cheatsheet, `Esc` close dialogs.
- **Settings**: where calls open (phone app `tel:`, Google Voice web, Zoom Phone `zoomphonecall://`, MightyCall, Rynga, or a custom `{phone}` URL), default country, dark/light theme, dialer mode, callback notifications, optional cloud-phone webhook with a `{phone}` placeholder (GET opens the URL; POST sends `To` / `Phone` as a form body only when you click).
- Fully responsive: dense desktop CRM layout with a stacked dialer and sticky actions on phones.

## Data model (IndexedDB)

Database `lead-dialer`, version 1:

| Store | Key | Contents |
| --- | --- | --- |
| `leads` | `placeId` | Normalized lead, email, raw original header map, status, attempts, notes, callback/snooze timestamps, `history[]`, `emailLog[]` |
| `kv` | `key` | `settings` (`AppSettings`), `session` (`SessionState`), `importHeaders` (`string[]`), `imports` (`ImportRecord[]`), `websiteAudits` (`Record<string, WebsiteAudit>`) |

A history entry:

```ts
{
  id: string;
  at: string;              // ISO timestamp
  disposition: "no_answer" | "voicemail" | "callback" | "interested"
             | "not_interested" | "wrong_number" | "dnc";
  note?: string;
  callbackAt?: string;     // ISO, only for callbacks
}
```

Status is the latest disposition (`new` until the first call). `attempts` increments once per disposition. A DNC status hard-excludes the lead from every derived queue and adds it to the DNC view; restoring is an explicit, confirmed action that keeps the audit history.

### Import rules

| Condition | Behavior |
| --- | --- |
| Duplicate `placeId` | Skipped and reported |
| No phone | Skipped by default; toggle to import (then flagged) |
| Permanently closed | Skipped by default; toggle to import (then flagged) |
| Temporarily closed | Imported, flagged, excluded from queue |
| Category `Area` or empty | Imported, flagged, excluded from queue |
| DNC | Never added to a queue; visible in DNC view and exports |

Skipped no-phone/closed rows are counted in the import receipt. The mapping panel shows all 73 expected columns and which were matched; extra columns are preserved in exports.

## Project layout

```
src/
  App.tsx                 state, sessions, dispositions, persistence, exports
  components/
    Dialer.tsx            lead card, dispositions, callback/DNC dialogs
    Dialpad.tsx           manual keypad, E.164 preview, tel:/webhook dialing
    ImportDialog.tsx      dropzone, mapping, options, import receipt
    QueueBuilder.tsx      filters and ordering
    SessionBar.tsx        live session stats
    SideRail.tsx          due callbacks / up next
    ListView.tsx          virtualized all-leads table with email button
    SourceFiles.tsx       loaded spreadsheet and import history
    WebsiteAnalysis.tsx   website status badge, audit panel, pitch copy
    DncView.tsx           DNC list + restore
    SettingsDialog.tsx    calling, webhook, data management
    ShortcutsDialog.tsx   cheatsheet
    ui.tsx                shadcn-style primitives + toaster
  lib/
    columns.ts            the 73 exact expected columns
    db.ts                 IndexedDB schema and accessors
    parse.ts              CSV/XLSX reading, normalization, dedupe, flags
    call.ts               call destinations: tel:, Google Voice, web dialers, custom URL
    call-session.ts       call timer, return-to-tab end detection, duration formatting
    format.ts             E.164, hours/Chicago time, addresses, durations
    queue.ts              queue filters/sorts, flags, session stats
    export.ts             working CSV + call log CSV
    sample.ts             20 demo leads (plus a deliberate duplicate row)
    email.ts              email/contact extraction from imported rows
    website.ts            website fetching, scoring, issues, recommendations
    types.ts              domain types, defaults, disposition map
    __tests__/            Vitest coverage for the core logic
server/
  email.ts                LLM generation, Resend and SMTP sending
  http.ts                 POST /api/leads/email handler
  vite-plugin.ts          mounts the API on the dev and preview servers
  __tests__/              email service tests (mocked LLM/Resend, local SMTP sink)
```

### Notes and limits

- Google Maps exports sometimes store large numeric ids as numbers. If the spreadsheet already lost precision, the textual digits can’t be recovered; Lead Dialer preserves and expands whatever text the export contains and never converts ids to JS numbers.
- **Calling needs a handler.** The default `tel:` handoff goes to whatever app/browser handles `tel:` links on your device. On a phone browser that is usually the native dialer; if nothing happens or you would rather use a web service, switch Settings → **Where calls open** to Google Voice (prefilled call page), MightyCall or Rynga (opens the web app and copies the number for pasting, since neither publishes a dial URL), or a custom `{phone}` URL for any other web dialer. Auto-dial is opt-in and uses the same destination.
- **Google Voice links carry only the destination number.** The Voice call URL starts a call from whichever Google account is signed in to Voice in the tab that opens, so your Voice number is never something this app stores or sends. If Google shows its sign-up page, that browser isn't signed in to an account with Voice set up — sign in once at voice.google.com and try again. On a phone the Voice web dialer is unreliable: keep **Phone app** selected and let the Google Voice app handle calls (Android: Voice → Settings → Making calls → Use your Google Voice number), and use the dialpad's "Use the phone app instead" fallback whenever a web dialer disappoints.
- **Zoom Phone dials through the Zoom app.** Choosing **Zoom Phone (app)** makes the call button open `zoomphonecall://{number}`, Zoom's documented click-to-dial URI, which launches the Zoom desktop or mobile app and starts the call from the Zoom Phone number on the signed-in account. It needs the Zoom app installed and signed in, and Android blocks the scheme (no `tel`/`zoomphonecall` support there) — on Android copy from the dialpad and paste into Zoom instead.
- **No browser can see inside Zoom, so call status is inferred.** Zoom Phone reports call events (`phone.caller_ringing`, `phone.caller_connected`, `phone.caller_ended`, call elements) only to a Marketplace app's public HTTPS webhook endpoint with OAuth credentials, and a `zoomphonecall://` launch carries no call id to correlate. This app is local-only with no server or Zoom credentials, so the dialer times the call from the handoff, marks it ended when you return to the tab after at least two seconds away, or when you press **Call ended**, and then shows the outcomes. Logging one advances the queue — the next lead dials automatically when dialer mode is on. Nothing is written to history until you log an outcome.
- Browser dialers open in a new tab so the dialer screen keeps its place. If a pop-up is blocked, allow pop-ups for this site or tap the number yourself.
- Browser notifications require permission and a secure context. Outbound requests only happen when you click **Email**, **Analyze website**, or **Click-to-call** (webhook). Email sends lead details to your configured LLM and email provider through the local server; everything else stays in the browser.
- IndexedDB may be blocked in strict private/incognito modes. The app reports a failure instead of pretending data was saved.
- Clearing local data in Settings deletes leads and call history from this browser after a second confirmation. Export first.
