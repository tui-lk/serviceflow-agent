export interface ConfirmationSummaryPart {
  time: string;
  technician: string | null;
  raw: string;
}

export interface ConfirmationSummaryParts {
  parsed: boolean;
  orderLabel: string | null;
  oldPart: ConfirmationSummaryPart | null;
  newPart: ConfirmationSummaryPart | null;
  raw: string;
}

function splitTimeAndTechnician(raw: string): ConfirmationSummaryPart {
  const text = raw.trim();
  // Backend summary format: "2026-12-27 09:00–11:00（李阿姨）"
  const match = /^(.*?)[（(]([^（）()]+)[)）]\s*$/.exec(text);
  if (match) {
    return { time: match[1]!.trim(), technician: match[2]!.trim(), raw: text };
  }
  return { time: text, technician: null, raw: text };
}

/**
 * Parse the backend's deterministic human summary into the old/new halves so the
 * confirmation card can render a visual before → after comparison.
 *
 * Expected format:
 *   订单 #1001（日常保洁）的预约：<old time>（<tech>）→ <new time>（<tech>）。确认后才会生效。
 * If the summary ever changes shape, the card falls back to rendering the raw summary.
 */
export function parseConfirmationSummary(summary: string | null | undefined): ConfirmationSummaryParts {
  const raw = (summary ?? '').trim();
  const arrow = raw.indexOf('→');
  if (arrow <= 0) {
    return { parsed: false, orderLabel: null, oldPart: null, newPart: null, raw };
  }
  const left = raw.slice(0, arrow).trim();
  const right = raw
    .slice(arrow + 1)
    .trim()
    .replace(/[。.\s]*确认后才会生效[。.\s]*$/u, '')
    .replace(/[。.\s]+$/u, '')
    .trim();
  // Only the full-width colon separates the order label. A time such as "09:00"
  // contains an ASCII colon and must not be mistaken for the order-label separator.
  const colon = left.indexOf('：');
  const orderLabel = colon >= 0 ? left.slice(0, colon).trim() : null;
  const oldRaw = colon >= 0 ? left.slice(colon + 1).trim() : left;
  if (!oldRaw || !right) {
    return { parsed: false, orderLabel, oldPart: null, newPart: null, raw };
  }
  return {
    parsed: true,
    orderLabel,
    oldPart: splitTimeAndTechnician(oldRaw),
    newPart: splitTimeAndTechnician(right),
    raw,
  };
}
