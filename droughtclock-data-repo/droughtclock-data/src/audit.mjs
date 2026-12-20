// Audit mode: replay recent playoffs from ESPN and compare against droughts.json.
// Writes a report. With apply=true it also fixes entries where the feed clearly disagrees.
import { LEAGUES } from './config.mjs';
import { scoreboardUrl, normalizeScoreboard, countsAsPlayoffGame, lookupEndTime } from './espn.mjs';
import { evaluateGame, applyResult, indexTeams } from './engine.mjs';
import { MIN, formatET, stampWithSeconds } from './time.mjs';

const FIELDS = ['lastChampionship', 'lastSeriesWin', 'lastAppearance'];
const TOLERANCE_MIN = 100; // estimated game length is only approximate

function* days(startIso, endIso) {
  for (let t = Date.parse(startIso); t <= Date.parse(endIso); t += 24 * 3600 * 1000) yield new Date(t).toISOString().slice(0, 10).replaceAll('-', '');
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function runAudit({ db, fetchJson, years, nowMs, apply = false, log = () => {} }) {
  const report = { mismatches: [], missing: [], newerOnSite: [], ok: 0, unknownTeams: new Set(), unreachable: [], games: 0 };
  const replayed = {};                       // league -> blank db replay
  const gameByTeamField = {};               // `${teamId}:${field}` -> game that produced the value
  const windowStart = {};

  for (const league of Object.keys(LEAGUES)) {
    if (!db.leagues[league]) continue;
    const cfg = LEAGUES[league];
    const blank = JSON.parse(JSON.stringify({ leagues: { [league]: db.leagues[league] } }));
    for (const t of blank.leagues[league].teams) FIELDS.forEach(f => (t[f] = null));
    const idx = indexTeams(blank);
    const state = { series: {} };
    const dates = [];
    for (const y of years) for (const [a, b] of cfg.windows) { dates.push(...days(`${y}-${a}`, `${y}-${b}`)); windowStart[league] = Math.min(windowStart[league] ?? Infinity, Date.parse(`${years[0]}-${cfg.windows[0][0]}`)); }
    log(`${league}: scanning ${dates.length} days`);
    const boards = await pool(dates, 6, async d => { try { return normalizeScoreboard(league, await fetchJson(scoreboardUrl(league, d))); } catch (e) { report.unreachable.push(`${league} ${d}: ${e.message}`); return []; } });
    const games = boards.flat().filter(countsAsPlayoffGame).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const seen = new Set();
    for (const g of games) {
      if (seen.has(g.id)) continue; seen.add(g.id); report.games++;
      const result = evaluateGame(g, state, { trustSnapshot: false });
      if (!result) continue;
      const endMs = Date.parse(g.startsAt) + cfg.typicalMinutes * MIN;
      const { changes, unknown } = applyResult(blank, idx, g, result, endMs, { rng: () => 0, nowMs: Date.now() + 1e12 });
      unknown.forEach(u => report.unknownTeams.add(`${league}:${u}`));
      for (const c of changes) gameByTeamField[`${c.teamId}:${c.field}`] = g;
    }
    replayed[league] = blank;
  }

  for (const [league, blank] of Object.entries(replayed)) {
    const siteIdx = indexTeams(db);
    for (const exp of blank.leagues[league].teams) {
      const team = siteIdx.get(`${league}:${exp.abbr}`);
      for (const f of FIELDS) {
        const cur = team[f] ? Date.parse(team[f]) : null;
        const feed = exp[f] ? Date.parse(exp[f]) : null;
        const row = { league, team: team.name, teamId: team.id, field: f, site: team[f], feed: exp[f] };
        if (feed && cur && Math.abs(feed - cur) <= TOLERANCE_MIN * MIN) { report.ok++; continue; }
        if (feed && cur && cur > feed) { report.newerOnSite.push(row); continue; }
        if (feed && cur) { report.mismatches.push(row); continue; }
        if (feed && !cur) { report.missing.push(row); continue; }
        if (!feed && cur && cur >= windowStart[league]) { report.mismatches.push({ ...row, note: 'site has a date inside the replayed window but the feed found no playoff game' }); continue; }
        report.ok++;
      }
    }
  }

  const applied = [];
  if (apply) {
    const siteIdx = indexTeams(db);
    for (const row of [...report.mismatches, ...report.missing]) {
      if (!row.feed) continue;                         // never invent a removal
      const g = gameByTeamField[`${row.teamId}:${row.field}`];
      let endMs = g ? await lookupEndTime(fetchJson, g, nowMs) : null;
      const precise = !!endMs;
      if (!endMs) endMs = Date.parse(row.feed);
      const at = stampWithSeconds(endMs, () => Math.floor(Math.random() * 60), nowMs);
      const team = siteIdx.get(`${row.league}:${row.teamId.split('-').slice(1).join('-')}`);
      applied.push({ ...row, newValue: at, minuteVerified: precise });
      team[row.field] = at;
    }
  }
  return { report, applied };
}

export function renderReport({ report, applied }, meta) {
  const row = r => `| ${r.league.toUpperCase()} | ${r.team} | ${r.field} | ${formatET(r.site)} | ${formatET(r.feed)} |${r.note ? ' ' + r.note : ''}`;
  const table = rows => rows.length
    ? '| League | Team | Field | On your site | From the data feed |\n|---|---|---|---|---|\n' + rows.map(r => row(r) + ' |').join('\n')
    : '_None._';
  return `# Audit report

Generated ${formatET(new Date(meta.nowMs).toISOString())}. Seasons replayed: ${meta.years.join(', ')}. Playoff games found: ${report.games}.

Note: the data feed gives a game's start time, so "From the data feed" is an estimate (start + typical game length). Anything within ${TOLERANCE_MIN} minutes counts as a match. A mismatch means a different game or day, not a few minutes.

## Summary
- Matching values: ${report.ok}
- Site is OLDER than the feed (likely wrong or missing a game): ${report.mismatches.length}
- Site is missing a value the feed has: ${report.missing.length}
- Site is NEWER than anything in the replay window (usually fine; only check if surprising): ${report.newerOnSite.length}
- ESPN teams that could not be matched to your teams: ${report.unknownTeams.size}
- Days that could not be fetched: ${report.unreachable.length}

## Needs a look
${table(report.mismatches)}

## Missing on your site
${table(report.missing)}

## Newer on your site than the feed saw
${table(report.newerOnSite)}

## Unmatched team abbreviations
${report.unknownTeams.size ? [...report.unknownTeams].map(x => '- ' + x).join('\n') : '_None._'}

## Fetch problems
${report.unreachable.length ? report.unreachable.slice(0, 40).map(x => '- ' + x).join('\n') : '_None._'}

${applied.length ? '## Changes applied\n' + applied.map(a => `- ${a.team} ${a.field}: ${formatET(a.site)} -> ${formatET(a.newValue)}${a.minuteVerified ? '' : ' (minute approximate)'}`).join('\n') : ''}
`;
}
