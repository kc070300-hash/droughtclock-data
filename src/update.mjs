// Live mode: look at today's and yesterday's finished playoff games and apply any we haven't seen.
import { LEAGUES, MAX_FIELD_CHANGES_PER_RUN, windowsFor } from './config.mjs';
import { scoreboardUrl, normalizeScoreboard, countsAsPlayoffGame, lookupEndTime } from './espn.mjs';
import { evaluateGame, applyResult, indexTeams, crossGroup } from './engine.mjs';
import { etDate, MIN, toIso } from './time.mjs';
import { checkTables } from './tablelive.mjs';
import { runSync } from './sync.mjs';
import { fetchTeamList } from './espn.mjs';
import { applyTitles } from './titles.mjs';

// If ESPN gives no end time, assume the game ended about half a polling interval ago.
const FALLBACK_LAG_MS = 3 * MIN;

// Once a day, per table league: promoted clubs come in, relegated clubs become "not in the league this season" (still searchable). Reuses Sync teams.
async function checkMembership({ db, state, fetchJson, nowMs, titles, warnings, changes, log }) {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  state.membership ||= {};
  for (const lk of Object.keys(LEAGUES)) {
    if (LEAGUES[lk].format !== 'table') continue;
    const L = db.leagues[lk];
    if (!L || !(L.teams || []).length || state.membership[lk] === day) continue;
    let list;
    try { list = await fetchTeamList(fetchJson, lk); }
    catch (e) { warnings.push(`${lk}: could not read ESPN's team list (${e.message}); will try again`); continue; }
    const members = L.teams.filter(t => !t.former).length;
    if (list.length < 14 || Math.abs(list.length - members) > 4) {                    // a half-loaded list must never hide half the league
      warnings.push(`${lk}: ESPN lists ${list.length} clubs but the site has ${members} in the league; membership not changed (run Sync teams by hand if a new season has started)`);
      state.membership[lk] = day; continue;
    }
    const was = new Map(L.teams.map(t => [t.id, !!t.former]));
    await runSync({ db, fetchJson, leagues: [lk] });
    if (titles) applyTitles(db, titles, [lk]);
    for (const t of L.teams) {
      const w = was.get(t.id);
      if (w === undefined && !t.former) changes.push({ league: lk, team: t.name, field: 'membership', before: 'not listed', after: 'in the league', endSource: "ESPN's team list", detectedAt: new Date(nowMs).toISOString() });
      else if (w !== undefined && w !== !!t.former) changes.push({ league: lk, team: t.name, field: 'membership', before: w ? 'not in the league' : 'in the league', after: t.former ? 'not in the league' : 'in the league', endSource: "ESPN's team list", detectedAt: new Date(nowMs).toISOString() });
    }
    state.membership[lk] = day;
    log(`${lk}: membership checked`);
  }
}

export async function runUpdate({ db, state, fetchJson, nowMs, rng, log = () => {}, force = false, titles = null }) {
  const idx = indexTeams(db);
  const processed = new Set(state.processed || []);
  const allChanges = [];
  const warnings = [];
  const dates = [...new Set([etDate(nowMs), etDate(nowMs - 24 * 3600 * 1000)])];

  for (const league of Object.keys(LEAGUES)) {
    if (LEAGUES[league].format === 'table') continue;          // league tables have no playoffs: handled by checkTables below
    if (!db.leagues[league] || !(db.leagues[league].teams || []).length) continue;
    if (LEAGUES[league].liveUpdate === false) continue;          // college soccer: no round labels on ESPN, so only the audit (which rebuilds the bracket) credits it
    if (LEAGUES[league].liveOnlyInWindows) {                    // big leagues with a short postseason (college basketball): skip the other 10 months
      const y = new Date(nowMs).getUTCFullYear();
      if (!windowsFor(LEAGUES[league], y).some(([a, b]) => nowMs >= Date.parse(`${y}-${a}`) - 864e5 && nowMs <= Date.parse(`${y}-${b}`) + 2 * 864e5)) continue;
    }
    let games = [];
    for (const d of dates) {
      try { games.push(...normalizeScoreboard(league, await fetchJson(scoreboardUrl(league, d)))); }
      catch (e) { warnings.push(`${league} scoreboard ${d} failed: ${e.message}`); }
    }
    games = games.filter(g => countsAsPlayoffGame(g) && !processed.has(`${league}:${g.id}`))
                 .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const seen = new Set();
    for (const g of games) {
      if (seen.has(g.id)) continue; seen.add(g.id);
      const result = evaluateGame(g, state, { trustSnapshot: true, crossGroup: gg => crossGroup(idx, gg) });
      if (!result) { warnings.push(`${league} game ${g.id} has no clear winner, skipped`); continue; }
      let endMs = await lookupEndTime(fetchJson, g, nowMs);
      const source = endMs ? 'espn-wallclock' : 'estimated';
      if (!endMs) endMs = Math.max(nowMs - FALLBACK_LAG_MS, Date.parse(g.startsAt) + 60 * MIN);
      const { changes, unknown, unknownDetail, at } = applyResult(db, idx, g, result, endMs, { rng, nowMs });
      unknownDetail.forEach(d => warnings.push(`${league}: ESPN team "${d.abbr}" (${d.name || '?'}, id ${d.id || '?'}) not found in droughts.json (game ${g.id})`));
      changes.forEach(c => allChanges.push({ ...c, endSource: source, detectedAt: toIso(nowMs) }));
      processed.add(`${league}:${g.id}`);
      log(`${league} ${g.headline} (${g.teams.map(t => t.abbr).join(' v ')}): ${changes.length} change(s) at ${at} [${source}]`);
    }
  }

  await checkTables({ db, state, fetchJson, nowMs, rng, dates, warnings, changes: allChanges, log });
  await checkMembership({ db, state, fetchJson, nowMs, titles, warnings, changes: allChanges, log });

  if (allChanges.length > MAX_FIELD_CHANGES_PER_RUN && !force) {
    throw new Error(`Refusing to apply ${allChanges.length} changes in one run (limit ${MAX_FIELD_CHANGES_PER_RUN}). Look at the log, then re-run with --force if it is correct.`);
  }
  state.processed = [...processed].slice(-400);
  const horizon = nowMs - 150 * 24 * 3600 * 1000;
  for (const [k, v] of Object.entries(state.series || {})) if ((v.t || 0) < horizon) delete state.series[k];
  if (allChanges.length) db.updatedAt = toIso(nowMs).replace(/:\d\dZ$/, ':00Z');
  return { db, state, changes: allChanges, warnings };
}
