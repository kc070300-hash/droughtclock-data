import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEAGUES } from '../src/config.mjs';
import { normalizeEvent, countsAsPlayoffGame, teamsUrl } from '../src/espn.mjs';
import { evaluateGame } from '../src/engine.mjs';
import { runSync } from '../src/sync.mjs';
import { applySeed, championSeed, applyLastYear, lastYearSeed } from '../src/titles.mjs';

const KEYS = ['ncaaw', 'ncaawv', 'ncaamh', 'ncaawh', 'ncaabsb', 'ncaasb', 'ncaams', 'ncaaws'];
const hist = f => JSON.parse(fs.readFileSync(new URL(`../data/history/${f}`, import.meta.url), 'utf8'));
const ev = (lk, { id = 1, date = '2026-04-05T22:00:00Z', headline = '', type = 3, slug, a = 'AAA', b = 'BBB', sa = 3, sb = 1, aName = 'Team A', bName = 'Team B' }) => normalizeEvent(lk, {
  id: String(id), date, name: `${bName} at ${aName}`, shortName: `${b} @ ${a}`,
  season: { year: 2026, type, slug: slug || (type === 3 ? 'post-season' : 'regular-season') },
  status: { type: { completed: true } },
  competitions: [{ status: { type: { completed: true } }, notes: headline ? [{ headline }] : [],
    competitors: [
      { id: '1', homeAway: 'home', team: { id: '1', abbreviation: a, displayName: aName }, score: String(sa), winner: sa > sb },
      { id: '2', homeAway: 'away', team: { id: '2', abbreviation: b, displayName: bName }, score: String(sb), winner: sb > sa },
    ] }],
});

test('Every other-college sport has settings, two clocks, a sport name and its saved lists', () => {
  for (const k of KEYS) {
    const c = LEAGUES[k];
    assert.ok(c && c.meta && c.meta.sport && c.meta.droughts.length === 2, k);
    assert.deepEqual(c.meta.droughts.map(d => d.field), ['lastChampionship', 'lastAppearance'], k);
    for (const s of c.seed) assert.doesNotThrow(() => hist(s.file), `${k}: ${s.file}`);
    assert.ok(hist(`${k}-appearances.json`).schools.length > 20 && hist(`${k}-champions.json`).champions.length > 4, k);
  }
});

test("Women's basketball: the NCAA tournament (id 22) counts, the WNIT does not; the 2005 label is the title game", () => {
  const e = (o) => { const g = ev('ncaaw', { headline: "NCAA Women's Basketball Championship - National Championship", ...o }); return g; };
  const ok = normalizeEvent('ncaaw', { ...JSON.parse(JSON.stringify({})), id: '9', date: '2026-04-05T22:00:00Z', name: 'x', season: { type: 3, slug: 'post-season' }, tournamentId: '22', status: { type: { completed: true } },
    competitions: [{ tournamentId: '22', status: { type: { completed: true } }, notes: [{ headline: "NCAA Women's Basketball Championship - National Championship" }], competitors: [
      { id: '1', homeAway: 'home', team: { id: '1', abbreviation: 'UCLA', displayName: 'UCLA Bruins' }, score: '79', winner: true }, { id: '2', homeAway: 'away', team: { id: '2', abbreviation: 'SC', displayName: 'South Carolina Gamecocks' }, score: '51' }] }] });
  assert.equal(countsAsPlayoffGame(ok), true); assert.equal(ok.isFinalRound, true);
  const wnit = normalizeEvent('ncaaw', { id: '8', date: '2026-04-01T22:00:00Z', name: 'x', season: { type: 3, slug: 'post-season' }, status: { type: { completed: true } },
    competitions: [{ tournamentId: '37', status: { type: { completed: true } }, notes: [{ headline: "WNIT - Championship Game" }], competitors: [
      { id: '1', homeAway: 'home', team: { id: '1', abbreviation: 'AAA', displayName: 'A' }, score: '60', winner: true }, { id: '2', homeAway: 'away', team: { id: '2', abbreviation: 'BBB', displayName: 'B' }, score: '50' }] }] });
  assert.equal(countsAsPlayoffGame(wnit), false);
  assert.equal(e({ headline: 'CHAMPIONSHIP AT INDIANAPOLIS IN' }).isFinalRound, true);
  assert.equal(e({ headline: 'FINAL FOUR AT INDIANAPOLIS IN' }).isFinalRound, false);
});

test("Volleyball: tournament games are filed as regular season on ESPN, the label decides; only the plain label is the final", () => {
  const r1 = ev('ncaawv', { type: 2, headline: "NCAA Women's Volleyball Championship - First Round" });
  const fin = ev('ncaawv', { type: 2, headline: "NCAA Women's Volleyball Championship" });
  const conf = ev('ncaawv', { type: 2, headline: 'Big Ten Tournament - Final' });
  assert.equal(countsAsPlayoffGame(r1), true); assert.equal(r1.isFinalRound, false);
  assert.equal(countsAsPlayoffGame(fin), true); assert.equal(fin.isFinalRound, true);
  assert.equal(countsAsPlayoffGame(conf), false);
});

test('Hockey: NCAA tournament labels count; conference tournaments (regular-season type) do not', () => {
  const frozen = ev('ncaawh', { headline: "NCAA Women's Ice Hockey Championship - Frozen Four" });
  const fin = ev('ncaawh', { headline: "NCAA Women's Ice Hockey Championship" });
  const wcha = ev('ncaawh', { type: 2, headline: 'WCHA - Final' });
  assert.equal(countsAsPlayoffGame(frozen), true); assert.equal(frozen.isFinalRound, false);
  assert.equal(fin.isFinalRound, true); assert.equal(countsAsPlayoffGame(wcha), false);
  const m = ev('ncaamh', { headline: "NCAA Men's Hockey Championship - Regional Final" }), mf = ev('ncaamh', { headline: "NCAA Men's Hockey National Championship" });
  assert.equal(countsAsPlayoffGame(m), true); assert.equal(m.isFinalRound, false); assert.equal(mf.isFinalRound, true);
});

test('Baseball: the College World Series final is a best-of-three; regionals do not count; the title comes with the second win', () => {
  const regional = ev('ncaabsb', { type: 3, slug: 'regionals', headline: 'NCAA Baseball Championship - Gainesville Regional' });
  assert.equal(countsAsPlayoffGame(regional), false);
  const g1 = ev('ncaabsb', { id: 11, date: '2026-06-20T23:00:00Z', slug: 'championship-series', type: 6, headline: "Men's College World Series Championship Final - Game 1" });
  const g2 = ev('ncaabsb', { id: 12, date: '2026-06-21T23:00:00Z', slug: 'championship-series', type: 6, headline: "Men's College World Series Championship Final - Game 2" });
  assert.equal(countsAsPlayoffGame(g1), true); assert.equal(g1.series.bestOf, 3); assert.equal(g1.isFinalRound, true);
  const state = { series: {} };
  assert.equal(evaluateGame(g1, state, {}).champion, false);
  const r2 = evaluateGame(g2, state, {});
  assert.equal(r2.champion, true); assert.equal(r2.winner, 'aaa'); assert.equal(r2.appearance, true);
  const bracket = ev('ncaabsb', { type: 5, headline: "Men's College World Series - Game 4" });
  assert.equal(countsAsPlayoffGame(bracket), true); assert.equal(bracket.series.bestOf, 1);
});

test('Softball: Women\'s College World Series counts, super regionals do not', () => {
  const sr = ev('ncaasb', { type: 4, slug: 'super-regionals', headline: 'NCAA Softball Championship - Austin Super Regional - Game 2' });
  const f = ev('ncaasb', { type: 6, slug: 'championship-series', headline: "Women's College World Series Championship Finals - Game 1" });
  assert.equal(countsAsPlayoffGame(sr), false); assert.equal(countsAsPlayoffGame(f), true); assert.equal(f.series.bestOf, 3);
});

test('Soccer: no round labels on ESPN, so any game in the tournament window counts; a penalty shootout decides a drawn game', () => {
  const g = ev('ncaaws', { type: 13340, slug: 'first-round', date: '2026-11-15T19:00:00Z', sa: 1, sb: 1 });
  assert.equal(countsAsPlayoffGame(g), true);
  const reg = ev('ncaaws', { type: 13340, slug: 'regular-season', date: '2026-09-15T19:00:00Z' });
  assert.equal(countsAsPlayoffGame(reg), false);
  assert.equal(LEAGUES.ncaaws.format, 'soccer');
});

const espnTeams = rows => ({ sports: [{ leagues: [{ teams: rows.map(([id, abbr, name, location]) => ({ team: { id, abbreviation: abbr, displayName: name, location, logos: [{ href: 'x' }] } })) }] }] });
test('Sync: baseball keeps only schools that play Division I basketball, copies the conference and tags the sport', async () => {
  const db = { leagues: { ncaab: { teams: [{ id: 'ncaab-lsu', school: 'LSU', division: 'SEC' }, { id: 'ncaab-mia', school: 'Miami', division: 'ACC' }] }, ncaaw: { teams: [] } } };
  const feed = { [teamsUrl('ncaabsb')]: espnTeams([['99', 'lsu', 'LSU Tigers', 'LSU'], ['98', 'mia', 'Miami Hurricanes', 'Miami'], ['97', 'sml', 'Small College Owls', 'Small College']]) };
  const { lines } = await runSync({ db, fetchJson: async u => { if (u in feed) return feed[u]; throw new Error('404'); }, leagues: ['ncaabsb'] });
  const L = db.leagues.ncaabsb;
  assert.equal(L.teams.length, 2); assert.equal(L.status, 'soon');
  assert.equal(L.teams.find(t => t.abbr === 'lsu').division, 'SEC'); assert.equal(L.teams[0].sport, 'Baseball');
  assert.match(lines[0], /1 smaller-division/);
  assert.deepEqual(L.droughts.map(d => d.field), ['lastChampionship', 'lastAppearance']);
});
test('Sync: baseball without the basketball lists says what to run first', async () => {
  const db = { leagues: {} };
  const { lines } = await runSync({ db, fetchJson: async () => espnTeams([['1', 'a', 'A', 'A']]), leagues: ['ncaabsb'] });
  assert.match(lines[0], /run Sync teams for ncaab and ncaaw/); assert.equal(db.leagues.ncaabsb, undefined);
});
test('Sync: a clock added to an existing league (football conference title) is added to every team', async () => {
  const db = { leagues: { ncaaf: { name: 'College Football', short: 'NCAAF', group: 'college', layout: 'table', status: 'live',
    droughts: LEAGUES.ncaaf.meta.droughts.slice(0, 2).map(d => ({ ...d })), teams: [{ id: 'ncaaf-iu', abbr: 'iu', espnId: '84', name: 'Indiana Hoosiers', school: 'Indiana', logo: 'x', division: 'Big Ten', lastChampionship: null, lastAppearance: '2026-01-01T00:00:00Z' }] } } };
  const standings = { children: [{ name: 'Big Ten', standings: { entries: Array.from({ length: 3 }, (_, i) => ({ team: { id: i ? String(200 + i) : '84', abbreviation: i ? `t${i}` : 'IU', displayName: i ? `Team ${i}` : 'Indiana Hoosiers', location: i ? `Team ${i}` : 'Indiana' } })) } }] };
  const cfg = LEAGUES.ncaaf; const keep = cfg.minTeams; cfg.minTeams = 1;
  try { await runSync({ db, fetchJson: async u => { if (u.includes('/standings')) return standings; throw new Error('404'); }, leagues: ['ncaaf'] }); } finally { cfg.minTeams = keep; }
  assert.equal(db.leagues.ncaaf.droughts.length, 3);
  assert.equal(db.leagues.ncaaf.teams[0].lastConference, null); assert.equal(db.leagues.ncaaf.teams[0].lastAppearance, '2026-01-01T00:00:00Z');
});

test('Saved lists: the estimate date uses the sport\'s own month and day, never overwrites a newer date, and flags the estimate', () => {
  const db = { leagues: { ncaaws: { teams: [{ id: 'a', name: 'Stanford Cardinal', school: 'Stanford', lastAppearance: null, lastChampionship: null }, { id: 'b', name: 'Florida State Seminoles', school: 'Florida State', lastAppearance: '2026-11-20T01:00:00Z' }] } } };
  const apps = hist('ncaaws-appearances.json');
  const r = applyLastYear(db, 'ncaaws', lastYearSeed(apps), 'lastAppearance', LEAGUES.ncaaws.schoolAliases, apps.through, apps.monthDay);
  assert.equal(db.leagues.ncaaws.teams[0].lastAppearance, '2024-11-10T00:00:00Z'); assert.deepEqual(db.leagues.ncaaws.teams[0].approx, ['lastAppearance']);
  assert.equal(db.leagues.ncaaws.teams[1].lastAppearance, '2026-11-20T01:00:00Z');
  const t = applySeed(db, 'ncaaws', championSeed(hist('ncaaws-champions.json')), 'lastChampionship', {});
  assert.equal(db.leagues.ncaaws.teams[0].lastChampionship, '2019-12-01T00:00:00Z');
  assert.ok(r.changes.length === 1 && t.changes.length >= 1);
});

import { runAudit } from '../src/audit.mjs';
import { scoreboardUrl } from '../src/espn.mjs';
test("Soccer audit: the bracket is rebuilt backwards from the last game; other games in the window do not count; nothing is credited without a Division I opponent", async () => {
  const mk = (id, date, a, b, sa, sb) => ({ id, date, name: `${a} v ${b}`, season: { type: 14226, slug: '2026-ncaa-division-i-women' }, status: { type: { completed: true } },
    competitions: [{ status: { type: { completed: true } }, competitors: [
      { id: a, homeAway: 'home', team: { id: a, abbreviation: `T${a}`, displayName: `Team ${a}` }, score: String(sa) }, { id: b, homeAway: 'away', team: { id: b, abbreviation: `T${b}`, displayName: `Team ${b}` }, score: String(sb) }] }] });
  const games = [
    mk('s1', '2026-12-04T23:00Z', '1', '2', 2, 0), mk('s2', '2026-12-04T23:00Z', '3', '4', 1, 0), mk('f', '2026-12-07T23:00Z', '1', '3', 1, 0),     // the bracket: 1 beats 2, 3 beats 4, 1 beats 3
    mk('j1', '2026-11-09T20:00Z', '1', '5', 3, 0), mk('j2', '2026-12-02T20:00Z', '5', '6', 2, 1),                                                   // 1 v 5 is 28 days before the final; 5 v 6 is not on the path
    mk('j3', '2026-12-05T20:00Z', '7', '99', 1, 0),                                                                                                  // 99 is not a Division I school
  ];
  const db = { leagues: { ncaaws: { name: 'x', droughts: LEAGUES.ncaaws.meta.droughts, teams: ['1', '2', '3', '4', '5', '6', '7'].map(n => ({ id: `ncaaws-${n}`, abbr: `t${n}`, espnId: n, name: `Team ${n}`, lastChampionship: null, lastAppearance: null })) } } };
  const byDay = {}; for (const g of games) (byDay[g.date.slice(0, 10).replaceAll('-', '')] ||= []).push(g);
  const fetchJson = async url => { for (const [d, evs] of Object.entries(byDay)) if (url === scoreboardUrl('ncaaws', d)) return { events: evs }; return { events: [] }; };
  const out = await runAudit({ db, fetchJson, years: [2026], leagues: ['ncaaws'], nowMs: Date.parse('2026-12-21T00:00:00Z'), apply: true, allowEstimates: true });
  const T = n => db.leagues.ncaaws.teams.find(t => t.espnId === n);
  assert.ok(T('1').lastChampionship && !T('3').lastChampionship);
  for (const n of ['1', '2', '3', '4']) assert.ok(T(n).lastAppearance, `team ${n} played in the tournament`);
  for (const n of ['5', '6', '7']) assert.equal(T(n).lastAppearance, null, `team ${n} did not`);
  assert.equal(out.report.coverage.ncaaws[2026].games, 3);
});

test('Hockey: conference finals are never NCAA games; an unlabelled NCAA game in the window counts; the last game is the title game', () => {
  const conf = ev('ncaamh', { type: 2, slug: 'regular-season', headline: 'Hockey East - Final' });
  assert.equal(countsAsPlayoffGame(conf), false);
  const bare = ev('ncaamh', { type: 3, headline: '' });
  assert.equal(countsAsPlayoffGame(bare), true);
  assert.equal(countsAsPlayoffGame(ev('ncaawh', { type: 2, slug: 'regular-season', headline: 'ECAC - Final' })), false);
});

test('Volleyball: the older title-game labels are recognised', () => {
  for (const h of ["NCAA WOMEN'S VOLLEYBALL CHAMPIONSHIP PRES. BY NORTHWESTERN MUTUAL", "NCAA Women's Volleyball Championship - Championship", "NCAA Women's Volleyball Championship"])
    assert.equal(ev('ncaawv', { type: 2, headline: h }).isFinalRound, true, h);
  assert.equal(ev('ncaawv', { type: 2, headline: "NCAA Women's Volleyball Championship - Semifinal" }).isFinalRound, false);
});

test('Sync: the one-time soccer clean-up clears 2015-and-later dates once, never again', async () => {
  const db = { leagues: { ncaab: { teams: [{ id: 'b', school: 'Stanford', division: 'Pac-12' }] }, ncaaw: { teams: [] }, ncaaws: { name: 'x', short: 'WSOC', group: 'college', layout: 'table', status: 'soon', droughts: LEAGUES.ncaaws.meta.droughts.map(d => ({ ...d })),
    teams: [{ id: 'ncaaws-stan', abbr: 'stan', espnId: '24', name: 'Stanford Cardinal', school: 'Stanford', logo: 'x', division: 'Pac-12', lastAppearance: '2026-11-08T01:00:00Z', lastChampionship: '2012-12-01T00:00:00Z' }] } } };
  const fj = async u => { if (u === teamsUrl('ncaaws')) return espnTeams([['24', 'stan', 'Stanford Cardinal', 'Stanford']]); throw new Error('404'); };
  const r1 = await runSync({ db, fetchJson: fj, leagues: ['ncaaws'] });
  const t = db.leagues.ncaaws.teams[0];
  assert.equal(t.lastAppearance, null); assert.equal(t.lastChampionship, '2012-12-01T00:00:00Z'); assert.match(r1.lines[0], /1 wrong date/);
  t.lastAppearance = '2026-11-20T01:00:00Z';
  await runSync({ db, fetchJson: fj, leagues: ['ncaaws'] });
  assert.equal(t.lastAppearance, '2026-11-20T01:00:00Z');
});

test('Hockey before 2023: ESPN files the NCAA games as regular season with no label, and the window still counts them (but not a labelled conference final)', () => {
  assert.equal(countsAsPlayoffGame(ev('ncaamh', { type: 2, slug: 'regular-season', headline: '' })), true);
  assert.equal(countsAsPlayoffGame(ev('ncaawh', { type: 2, slug: 'regular-season', headline: '' })), true);
  assert.equal(countsAsPlayoffGame(ev('ncaamh', { type: 2, slug: 'regular-season', headline: 'NCHC - Final' })), false);
});
