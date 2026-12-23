// Audit / backfill: replay playoffs from ESPN and compare against droughts.json.
// For every value it tries to get the game's real end time from ESPN's game clock and compares to the minute.
// When the clock isn't available it falls back to an estimate (start + typical game length) with a wide tolerance.
// With apply=true it fixes values where ESPN's real end time is known; with allowEstimates it also fills in values
// from the estimate (flagged in the data as "approx" so the site can say the time of day is an estimate).
import { LEAGUES, windowsFor, VERSION } from './config.mjs';
import { scoreboardUrl, normalizeScoreboard, countsAsPlayoffGame, lookupEndDetail, fetchTeamList, fetchStandings } from './espn.mjs';
import { evaluateGame, applyResult, gameInfo, indexTeams, resolveTeam, crossGroup, norm } from './engine.mjs';
import { MIN, formatET, stampWithSeconds, toIso } from './time.mjs';

const FIELDS = ['lastChampionship', 'lastSeriesWin', 'lastAppearance', 'lastConference'];
const PRECISE_TOLERANCE_MIN = 6;    // vs ESPN's game clock (its end-of-game entries are accurate to the second)
const ESTIMATE_TOLERANCE_MIN = 100; // vs start + typical length (rough)
const DAY_MS = 24 * 3600 * 1000;

function* days(startIso, endIso) {
  for (let t = Date.parse(startIso); t <= Date.parse(endIso); t += DAY_MS) yield new Date(t).toISOString().slice(0, 10).replaceAll('-', '');
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function runAudit({ db, fetchJson, years, nowMs, apply = false, minGapMin = 0, allowEstimates = false, leagues = null, appearanceLists = {}, log = () => {} }) {
  const report = { mismatches: [], missing: [], newerOnSite: [], ok: 0, okVerified: 0, unknownTeams: new Set(), unreachable: [], games: 0,
                   clockFound: 0, clockTried: 0, teamCheck: [], skippedApply: [], leftForReview: [], coverage: {}, headlines: {}, estimatedFilled: 0, appearanceCheck: {}, gamesLinked: 0 };
  const replayed = {};
  const gameByTeamField = {};
  const windowStart = {};
  const windowEnd = {};
  const wanted = (leagues && leagues.length ? leagues : Object.keys(LEAGUES)).filter(l => LEAGUES[l] && LEAGUES[l].format !== 'table' && !LEAGUES[l].manual && db.leagues[l] && (db.leagues[l].teams || []).length);

  // 1) Replay every playoff game, oldest first, into a blank copy of the data
  for (const league of wanted) {
    const cfg = LEAGUES[league];
    const yrs = years.filter(y => y >= (cfg.firstSeason || 0));
    if (!yrs.length) continue;
    const blank = JSON.parse(JSON.stringify({ leagues: { [league]: db.leagues[league] } }));
    const leagueFields = (db.leagues[league].droughts || []).map(d => d.field); const LF = leagueFields.length ? leagueFields : FIELDS;
    for (const t of blank.leagues[league].teams) LF.forEach(f => (t[f] = null));
    const idx = indexTeams(blank);
    const state = { series: {} };
    const dates = [];
    let wStart = Infinity, wEnd = 0;
    for (const y of yrs) for (const [a, b] of windowsFor(cfg, y)) {
      dates.push(...days(`${y}-${a}`, `${y}-${b}`));
      wStart = Math.min(wStart, Date.parse(`${y}-${a}`)); wEnd = Math.max(wEnd, Date.parse(`${y}-${b}`) + DAY_MS);
    }
    windowStart[league] = wStart; windowEnd[league] = wEnd;
    const cov = (report.coverage[league] = {});
    const newCov = () => ({ games: 0, champions: [], finals: 0, types: {}, skipped: [], last: null });
    yrs.forEach(y => (cov[y] = newCov()));
    const heads = (report.headlines[league] = {});
    log(`${league}: scanning ${dates.length} days (${yrs[0]}-${yrs[yrs.length - 1]})`);
    const boards = await pool(dates, 6, async d => {
      try { return normalizeScoreboard(league, await fetchJson(scoreboardUrl(league, d))); }
      catch (e) { report.unreachable.push(`${league} ${d}: ${e.message}`); return []; }
    });
    const everything = boards.flat();
    // Diagnostics on EVERY completed game in the window, so we can see why a game was or wasn't counted as a playoff game
    for (const g of everything) {
      if (!g.final) continue;
      const c = (cov[new Date(g.startsAt).getUTCFullYear()] ||= newCov());
      c.finals++; c.types[String(g.seasonType)] = (c.types[String(g.seasonType)] || 0) + 1;
      if (!countsAsPlayoffGame(g)) c.skipped.push(g);
    }
    let games = everything.filter(countsAsPlayoffGame).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    // Volleyball and soccer sometimes play two tournaments in one calendar year (2021: the spring 2020 season and the fall 2021 season): each has its own title game
    const seasonKey = g => { const d = new Date(g.startsAt); return d.getUTCFullYear() + (cfg.splitSeasonAt && d.getUTCMonth() + 1 < cfg.splitSeasonAt ? 's' : ''); };
    // College soccer: ESPN marks nothing as "NCAA tournament", so the window also holds regular-season and conference games. The bracket is rebuilt backwards instead:
    // the last game between two Division I schools is the title game, and each team's previous win (within a few days) is the round before.
    if (cfg.bracketBack) {
      const { rounds, maxGapDays } = cfg.bracketBack, keep = new Set(), bySeason = {};
      for (const g of games) if (g.teams.every(t => resolveTeam(idx, league, t))) (bySeason[seasonKey(g)] ||= []).push(g);
      for (const list of Object.values(bySeason)) {
        const walk = (g, depth) => {
          if (keep.has(g.id)) return; keep.add(g.id);
          if (depth + 1 >= rounds) return;
          for (const t of g.teams) {
            const prev = list.filter(x => x !== g && Date.parse(x.startsAt) < Date.parse(g.startsAt) && Date.parse(g.startsAt) - Date.parse(x.startsAt) <= maxGapDays * DAY_MS && x.teams.some(y => y.id === t.id && y.winner)).pop();
            if (prev) walk(prev, depth + 1);
          }
        };
        const final = list[list.length - 1]; final.isFinalRound = true; walk(final, 0);
      }
      games = games.filter(g => keep.has(g.id));
    }
    // Old seasons with unlabelled rounds: the title game is the last game of the season (only trusted when the season looks complete)
    if (cfg.finalIsLastGameBefore) {
      const lastId = {}, count = {};
      for (const g of games) { const y = seasonKey(g); lastId[y] = g.id; count[y] = (count[y] || 0) + 1; }
      for (const g of games) {
        const y = seasonKey(g);
        if (new Date(g.startsAt).getUTCFullYear() < cfg.finalIsLastGameBefore) g.isFinalRound = g.id === lastId[y] && count[y] >= (cfg.minPlayoffGames || 1);
      }
    }
    // One title game per season: if several games were flagged, only the last one is the final; if none was flagged, maybe the last game is
    {
      const byYear = {};
      for (const g of games) (byYear[seasonKey(g)] ||= []).push(g);
      for (const list of Object.values(byYear)) {
        const flagged = list.filter(g => g.isFinalRound);
        if (flagged.length > 1) flagged.slice(0, -1).forEach(g => { g.isFinalRound = false; });
        else if (!flagged.length && cfg.finalIsLastGameWhen && cfg.finalIsLastGameWhen.test(list[list.length - 1].slug || '')) list[list.length - 1].isFinalRound = true;
      }
    }
    const seen = new Set();
    for (const g of games) {
      if (seen.has(g.id)) continue; seen.add(g.id); report.games++;
      const year = new Date(g.startsAt).getUTCFullYear();
      const c = (cov[year] ||= newCov()); c.games++;
      heads[g.headline] = (heads[g.headline] || 0) + 1;
      const result = evaluateGame(g, state, { trustSnapshot: false, crossGroup: gg => (year >= 2019 ? crossGroup(idx, gg) : undefined) });   // conference brackets were strict only from 2019
      if (!result) continue;
      c.last = { g, result };
      if (result.champion) { c.champions.push(g.teams.find(t => t.abbr === result.winner)?.name || result.winner); (c.titleGames ||= []).push({ g, result }); }
      const endMs = Date.parse(g.startsAt) + cfg.typicalMinutes * MIN;
      const { changes, unknownDetail } = applyResult(blank, idx, g, result, endMs, { rng: () => 0, nowMs: Date.now() + 1e12 });
      unknownDetail.forEach(d => report.unknownTeams.add(`${league}:${d.abbr} (${d.name || '?'}, ESPN id ${d.id || '?'})`));
      for (const ch of changes) gameByTeamField[`${ch.teamId}:${ch.field}`] = g;
    }
    replayed[league] = blank;
    // Cross-check: does ESPN's replay agree with the NCAA's official "most recent bid" for each program?
    if (appearanceLists[league]) {
      const al = cfg.schoolAliases || {}, byKey = new Map();
      for (const e of appearanceLists[league]) for (const n of [e.school, ...(al[e.school] || [])]) byKey.set(norm(n), e.year);
      const rows = []; let agree = 0, compared = 0;
      for (const t of blank.leagues[league].teams) {
        const off = t.school ? byKey.get(norm(t.school)) : undefined;
        const fy = t.lastAppearance ? new Date(t.lastAppearance).getUTCFullYear() : null;
        if (!((off !== undefined && off >= yrs[0]) || fy !== null)) continue;       // the replay could not know this one
        compared++;
        if (off === fy) agree++; else rows.push({ team: t.name, feed: fy, official: off ?? null });
      }
      report.appearanceCheck[league] = { rows, agree, compared, from: yrs[0] };
    }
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
  for (const L of Object.values(db.leagues)) for (const t of L.teams || []) teamById.set(t.id, t);
  for (const [league, blank] of Object.entries(replayed)) {
    for (const exp of blank.leagues[league].teams) {
      const team = teamById.get(exp.id);
      for (const f of ((db.leagues[league].droughts || []).map(d => d.field).length ? (db.leagues[league].droughts || []).map(d => d.field) : FIELDS)) {
        const cur = team[f] ? Date.parse(team[f]) : null;
        const est = exp[f] ? Date.parse(exp[f]) : null;
        const g = gameByTeamField[`${exp.id}:${f}`];
        const detail = g ? ends.get(`${g.league}:${g.id}`) ?? null : null;
        const preciseMs = detail ? detail.endMs : null;
        const ref = preciseMs ?? est;
        const tol = (preciseMs ? PRECISE_TOLERANCE_MIN : ESTIMATE_TOLERANCE_MIN) * MIN;
        const row = { league, team: team.name, teamId: team.id, field: f, site: team[f], feed: est ? toIso(est) : null,
                      gameKey: g ? `${g.league}:${g.id}` : null, precise: preciseMs ? toIso(preciseMs) : null, method: detail?.method || null, tail: detail?.tail || null,
                      game: g ? `${g.headline} (${g.startsAt.slice(0, 10)})` : null };
        if (ref && cur && Math.abs(ref - cur) <= tol) { report.ok++; if (preciseMs) report.okVerified++; continue; }
        // A value dated AFTER the replayed seasons was recorded by the live updater (or by hand): never touch it
        if (cur && cur > windowEnd[league]) { report.ok++; continue; }
        if (ref && cur && cur > ref) {
          if (preciseMs) report.mismatches.push({ ...row, note: 'site is later than ESPN\'s end time' });
          else if ((team.approx || []).includes(f)) report.mismatches.push({ ...row, note: 'site date is an estimate from a saved list' });   // a guess is replaced by a better estimate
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
  for (const league of wanted) {
    try {
      const list = LEAGUES[league].teamsFromStandings ? (await fetchStandings(fetchJson, league)).teams : await fetchTeamList(fetchJson, league);
      if (!list.length) { report.teamCheck.push(`${league}: ESPN's team list came back empty or in an unexpected shape (cannot check)`); continue; }
      const matched = new Set();
      for (const t of list) {
        const mine = resolveTeam(idxAll, league, t);
        if (mine) matched.add(mine.id); else report.teamCheck.push(`${league}: ESPN has "${t.name}" (${t.abbr.toUpperCase()}), no match in your data`);
      }
      for (const t of db.leagues[league].teams) if (!matched.has(t.id)) report.teamCheck.push(`${league}: your "${t.name}" (${t.abbr}) has no match in ESPN's list. Add "espn": "<their abbreviation>" to that team in droughts.json`);
    } catch (e) { report.teamCheck.push(`${league}: could not fetch ESPN team list (${e.message})`); }
  }

  // 5) Optionally fix what ESPN proves wrong (and, if allowed, fill the rest from the estimate, flagged as approximate)
  const applied = [];
  if (apply) {
    const fixes = new Map();                         // gameKey -> { iso, approx }
    for (const row of [...report.mismatches, ...report.missing]) {
      const useEstimate = !row.precise;
      if (useEstimate && (!allowEstimates || !row.feed)) { report.skippedApply.push(row); continue; }   // never guess a minute unless asked
      const iso = useEstimate ? row.feed : row.precise;
      const gapMin = row.site ? Math.abs(Date.parse(iso) - Date.parse(row.site)) / MIN : Infinity;
      if (gapMin < minGapMin) { report.leftForReview.push({ ...row, gapMin: Math.round(gapMin) }); continue; }
      fixes.set(row.gameKey, { iso, approx: useEstimate });
    }
    // One stamp per game, so the winner and loser (and every drought that game decided) stay identical
    for (const [gameKey, { iso, approx }] of fixes) {
      const at = stampWithSeconds(Date.parse(iso), () => Math.floor(Math.random() * 60), nowMs);
      for (const [tf, g] of Object.entries(gameByTeamField)) {
        if (`${g.league}:${g.id}` !== gameKey) continue;
        const [teamId, field] = tf.split(':');
        const team = teamById.get(teamId);
        if (team[field] === at) continue;
        applied.push({ team: team.name, field, site: team[field], newValue: at, approx });
        team[field] = at;
        const list = new Set(team.approx || []);
        if (approx) { list.add(field); report.estimatedFilled++; } else list.delete(field);
        if (list.size) team.approx = [...list]; else delete team.approx;
      }
    }
  }
  // 6) Box scores: remember which game set each value (final score, date, ESPN game id) wherever the stored date really is that game's end
  if (apply) {
    for (const [tf, g] of Object.entries(gameByTeamField)) {
      const [teamId, field] = tf.split(':');
      const team = teamById.get(teamId);
      const info = gameInfo(g);
      if (!team || !team[field] || !info) continue;
      const ref = ends.get(`${g.league}:${g.id}`)?.endMs ?? (Date.parse(g.startsAt) + LEAGUES[g.league].typicalMinutes * MIN);
      if (Math.abs(Date.parse(team[field]) - ref) > 12 * 60 * MIN) continue;      // the stored date belongs to some other game (a newer one, or a saved-list estimate)
      if (team.games?.[field]?.join() === info.join()) continue;
      (team.games ||= {})[field] = info; report.gamesLinked++;
    }
  }
  return { report, applied };
}

const cell = r => (r.precise ? formatET(r.precise) : (r.feed ? `estimate only: ${formatET(r.feed)}` : '(none)'));
const tableOf = rows => rows.length
  ? '| League | Team | Field | On your site | ESPN game clock | Game / note |\n|---|---|---|---|---|---|\n' +
    rows.map(r => `| ${r.league.toUpperCase()} | ${r.team} | ${r.field} | ${formatET(r.site)} | ${cell(r)} | ${[r.game, r.note].filter(Boolean).join('; ')} |`).join('\n')
  : '_None._';

const short = (x, n = 170) => { const t = String(x || ''); return t.length > n ? t.slice(0, n) + '…' : t; };
const etDay = iso => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'short', day: '2-digit' });
const names = g => `${g.teams[0].name || g.teams[0].abbr} vs ${g.teams[1].name || g.teams[1].abbr}`;

function coverageSection(report) {
  const out = [];
  let warnings = 0;
  for (const [league, years] of Object.entries(report.coverage)) {
    const cfg = LEAGUES[league];
    const ys = Object.keys(years).sort();
    const lines = ys.map(y => {
      const c = years[y];
      const none = (cfg.noPlayoffYears || []).includes(Number(y));
      let verdict;
      const partial = cfg.partialCoverageThrough && Number(y) <= cfg.partialCoverageThrough;
      if (partial && !none) { const types0 = Object.entries(c.types).map(([k, n]) => `type ${k}: ${n}`).join(', '); return `| ${y} | ${c.finals} (${types0 || 'none'}) | ${c.games} | known gap: ${cfg.partialNote} |`; }
      if (none) verdict = c.games ? `no playoffs expected, but ${c.games} games were found` : 'no playoffs that year';
      else if (c.champions.length !== 1 && cfg.knownGaps && cfg.knownGaps[y]) verdict = `known gap: ${cfg.knownGaps[y]}`;
      else if (!c.games) { verdict = '⚠ no playoff games found'; warnings++; }
      else if (c.champions.length === 1) verdict = c.champions[0];
      else if (!c.champions.length) { verdict = '⚠ games found but no champion detected'; warnings++; }
      else { verdict = `⚠ ${c.champions.length} champions detected: ${c.champions.join(', ')}`; warnings++; }
      const types = Object.entries(c.types).map(([k, n]) => `type ${k}: ${n}`).join(', ');
      const exp = cfg.expectedGames ? cfg.expectedGames(Number(y)) : null;
      const lacks = (cfg.espnMissing || {})[y] || 0;
      if (exp != null && !none && Math.abs(c.games - (exp - lacks)) > (cfg.expectedTolerance ?? 1)) { verdict += ` ⚠ expected ${exp - lacks} tournament games${lacks ? ` (the NCAA played ${exp}; ESPN lacks ${lacks})` : ''}, found ${c.games}`; warnings++; }
      return `| ${y} | ${c.finals} (${types || 'none'}) | ${c.games}${exp != null ? ` (expect ${exp}${lacks ? `, ESPN lacks ${lacks}` : ''})` : ''} | ${verdict} |`;
    });
    let block = `### ${cfg.name}\n| Year | All finished games in the window (by ESPN season type) | Counted as playoff games | Champion detected |\n|---|---|---|---|\n${lines.join('\n')}`;

    // Seasons that are short of the expected number of games: which tournament-looking games did ESPN return that we did NOT count?
    if (cfg.expectedGames) {
      const lines2 = [];
      for (const y of ys) {
        const exp = cfg.expectedGames(Number(y)), c = years[y];
        if (!exp || (cfg.partialCoverageThrough && Number(y) <= cfg.partialCoverageThrough) || (exp - ((cfg.espnMissing || {})[y] || 0)) - c.games <= (cfg.expectedTolerance ?? 1)) continue;
        for (const g of c.skipped.filter(g => (g.seasonType === 3 && !g.excluded) || (cfg.tournamentIds || []).includes(g.tournamentId)).slice(0, 8)) {
          lines2.push(`| ${y} | ${etDay(g.startsAt)} | ${names(g)} | season type ${g.seasonType}, tournament id ${g.tournamentId || 'none'} | ${short(g.labels.join(' ; '), 160)} |`);
        }
      }
      if (lines2.length) block += `\n\n**Games ESPN returned in short seasons that were NOT counted as tournament games** (these may be the missing ones):\n| Year | Date | Game | ESPN type / id | ESPN labels |\n|---|---|---|---|---|\n${lines2.join('\n')}`;
    }
    // The last playoff game of each season that has no champion: shows what the title game looks like to ESPN
    const noChamp = ys.filter(y => years[y].games && !years[y].champions.length && !(cfg.noPlayoffYears || []).includes(Number(y))).slice(-8);
    if (noChamp.length) {
      block += `\n\n**Last counted game of seasons with no champion** (this is probably the title game; the labels show how ESPN describes it):\n| Year | Date | Game | Winner / clinched | ESPN labels |\n|---|---|---|---|---|\n` +
        noChamp.map(y => { const { g, result } = years[y].last; return `| ${y} | ${etDay(g.startsAt)} | ${names(g)} | ${result.winner || 'draw'} / ${result.clinched ? 'yes' : 'no'} | ${short(g.labels.join(' ; '), 220)} |`; }).join('\n');
    }
    // Games in the window that were NOT counted as playoff games (the latest few, for the most recent years and for empty years)
    const badYears = ys.filter(y => (years[y].champions || []).length > 1 && !(cfg.noPlayoffYears || []).includes(Number(y)));
    if (badYears.length) {
      block += `\n\n**Games flagged as the title game in seasons with more than one champion** (shows which rule misfired):\n| Year | Date | Game (score) | ESPN season label | Winner |\n|---|---|---|---|---|\n` +
        badYears.flatMap(y => (years[y].titleGames || []).map(({ g, result }) => `| ${y} | ${etDay(g.startsAt)} | ${g.teams[0].name} ${g.teams[0].score}-${g.teams[1].score} ${g.teams[1].name} | ${g.slug} | ${result.winner} |`)).join('\n');
    }
    const looks = new Set([...ys.slice(-3), ...ys.filter(y => years[y].finals && !years[y].games).slice(0, 2)]);
    const skippedLines = [];
    for (const y of [...looks].sort()) {
      const sk = years[y].skipped.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).slice(-3);
      for (const g of sk) {
        const why = [!g.postseason ? `not marked postseason (season type ${g.seasonType})` : '', g.playIn ? 'play-in' : '', g.excluded ? 'excluded by rule' : ''].filter(Boolean).join(', ') || 'unknown';
        skippedLines.push(`| ${y} | ${etDay(g.startsAt)} | ${names(g)} | ${why} | ${short(g.labels.join(' ; '), 160)} |`);
      }
    }
    if (skippedLines.length) block += `\n\n**Latest games in each window that were NOT counted** (if the title game is here, that is the bug):\n| Year | Date | Game | Why not counted | ESPN labels |\n|---|---|---|---|---|\n${skippedLines.join('\n')}`;
    out.push(block);
  }
  return { text: out.join('\n\n'), warnings };
}

function appearanceSection(report) {
  const out = [];
  for (const [league, a] of Object.entries(report.appearanceCheck || {})) {
    out.push(`## Last appearance: ESPN's replay against the NCAA's official list (${LEAGUES[league].name})\n` +
      `Compared ${a.compared} programs (replayed from ${a.from}); ${a.agree} agree, ${a.rows.length} differ. A difference is expected for programs whose last appearance is before ${a.from}.` +
      (a.rows.length ? `\n| Program | ESPN replay | Official list |\n|---|---|---|\n${a.rows.slice(0, 80).map(r => `| ${r.team} | ${r.feed ?? '(none)'} | ${r.official ?? '(none)'} |`).join('\n')}` : '') + '\n');
  }
  return out.length ? out.join('\n') + '\n' : '';
}

export function renderReport({ report, applied }, meta) {
  const clockPct = report.clockTried ? Math.round(100 * report.clockFound / report.clockTried) : 0;
  const cov = coverageSection(report);
  const headlines = Object.entries(report.headlines).map(([league, h]) => {
    const top = Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, 30);
    return `**${LEAGUES[league].name}**: ` + (top.length ? top.map(([k, n]) => `${k || '(blank)'} (${n})`).join('; ') : '_none_');
  }).join('\n\n');
  return `# Audit report

Generated ${formatET(new Date(meta.nowMs).toISOString())} (code version ${VERSION}). Seasons replayed: ${meta.years[0]}-${meta.years[meta.years.length - 1]}${meta.leagues ? `. Leagues: ${meta.leagues.join(', ')}` : ''}. Playoff games found: ${report.games}.

**How to read this:** where ESPN's game clock is available, your minute is checked against the game's real end (a match is within ${PRECISE_TOLERANCE_MIN} minutes).
Where it is not, the check falls back to an estimate (start time + typical game length) and only catches wrong games or days.

## Summary
- Matching values: ${report.ok} (${report.okVerified} of them verified to the minute against ESPN's game clock)
- ESPN game clock found for ${report.clockFound} of ${report.clockTried} games (${clockPct}%). This is also how precisely the live updater will time game endings.
- Site disagrees with the feed: ${report.mismatches.length}
- Site is missing a value the feed has: ${report.missing.length}
- Site is newer than the estimate, can't verify (usually fine, e.g. long extra-inning or overtime games): ${report.newerOnSite.length}
- Seasons that need attention (no games, or not exactly one champion): ${cov.warnings}
- ESPN teams that could not be matched to your teams during replay: ${report.unknownTeams.size}
- Days that could not be fetched: ${report.unreachable.length}

## Season-by-season check (each season should have exactly one champion)
${cov.text || '_Not run._'}

${appearanceSection(report)}## Round names ESPN used (to tune the rules)
${headlines || '_None._'}

## Disagreements
${tableOf(report.mismatches)}

## Missing on your site
${tableOf(report.missing)}

## Newer on your site than the estimate (could not verify the minute)
${tableOf(report.newerOnSite)}

## Diagnostics: what ESPN's clock showed for each disagreement
${report.mismatches.filter(r => r.tail).slice(0, 60).map(r => `- **${r.team} ${r.field}**, ${r.game}. Used: ${r.method}. Last entries: ${r.tail.map(p => `${p.text || '?'} @ ${formatET(new Date(p.t).toISOString()).replace(/^.*, /, '')}`).join(' | ')}`).join('\n') || '_None._'}

## Team list check
${report.teamCheck.length ? report.teamCheck.map(x => '- ' + x).join('\n') : '_ESPN\'s team list matches yours._'}

## Unmatched team abbreviations during replay
${report.unknownTeams.size ? [...report.unknownTeams].map(x => '- ' + x).join('\n') : '_None._'}

## Fetch problems
${report.unreachable.length ? report.unreachable.slice(0, 40).map(x => '- ' + x).join('\n') : '_None._'}

${report.gamesLinked ? `Box-score links saved for ${report.gamesLinked} dates (the final score and the game, for the team page).\n\n` : ''}${applied.length ? `## Changes applied (${applied.length}${report.estimatedFilled ? `, ${report.estimatedFilled} with an ESTIMATED time of day` : ''})\n` + applied.slice(0, 400).map(a => `- ${a.team} ${a.field}: ${formatET(a.site)} -> ${formatET(a.newValue)}${a.approx ? ' (estimated time of day)' : ''}`).join('\n') + '\n' : ''}${report.leftForReview.length ? '\n## Left alone because the gap is small (could be either source)\n' + report.leftForReview.map(a => `- ${a.team} ${a.field}: site ${formatET(a.site)} vs ESPN ${formatET(a.precise || a.feed)} (${a.gapMin} min apart)`).join('\n') + '\n' : ''}${report.skippedApply.length ? '\n## Not changed because ESPN has no game clock for them (re-run with estimates allowed, or fix by hand)\n' + report.skippedApply.slice(0, 200).map(a => `- ${a.team} ${a.field}: site ${formatET(a.site)}; estimate ${formatET(a.feed)}`).join('\n') + '\n' : ''}`;
}
