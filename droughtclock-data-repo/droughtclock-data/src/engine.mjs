import { LEAGUES, SAME_GAME_WINDOW_MIN } from './config.mjs';
import { RULES } from './rules.mjs';
import { MIN, stampWithSeconds } from './time.mjs';

export function indexTeams(db) {
  const m = new Map();
  for (const [lk, L] of Object.entries(db.leagues)) for (const t of L.teams) m.set(`${lk}:${t.abbr}`, t);
  return m;
}

// Work out what a finished playoff game means: who won, did it end a series, did it win the title.
// `state.series` remembers series scores so we can tell when a series is clinched.
export function evaluateGame(game, state, opts = {}) {
  const cfg = LEAGUES[game.league];
  const winner = game.teams.find(t => t.winner);
  const loser = game.teams.find(t => t !== winner);
  if (!winner || !loser) return null;

  let clinched = true;
  if (cfg.format === 'series') {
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
    clinched = bestOf
      ? (wins[winner.abbr] || 0) >= Math.floor(bestOf / 2) + 1
      : !!(opts.trustSnapshot && game.series?.completed);
  }
  return { winner: winner.abbr, loser: loser.abbr, clinched, champion: clinched && game.isFinalRound };
}

// Apply one game's result to the data. Only ever moves a date FORWARD.
// Returns the list of changes made. All teams/fields from one game share the same timestamp.
export function applyResult(db, teamIdx, game, result, endMs, { rng, nowMs }) {
  const at = stampWithSeconds(endMs, rng, nowMs);
  const changes = [];
  const unknown = [];
  for (const rule of RULES) {
    for (const abbr of rule.teams(result)) {
      const team = teamIdx.get(`${game.league}:${abbr}`);
      if (!team) { unknown.push(abbr); continue; }
      const cur = team[rule.field] ? Date.parse(team[rule.field]) : null;
      if (cur !== null && Date.parse(at) - cur < SAME_GAME_WINDOW_MIN * MIN) continue; // not newer (or same game)
      changes.push({ league: game.league, teamId: team.id, team: team.name, field: rule.field, from: team[rule.field], to: at, gameId: game.id, headline: game.headline });
      team[rule.field] = at;
    }
  }
  return { changes, unknown, at };
}
