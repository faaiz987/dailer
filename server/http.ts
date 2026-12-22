import type { IncomingMessage, ServerResponse } from "node:http";
import { EmailServiceError, sendLeadEmail, type LeadEmailPayload } from "./email";

const MAX_BODY_BYTES = 256 * 1024;
const API_PATH = "/api/leads/email";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;

    const fail = (error: EmailServiceError) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buffer.length;
      if (size > MAX_BODY_BYTES) {
        fail(new EmailServiceError(413, "PAYLOAD_TOO_LARGE", "The request body is too large."));
        req.resume();
        return;
      }
      chunks.push(buffer);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new EmailServiceError(400, "INVALID_JSON", "The request body must be valid JSON."));
      }
    });
    req.on("error", () => {
      fail(new EmailServiceError(400, "BAD_REQUEST", "Could not read the request body."));
    });
  });
}

/**
 * Same-origin API handler for the Vite dev and preview servers.
 * POST /api/leads/email  { lead: {...} }  -> generates and sends the email.
 */
export function createEmailApiHandler(
  env: Record<string, string | undefined>,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== API_PATH) {
      sendJson(res, 404, { ok: false, code: "NOT_FOUND", error: "Not found." });
      return;
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", error: "Use POST for this endpoint." });
      return;
    }

    try {
      const body = (await readJsonBody(req)) as { lead?: LeadEmailPayload } | null;
      if (!body || typeof body !== "object" || !body.lead || typeof body.lead !== "object") {
        throw new EmailServiceError(400, "INVALID_REQUEST", "Send the lead details in the request body.");
      }
      const result = await sendLeadEmail(body.lead, env);
      sendJson(res, 200, { ok: true, ...result });
    } catch (error) {
      if (error instanceof EmailServiceError) {
        sendJson(res, error.status, {
          ok: false,
          code: error.code,
          error: error.message,
          ...(error.missing ? { missing: error.missing } : {}),
        });
        return;
      }
      console.error("[email-api]", error);
      sendJson(res, 500, {
        ok: false,
        code: "INTERNAL",
        error: "The email service failed unexpectedly.",
      });
    }
  };
}
