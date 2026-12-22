import type { EmailLogEntry, Lead } from "./types";

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** Header names that usually hold a contact email in lead exports. */
const EMAIL_ALIASES = new Set([
  "email",
  "emails",
  "emailaddress",
  "emailaddresses",
  "contactemail",
  "businessemail",
  "owneremail",
  "workemail",
  "primaryemail",
  "directemail",
  "personalemail",
  "companyemail",
  "mail",
  "contactmail",
]);

const EMAIL_PREFIX = /^(e-?mail|contactemail|businessemail|owneremail|workemail|primaryemail|directemail|companyemail|contactmail|emailaddress)/;

const CONTACT_ALIASES = [
  "contactname",
  "contactperson",
  "contact",
  "ownername",
  "owner",
  "fullname",
  "decisionmakername",
];

const FIRST_ALIASES = ["firstname", "first"];
const LAST_ALIASES = ["lastname", "last", "surname"];

function normHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .replace(/[\s_\-./\\]+/g, "")
    .toLowerCase();
}

/** Pull the first valid-looking email out of a cell. Handles `mailto:` and "Name <email>". */
export function cleanEmail(value: string | undefined | null): string {
  if (!value) return "";
  const text = String(value)
    .trim()
    .replace(/^mailto:/i, "");
  const match = text.match(EMAIL_RE);
  return match ? match[0].toLowerCase() : "";
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function emailHeaderScore(header: string): number {
  const key = normHeader(header);
  if (EMAIL_ALIASES.has(key)) return 3;
  if (EMAIL_PREFIX.test(key)) return 2;
  if (key.includes("email")) return 1;
  return 0;
}

/** Find the lead's email in its imported row: known email headers first, then any cell. */
export function emailFromRaw(raw: Record<string, string> | undefined): string {
  if (!raw) return "";
  const entries = Object.entries(raw).filter(([, value]) => typeof value === "string" && value.trim());
  let best: { email: string; score: number } | null = null;
  for (const [header, value] of entries) {
    const email = cleanEmail(value);
    if (!email) continue;
    const score = emailHeaderScore(header);
    if (score > 0 && (!best || score > best.score)) best = { email, score };
    if (best?.score === 3) break;
  }
  if (best) return best.email;
  // No obvious header: accept any cell that contains an email address.
  for (const [, value] of entries) {
    const email = cleanEmail(value);
    if (email) return email;
  }
  return "";
}

/** Read a contact person's name from common lead-export columns. */
export function contactNameFromRaw(raw: Record<string, string> | undefined): string {
  if (!raw) return "";
  const byNorm = new Map<string, string>();
  for (const [header, value] of Object.entries(raw)) {
    if (typeof value !== "string" || !value.trim()) continue;
    const key = normHeader(header);
    if (!byNorm.has(key)) byNorm.set(key, value.trim());
  }
  for (const alias of CONTACT_ALIASES) {
    const value = byNorm.get(alias);
    if (value) return value;
  }
  const first = FIRST_ALIASES.map((key) => byNorm.get(key) ?? "").find(Boolean) ?? "";
  const last = LAST_ALIASES.map((key) => byNorm.get(key) ?? "").find(Boolean) ?? "";
  return [first, last].filter(Boolean).join(" ").trim();
}

/** The lead's stored email, with a fallback to the original imported row. */
export function leadEmail(lead: Pick<Lead, "email" | "raw">): string {
  return cleanEmail(lead.email) || emailFromRaw(lead.raw);
}

export function lastEmailLog(lead: Pick<Lead, "emailLog">): EmailLogEntry | null {
  const log = lead.emailLog;
  return log && log.length ? log[log.length - 1] : null;
}
