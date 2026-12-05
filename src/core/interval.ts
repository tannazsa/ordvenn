// Formats "when will I see this again" in short human form, e.g.
// "in 1 min", "in 10 min", "in 3 hours", "tomorrow", "in 4 days", "in 3 weeks".
// Pure: both times are passed in.
//
// Rules: under 12 hours -> minutes or hours (rounded first, then the unit is
// chosen). From 12 hours on, local calendar days: next day -> "tomorrow",
// then days (under 14), weeks (up to 7), months (2 to 11), whole years.

const MIN = 60_000;
const HOUR = 60 * MIN;

function localDayNumber(ms: number): number {
  const d = new Date(ms);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / (24 * HOUR));
}

const inUnits = (n: number, unit: string) => `in ${n} ${unit}${n === 1 ? '' : 's'}`;

function shortGap(diff: number): string {
  const mins = Math.max(1, Math.round(diff / MIN));
  if (mins < 60) return `in ${mins} min`;
  return inUnits(Math.round(diff / HOUR), 'hour');
}

export function formatDueIn(now: number, due: number): string {
  const diff = Math.max(0, due - now);
  if (diff < 12 * HOUR) return shortGap(diff);
  const days = localDayNumber(due) - localDayNumber(now);
  if (days <= 0) return shortGap(diff);
  if (days === 1) return 'tomorrow';
  if (days < 14) return `in ${days} days`;
  const weeks = Math.round(days / 7);
  if (weeks < 8) return inUnits(weeks, 'week');
  if (days < 365) return inUnits(Math.min(11, Math.max(2, Math.round(days / 30))), 'month');
  return inUnits(Math.max(1, Math.round(days / 365)), 'year');
}
