// Put the title history onto the clubs of a table league: each club's last title, if it has ever won one.
import { clubKey } from './names.mjs';
import { LEAGUES } from './config.mjs';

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
