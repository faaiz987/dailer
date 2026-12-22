import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailServiceError, sendLeadEmail, type LeadEmailPayload } from "../email";

const BASE_ENV: Record<string, string> = {
  OPENAI_API_KEY: "sk-test",
  EMAIL_FROM: "Dev Pro <dev@agency.test>",
  RESEND_API_KEY: "re_test",
};

const LEAD: LeadEmailPayload = {
  placeId: "p1",
  title: "Test Plumbing",
  categoryName: "Plumber",
  website: "testplumbing.test",
  city: "Austin",
  state: "TX",
  email: "owner@testplumbing.test",
  contactName: "Dana Reed",
};

const EMAIL_BODY =
  "Hi Dana,\n\nI build and upgrade websites for local plumbers. I noticed Test Plumbing's site could make booking much easier for customers.\n\nWould you be open to a short chat about a few ideas?\n\nBest,\nDev Pro\nWeb Developer";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function llmResponse(content: string): Response {
  return jsonResponse({ choices: [{ message: { content } }] });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AI lead email service", () => {
  it("generates a personalized email with the LLM and auto-sends it through Resend", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url, body });

      if (url === "https://api.openai.com/v1/chat/completions") {
        return llmResponse(
          JSON.stringify({
            subject: "Quick website idea for Test Plumbing",
            body: EMAIL_BODY,
          }),
        );
      }
      if (url === "https://api.resend.com/emails") {
        return jsonResponse({ id: "email_123" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendLeadEmail(LEAD, BASE_ENV);

    expect(result).toMatchObject({
      to: "owner@testplumbing.test",
      provider: "resend",
      model: "gpt-4o-mini",
      id: "email_123",
      subject: "Quick website idea for Test Plumbing",
    });
    expect(result.body).toBe(EMAIL_BODY);
    expect(result.sentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    expect(calls).toHaveLength(2);
    const llmCall = calls[0];
    expect(llmCall.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(llmCall.body.model).toBe("gpt-4o-mini");
    const messages = llmCall.body.messages as { role: string; content: string }[];
    expect(messages[0].content).toContain("7+ years");
    expect(messages[1].content).toContain("Test Plumbing");
    expect(messages[1].content).toContain("Dana Reed");
    expect(messages[1].content).toContain("testplumbing.test");
    expect(messages[1].content).toContain("No website analysis");

    const sendCall = calls[1];
    expect(sendCall.url).toBe("https://api.resend.com/emails");
    expect(sendCall.body).toMatchObject({
      from: "Dev Pro <dev@agency.test>",
      to: ["owner@testplumbing.test"],
      subject: "Quick website idea for Test Plumbing",
      text: EMAIL_BODY,
      reply_to: "dev@agency.test",
    });
  });

  it("sends through SMTP when RESEND_API_KEY is not set", async () => {
    const fake = await startFakeSmtp();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/chat/completions")) {
        return llmResponse(JSON.stringify({ subject: "A better website for Test Plumbing", body: EMAIL_BODY }));
      }
      throw new Error("Resend should not be called when SMTP is configured");
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const result = await sendLeadEmail(LEAD, {
        OPENAI_API_KEY: "sk-test",
        EMAIL_FROM: "dev@agency.test",
        EMAIL_FROM_NAME: "Dev Pro",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(fake.port),
        SMTP_SECURE: "false",
      });
      expect(result.provider).toBe("smtp");
      const raw = await fake.received;
      expect(raw).toContain("To: owner@testplumbing.test");
      expect(raw).toContain("Subject: A better website for Test Plumbing");
      expect(raw).toContain("Hi Dana");
      expect(raw).toContain("From: Dev Pro <dev@agency.test>");
    } finally {
      await fake.close();
    }
  });

  it("refuses leads with no email or an invalid email before calling the LLM", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendLeadEmail({ ...LEAD, email: "" }, BASE_ENV)).rejects.toMatchObject({
      code: "MISSING_EMAIL",
      status: 400,
    });
    await expect(sendLeadEmail({ ...LEAD, email: "not-an-email" }, BASE_ENV)).rejects.toMatchObject({
      code: "INVALID_EMAIL",
      status: 400,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports every missing env var when not configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendLeadEmail(LEAD, {})).rejects.toMatchObject({
      code: "NOT_CONFIGURED",
      status: 500,
    });
    try {
      await sendLeadEmail(LEAD, { EMAIL_FROM: "dev@agency.test" });
      throw new Error("Expected sendLeadEmail to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(EmailServiceError);
      const message = (error as EmailServiceError).message;
      expect(message).toContain("OPENAI_API_KEY");
      expect(message).toContain("RESEND_API_KEY");
      expect(message).toContain("SMTP_HOST");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not send when the LLM request fails", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/chat/completions")) {
        return jsonResponse({ error: { message: "Invalid API key" } }, 401);
      }
      throw new Error("The email must not be sent when generation fails");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendLeadEmail(LEAD, BASE_ENV)).rejects.toMatchObject({
      code: "LLM_FAILED",
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not send a template that still has placeholders", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/chat/completions")) {
        return llmResponse(
          JSON.stringify({
            subject: "Hello",
            body: "Hi [Contact Name], I would love to build you a new website. [Your Name]",
          }),
        );
      }
      throw new Error("The email must not be sent with placeholders");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendLeadEmail(LEAD, BASE_ENV)).rejects.toMatchObject({ code: "LLM_FAILED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

/** Minimal SMTP sink so the nodemailer path is exercised without real delivery. */
function startFakeSmtp(): Promise<{
  port: number;
  received: Promise<string>;
  close: () => Promise<void>;
}> {
  let resolveMessage!: (value: string) => void;
  const received = new Promise<string>((resolve) => {
    resolveMessage = resolve;
  });
  let delivered = false;

  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 localhost ESMTP\r\n");
    let buffer = "";
    let dataMode = false;
    let data = "";

    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let index: number;
      while ((index = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (dataMode) {
          if (line === ".") {
            dataMode = false;
            if (!delivered) {
              delivered = true;
              resolveMessage(data);
            }
            data = "";
            socket.write("250 2.0.0 OK queued\r\n");
          } else {
            data += (data ? "\r\n" : "") + line.replace(/^\.\./, ".");
          }
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250 localhost\r\n");
        } else if (upper.startsWith("MAIL FROM") || upper.startsWith("RCPT TO")) {
          socket.write("250 2.1.0 OK\r\n");
        } else if (upper === "DATA") {
          dataMode = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        port,
        received,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
