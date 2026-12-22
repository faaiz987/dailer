import nodemailer from "nodemailer";

/* ------------------------------ Shared types ------------------------------ */

export interface LeadEmailAudit {
  status?: string;
  score?: number | null;
  issues?: string[];
  services?: string[];
}

export interface LeadEmailPayload {
  placeId?: string;
  title?: string;
  categoryName?: string;
  website?: string;
  city?: string;
  state?: string;
  email?: string;
  contactName?: string;
  totalScore?: number | null;
  reviewsCount?: number | null;
  claimThisBusiness?: boolean;
  audit?: LeadEmailAudit | null;
}

export interface GeneratedEmail {
  subject: string;
  body: string;
}

export interface SendLeadEmailResult extends GeneratedEmail {
  to: string;
  provider: "resend" | "smtp";
  model: string;
  id: string;
  sentAt: string;
}

export class EmailServiceError extends Error {
  status: number;
  code: string;
  missing?: string[];

  constructor(status: number, code: string, message: string, missing?: string[]) {
    super(message);
    this.name = "EmailServiceError";
    this.status = status;
    this.code = code;
    if (missing) this.missing = missing;
  }
}

/* -------------------------------- Config ---------------------------------- */

type Env = Record<string, string | undefined>;

export interface EmailEnvConfig {
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  from: string;
  fromName: string;
  replyTo: string;
  provider: "resend" | "smtp" | null;
  resendApiKey: string;
  smtp: { host: string; port: number; secure: boolean; user: string; pass: string };
  missing: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function parseFrom(raw: string): { address: string; name: string } {
  const value = raw.trim();
  const angled = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  if (angled) return { name: angled[1].trim(), address: angled[2].trim() };
  return { name: "", address: value };
}

/** Read the server-side configuration. Missing values are reported, never guessed. */
export function readEmailEnv(env: Env): EmailEnvConfig {
  const get = (key: string) => (env[key] ?? "").trim();
  const missing: string[] = [];

  const llmApiKey = get("OPENAI_API_KEY");
  if (!llmApiKey) missing.push("OPENAI_API_KEY");

  const fromRaw = get("EMAIL_FROM");
  const parsedFrom = parseFrom(fromRaw);
  const fromName = get("EMAIL_FROM_NAME") || parsedFrom.name || "Web Developer";
  let from = "";
  if (!fromRaw) {
    missing.push("EMAIL_FROM");
  } else if (!EMAIL_RE.test(parsedFrom.address)) {
    missing.push("EMAIL_FROM (must contain a valid sender email address)");
  } else {
    from = `${fromName} <${parsedFrom.address}>`;
  }

  const resendApiKey = get("RESEND_API_KEY");
  const smtpHost = get("SMTP_HOST");
  let provider: "resend" | "smtp" | null = null;
  if (resendApiKey) provider = "resend";
  else if (smtpHost) provider = "smtp";
  else missing.push("RESEND_API_KEY or SMTP_HOST");

  const portRaw = Number(get("SMTP_PORT") || "587");
  const smtpPort = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 587;
  const secureRaw = get("SMTP_SECURE");
  const smtpSecure = secureRaw ? /^(true|1|yes)$/i.test(secureRaw) : smtpPort === 465;

  return {
    llmApiKey,
    llmModel: get("OPENAI_MODEL") || "gpt-4o-mini",
    llmBaseUrl: (get("OPENAI_BASE_URL") || "https://api.openai.com/v1").replace(/\/+$/, ""),
    from,
    fromName,
    replyTo: get("EMAIL_REPLY_TO") || parsedFrom.address,
    provider,
    resendApiKey,
    smtp: {
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      user: get("SMTP_USER"),
      pass: get("SMTP_PASS"),
    },
    missing,
  };
}

export function configErrorMessage(missing: string[]): string {
  return `Email sending is not configured. Add these values to .env and restart the server: ${missing.join(", ")}. See .env.example for an example.`;
}

/* ----------------------------- Lead validation ---------------------------- */

export function normalizeLeadEmail(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  const match = raw.trim().toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/);
  return match ? match[0] : "";
}

function leadIsEmpty(value: string | undefined, fallback: string): string {
  return (value ?? "").trim() || fallback;
}

/* ------------------------------ LLM generation ---------------------------- */

const SYSTEM_PROMPT = `You are a professional web developer with 7+ years of experience building and upgrading websites for local businesses. Write a personalized cold outreach email on behalf of the sender. Your goal is to start a real conversation and get a reply.

The pitch: the sender can build the business an amazing new website with advanced features, or upgrade its current website with advanced features. Pick the most relevant features for this business (for example online booking, quote or lead forms, a mobile-first redesign, faster loading, online ordering, or an AI chat assistant). Do not list all of them.

Style rules:
- Confident, helpful and persuasive. Never spammy, pushy or exaggerated.
- Sound like a real person. Use plain text and short paragraphs.
- 70 to 140 words in the body. No markdown, no bullet lists, no emojis, no HTML.
- Mention the business name naturally. Reference its category or website when available. If website notes are provided, mention at most one specific improvement.
- Never invent facts about the business, its current problems or results. Do not claim you have already reviewed their site unless website notes are provided.
- End with one clear, low-pressure call to action: ask if they are open to replying with a quick yes or a short chat.
- Add one short opt-out sentence such as: "If this isn't relevant, just reply 'no' and I won't follow up."
- Sign off with the sender's name and title from the user message. Never use placeholders like [Your Name], [Business] or [Company].
- Subject: specific, natural, 2 to 8 words. No clickbait, no ALL CAPS, no exclamation marks.

Return only valid JSON in this exact shape: {"subject": "...", "body": "..."}`;

export function buildLeadPrompt(lead: LeadEmailPayload, config: Pick<EmailEnvConfig, "fromName">): string {
  const title = leadIsEmpty(lead.title, "the business");
  const contact = (lead.contactName ?? "").trim();
  const location = [lead.city, lead.state].map((part) => (part ?? "").trim()).filter(Boolean).join(", ");
  const website = (lead.website ?? "").trim();
  const audit = lead.audit;
  const notes: string[] = [];
  if (audit) {
    if (audit.status === "none") notes.push("The business has no website on file.");
    else if (audit.status === "social") notes.push("The business only has a social media page, not a full website.");
    if (typeof audit.score === "number") notes.push(`Website check score: ${audit.score}/100.`);
    if (audit.issues?.length) notes.push(`Observed website issues: ${audit.issues.slice(0, 3).join("; ")}.`);
    if (audit.services?.length) notes.push(`Relevant services we could offer: ${audit.services.slice(0, 3).join(", ")}.`);
  }
  const rating =
    typeof lead.totalScore === "number"
      ? `${lead.totalScore.toFixed(1)} from ${typeof lead.reviewsCount === "number" ? `${lead.reviewsCount} reviews` : "online reviews"}`
      : "";

  return [
    `Write one personalized outreach email for this lead.`,
    `Business name: ${title}`,
    `Contact name: ${contact || "unknown (greet the business team politely, for example 'Hi " + title + " team')"}`,
    `Category: ${leadIsEmpty(lead.categoryName, "local business")}`,
    `Location: ${location || "unknown"}`,
    `Website: ${website || "none on file"}`,
    `Website notes: ${notes.length ? notes.join(" ") : "No website analysis is available. Do not claim you reviewed their site."}`,
    rating ? `Reputation: ${rating}` : "",
    `Sender: ${config.fromName}, professional web developer with 7+ years of experience`,
    `Return JSON: {"subject": "...", "body": "..."}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function sanitizeGenerated(parsed: unknown): GeneratedEmail {
  const source = (parsed ?? {}) as { subject?: unknown; body?: unknown; email?: unknown };
  let subject = typeof source.subject === "string" ? source.subject : "";
  let body =
    typeof source.body === "string" ? source.body : typeof source.email === "string" ? source.email : "";

  subject = subject
    .replace(/^\s*subject\s*:\s*/i, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim()
    .slice(0, 140);

  body = body
    .replace(/\r\n?/g, "\n")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```\s*$/i, "")
    .replace(/^\s*subject\s*:.*\n+/i, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .trim();

  if (!subject || body.length < 40) {
    throw new EmailServiceError(
      502,
      "LLM_FAILED",
      "The AI did not return a usable email. Try again in a moment.",
    );
  }
  if (/\[(your|company|business|name|insert|first|last)[^\]]*\]/i.test(body)) {
    throw new EmailServiceError(
      502,
      "LLM_FAILED",
      "The AI returned an unfinished template with placeholders. Try again.",
    );
  }
  return { subject, body };
}

function parseLlmContent(content: string): GeneratedEmail {
  let text = (content ?? "").trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(text);
  if (fenced) text = fenced[1].trim();

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(text.slice(start, end + 1));
      } catch {
        /* handled below */
      }
    }
  }
  if (!parsed) {
    throw new EmailServiceError(
      502,
      "LLM_FAILED",
      "The AI returned an email in an unexpected format. Try again.",
    );
  }
  return sanitizeGenerated(parsed);
}

function apiErrorMessage(raw: string, fallback: string): string {
  try {
    const data = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    if (typeof data.error === "string" && data.error) return data.error;
    if (data.error && typeof data.error === "object" && data.error.message) return data.error.message;
    if (data.message) return data.message;
  } catch {
    /* not JSON */
  }
  return raw.trim().slice(0, 240) || fallback;
}

async function requestLlm(
  lead: LeadEmailPayload,
  config: EmailEnvConfig,
  jsonMode: boolean,
): Promise<Response> {
  return fetch(`${config.llmBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.llmApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.llmModel,
      temperature: 0.75,
      max_tokens: 600,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildLeadPrompt(lead, config) },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
}

export async function generateLeadEmail(
  lead: LeadEmailPayload,
  config: EmailEnvConfig,
): Promise<GeneratedEmail> {
  let response: Response;
  try {
    response = await requestLlm(lead, config, true);
    // Some OpenAI-compatible providers reject response_format; retry once without it.
    if (response.status === 400) {
      const firstError = await response.text().catch(() => "");
      if (/response_format|json_object/i.test(firstError)) {
        response = await requestLlm(lead, config, false);
      } else {
        throw new EmailServiceError(
          502,
          "LLM_FAILED",
          `The AI email writer rejected the request: ${apiErrorMessage(firstError, response.statusText)}`,
        );
      }
    }
  } catch (error) {
    if (error instanceof EmailServiceError) throw error;
    const message =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        ? "The AI email writer timed out. Try again."
        : `Could not reach the AI email writer: ${error instanceof Error ? error.message : "network error"}`;
    throw new EmailServiceError(502, "LLM_FAILED", message);
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    throw new EmailServiceError(
      502,
      "LLM_FAILED",
      `The AI email writer failed (${response.status}): ${apiErrorMessage(raw, response.statusText)}`,
    );
  }

  let data: { choices?: { message?: { content?: string } }[]; output_text?: string };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new EmailServiceError(502, "LLM_FAILED", "The AI email writer returned an unreadable response.");
  }

  const content = data.choices?.[0]?.message?.content ?? data.output_text ?? "";
  if (!content.trim()) {
    throw new EmailServiceError(502, "LLM_FAILED", "The AI email writer returned an empty email.");
  }
  return parseLlmContent(content);
}

/* ------------------------------- Delivery --------------------------------- */

async function sendWithResend(
  config: EmailEnvConfig,
  to: string,
  email: GeneratedEmail,
): Promise<string> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.from,
      to: [to],
      subject: email.subject,
      text: email.body,
      ...(config.replyTo ? { reply_to: config.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const raw = await response.text().catch(() => "");
  let data: { id?: string; message?: string } | null = null;
  try {
    data = JSON.parse(raw) as { id?: string; message?: string } | null;
  } catch {
    /* keep raw for the error message */
  }
  if (!response.ok) {
    throw new EmailServiceError(
      502,
      "SEND_FAILED",
      `The email provider rejected the message: ${data?.message ?? apiErrorMessage(raw, response.statusText)}`,
    );
  }
  return data?.id ?? "";
}

async function sendWithSmtp(
  config: EmailEnvConfig,
  to: string,
  email: GeneratedEmail,
): Promise<string> {
  const { host, port, secure, user, pass } = config.smtp;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user || pass ? { auth: { user, pass } } : {}),
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 25_000,
  });
  try {
    const info = await transporter.sendMail({
      from: config.from,
      to,
      subject: email.subject,
      text: email.body,
      ...(config.replyTo ? { replyTo: config.replyTo } : {}),
    });
    return info.messageId ?? "";
  } catch (error) {
    throw new EmailServiceError(
      502,
      "SEND_FAILED",
      `SMTP could not send the email: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  } finally {
    transporter.close();
  }
}

/* ------------------------------- Entrypoint ------------------------------- */

/**
 * Generate a personalized email with the LLM and immediately send it to the
 * lead's stored address. Never returns the email without attempting delivery.
 */
export async function sendLeadEmail(
  payload: LeadEmailPayload,
  env: Env,
): Promise<SendLeadEmailResult> {
  const lead = payload ?? {};
  const to = normalizeLeadEmail(lead.email);
  if (!(lead.email ?? "").trim()) {
    throw new EmailServiceError(
      400,
      "MISSING_EMAIL",
      "This lead has no email address on file.",
    );
  }
  if (!to) {
    throw new EmailServiceError(
      400,
      "INVALID_EMAIL",
      `The lead's email address is not valid: ${String(lead.email).slice(0, 80)}`,
    );
  }

  const config = readEmailEnv(env);
  if (config.missing.length || !config.provider) {
    throw new EmailServiceError(500, "NOT_CONFIGURED", configErrorMessage(config.missing), config.missing);
  }

  const email = await generateLeadEmail(lead, config);
  const id =
    config.provider === "resend"
      ? await sendWithResend(config, to, email)
      : await sendWithSmtp(config, to, email);

  return {
    ...email,
    to,
    provider: config.provider,
    model: config.llmModel,
    id,
    sentAt: new Date().toISOString(),
  };
}
