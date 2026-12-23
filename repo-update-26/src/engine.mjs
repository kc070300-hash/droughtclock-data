import { LEAGUES, SAME_GAME_WINDOW_MIN } from './config.mjs';
import { RULES } from './rules.mjs';
import { MIN, stampWithSeconds, etDate } from './time.mjs';

export const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Teams can be found by ESPN's team id (best), abbreviation, an optional "espn" alias in droughts.json
// (for when ESPN's abbreviation differs from the one in your data), or team name.
export function indexTeams(db) {
  const m = new Map();
  for (const [lk, L] of Object.entries(db.leagues)) for (const t of L.teams || []) {
    m.set(`${lk}:${t.abbr}`, t);
    if (t.espn) m.set(`${lk}:${t.espn}`, t);
    for (const a of t.aliases || []) m.set(`${lk}:${a}`, t);                       // older abbreviations of the same franchise
    if (t.espnId) { m.set(`${lk}:id:${t.espnId}`, t); m.set(`${lk}:hasIds`, true); }
    for (const id of t.aliasIds || []) m.set(`${lk}:id:${id}`, t);                // older ESPN ids of the same franchise (renames, moves)
    m.set(`${lk}:name:${norm(t.name)}`, t);
  }
  return m;
}

// Leagues whose teams carry ESPN ids are matched STRICTLY by id: abbreviations and names get reused by different
// franchises over the years (the original Houston Comets vs. the relocated Sun), and must not be mixed up.
export function resolveTeam(idx, league, gameTeam) {
  if (gameTeam.id) {
    const byId = idx.get(`${league}:id:${gameTeam.id}`);
    if (byId) return byId;
    if (idx.get(`${league}:hasIds`)) return undefined;
  }
  return idx.get(`${league}:${gameTeam.abbr}`) ||
         (gameTeam.name ? idx.get(`${league}:name:${norm(gameTeam.name)}`) : undefined);
}

// Are the two teams in different conferences/groups? undefined when we can't tell.
export function crossGroup(idx, game) {
  const [a, b] = game.teams.map(t => resolveTeam(idx, game.league, t));
  if (!a || !b || !a.division || !b.division) return undefined;
  return a.division !== b.division;
}

// Has this game won a best-of-N series? `state.series` remembers series scores between games and between runs.
function seriesClinched(game, state, winner, loser, opts) {
  const year = new Date(game.startsAt).getUTCFullYear();
  const key = `${game.league}:${year}:${[winner.abbr, loser.abbr].sort().join('-')}`;
  state.series ||= {};
  const rec = (state.series[key] ||= { wins: {}, ids: [], t: Date.parse(game.startsAt) });
  if (!rec.ids.includes(game.id)) {
    rec.ids.push(game.id);
    rec.wins[winner.abbr] = (rec.wins[winner.abbr] || 0) + 1;
  }
  // Live mode: ESPN's own series score (taken right after the game) is the most reliable.
  const snap = opts.trustSnapshot ? game.series?.wins : null;
  const wins = snap && snap[winner.abbr] != null && snap[loser.abbr] != null ? snap : rec.wins;
  const bestOf = game.series?.bestOf;
  return bestOf
    ? (wins[winner.abbr] || 0) >= Math.floor(bestOf / 2) + 1
    : !!(opts.trustSnapshot && game.series?.completed);
}

function evaluateSoccer(game, state, opts, teams, flagged) {
  const other = t => game.teams.find(x => x !== t);
  const res = { winner: null, loser: null, teams, clinched: false, champion: false };
  const setWinner = t => { res.winner = t.abbr; res.loser = other(t).abbr; };
  const bestOf = game.series?.bestOf || 1;
  if (bestOf > 1) {                                   // short series, e.g. a best-of-three first round
    if (flagged) { setWinner(flagged); res.clinched = seriesClinched(game, state, flagged, other(flagged), opts); }
  } else if (game.leg === 1) {                        // first leg of a two-legged tie: appearance only
    if (flagged) setWinner(flagged);
  } else if (game.leg === 2) {                        // second leg: decides who goes through
    const [a, b] = game.teams;
    const byAgg = a.aggregate != null && b.aggregate != null && a.aggregate !== b.aggregate ? (a.aggregate > b.aggregate ? a : b) : null;
    const byName = game.named ? game.teams.find(t => norm(t.name) === norm(game.named)) : null;
    const adv = game.teams.find(t => t.advance) || byName || byAgg || flagged;
    if (adv) { setWinner(adv); res.clinched = true; }
  } else if (flagged) {                               // single knockout match (penalty winners are flagged by ESPN too)
    setWinner(flagged); res.clinched = true;
  }
  res.champion = res.clinched && !!game.isFinalRound;
  // MLS: ESPN does not name the rounds, but the title game is the only playoff match between the two conferences
  if (!res.champion && res.clinched && LEAGUES[game.league].finalWhenCrossGroup && opts.crossGroup && !/round|conference|semi|quarter|wild|knockout/i.test(game.slug || '') && opts.crossGroup(game) === true) res.champion = true;   // an early round can pair teams from both conferences (MLS 2022 first round)
  return res;
}

// Work out what a finished playoff game means: who won, did it end a series, did it win the title.
export function evaluateGame(game, state, opts = {}) {
  const cfg = LEAGUES[game.league];
  const teams = game.teams.map(t => t.abbr);
  const flagged = game.teams.find(t => t.winner) || null;
  if (cfg.format === 'soccer') return evaluateSoccer(game, state, opts, teams, flagged);

  const winner = flagged;
  const loser = game.teams.find(t => t !== winner);
  if (!winner || !loser) return null;
  const clinched = cfg.format === 'series' ? seriesClinched(game, state, winner, loser, opts) : true;
  let champion = clinched && game.isFinalRound;
  if (champion && cfg.vacatedTitles) {                                  // e.g. Louisville 2013: the NCAA vacated the title
    const school = cfg.vacatedTitles[new Date(game.startsAt).getUTCFullYear()];
    if (school && norm(winner.name).startsWith(norm(school))) champion = false;
  }
  return { winner: winner.abbr, loser: loser.abbr, teams, clinched, champion, appearance: game.isAppearance !== false && !game.isConference, conferenceTitle: !!game.isConference };
}

// The record kept for the game that last set a clock, so the team page can show the final score and link the box score:
//   team.games[field] = [espnGameId, "YYYY-MM-DD" (US Eastern date the game started), homeAbbr, homeScore, awayAbbr, awayScore]
// A game that went to a penalty shootout adds the shootout score (home, away) at the end.
export function gameInfo(game) {
  const t = game.teams || [];
  const home = t.find(x => x.home) || t[0], away = t.find(x => x !== home) || t[1];
  if (!home || !away || !game.id) return null;
  const d = etDate(Date.parse(game.startsAt));
  const info = [String(game.id), `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, home.abbr.toUpperCase(), home.score, away.abbr.toUpperCase(), away.score];
  if (home.shootout != null && away.shootout != null && Number.isFinite(home.shootout)) info.push(home.shootout, away.shootout);
  return info.every(x => x === 0 || x) ? info : null;
}

// Apply one game's result to the data. Only ever moves a date FORWARD.
// Returns the list of changes made. All teams/fields from one game share the same timestamp.
export function applyResult(db, teamIdx, game, result, endMs, { rng, nowMs }) {
  const at = stampWithSeconds(endMs, rng, nowMs);
  const changes = [];
  const unknown = [];
  const unknownDetail = [];
  const clocks = ((db.leagues[game.league] || {}).droughts || []).map(d => d.field);   // a league with only two clocks gets only those two
  const vacated = ((LEAGUES[game.league] || {}).vacatedAppearances || {})[new Date(game.startsAt).getUTCFullYear()] || [];   // the NCAA vacated these programs' appearance that year
  for (const rule of RULES) {
    if (clocks.length && !clocks.includes(rule.field)) continue;
    for (const abbr of rule.teams(result)) {
      const team = resolveTeam(teamIdx, game.league, game.teams.find(t => t.abbr === abbr) || { abbr });
      if (!team) {
        unknown.push(abbr);
        const gt = game.teams.find(t => t.abbr === abbr) || {};
        if (!unknownDetail.some(d => d.abbr === abbr)) unknownDetail.push({ abbr, id: gt.id, name: gt.name });
        continue;
      }
      if (rule.field === 'lastAppearance' && team.school && vacated.some(v => norm(v) === norm(team.school))) continue;
      const cur = team[rule.field] ? Date.parse(team[rule.field]) : null;
      if (cur !== null && Date.parse(at) - cur < SAME_GAME_WINDOW_MIN * MIN) continue; // not newer (or same game)
      changes.push({ league: game.league, teamId: team.id, team: team.name, field: rule.field, from: team[rule.field], to: at, gameId: game.id, headline: game.headline });
      team[rule.field] = at;
      const info = gameInfo(game); if (info) (team.games ||= {})[rule.field] = info; else if (team.games) delete team.games[rule.field];
      if (team.approx) { team.approx = team.approx.filter(f => f !== rule.field); if (!team.approx.length) delete team.approx; }   // a live result carries a real end time
    }
  }
  return { changes, unknown, unknownDetail, at };
}
