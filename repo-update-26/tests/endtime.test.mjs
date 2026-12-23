import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupEndDetail } from '../src/espn.mjs';

const NOW = Date.parse('2026-12-19T00:00:00Z');
const run = (game, plays) => lookupEndDetail(async () => ({ plays }), game, NOW);
const iso = d => d?.endMs ? new Date(d.endMs).toISOString().replace('.000Z', 'Z') : null;

test('NFL Super Bowl pattern: an "end game" entry early in the game is NOT the end; the last kneel-down is', async () => {
  const game = { id: 's', league: 'nfl', startsAt: '2025-02-09T23:30:00Z' };               // 6:30 PM ET kickoff
  const d = await run(game, [
    { text: 'END GAME', wallclock: '2025-02-09T23:59:02Z' },                                // ~6:59 PM: matched the old code by mistake
    { text: 'Touchdown', wallclock: '2025-02-10T03:10:00Z' },
    { text: 'K.Pickett kneels to KC 46 for -2 yards.', wallclock: '2025-02-10T03:15:28Z' },
    { text: 'K.Pickett kneels to KC 47 for -1 yards.', wallclock: '2025-02-10T03:16:09Z' },
    { text: 'K.Pickett kneels to KC 48 for -1 yards.', wallclock: '2025-02-10T03:16:48Z' },
  ]);
  assert.equal(iso(d), '2025-02-10T03:16:48Z');
  assert.equal(d.method, 'latest play');
});

test('NFL Lions pattern: a bulk-stamped cluster an hour after the last real play is ignored', async () => {
  const game = { id: 'l', league: 'nfl', startsAt: '2025-01-19T01:00:00Z' };               // 8:00 PM ET kickoff
  const real = [{ text: 'Pass complete', wallclock: '2025-01-19T04:19:10Z' }, { text: 'Kneel', wallclock: '2025-01-19T04:20:31Z' }];
  const bulk = ['Official Timeout at 12:04.', 'Official Timeout at 07:31.', 'Official Timeout at 05:01.', 'Timeout #1 by DET at 04:08.'].map(text => ({ text, wallclock: '2025-01-19T05:12:04Z' }));
  const d = await run(game, [...real, ...bulk]);
  assert.equal(iso(d), '2025-01-19T04:20:31Z');
  assert.match(d.method, /ignored 4 bulk-stamped/);
});

test('NFL: an "END GAME" entry next to the last play is used', async () => {
  const game = { id: 'c', league: 'nfl', startsAt: '2026-01-12T01:15:00Z' };
  const d = await run(game, [
    { text: 'D.Maye kneels to LAC 43 for -1 yards.', wallclock: '2026-01-12T04:04:15Z' },
    { text: 'END GAME', wallclock: '2026-01-12T04:04:44Z' },
    { text: 'D.Maye kneels to LAC 44 for -1 yards.', wallclock: '2026-01-12T04:04:44Z' },
  ]);
  assert.equal(iso(d), '2026-01-12T04:04:44Z');
  assert.equal(d.method, 'end-of-game play');
});

test('MLB: the final out logs several entries at the same instant; that is a normal ending, not a bulk stamp', async () => {
  const game = { id: 'm', league: 'mlb', startsAt: '2026-09-30T21:00:00Z' };
  const t = '2026-10-01T00:16:33Z';
  const d = await run(game, [
    { text: 'Pitch 7 : Ball', wallclock: '2026-10-01T00:16:03Z' },
    { text: 'Pitch 8 : Strike 3 Swinging', wallclock: t }, { text: 'Smith struck out swinging.', wallclock: t },
    { text: 'End Batter/Pitcher', wallclock: t }, { text: 'End of the 9th inning', wallclock: t },
  ]);
  assert.equal(iso(d), t);
});

test('NBA and NHL: "End of Game" / "Game End" entries are used, but period endings are not', async () => {
  const nba = await run({ id: 'n', league: 'nba', startsAt: '2026-05-18T00:00:00Z' }, [
    { text: 'End of the 3rd Quarter', wallclock: '2026-05-18T01:40:00Z' },
    { text: 'End of the 4th Quarter', wallclock: '2026-05-18T02:47:35Z' },
    { text: 'End of Game', wallclock: '2026-05-18T02:47:38Z' },
  ]);
  assert.equal(iso(nba), '2026-05-18T02:47:38Z');
  const nhl = await run({ id: 'h', league: 'nhl', startsAt: '2026-05-18T23:30:00Z' }, [
    { text: 'End of 2nd Period', wallclock: '2026-05-19T01:00:00Z' },
    { text: 'End of OT', wallclock: '2026-05-19T02:49:59Z' },
    { text: 'Game End', wallclock: '2026-05-19T02:49:59Z' },
  ]);
  assert.equal(iso(nhl), '2026-05-19T02:49:59Z');
});
