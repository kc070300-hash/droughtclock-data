// Live mode: look at today's and yesterday's finished playoff games and apply any we haven't seen.
import { LEAGUES, MAX_FIELD_CHANGES_PER_RUN } from './config.mjs';
import { scoreboardUrl, normalizeScoreboard, countsAsPlayoffGame, lookupEndTime } from './espn.mjs';
import { evaluateGame, applyResult, indexTeams, crossGroup } from './engine.mjs';
import { etDate, MIN, toIso } from './time.mjs';
import { checkTables } from './tablelive.mjs';

// If ESPN gives no end time, assume the game ended about half a polling interval ago.
const FALLBACK_LAG_MS = 3 * MIN;

export async function runUpdate({ db, state, fetchJson, nowMs, rng, log = () => {}, force = false }) {
  const idx = indexTeams(db);
  const processed = new Set(state.processed || []);
  const allChanges = [];
  const warnings = [];
  const dates = [...new Set([etDate(nowMs), etDate(nowMs - 24 * 3600 * 1000)])];

  for (const league of Object.keys(LEAGUES)) {
    if (LEAGUES[league].format === 'table') continue;          // league tables have no playoffs: handled by checkTables below
    if (!db.leagues[league] || !(db.leagues[league].teams || []).length) continue;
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

  if (allChanges.length > MAX_FIELD_CHANGES_PER_RUN && !force) {
    throw new Error(`Refusing to apply ${allChanges.length} changes in one run (limit ${MAX_FIELD_CHANGES_PER_RUN}). Look at the log, then re-run with --force if it is correct.`);
  }
  state.processed = [...processed].slice(-400);
  const horizon = nowMs - 150 * 24 * 3600 * 1000;
  for (const [k, v] of Object.entries(state.series || {})) if ((v.t || 0) < horizon) delete state.series[k];
  if (allChanges.length) db.updatedAt = toIso(nowMs).replace(/:\d\dZ$/, ':00Z');
  return { db, state, changes: allChanges, warnings };
}
