/**
 * Backend LocalDateTime values have no offset and are in Asia/Shanghai.
 * Parse them as +08:00 explicitly so expiry checks don't depend on the browser timezone.
 */
export function parseApiDate(value: string): Date {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  return new Date(hasOffset ? normalized : `${normalized}+08:00`);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = parseApiDate(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatTimeRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return '—';
  const startLabel = formatDateTime(start);
  if (!end) return startLabel;
  const endLabel = formatDateTime(end);
  const startDay = startLabel.slice(0, 10);
  const endDay = endLabel.slice(0, 10);
  if (startDay === endDay) {
    return `${startLabel} – ${endLabel.slice(11)}`;
  }
  return `${startLabel} – ${endLabel}`;
}
