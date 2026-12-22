// Table leagues (World Soccer): work out WHEN each league title was clinched.
// A title is clinched at the final whistle of the match after which the leader has more points than any rival could still reach.
// Results come from football-data.co.uk (one CSV per league per season, 1993-94 onward); older titles get an estimated end-of-season date.
import { LEAGUES } from './config.mjs';
import { clubKey, resultsKey } from './names.mjs';
import { MIN, toIso, stampWithSeconds } from './time.mjs';

const pad = n => String(n).padStart(2, '0');

// ---------- results file ----------
export const footballDataUrl = (cfg, seasonEndYear) =>
  `https://www.football-data.co.uk/mmz4281/${pad((seasonEndYear - 1) % 100)}${pad(seasonEndYear % 100)}/${cfg.footballData}.csv`;

export function parseFootballDataCsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const head = lines[0].split(',').map(h => h.trim());
  const ix = n => head.indexOf(n);
  const [iD, iT, iH, iA, iHG, iAG] = ['Date', 'Time', 'HomeTeam', 'AwayTeam', 'FTHG', 'FTAG'].map(ix);
  if ([iD, iH, iA, iHG, iAG].some(i => i < 0)) return [];
  const rows = [];
  for (const line of lines.slice(1)) {
    const c = line.split(',');
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec((c[iD] || '').trim());
    if (!m) continue;
    let y = Number(m[3]); if (y < 100) y += y >= 50 ? 1900 : 2000;
    const hg = Number(c[iHG]), ag = Number(c[iAG]);
    if (!(c[iH] || '').trim() || !(c[iA] || '').trim() || (c[iHG] || '').trim() === '' || (c[iAG] || '').trim() === '' || Number.isNaN(hg) || Number.isNaN(ag)) continue;
    const time = iT >= 0 && /^\d{1,2}:\d{2}$/.test((c[iT] || '').trim()) ? c[iT].trim().padStart(5, '0') : null;
    rows.push({ date: `${y}-${pad(m[2])}-${pad(m[1])}`, time, home: c[iH].trim(), away: c[iA].trim(), hg, ag, idx: rows.length });
  }
  return rows;
}

// ---------- time zones ----------
function tzOffsetMin(tz, utcMs) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(utcMs));
  const g = t => Number(parts.find(p => p.type === t).value);
  return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - utcMs) / MIN;
}
// "2025-04-27" + "16:30" in Europe/London -> UTC milliseconds
export function localToUtcMs(tz, dateStr, timeStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = (timeStr || '15:00').split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi, 0);
  let u = guess - tzOffsetMin(tz, guess) * MIN;
  u = guess - tzOffsetMin(tz, u) * MIN;
  return u;
}
const matchEndMs = (tz, row, minutes) => localToUtcMs(tz, row.date, row.time) + minutes * MIN;

// ---------- the clinch ----------
// rows: every match of one completed season. Returns the final table, and the first match after which the leader could not be caught.
export function clinchSeason(rows, { pointsForWin = 3 } = {}) {
  const teams = [...new Set(rows.flatMap(r => [r.home, r.away]))];
  const T = teams.length, M = 2 * (T - 1), expected = T * (T - 1);
  const order = [...rows].sort((a, b) => (a.date + (a.time || '99:99')).localeCompare(b.date + (b.time || '99:99')) || a.idx - b.idx);
  const st = Object.fromEntries(teams.map(t => [t, { team: t, pts: 0, gp: 0, gf: 0, ga: 0 }]));
  let clinch = null;
  order.forEach((r, i) => {
    const h = st[r.home], a = st[r.away];
    h.gp++; a.gp++; h.gf += r.hg; h.ga += r.ag; a.gf += r.ag; a.ga += r.hg;
    if (r.hg > r.ag) h.pts += pointsForWin; else if (r.hg < r.ag) a.pts += pointsForWin; else { h.pts++; a.pts++; }
    if (clinch) return;
    const ranked = Object.values(st).sort((x, y) => y.pts - x.pts);
    const lead = ranked[0];
    const rivalBest = Math.max(...ranked.slice(1).map(x => x.pts + pointsForWin * (M - x.gp)));
    if (lead.pts > rivalBest) clinch = { team: lead.team, row: r, index: i };
  });
  const table = Object.values(st).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
  return { teams: T, matchesPerClub: M, played: rows.length, expected, complete: rows.length === expected, table, leader: table[0].team, clinch, last: order[order.length - 1] };
}

// ---------- estimated end-of-season date, for seasons without results files ----------
export function seasonEndApprox(cfg, year) {
  let [m, d] = cfg.seasonEnd;
  if (cfg.seasonEndBefore1964 && year < 1964) [m, d] = cfg.seasonEndBefore1964;
  if (cfg.seasonEndBefore1930 && year < 1930) [m, d] = cfg.seasonEndBefore1930;
  return Date.UTC(year, m - 1, d, 15, 0, 0);
}

// ---------- build the whole title history ----------
// champions: data/history/champions.json. fetchText(url) -> CSV text. Returns { leagues: { key: [ {y, club, key, at, approx, how} ] }, lines: [...] }.
export async function buildTitleHistory({ champions, fetchText, leagues, fromYear = 1994, nowMs, rng, log = () => {} }) {
  const out = {}, lines = [];
  for (const lk of leagues) {
    const cfg = LEAGUES[lk], seasons = champions.leagues[lk];
    if (!cfg || cfg.format !== 'table' || !seasons) { lines.push(`${lk}: not a table league (skipped)`); continue; }
    const list = [];
    let exact = 0, estimated = 0, problems = 0;
    for (const [y, club] of seasons) {
      let endMs = null, how = 'estimated end of the season (exact day unknown)', note = null;
      const ov = cfg.overrides && cfg.overrides[y];
      if (ov) { endMs = Date.parse(ov.at); how = ov.how; }
      else if (y >= fromYear && cfg.footballData) {
        try {
          const rows = parseFootballDataCsv(await fetchText(footballDataUrl(cfg, y)));
          const s = clinchSeason(rows, { pointsForWin: cfg.pointsForWin(y) });
          const agrees = resultsKey(s.leader) === clubKey(club);
          if (!rows.length) note = 'results file was empty';
          else if (!s.complete) note = `results file has ${s.played} of ${s.expected} matches`;
          else if (!agrees) note = `results file's points leader is ${s.leader}, not ${club}`;
          else if (s.clinch) {
            endMs = matchEndMs(cfg.tz, s.clinch.row, cfg.typicalMinutes);
            how = `clinched ${s.clinch.row.date}: ${s.clinch.row.home} v ${s.clinch.row.away}${s.clinch.row.time ? '' : ' (kickoff time not in the results file)'}`;
          } else {
            endMs = matchEndMs(cfg.tz, s.last, cfg.typicalMinutes);
            how = `decided on the final day (${s.last.date}); level on points possible, settled by tie-break`;
          }
        } catch (e) { note = `could not get the results file (${e.message})`; }
        if (note) { problems++; lines.push(`${lk} ${y} (${club}): ${note} - used the estimated end of the season`); }
      }
      const approxEnd = endMs == null;
      if (approxEnd) { endMs = seasonEndApprox(cfg, y); estimated++; } else exact++;
      list.push({ y, club, key: clubKey(club), at: stampWithSeconds(endMs, rng, null), approx: true, how: approxEnd ? how : how });
    }
    out[lk] = list;
    lines.push(`${lk}: ${list.length} titles, ${exact} with a computed clinch time, ${estimated} estimated${problems ? `, ${problems} problem(s) listed above` : ''}`);
    log(lines[lines.length - 1]);
  }
  return { leagues: out, lines, generatedAt: toIso(nowMs).replace(/:\d\dZ$/, ':00Z') };
}
