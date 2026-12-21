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

// Seed a clock from a saved list [{school, y, at, vacated?, skip?}] (for example the national champions of men's college basketball).
// Programs are matched by their school name (ESPN's "location": Michigan and Michigan State are different schools). A newer value already on a team always wins.
export function applySeed(db, lk, entries, field) {
  const L = db.leagues[lk], changes = [], unmatched = [];
  if (!L) return { changes, unmatched };
  const bySchool = new Map((L.teams || []).filter(t => t.school).map(t => [norm(t.school), t]));
  const latest = new Map();
  for (const e of entries) { if (e.vacated) continue; const k = norm(e.school), cur = latest.get(k); if (!cur || e.at > cur.at) latest.set(k, e); }
  for (const [k, e] of latest) {
    const t = bySchool.get(k);
    if (!t) { if (!e.skip) unmatched.push(`${e.school} (${e.y})`); continue; }
    if (t[field] && t[field] >= e.at) continue;
    changes.push({ league: lk, team: t.name, before: t[field] || null, after: e.at, season: e.y });
    t[field] = e.at;
    const ap = new Set(t.approx || []); ap.add(field); t.approx = [...ap];
  }
  return { changes, unmatched };
}

// The saved champions file -> entries applySeed understands. The exact day is unknown here, so every title is dated 20 March of that year (an estimate that is
// always earlier than the real title game, so the audit replaces it wherever ESPN has the real game).
export const championSeed = json => json.champions.map(([y, school, flag]) => ({ y, school, at: `${y}-03-20T00:00:00Z`, vacated: flag === 'vacated', skip: flag === 'not-d1' }));
