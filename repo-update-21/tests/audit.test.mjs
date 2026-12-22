import test from 'node:test';
import assert from 'node:assert/strict';
import { runAudit, renderReport } from '../src/audit.mjs';
import { scoreboardUrl, summaryUrl } from '../src/espn.mjs';

const team = (abbr, extra = {}) => ({ id: `nba-${abbr}`, abbr, name: abbr.toUpperCase(), lastChampionship: null, lastSeriesWin: null, lastAppearance: null, ...extra });
const ev = (id, start, headline, a, b, w, wins, completed) => ({
  id, date: start, name: headline, season: { year: 2026, type: 3, slug: 'post-season' },
  competitions: [{ status: { type: { completed: true } }, notes: [{ headline }],
    competitors: [{ id: '1', team: { id: '1', abbreviation: a.toUpperCase() }, score: w === a ? '100' : '90', winner: w === a }, { id: '2', team: { id: '2', abbreviation: b.toUpperCase() }, score: w === b ? '100' : '90', winner: w === b }],
    series: { totalCompetitions: 7, completed, competitors: [{ id: '1', wins: wins[0] }, { id: '2', wins: wins[1] }] } }],
});

test('audit flags a wrong site date, accepts a right one, and notes ESPN teams it cannot match', async () => {
  // NY sweeps BOS (games May 10-13, 7 PM ET starts); the clincher ends around 9:30 PM ET May 13 = 01:30 UTC May 14
  const games = ['1', '2', '3', '4'].map((n, i) => ev(`g${n}`, `2026-05-${10 + i}T23:00Z`, `East Finals - Game ${n}`, 'ny', 'bos', 'ny', [i + 1, 0], i === 3));
  games.push(ev('gz', '2026-05-12T23:00Z', 'West Finals - Game 1', 'ny', 'zzz', 'ny', [1, 0], false));
  const db = { leagues: { nba: { teams: [
    team('ny',  { lastSeriesWin: '2026-05-14T01:30:00Z', lastAppearance: '2026-05-14T01:30:00Z' }),   // right (within tolerance)
    team('bos', { lastAppearance: '2026-04-20T01:00:00Z' }),                                             // wrong: feed says mid-May
  ] } } };
  const fetchJson = async url => {
    for (const g of games) { const d = g.date.slice(0, 10).replaceAll('-', ''); if (url === scoreboardUrl('nba', d)) return { events: games.filter(x => x.date.startsWith(g.date.slice(0, 10))) }; }
    return { events: [] };
  };
  const out = await runAudit({ db, fetchJson, years: [2026], nowMs: Date.parse('2026-12-19T00:00:00Z') });
  assert.ok(out.report.mismatches.some(r => r.team === 'BOS' && r.field === 'lastAppearance'));
  assert.ok(!out.report.mismatches.some(r => r.team === 'NY'));
  assert.ok([...out.report.unknownTeams].some(t => t.includes('zzz')));
  assert.match(renderReport(out, { nowMs: Date.parse('2026-12-19T00:00:00Z'), years: [2026] }), /BOS/);
});

test('audit --apply fixes a wrong date using ESPN\'s game clock, and refuses to guess when there is none', async () => {
  const games = [ev('a1', '2026-05-10T23:00Z', 'East Finals - Game 1', 'ny', 'bos', 'ny', [1, 0], false)];
  const mk = () => ({ leagues: { nba: { teams: [team('ny', { lastAppearance: '2026-05-11T02:38:00Z' }), team('bos', { lastAppearance: '2025-01-01T00:00:00Z' })] } } });
  const clock = { [summaryUrl('nba', 'a1')]: { plays: [{ wallclock: '2026-05-11T02:41:09Z' }] } };
  const fetchWith = withClock => async url => url === scoreboardUrl('nba', '20260510') ? { events: games } : (withClock && clock[url]) || { events: [] };

  const withClock = mk();
  const out = await runAudit({ db: withClock, fetchJson: fetchWith(true), years: [2026], nowMs: Date.parse('2026-12-19T00:00:00Z'), apply: true });
  assert.ok(withClock.leagues.nba.teams[1].lastAppearance.startsWith('2026-05-11T02:41:'));   // BOS minute comes from the clock
  // NY was already within 6 minutes, but it shares this game with BOS, so both get the same new stamp
  assert.equal(withClock.leagues.nba.teams[0].lastAppearance, withClock.leagues.nba.teams[1].lastAppearance);
  assert.equal(out.report.clockFound, 1);

  const noClock = mk();
  const out2 = await runAudit({ db: noClock, fetchJson: fetchWith(false), years: [2026], nowMs: Date.parse('2026-12-19T00:00:00Z'), apply: true });
  assert.equal(noClock.leagues.nba.teams[1].lastAppearance, '2025-01-01T00:00:00Z');          // not changed: no way to know the minute
  assert.equal(out2.report.skippedApply.length, 1);
});

test('audit minute check: a value 2 hours off is caught when ESPN has the game clock', async () => {
  const games = [ev('b1', '2026-05-10T23:00Z', 'East Finals - Game 1', 'ny', 'bos', 'ny', [1, 0], false)];
  const db = { leagues: { nba: { teams: [team('ny', { lastAppearance: '2026-05-11T04:45:00Z' }), team('bos', { lastAppearance: '2026-05-11T02:41:00Z' })] } } };
  const fetchJson = async url => url === scoreboardUrl('nba', '20260510') ? { events: games } : url === summaryUrl('nba', 'b1') ? { plays: [{ wallclock: '2026-05-11T02:41:09Z' }] } : { events: [] };
  const out = await runAudit({ db, fetchJson, years: [2026], nowMs: Date.parse('2026-12-19T00:00:00Z') });
  assert.ok(out.report.mismatches.some(r => r.team === 'NY' && /later than ESPN/.test(r.note)));   // 04:45 vs real 02:41
  assert.equal(out.report.okVerified, 1);                                                          // BOS verified to the minute
});

test('team list check reports ESPN teams that do not match yours', async () => {
  const db = { leagues: { nba: { teams: [team('ny'), team('bos')] } } };
  const fetchJson = async url => url.includes('/teams') ? { sports: [{ leagues: [{ teams: [{ team: { abbreviation: 'NY', displayName: 'NY' } }, { team: { abbreviation: 'XYZ', displayName: 'Mystery Team' } }] }] }] } : { events: [] };
  const out = await runAudit({ db, fetchJson, years: [2026], nowMs: Date.parse('2026-12-19T00:00:00Z') });
  assert.ok(out.report.teamCheck.some(x => x.includes('Mystery Team')));
  assert.ok(out.report.teamCheck.some(x => x.includes('"BOS"')));      // yours, missing from ESPN
});

test('end time prefers the "End of Game" entry and ignores stray late timestamps', async () => {
  const { lookupEndDetail } = await import('../src/espn.mjs');
  const game = { id: 'z1', league: 'nfl', startsAt: '2026-01-10T01:00:00Z' };       // NFL: longest plausible game is 300 min
  const summary = { plays: [
    { text: 'Touchdown', wallclock: '2026-01-10T03:50:00Z' },
    { text: 'END GAME', wallclock: '2026-01-10T04:15:30Z' },
    { text: 'Post-game stat note', wallclock: '2026-01-10T04:40:00Z' },              // after the end: must not win
    { text: 'Late data fix', wallclock: '2026-01-10T09:00:00Z' },                    // 8 hours in: ignored as implausible
  ] };
  const d = await lookupEndDetail(async () => summary, game, Date.parse('2026-01-11T00:00:00Z'));
  assert.equal(new Date(d.endMs).toISOString(), '2026-01-10T04:15:30.000Z');
  assert.equal(d.method, 'end-of-game play');
  assert.ok(d.tail.length > 0);
  // with no "End of Game" entry it falls back to the latest plausible play
  const d2 = await lookupEndDetail(async () => ({ plays: [{ text: 'Final out', wallclock: '2026-01-10T03:00:00Z' }] }), game, Date.parse('2026-01-11T00:00:00Z'));
  assert.equal(d2.method, 'latest play');
});

test('audit --apply: fixes every disagreement by default; --min-gap leaves smaller ones alone; one shared timestamp per game', async () => {
  const games = [ev('c1', '2026-05-10T23:00Z', 'East Finals - Game 1', 'ny', 'bos', 'ny', [1, 0], false)];
  const mk = () => ({ leagues: { nba: { teams: [team('ny', { lastAppearance: '2026-05-11T02:10:00Z' }), team('bos', { lastAppearance: '2026-05-11T02:10:00Z' })] } } });
  const fetchJson = async url => url === scoreboardUrl('nba', '20260510') ? { events: games } : url === summaryUrl('nba', 'c1') ? { plays: [{ text: 'End of Game', wallclock: '2026-05-11T02:41:00Z' }] } : { events: [] };
  const at = Date.parse('2026-12-19T00:00:00Z');
  const a = mk();   // both teams are 31 minutes off
  const out = await runAudit({ db: a, fetchJson, years: [2026], nowMs: at, apply: true, minGapMin: 45 });
  assert.equal(a.leagues.nba.teams[0].lastAppearance, '2026-05-11T02:10:00Z');      // 31 min < 45: left for review
  assert.equal(out.report.leftForReview.length, 2);
  const b = mk();
  await runAudit({ db: b, fetchJson, years: [2026], nowMs: at, apply: true });
  assert.ok(b.leagues.nba.teams[0].lastAppearance.startsWith('2026-05-11T02:41'));
  assert.equal(b.leagues.nba.teams[0].lastAppearance, b.leagues.nba.teams[1].lastAppearance);   // same game, same stamp
});

test('audit never touches a value newer than the replayed seasons (e.g. written later by the live updater)', async () => {
  const games = [ev('d1', '2026-05-10T23:00Z', 'East Finals - Game 1', 'ny', 'bos', 'ny', [1, 0], false)];
  const db = { leagues: { nba: { teams: [team('ny', { lastAppearance: '2027-05-01T02:00:00Z' }), team('bos', { lastAppearance: '2026-05-11T02:41:30Z' })] } } };
  const fetchJson = async url => url === scoreboardUrl('nba', '20260510') ? { events: games } : url === summaryUrl('nba', 'd1') ? { plays: [{ text: 'End of Game', wallclock: '2026-05-11T02:41:00Z' }] } : { events: [] };
  const out = await runAudit({ db, fetchJson, years: [2026], nowMs: Date.parse('2027-06-01T00:00:00Z'), apply: true });
  assert.equal(db.leagues.nba.teams[0].lastAppearance, '2027-05-01T02:00:00Z');
  assert.equal(out.report.mismatches.length, 0);
});
