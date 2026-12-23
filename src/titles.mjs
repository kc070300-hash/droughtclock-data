// Put the title history onto the clubs of a table league: each club's last title, if it has ever won one.
import { clubKey } from './names.mjs';
import { LEAGUES } from './config.mjs';
import { norm } from './engine.mjs';

export function applyTitles(db, titles, leagueKeys) {
  const changes = [], never = {}, unmatched = {};
  for (const lk of leagueKeys) {
    const L = db.leagues[lk], list = titles && titles.leagues && titles.leagues[lk];
    if (!L || !list || LEAGUES[lk]?.format !== 'table') continue;
    const latest = new Map();
    for (const e of list) { const cur = latest.get(e.key); if (!cur || e.at > cur.at) latest.set(e.key, e); }
    const used = new Set();
    never[lk] = [];
    for (const t of L.teams) {
      const k = clubKey(t.name);
      const e = k ? latest.get(k) : null;                       // an empty key (a name that reduces to nothing) never matches
      if (!e) { if (!t.lastChampionship && !t.former) never[lk].push(t.name); continue; }
      used.add(e.key);
      if (t.lastChampionship && t.lastChampionship >= e.at) continue;      // a newer value (set live this season) wins
      changes.push({ league: lk, team: t.name, before: t.lastChampionship || null, after: e.at, season: e.y });
      t.lastChampionship = e.at;
      const ap = new Set(t.approx || []); if (e.approx) ap.add('lastChampionship'); else ap.delete('lastChampionship');
      if (ap.size) t.approx = [...ap]; else delete t.approx;
    }
    unmatched[lk] = [...latest.values()].filter(e => !used.has(e.key)).map(e => `${e.club} (${e.y})`);
  }
  return { changes, never, unmatched };
}


// Find a team by a saved list's name. Colleges match by school; clubs (no school) match by their full name, or when one name holds the other ("Sydney Roosters" / "Roosters"), if only one club does.
function teamFinder(L, aliases = {}) {
  const teams = L.teams || [];
  const bySchool = new Map(teams.filter(t => t.school).map(t => [norm(t.school), t]));
  const clubs = teams.filter(t => !t.school);
  const find = name => {
    const k = norm(name);
    if (!k) return null;
    if (bySchool.has(k)) return bySchool.get(k);
    const exact = clubs.find(t => norm(t.name) === k);
    if (exact) return exact;
    const part = clubs.filter(t => norm(t.name).includes(k) || (k.length > 5 && k.includes(norm(t.name))));
    return part.length === 1 ? part[0] : null;
  };
  return name => find(name) || (aliases[name] || []).map(find).find(Boolean) || null;
}

// Seed a clock from a saved list [{school, y, at, vacated?, skip?}] (for example the national champions of men's college basketball).
// Programs are matched by their school name (ESPN's "location": Michigan and Michigan State are different schools). A newer value already on a team always wins.
export function applySeed(db, lk, entries, field, aliases = {}) {
  const L = db.leagues[lk], changes = [], unmatched = [];
  if (!L) return { changes, unmatched };
  const find = teamFinder(L, aliases);
  const latest = new Map();
  for (const e of entries) { if (e.vacated) continue; const k = norm(e.school), cur = latest.get(k); if (!cur || e.at > cur.at) latest.set(k, e); }
  for (const [k, e] of latest) {
    const t = find(e.school);
    if (!t) { if (!e.skip) unmatched.push(`${e.school} (${e.y})`); continue; }
    if (t[field] && t[field] >= e.at) continue;
    changes.push({ league: lk, team: t.name, before: t[field] || null, after: e.at, season: e.y });
    t[field] = e.at;
    const ap = new Set(t.approx || []); ap.add(field); t.approx = [...ap];
  }
  return { changes, unmatched };
}

// The saved champions file -> entries applySeed understands. The exact day is usually unknown, so each title gets an ESTIMATED date that is never later than the real
// title game (the audit replaces it wherever ESPN has the real game). The file says how to estimate:
//   "estimate": { "monthDay": "03-20" }                                  every title on that day of its year (basketball)
//   "estimate": { "lateFrom": 1968, "early": "12-01", "late": "01-02" }  football: before 1968 the title was settled in December, later after the January bowls (next year)
//   "exact": { "2003:USC": "...", "1998": "..." }                        a known end time for one title, or for every title that season
export function seedAt(json, y, school) {
  const ex = json.exact || {};
  const x = ex[`${y}:${school}`] ?? ex[String(y)];
  if (x) return x;
  const e = json.estimate;
  if (!e) return `${y}-03-20T00:00:00Z`;
  if (e.lateFrom) return y >= e.lateFrom ? `${y + 1}-${e.late}T04:00:00Z` : `${y}-${e.early}T00:00:00Z`;
  return `${y}-${e.monthDay}T00:00:00Z`;
}
export const championSeed = json => json.champions.map(([y, school, flag]) => ({ y, school, at: seedAt(json, y, school), vacated: flag === 'vacated', skip: flag === 'not-d1' }));

// The NCAA's official "most recent bid" for every school -> entries applyLastYear understands. Schools with no official (non-vacated) bid are left out.
export const lastYearSeed = json => json.schools.filter(r => r[3] > 0).map(([school, , last]) => ({ school, year: last }));

// For a program the official list names a LAST YEAR. If the data already has a date in that year (an exact ESPN time) it is kept; if the year differs (ESPN's coverage is
// incomplete before 2002, or ESPN counts an appearance the NCAA vacated) the official year wins and the date is marked as an estimate (20 March).
// A date newer than the list itself (set live after the list was written) is never touched.
export function applyLastYear(db, lk, entries, field, aliases = {}, through = 9999, monthDay = '03-20') {
  const L = db.leagues[lk], changes = [], unmatched = [];
  if (!L) return { changes, unmatched };
  const find = teamFinder(L, aliases);
  for (const e of entries) {
    const t = find(e.school);
    if (!t) { unmatched.push(`${e.school} (${e.year})`); continue; }
    const curYear = t[field] ? new Date(t[field]).getUTCFullYear() : null;
    if (curYear === e.year || (curYear !== null && curYear > through)) continue;
    const at = `${e.year}-${monthDay}T00:00:00Z`;
    changes.push({ league: lk, team: t.name, before: t[field] || null, after: at, season: e.year });
    t[field] = at;
    const ap = new Set(t.approx || []); ap.add(field); t.approx = [...ap];
  }
  return { changes, unmatched };
}
