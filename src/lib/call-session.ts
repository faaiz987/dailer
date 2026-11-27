/** How a call was marked finished. */
export type CallEndReason = "returned" | "manual";

/**
 * A call handed off to an external app (Zoom Phone, tel:, a web dialer).
 *
 * The browser cannot see what happens after the handoff: `zoomphonecall://` launches
 * another app, and Zoom only reports call events to a Marketplace app's webhook
 * endpoint. So the dialer times the call itself and treats "the tab came back to the
 * foreground" or an explicit "Call ended" press as the end of the call.
 */
export interface CallSession {
  /** Lead that was dialed, or null when the number came from somewhere else. */
  placeId: string | null;
  /** E.164 number that was handed off. */
  phone: string;
  /** Destination name, e.g. "Zoom Phone". */
  label: string;
  startedAt: number;
  /** When the tab was backgrounded for the handoff, if it was. */
  hiddenAt: number | null;
  endedAt: number | null;
  endReason: CallEndReason | null;
}

/**
 * A quick glance at another tab isn't a finished call — only a real handoff counts.
 * Roughly the time it takes an app to launch and connect.
 */
export const MIN_HANDOFF_MS = 2_000;

export function startCall(
  input: { placeId: string | null; phone: string; label: string },
  now = Date.now(),
): CallSession {
  return {
    placeId: input.placeId,
    phone: input.phone,
    label: input.label,
    startedAt: now,
    hiddenAt: null,
    endedAt: null,
    endReason: null,
  };
}

export function isCallLive(session: CallSession | null): boolean {
  return !!session && session.endedAt === null;
}

/** Remember when the handoff sent the tab to the background. */
export function markCallHidden(session: CallSession, now: number): CallSession {
  if (session.endedAt !== null || session.hiddenAt !== null) return session;
  return { ...session, hiddenAt: now };
}

/**
 * The tab is visible again. If it had been away long enough to be a real handoff,
 * the call is over; otherwise it was a blink and tracking continues.
 */
export function endCallOnReturn(session: CallSession, now: number): CallSession {
  if (session.endedAt !== null || session.hiddenAt === null) return session;
  if (now - session.hiddenAt < MIN_HANDOFF_MS) return { ...session, hiddenAt: null };
  return { ...session, hiddenAt: null, endedAt: now, endReason: "returned" };
}

/** The caller pressed "Call ended". Idempotent. */
export function endCall(session: CallSession, now: number, reason: CallEndReason = "manual"): CallSession {
  if (session.endedAt !== null) return session;
  return { ...session, hiddenAt: null, endedAt: now, endReason: reason };
}

/** Billable time on the call: up to the end, or up to `now` while it runs. */
export function callElapsedMs(session: CallSession, now: number): number {
  return Math.max(0, (session.endedAt ?? now) - session.startedAt);
}

/** `0:07`, `12:34`, `1:02:03`. */
export function formatCallDuration(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
