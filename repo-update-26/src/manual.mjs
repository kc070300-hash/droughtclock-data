// "Set a date by hand": for the few facts no data feed has (a title from before ESPN's records, a franchise decision).
// Takes US Eastern time, validates, and can flag the time of day as an estimate so the team page says so.
import { norm } from './engine.mjs';
import { etWallToIso } from './time.mjs';

export function applyManualDate(db, { league, team, field, date, approx = false, clear = false }, rng, nowMs = Date.now()) {
  const L = db.leagues[league];
  if (!L) throw new Error(`Unknown league "${league}"`);
  const d = (L.droughts || []).find(x => x.field === field || x.key === field);
  if (!d) throw new Error(`"${field}" is not a clock of ${league} (choose one of: ${(L.droughts || []).map(x => x.key).join(', ')})`);
  const want = String(team || '').trim();
  const t = L.teams.find(x => x.id === want || x.abbr === want.toLowerCase() || norm(x.name) === norm(want));
  if (!t) throw new Error(`No team "${team}" in ${league}`);
  const before = t[d.field] ?? null;
  const after = clear ? null : etWallToIso(date, rng);
  if (after && Date.parse(after) > nowMs) throw new Error('That date is in the future');
  t[d.field] = after;
  if (t.games) { delete t.games[d.field]; if (!Object.keys(t.games).length) delete t.games; }     // the old game no longer explains this date
  const ap = new Set(t.approx || []);
  if (approx && after) ap.add(d.field); else ap.delete(d.field);
  if (ap.size) t.approx = [...ap]; else delete t.approx;
  return { team: t.name, field: d.field, before, after };
}
