// Audit mode: replay recent playoffs from ESPN and compare against droughts.json.
// For every value it tries to get the game's real end time from ESPN's game clock and compares to the minute.
// When the clock isn't available it falls back to an estimate (start + typical game length) with a wide tolerance.
// With apply=true it only fixes values where ESPN's real end time is known.
import { LEAGUES } from './config.mjs';
import { scoreboardUrl, normalizeScoreboard, countsAsPlayoffGame, lookupEndDetail, fetchTeamList } from './espn.mjs';
import { evaluateGame, applyResult, indexTeams, resolveTeam, norm } from './engine.mjs';
import { MIN, formatET, stampWithSeconds, toIso } from './time.mjs';

const FIELDS = ['lastChampionship', 'lastSeriesWin', 'lastAppearance'];
const PRECISE_TOLERANCE_MIN = 6;    // vs ESPN's game clock (its end-of-game entries are accurate to the second)
const ESTIMATE_TOLERANCE_MIN = 100; // vs start + typical length (rough)

function* days(startIso, endIso) {
  for (let t = Date.parse(startIso); t <= Date.parse(endIso); t += 24 * 3600 * 1000) yield new Date(t).toISOString().slice(0, 10).replaceAll('-', '');
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function runAudit({ db, fetchJson, years, nowMs, apply = false, minGapMin = 0, log = () => {} }) {
  const report = { mismatches: [], missing: [], newerOnSite: [], ok: 0, okVerified: 0, unknownTeams: new Set(), unreachable: [], games: 0,
                   clockFound: 0, clockTried: 0, teamCheck: [], skippedApply: [], leftForReview: [] };
  const replayed = {};
  const gameByTeamField = {};
  const windowStart = {};
  const windowEnd = {};

  // 1) Replay every playoff game, oldest first, into a blank copy of the data
  for (const league of Object.keys(LEAGUES)) {
    if (!db.leagues[league]) continue;
    const cfg = LEAGUES[league];
    const blank = JSON.parse(JSON.stringify({ leagues: { [league]: db.leagues[league] } }));
    for (const t of blank.leagues[league].teams) FIELDS.forEach(f => (t[f] = null));
    const idx = indexTeams(blank);
    const state = { series: {} };
    const dates = [];
    windowStart[league] = Date.parse(`${years[0]}-${cfg.windows[0][0]}`);
    windowEnd[league] = Date.parse(`${years[years.length - 1]}-${cfg.windows[cfg.windows.length - 1][1]}`) + 24 * 3600 * 1000;
    for (const y of years) for (const [a, b] of cfg.windows) dates.push(...days(`${y}-${a}`, `${y}-${b}`));
    log(`${league}: scanning ${dates.length} days`);
    const boards = await pool(dates, 6, async d => {
      try { return normalizeScoreboard(league, await fetchJson(scoreboardUrl(league, d))); }
      catch (e) { report.unreachable.push(`${league} ${d}: ${e.message}`); return []; }
    });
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

  // 2) Ask ESPN for the real end time of every game that decided a value (cached, so each game is asked once)
  const needed = new Map();
  for (const g of Object.values(gameByTeamField)) needed.set(`${g.league}:${g.id}`, g);
  log(`checking ESPN game clock for ${needed.size} games`);
  const ends = new Map();
  await pool([...needed.entries()], 6, async ([k, g]) => {
    report.clockTried++;
    const d = await lookupEndDetail(fetchJson, g, nowMs);
    if (d) { report.clockFound++; ends.set(k, d); }
  });

  // 3) Compare
  const teamById = new Map();
  for (const L of Object.values(db.leagues)) for (const t of L.teams) teamById.set(t.id, t);
  for (const [league, blank] of Object.entries(replayed)) {
    for (const exp of blank.leagues[league].teams) {
      const team = teamById.get(exp.id);
      for (const f of FIELDS) {
        const cur = team[f] ? Date.parse(team[f]) : null;
        const est = exp[f] ? Date.parse(exp[f]) : null;
        const g = gameByTeamField[`${exp.id}:${f}`];
        const detail = g ? ends.get(`${g.league}:${g.id}`) ?? null : null;
        const preciseMs = detail ? detail.endMs : null;
        const ref = preciseMs ?? est;
        const tol = (preciseMs ? PRECISE_TOLERANCE_MIN : ESTIMATE_TOLERANCE_MIN) * MIN;
        const row = { league, team: team.name, teamId: team.id, field: f, site: team[f], feed: est ? toIso(est) : null,
                      gameKey: g ? `${g.league}:${g.id}` : null, precise: preciseMs ? toIso(preciseMs) : null, method: detail?.method || null, tail: detail?.tail || null, game: g ? `${g.headline} (${g.startsAt.slice(0, 10)})` : null };
        if (ref && cur && Math.abs(ref - cur) <= tol) { report.ok++; if (preciseMs) report.okVerified++; continue; }
        // A value dated AFTER the replayed seasons was recorded by the live updater (or by hand): never touch it
        if (cur && cur > windowEnd[league]) { report.ok++; continue; }
        if (ref && cur && cur > ref) {
          if (preciseMs) report.mismatches.push({ ...row, note: 'site is later than ESPN\'s end time' });
          else report.newerOnSite.push(row);
          continue;
        }
        if (ref && cur) { report.mismatches.push(row); continue; }
        if (ref && !cur) { report.missing.push(row); continue; }
        if (!ref && cur && cur >= windowStart[league]) { report.mismatches.push({ ...row, note: 'site has a date inside the replayed window but the feed found no playoff game' }); continue; }
        report.ok++;
      }
    }
  }

  // 4) Team list check: does ESPN's list of teams line up with yours?
  const idxAll = indexTeams(db);
  for (const league of Object.keys(LEAGUES)) {
    if (!db.leagues[league]) continue;
    try {
      const list = await fetchTeamList(fetchJson, league);
      if (!list.length) { report.teamCheck.push(`${league}: ESPN's team list came back empty or in an unexpected shape (cannot check)`); continue; }
      const matched = new Set();
      for (const t of list) {
        const mine = resolveTeam(idxAll, league, t);
        if (mine) matched.add(mine.id); else report.teamCheck.push(`${league}: ESPN has "${t.name}" (${t.abbr.toUpperCase()}), no match in your data`);
      }
      for (const t of db.leagues[league].teams) if (!matched.has(t.id)) report.teamCheck.push(`${league}: your "${t.name}" (${t.abbr}) has no match in ESPN's list. Add "espn": "<their abbreviation>" to that team in droughts.json`);
    } catch (e) { report.teamCheck.push(`${league}: could not fetch ESPN team list (${e.message})`); }
  }

  // 5) Optionally fix what ESPN's game clock proves wrong
  const applied = [];
  if (apply) {
    const fixes = new Map();                         // gameKey -> ESPN end time
    for (const row of [...report.mismatches, ...report.missing]) {
      if (!row.precise) { report.skippedApply.push(row); continue; }   // never guess a minute
      const gapMin = row.site ? Math.abs(Date.parse(row.precise) - Date.parse(row.site)) / MIN : Infinity;
      if (gapMin < minGapMin) { report.leftForReview.push({ ...row, gapMin: Math.round(gapMin) }); continue; }
      fixes.set(row.gameKey, row.precise);
    }
    // One stamp per game, so the winner and loser (and every drought that game decided) stay identical
    for (const [gameKey, precise] of fixes) {
      const at = stampWithSeconds(Date.parse(precise), () => Math.floor(Math.random() * 60), nowMs);
      for (const [tf, g] of Object.entries(gameByTeamField)) {
        if (`${g.league}:${g.id}` !== gameKey) continue;
        const [teamId, field] = tf.split(':');
        const team = teamById.get(teamId);
        if (team[field] === at) continue;
        applied.push({ team: team.name, field, site: team[field], newValue: at });
        team[field] = at;
      }
    }
  }
  return { report, applied };
}

export function renderReport({ report, applied }, meta) {
  const clock = r => r.precise ? formatET(r.precise) : (r.feed ? `estimate only: ${formatET(r.feed)}` : '(none)');
  const row = r => `| ${r.league.toUpperCase()} | ${r.team} | ${r.field} | ${formatET(r.site)} | ${clock(r)} | ${[r.game, r.note].filter(Boolean).join('; ')} |`;
  const table = rows => rows.length
    ? '| League | Team | Field | On your site | ESPN game clock | Game / note |\n|---|---|---|---|---|---|\n' + rows.map(row).join('\n')
    : '_None._';
  const clockPct = report.clockTried ? Math.round(100 * report.clockFound / report.clockTried) : 0;
  return `# Audit report

Generated ${formatET(new Date(meta.nowMs).toISOString())}. Seasons replayed: ${meta.years.join(', ')}. Playoff games found: ${report.games}.

**How to read this:** where ESPN's game clock is available, your minute is checked against the game's real end (a match is within ${PRECISE_TOLERANCE_MIN} minutes).
Where it is not, the check falls back to an estimate (start time + typical game length) and only catches wrong games or days.

## Summary
- Matching values: ${report.ok} (${report.okVerified} of them verified to the minute against ESPN's game clock)
- ESPN game clock found for ${report.clockFound} of ${report.clockTried} games (${clockPct}%). This is also how precisely the live updater will time game endings.
- Site disagrees with the feed: ${report.mismatches.length} (${report.mismatches.filter(r => r.precise && r.site && Math.abs(Date.parse(r.precise) - Date.parse(r.site)) < 45 * MIN).length} of them by under 45 minutes)
- Site is missing a value the feed has: ${report.missing.length}
- Site is newer than the estimate, can't verify (usually fine, e.g. long extra-inning or overtime games): ${report.newerOnSite.length}
- ESPN teams that could not be matched to your teams during replay: ${report.unknownTeams.size}
- Days that could not be fetched: ${report.unreachable.length}

## Disagreements
${table(report.mismatches)}

## Missing on your site
${table(report.missing)}

## Newer on your site than the estimate (could not verify the minute)
${table(report.newerOnSite)}

## Diagnostics: what ESPN's clock showed for each disagreement
${report.mismatches.filter(r => r.tail).map(r => `- **${r.team} ${r.field}**, ${r.game}. Used: ${r.method}. Last entries: ${r.tail.map(p => `${p.text || '?'} @ ${formatET(new Date(p.t).toISOString()).replace(/^.*, /, '')}`).join(' | ')}`).join('\n') || '_None._'}

## Team list check
${report.teamCheck.length ? report.teamCheck.map(x => '- ' + x).join('\n') : '_ESPN\'s team list matches yours._'}

## Unmatched team abbreviations during replay
${report.unknownTeams.size ? [...report.unknownTeams].map(x => '- ' + x).join('\n') : '_None._'}

## Fetch problems
${report.unreachable.length ? report.unreachable.slice(0, 40).map(x => '- ' + x).join('\n') : '_None._'}

${applied.length ? '## Changes applied (minute taken from ESPN\'s game clock)\n' + applied.map(a => `- ${a.team} ${a.field}: ${formatET(a.site)} -> ${formatET(a.newValue)}`).join('\n') + '\n' : ''}${report.leftForReview.length ? '\n## Left alone because the gap is small (could be either source)\n' + report.leftForReview.map(a => `- ${a.team} ${a.field}: site ${formatET(a.site)} vs ESPN ${formatET(a.precise)} (${a.gapMin} min apart)`).join('\n') + '\n' : ''}${report.skippedApply.length ? '\n## Not changed because ESPN has no game clock for them (fix these by hand)\n' + report.skippedApply.map(a => `- ${a.team} ${a.field}: site ${formatET(a.site)}; estimate ${formatET(a.feed)}`).join('\n') + '\n' : ''}`;
}
