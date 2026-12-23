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

function etOffsetMin(utcMs) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(utcMs));
  const g = t => Number(parts.find(p => p.type === t).value);
  return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - utcMs) / 60000;
}

// "2004-11-14 17:30" (US Eastern wall-clock time, daylight saving handled) -> "2004-11-14T22:30:07Z". Seconds are random unless given.
export function etWallToIso(text, rng) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(text || '').trim());
  if (!m) throw new Error('The date must look like 2004-11-14 17:30 (US Eastern time)');
  const [y, mo, d, h, mi] = m.slice(1, 6).map(Number);
  const sec = m[6] != null ? Number(m[6]) : rng();
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 59) throw new Error('That date or time is not valid');
  const guess = Date.UTC(y, mo - 1, d, h, mi, sec);
  let u = guess - etOffsetMin(guess) * MIN;
  u = guess - etOffsetMin(u) * MIN;
  return toIso(u);
}
