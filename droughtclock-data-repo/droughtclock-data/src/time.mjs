const MIN = 60000;
export { MIN };

// Date in US Eastern as YYYYMMDD (what ESPN's scoreboard expects)
export function etDate(ms) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  return p.replaceAll('-', '');
}

export function formatET(iso) {
  if (!iso) return '(none)';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'short', day: '2-digit', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date(iso)) + ' ET';
}

export const toIso = ms => new Date(ms).toISOString().replace('.000Z', 'Z');

// Minute comes from the real game end; seconds are random (0-59), generated once and stored.
export function stampWithSeconds(endMs, rng, nowMs) {
  const minute = Math.floor(endMs / MIN) * MIN;
  let t = minute + rng() * 1000;
  if (nowMs && t > nowMs) t = Math.floor(nowMs / 1000) * 1000;
  return toIso(t);
}
