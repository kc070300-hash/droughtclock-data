// Live detection of a league title from the standings (World Soccer). Runs inside the normal 5-minute update.
// The title is clinched when the leader has more points than any rival could still reach. The clock starts at the end of the latest match that finished.
import { LEAGUES } from './config.mjs';
import { standingsUrl, scoreboardUrl } from './espn.mjs';
import { clubKey } from './names.mjs';
import { MIN, stampWithSeconds } from './time.mjs';

export function parseStandings(json) {
  const seen = new Map();
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    (Array.isArray(n.children) ? n.children : []).forEach(walk);
    const es = n.standings && n.standings.entries;
    if (!Array.isArray(es)) return;
    for (const e of es) {
      const stat = name => { const s = (e.stats || []).find(x => x.name === name || x.type === name); return s && s.value != null && s.value !== '' ? Number(s.value) : null; };
      const pts = stat('points'), gp = stat('gamesPlayed');
      if (e.team && e.team.id != null && pts != null && gp != null && !Number.isNaN(pts) && !Number.isNaN(gp)) {
        seen.set(String(e.team.id), { id: String(e.team.id), name: e.team.displayName || e.team.name || '', pts, gp, rank: stat('rank') });
      }
    }
  })(json);
  return [...seen.values()];
}

// -> { status: 'unreadable' | 'early' | 'open' | 'tied' | 'clinched', champion?, ... }
export function detectClinch(entries, { pointsForWin = 3 } = {}) {
  const n = entries.length;
  if (n < 10) return { status: 'unreadable', reason: `only ${n} clubs in the table` };
  const M = 2 * (n - 1), maxGp = Math.max(...entries.map(e => e.gp));
  if (maxGp > M) return { status: 'unreadable', reason: `a club has played ${maxGp} of ${M} matches` };
  if (maxGp < Math.ceil(M * 0.6)) return { status: 'early' };
  const sorted = [...entries].sort((a, b) => b.pts - a.pts);
  const [lead, ...rest] = sorted;
  const rivalBest = Math.max(...rest.map(r => r.pts + pointsForWin * (M - r.gp)));
  if (lead.pts > rivalBest) return { status: 'clinched', champion: lead, M };
  if (entries.every(e => e.gp === M)) {
    if (lead.pts > rest[0].pts) return { status: 'clinched', champion: lead, M };
    const top = entries.filter(e => e.rank === 1);
    if (top.length === 1) return { status: 'clinched', champion: top[0], M };       // level on points: ESPN's own rank applies the tie-break
    return { status: 'tied', M };
  }
  return { status: 'open', lead, rivalBest, M };
}

const seasonEndYear = ms => { const d = new Date(ms); return d.getUTCMonth() >= 6 ? d.getUTCFullYear() + 1 : d.getUTCFullYear(); };

// Called from runUpdate. Looks at a league's table only on days when one of its matches has finished.
export async function checkTables({ db, state, fetchJson, nowMs, rng, dates, warnings, changes, log = () => {} }) {
  for (const lk of Object.keys(LEAGUES)) {
    const cfg = LEAGUES[lk];
    if (cfg.format !== 'table') continue;
    const L = db.leagues[lk];
    if (!L || !(L.teams || []).length) continue;
    const finished = [];
    for (const d of dates) {
      try {
        const j = await fetchJson(scoreboardUrl(lk, d));
        for (const ev of j.events || []) if (ev.status?.type?.completed === true || ev.competitions?.[0]?.status?.type?.completed === true) finished.push(ev);
      } catch (e) { warnings.push(`${lk} scoreboard ${d} failed: ${e.message}`); }
    }
    if (!finished.length) continue;
    let entries;
    try { entries = parseStandings(await fetchJson(standingsUrl(lk))); }
    catch (e) { warnings.push(`${lk} standings failed: ${e.message}`); continue; }
    const det = detectClinch(entries, { pointsForWin: 3 });
    if (det.status === 'unreadable') { warnings.push(`${lk}: could not read the table (${det.reason})`); continue; }
    if (det.status === 'tied') { warnings.push(`${lk}: season is over but the top two are level on points; set the title by hand`); continue; }
    if (det.status !== 'clinched') continue;

    const endYear = seasonEndYear(nowMs), key = `${lk}:${endYear}`;
    state.titles ||= {};
    if (state.titles[key]) continue;
    const champKey = clubKey(det.champion.name);                                   // a name that reduces to nothing never matches anything
    const team = L.teams.find(t => t.espnId && t.espnId === det.champion.id) || (champKey ? L.teams.find(t => clubKey(t.name) === champKey) : null);
    if (!team) { warnings.push(`${lk}: ${det.champion.name} leads the table but is not in droughts.json`); continue; }
    const seasonStart = Date.UTC(endYear - 1, 6, 1);
    if (team.lastChampionship && Date.parse(team.lastChampionship) >= seasonStart) { state.titles[key] = team.lastChampionship; continue; }   // already recorded this season

    const kickoffEnds = finished.map(ev => Date.parse(ev.date) + cfg.typicalMinutes * MIN).filter(Number.isFinite);
    const endMs = Math.min(kickoffEnds.length ? Math.max(...kickoffEnds) : nowMs, nowMs - 2 * MIN);
    const at = stampWithSeconds(endMs, rng, nowMs);
    const before = team.lastChampionship || null;
    team.lastChampionship = at;
    const ap = new Set(team.approx || []); ap.add('lastChampionship'); team.approx = [...ap];
    state.titles[key] = at;
    changes.push({ league: lk, team: team.name, field: 'lastChampionship', before, after: at, endSource: 'estimated (title clinched in the table)', detectedAt: new Date(nowMs).toISOString() });
    log(`${lk}: ${team.name} clinched the title (${det.champion.pts} pts, ${det.M} matches each) at ${at}`);
  }
}
