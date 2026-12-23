import test from 'node:test';
import assert from 'node:assert/strict';
import { runUpdate } from '../src/update.mjs';
import { scoreboardUrl, summaryUrl } from '../src/espn.mjs';
import { etDate } from '../src/time.mjs';

const NOW = Date.parse('2026-05-20T03:30:00Z');             // May 19, 11:30 PM Eastern
const TODAY = etDate(NOW);
const rng = () => 17;                                       // fixed "random" seconds for tests

const team = (lk, abbr, extra = {}) => ({ id: `${lk}-${abbr}`, abbr, name: abbr.toUpperCase(), lastChampionship: null, lastSeriesWin: null, lastAppearance: null, ...extra });
const makeDb = () => ({ schemaVersion: 1, updatedAt: '2026-01-01T00:00:00Z', leagues: {
  nba: { teams: [team('nba', 'ny'), team('nba', 'okc'), team('nba', 'bos')] },
  nhl: { teams: [team('nhl', 'car'), team('nhl', 'vgk')] },
  mlb: { teams: [team('mlb', 'mil'), team('mlb', 'tb'), team('mlb', 'phi')] },
  nfl: { teams: [team('nfl', 'sea'), team('nfl', 'ne'), team('nfl', 'buf')] },
} });
const makeState = () => ({ processed: [], series: {} });

// Build an ESPN-shaped event
function ev({ id, start, type = 3, headline, a, b, winner, seriesWins, bestOf, completed = false, name }) {
  return {
    id, date: start, name: name || headline, season: { year: 2026, type, slug: type === 3 ? 'post-season' : 'regular-season' },
    competitions: [{
      status: { type: { completed: true, state: 'post', name: 'STATUS_FINAL' } },
      notes: [{ headline }],
      competitors: [
        { id: '1', team: { id: '1', abbreviation: a.toUpperCase() }, score: String(winner === a ? 100 : 90), winner: winner === a },
        { id: '2', team: { id: '2', abbreviation: b.toUpperCase() }, score: String(winner === b ? 100 : 90), winner: winner === b },
      ],
      ...(seriesWins ? { series: { type: 'playoff', title: headline, completed, totalCompetitions: bestOf, competitors: [{ id: '1', wins: seriesWins[0] }, { id: '2', wins: seriesWins[1] }] } } : {}),
    }],
  };
}

function feed(boards, summaries = {}) {
  return async url => {
    for (const [u, json] of Object.entries(boards)) if (url === u) return json;
    for (const [u, json] of Object.entries(summaries)) if (url === u) { if (json === 'FAIL') throw new Error('boom'); return json; }
    if (url.includes('/scoreboard')) return { events: [] };
    throw new Error('no summary');
  };
}
const run = (db, state, boards, summaries, extra = {}) => runUpdate({ db, state, fetchJson: feed(boards, summaries), nowMs: NOW, rng, ...extra });
const find = (db, lk, abbr) => db.leagues[lk].teams.find(t => t.abbr === abbr);

test('NBA: a non-clinching series game only resets "appearance" for both teams', async () => {
  const db = makeDb();
  const g = ev({ id: '1', start: '2026-05-19T23:00Z', headline: 'East Finals - Game 1', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [1, 0], bestOf: 7 });
  const { changes } = await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } });
  assert.equal(find(db, 'nba', 'ny').lastAppearance !== null, true);
  assert.equal(find(db, 'nba', 'bos').lastAppearance !== null, true);
  assert.equal(find(db, 'nba', 'ny').lastSeriesWin, null);
  assert.equal(changes.length, 2);
});

test('NBA: the clinching game resets series win for the winner only', async () => {
  const db = makeDb();
  const g = ev({ id: '2', start: '2026-05-19T23:00Z', headline: 'East Finals - Game 4', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [4, 1], bestOf: 7, completed: true });
  await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'nba', 'ny').lastSeriesWin, null);
  assert.equal(find(db, 'nba', 'bos').lastSeriesWin, null);
  assert.equal(find(db, 'nba', 'ny').lastChampionship, null);            // conference finals is not the title
});

test('NBA Finals clincher sets the championship (and series win and appearance), same timestamp', async () => {
  const db = makeDb();
  const g = ev({ id: '3', start: '2026-05-19T23:00Z', headline: 'NBA Finals - Game 5', a: 'ny', b: 'okc', winner: 'ny', seriesWins: [4, 1], bestOf: 7, completed: true });
  await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } });
  const ny = find(db, 'nba', 'ny');
  assert.ok(ny.lastChampionship);
  assert.equal(ny.lastChampionship, ny.lastSeriesWin);
  assert.equal(ny.lastChampionship, ny.lastAppearance);
  assert.equal(find(db, 'nba', 'okc').lastChampionship, null);
  assert.equal(find(db, 'nba', 'okc').lastAppearance, ny.lastAppearance);  // runner-up shares the final whistle
});

test('NBA play-in games never count (season type 5, or "Play-In" in the headline)', async () => {
  const db = makeDb();
  const a = ev({ id: '4', start: '2026-05-19T23:00Z', type: 5, headline: 'East Play-In', a: 'ny', b: 'bos', winner: 'ny' });
  const b = ev({ id: '5', start: '2026-05-19T23:30Z', type: 3, headline: 'West Play-In Tournament', a: 'okc', b: 'bos', winner: 'okc' });
  const { changes } = await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [a, b] } });
  assert.equal(changes.length, 0);
});

test('Regular-season games never count', async () => {
  const db = makeDb();
  const g = ev({ id: '6', start: '2026-05-19T23:00Z', type: 2, headline: 'Regular season', a: 'ny', b: 'bos', winner: 'ny' });
  const { changes } = await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } });
  assert.equal(changes.length, 0);
});

test('MLB wild-card round counts: best-of-3, second win clinches', async () => {
  const db = makeDb();
  const g = ev({ id: '7', start: '2026-05-19T20:00Z', headline: 'AL Wild Card Series - Game 2', a: 'tb', b: 'phi', winner: 'tb', seriesWins: [2, 0], bestOf: 3, completed: true });
  await run(db, makeState(), { [scoreboardUrl('mlb', TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mlb', 'tb').lastSeriesWin, null);
  assert.notEqual(find(db, 'mlb', 'phi').lastAppearance, null);   // loser's drought ends too
  assert.equal(find(db, 'mlb', 'phi').lastSeriesWin, null);
});

test('MLB World Series clincher sets the championship', async () => {
  const db = makeDb();
  const g = ev({ id: '8', start: '2026-05-19T20:00Z', headline: 'World Series - Game 6', a: 'mil', b: 'tb', winner: 'mil', seriesWins: [4, 2], bestOf: 7, completed: true });
  await run(db, makeState(), { [scoreboardUrl('mlb', TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mlb', 'mil').lastChampionship, null);
  assert.equal(find(db, 'mlb', 'tb').lastChampionship, null);
});

test('NFL: any playoff win resets the playoff-win drought; the Super Bowl resets the championship', async () => {
  const db = makeDb();
  const wc = ev({ id: '9', start: '2026-05-19T18:00Z', headline: 'Wild Card Round', a: 'buf', b: 'ne', winner: 'buf' });
  const sb = ev({ id: '10', start: '2026-05-19T23:30Z', headline: 'Super Bowl LX', a: 'sea', b: 'ne', winner: 'sea' });
  await run(db, makeState(), { [scoreboardUrl('nfl', TODAY)]: { events: [wc, sb] } });
  assert.notEqual(find(db, 'nfl', 'buf').lastSeriesWin, null);
  assert.equal(find(db, 'nfl', 'buf').lastChampionship, null);
  assert.notEqual(find(db, 'nfl', 'sea').lastChampionship, null);
});

test('NFL Pro Bowl is ignored', async () => {
  const db = makeDb();
  const g = ev({ id: '11', start: '2026-05-19T23:00Z', headline: 'Pro Bowl Games', a: 'buf', b: 'ne', winner: 'buf' });
  const { changes } = await run(db, makeState(), { [scoreboardUrl('nfl', TODAY)]: { events: [g] } });
  assert.equal(changes.length, 0);
});

test('NHL: series score is remembered between runs when ESPN gives no series info', async () => {
  const db = makeDb(); const state = makeState();
  const game = (id, minute, w) => ev({ id, start: `2026-05-19T20:${minute}Z`, headline: 'Stanley Cup Final - Game', a: 'car', b: 'vgk', winner: w });
  for (const [i, w] of ['car', 'vgk', 'car', 'car'].entries()) {
    await run(db, state, { [scoreboardUrl('nhl', TODAY)]: { events: [game(`n${i}`, `0${i}`, w)] } });
  }
  assert.equal(find(db, 'nhl', 'car').lastChampionship, null);       // 3 wins to 1: not over yet
  assert.equal(find(db, 'nhl', 'car').lastSeriesWin, null);
  await run(db, state, { [scoreboardUrl('nhl', TODAY)]: { events: [game('n5', '55', 'car')] } });
  assert.notEqual(find(db, 'nhl', 'car').lastChampionship, null);    // 4th win ends it
  assert.equal(find(db, 'nhl', 'vgk').lastChampionship, null);
});

test('Running twice does not double-process a game', async () => {
  const db = makeDb(); const state = makeState();
  const g = ev({ id: '12', start: '2026-05-19T23:00Z', headline: 'East Finals - Game 4', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [4, 0], bestOf: 7, completed: true });
  const boards = { [scoreboardUrl('nba', TODAY)]: { events: [g] } };
  const first = await run(db, state, boards);
  const snapshot = JSON.stringify(db);
  const second = await run(db, state, boards);
  assert.ok(first.changes.length > 0);
  assert.equal(second.changes.length, 0);
  assert.equal(JSON.stringify(db), snapshot);
});

test('Uses ESPN wall-clock end time for the minute; seconds are the random value', async () => {
  const db = makeDb();
  const g = ev({ id: '13', start: '2026-05-20T00:00Z', headline: 'East Finals - Game 4', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [4, 0], bestOf: 7, completed: true });
  const summaries = { [summaryUrl('nba', '13')]: { plays: [{ wallclock: '2026-05-20T02:10:00Z' }, { wallclock: '2026-05-20T03:12:44Z' }] } };
  await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } }, summaries);
  assert.equal(find(db, 'nba', 'ny').lastAppearance, '2026-05-20T03:12:17Z');     // minute 03:12 from feed, seconds = rng()
});

test('Without an end time it falls back to a few minutes ago (never the future)', async () => {
  const db = makeDb();
  const g = ev({ id: '14', start: '2026-05-20T00:00Z', headline: 'East Finals - Game 4', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [4, 0], bestOf: 7, completed: true });
  await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } }, { [summaryUrl('nba', '14')]: 'FAIL' });
  const at = Date.parse(find(db, 'nba', 'ny').lastAppearance);
  assert.ok(at <= NOW && NOW - at < 6 * 60000, `fallback time ${new Date(at).toISOString()} should be within 6 minutes before now`);
});

test('A result within 90 minutes of the stored time is treated as the same game and left alone', async () => {
  const db = makeDb();
  find(db, 'nba', 'ny').lastAppearance = '2026-05-20T03:00:09Z';        // hand-entered earlier
  const g = ev({ id: '15', start: '2026-05-20T00:00Z', headline: 'East Finals - Game 4', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [3, 1], bestOf: 7 });
  await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } }, { [summaryUrl('nba', '15')]: { plays: [{ wallclock: '2026-05-20T03:12:00Z' }] } });
  assert.equal(find(db, 'nba', 'ny').lastAppearance, '2026-05-20T03:00:09Z');
});

test('Dates only move forward', async () => {
  const db = makeDb();
  find(db, 'nba', 'ny').lastAppearance = '2026-06-30T03:00:09Z';
  const g = ev({ id: '16', start: '2026-05-20T00:00Z', headline: 'East Finals - Game 4', a: 'ny', b: 'bos', winner: 'ny', seriesWins: [3, 1], bestOf: 7 });
  await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } });
  assert.equal(find(db, 'nba', 'ny').lastAppearance, '2026-06-30T03:00:09Z');
});

test('Unknown ESPN team abbreviation is reported, not crashed on', async () => {
  const db = makeDb();
  const g = ev({ id: '17', start: '2026-05-19T23:00Z', headline: 'East Finals - Game 1', a: 'ny', b: 'zzz', winner: 'ny', seriesWins: [1, 0], bestOf: 7 });
  const { warnings } = await run(db, makeState(), { [scoreboardUrl('nba', TODAY)]: { events: [g] } });
  assert.ok(warnings.some(w => w.includes('zzz')));
  assert.notEqual(find(db, 'nba', 'ny').lastAppearance, null);
});

test('A feed failure for one league does not stop the others', async () => {
  const db = makeDb();
  const g = ev({ id: '18', start: '2026-05-19T18:00Z', headline: 'Wild Card Round', a: 'buf', b: 'ne', winner: 'buf' });
  const fetchJson = async url => { if (url.includes('/basketball/')) throw new Error('ESPN down'); if (url === scoreboardUrl('nfl', TODAY)) return { events: [g] }; return { events: [] }; };
  const { warnings } = await runUpdate({ db, state: makeState(), fetchJson, nowMs: NOW, rng });
  assert.ok(warnings.some(w => w.includes('nba')));
  assert.notEqual(find(db, 'nfl', 'buf').lastSeriesWin, null);
});

test('Safety brake: refuses an unexpectedly large batch of changes', async () => {
  const db = makeDb();
  db.leagues.nfl.teams = Array.from({ length: 80 }, (_, i) => team('nfl', `t${i}`));
  const events = Array.from({ length: 40 }, (_, i) => ev({ id: `x${i}`, start: '2026-05-19T18:00Z', headline: 'Wild Card Round', a: `t${2 * i}`, b: `t${2 * i + 1}`, winner: `t${2 * i}` }));
  await assert.rejects(() => run(db, makeState(), { [scoreboardUrl('nfl', TODAY)]: { events } }), /Refusing to apply/);
});

test('Teams are matched by alias or by name when ESPN uses a different abbreviation', async () => {
  const db = makeDb();
  db.leagues.mlb.teams.push(team('mlb', 'cws', { name: 'Chicago White Sox', espn: 'chw' }), team('mlb', 'njx', { name: 'Name Match Club' }));
  const mkEv = (id, a, aName, b, bName) => {
    const e = ev({ id, start: '2026-05-19T20:00Z', headline: 'AL Wild Card Series - Game 2', a, b, winner: a, seriesWins: [2, 0], bestOf: 3, completed: true });
    e.competitions[0].competitors[0].team.displayName = aName; e.competitions[0].competitors[1].team.displayName = bName; return e;
  };
  const e1 = mkEv('al1', 'chw', 'Chicago White Sox', 'tb', 'Tampa Bay Rays');          // alias: espn "chw" vs our "cws"
  const e2 = mkEv('al2', 'zzq', 'Name Match Club', 'phi', 'Philadelphia Phillies');    // matched by name only
  const { warnings } = await run(db, makeState(), { [scoreboardUrl('mlb', TODAY)]: { events: [e1, e2] } });
  assert.notEqual(find(db, 'mlb', 'cws').lastSeriesWin, null);
  assert.notEqual(find(db, 'mlb', 'njx').lastSeriesWin, null);
  assert.equal(warnings.filter(w => w.includes('not found')).length, 0);
});
