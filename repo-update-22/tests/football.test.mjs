import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEAGUES } from '../src/config.mjs';
import { scoreboardUrl, normalizeEvent, countsAsPlayoffGame, teamsUrl, standingsUrl, fetchGroups } from '../src/espn.mjs';
import { runUpdate } from '../src/update.mjs';
import { runSync } from '../src/sync.mjs';
import { applySeed, championSeed } from '../src/titles.mjs';
import { validateDb } from '../src/validate.mjs';
import { etDate } from '../src/time.mjs';

const rng = () => 7;
const champs = JSON.parse(fs.readFileSync(new URL('../data/history/ncaaf-champions.json', import.meta.url), 'utf8'));
const fev = ({ id, date, headline, a, b, sa = 30, sb = 20, aId, bId, aName, bName, type = 3 }) => ({
  id: String(id), date, name: `${bName} at ${aName}`, shortName: `${b} @ ${a}`,
  season: { year: 2025, type, slug: type === 3 ? 'post-season' : 'regular-season' },
  status: { type: { completed: true } },
  competitions: [{ status: { type: { completed: true } }, notes: headline ? [{ headline }] : [],
    competitors: [
      { id: String(aId), homeAway: 'home', team: { id: String(aId), abbreviation: a, displayName: aName }, score: String(sa), winner: sa > sb },
      { id: String(bId), homeAway: 'away', team: { id: String(bId), abbreviation: b, displayName: bName }, score: String(sb), winner: sb > sa },
    ] }],
});
const TEAMS = [['84', 'IU', 'Indiana Hoosiers', 'Indiana'], ['2390', 'MIA', 'Miami Hurricanes', 'Miami'], ['194', 'OSU', 'Ohio State Buckeyes', 'Ohio State'], ['30', 'USC', 'USC Trojans', 'USC'], ['251', 'TEX', 'Texas Longhorns', 'Texas'], ['2306', 'KSU', 'Kansas State Wildcats', 'Kansas State'], ['333', 'ALA', 'Alabama Crimson Tide', 'Alabama']];
const mkDb = () => ({ updatedAt: '2026-12-20T00:00:00Z', leagues: { ncaaf: { name: 'College Football', short: 'NCAAF', group: 'college', layout: 'table', status: 'live',
  droughts: LEAGUES.ncaaf.meta.droughts.map(d => ({ ...d })),
  teams: TEAMS.map(([id, abbr, name, school]) => ({ id: `ncaaf-${abbr.toLowerCase()}`, abbr: abbr.toLowerCase(), espnId: id, name, school, logo: 'x', division: 'Conf', lastChampionship: null, lastAppearance: null })) } } })
const T = (db, abbr) => db.leagues.ncaaf.teams.find(t => t.abbr === abbr);
const feedOf = routes => async url => { if (url in routes) return routes[url]; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404 ' + url); };
const norm = (headline, o = {}) => normalizeEvent('ncaaf', fev({ id: 1, date: '2026-01-01T22:00:00Z', headline, a: 'MIA', b: 'OSU', aId: 2390, bId: 194, aName: 'Miami Hurricanes', bName: 'Ohio State Buckeyes', ...o }));

test('Football: only playoff and national-championship games count, never ordinary bowls', () => {
  assert.equal(countsAsPlayoffGame(norm('College Football Playoff Quarterfinal at the Cotton Bowl')), true);
  assert.equal(countsAsPlayoffGame(norm('CFP First Round Game')), true);
  assert.equal(countsAsPlayoffGame(norm('College Football Playoff National Championship Presented by AT&T')), true);
  assert.equal(countsAsPlayoffGame(norm('Tostitos BCS National Championship Game')), true);
  assert.equal(countsAsPlayoffGame(norm('Gasparilla Bowl')), false);
  assert.equal(countsAsPlayoffGame(norm('Rose Bowl Game')), false);
  assert.equal(norm('SEC Championship').isConference, true);                  // counted, but as a conference game: never a playoff appearance or a national title
  assert.equal(norm('SEC Championship').isFinalRound, false);
  assert.equal(norm('College Football Playoff National Championship Presented by AT&T').isConference, false);
  assert.equal(countsAsPlayoffGame(norm('Week 5', { type: 2 })), false);
});
test('Football: a BCS title game wins the title but is not a playoff appearance; a CFP game is both', () => {
  const bcs = norm('Allstate BCS National Championship Game'), cfp = norm('College Football Playoff National Championship');
  assert.equal(bcs.isAppearance, false); assert.equal(bcs.isFinalRound, true);
  assert.equal(cfp.isAppearance, true); assert.equal(cfp.isFinalRound, true);
  assert.equal(norm('CFP Semifinal at the Rose Bowl').isFinalRound, false);
});
test('Live: playoff games give both teams an appearance; the title game crowns the winner; the loser appears but does not win', async () => {
  const db = mkDb(); const NOW = Date.parse('2027-01-02T12:00:00Z');
  const qf = fev({ id: 1, date: '2027-01-01T22:00:00Z', headline: 'College Football Playoff Quarterfinal at the Sugar Bowl', a: 'IU', b: 'TEX', aId: 84, bId: 251, aName: 'Indiana Hoosiers', bName: 'Texas Longhorns', sa: 31, sb: 21 });
  const bowl = fev({ id: 2, date: '2027-01-01T22:00:00Z', headline: 'Citrus Bowl', a: 'ALA', b: 'KSU', aId: 333, bId: 2306, aName: 'Alabama Crimson Tide', bName: 'Kansas State Wildcats' });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaaf', etDate(NOW - 864e5))]: { events: [qf, bowl] } }), nowMs: NOW, rng });
  assert.ok(T(db, 'iu').lastAppearance && T(db, 'tex').lastAppearance);
  assert.equal(T(db, 'ala').lastAppearance, null);                       // an ordinary bowl: nothing
  assert.equal(T(db, 'iu').lastChampionship, null);
  assert.equal('lastSeriesWin' in T(db, 'iu'), false);
  validateDb(db, NOW);
  const NOW2 = Date.parse('2027-01-26T05:00:00Z');
  const fin = fev({ id: 9, date: '2027-01-26T00:30:00Z', headline: 'College Football Playoff National Championship Presented by AT&T', a: 'MIA', b: 'IU', aId: 2390, bId: 84, aName: 'Miami Hurricanes', bName: 'Indiana Hoosiers', sa: 21, sb: 27 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaaf', etDate(NOW2 - 864e5))]: { events: [fin] } }), nowMs: NOW2, rng });
  assert.ok(T(db, 'iu').lastChampionship);
  assert.equal(T(db, 'mia').lastChampionship, null);
  assert.ok(T(db, 'mia').lastAppearance);
});
test('Live: a BCS-style title game updates the title only', async () => {
  const db = mkDb(); const NOW = Date.parse('2027-01-09T05:00:00Z');
  const g = fev({ id: 5, date: '2027-01-09T01:00:00Z', headline: 'BCS National Championship', a: 'ALA', b: 'TEX', aId: 333, bId: 251, aName: 'Alabama Crimson Tide', bName: 'Texas Longhorns', sa: 37, sb: 21 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaaf', etDate(NOW - 864e5))]: { events: [g] } }), nowMs: NOW, rng });
  assert.ok(T(db, 'ala').lastChampionship);
  assert.equal(T(db, 'ala').lastAppearance, null);
  assert.equal(T(db, 'tex').lastAppearance, null);
});
test('Vacated: USC\'s 2004 title (the game of January 2005) is not a championship', async () => {
  const db = mkDb(); const NOW = Date.parse('2005-01-05T12:00:00Z');
  const g = fev({ id: 6, date: '2005-01-05T01:30:00Z', headline: 'FedEx Orange Bowl - BCS National Championship', a: 'USC', b: 'TEX', aId: 30, bId: 251, aName: 'USC Trojans', bName: 'Texas Longhorns', sa: 55, sb: 19 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaaf', etDate(NOW - 864e5))]: { events: [g] } }), nowMs: NOW, rng });
  assert.equal(T(db, 'usc').lastChampionship, null);
});
test('Window: the 5-minute updater only watches football around the playoff (December 14 - January 31)', async () => {
  const db = mkDb(); const urls = [];
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: async u => { urls.push(u); return { events: [] }; }, nowMs: Date.parse('2027-09-15T12:00:00Z'), rng });
  assert.equal(urls.filter(u => u.includes('college-football')).length, 0);
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: async u => { urls.push(u); return { events: [] }; }, nowMs: Date.parse('2026-12-20T18:00:00Z'), rng });
  assert.ok(urls.filter(u => u.includes('college-football')).length >= 2);
  assert.ok(urls.some(u => u.includes('groups=80')));
});

// ---------------- the champions file ----------------
test('Champions file: the NCAA list, with the right counts for the big programs and the co-champion years', () => {
  const c = champs.champions.filter(r => r[2] !== 'vacated' && r[2] !== 'not-d1');
  const n = s => c.filter(r => r[1] === s).length;
  assert.deepEqual(['Alabama', 'Notre Dame', 'USC', 'Michigan', 'Ohio State', 'Oklahoma', 'Minnesota', 'Miami (FL)', 'Nebraska', 'Georgia', 'Indiana'].map(n), [16, 13, 8, 10, 9, 7, 6, 5, 5, 3, 1]);
  assert.deepEqual(champs.champions.filter(r => r[0] === 1964).map(r => r[1]).sort(), ['Alabama', 'Arkansas', 'Notre Dame']);
  assert.deepEqual(champs.champions.find(r => r[0] === 2004), [2004, 'USC', 'vacated']);
});
test('Seeding: Indiana 2025 (crowned January 2026), USC falls back to 2003, Rutgers 1869, Miami matches ESPN\'s "Miami", Yale is silently skipped', () => {
  const db = mkDb();
  db.leagues.ncaaf.teams.push({ id: 'ncaaf-rut', abbr: 'rut', espnId: '164', name: 'Rutgers Scarlet Knights', school: 'Rutgers', logo: 'x', division: 'Conf', lastChampionship: null, lastAppearance: null });
  const r = applySeed(db, 'ncaaf', championSeed(champs), 'lastChampionship', LEAGUES.ncaaf.schoolAliases);
  assert.equal(T(db, 'iu').lastChampionship, '2026-01-20T03:50:00Z');
  assert.equal(T(db, 'usc').lastChampionship, '2004-01-02T02:00:00Z');    // 2003 (AP); the 2004 BCS title was vacated
  assert.equal(T(db, 'mia').lastChampionship, '2002-01-04T04:15:00Z');    // Miami (FL) 2001 season
  assert.equal(T(db, 'osu').lastChampionship, '2025-01-21T03:50:00Z');
  assert.equal(T(db, 'tex').lastChampionship, '2006-01-05T04:30:00Z');
  assert.equal(T(db, 'ksu').lastChampionship, null);                      // never
  assert.equal(T(db, 'rut').lastChampionship, '1869-12-01T00:00:00Z');
  assert.ok(!r.unmatched.some(u => /Yale|Princeton|Harvard/.test(u)));
  assert.ok(r.unmatched.includes('Georgia (2022)'));                       // not in this small test data: reported, so a misspelling in real data is noticed
  validateDb(db);
  db.leagues.ncaaf.teams[0].lastChampionship = '2027-01-26T04:00:00Z';   // a newer, real value is never overwritten
  applySeed(db, 'ncaaf', championSeed(champs), 'lastChampionship', LEAGUES.ncaaf.schoolAliases);
  assert.equal(T(db, 'iu').lastChampionship, '2027-01-26T04:00:00Z');
});

// ---------------- sync ----------------
test('Sync: FBS programs come from the conference standings (ESPN\'s team list ignores the FBS filter), and programs left over from an unfiltered sync are removed', async () => {
  const team = (id, abbr, name, loc) => ({ team: { id, abbreviation: abbr, displayName: name, location: loc, logos: [{ href: 'x' + id }] } });
  const standings = { children: [{ name: 'Big Ten Conference', standings: { entries: [team('84', 'IU', 'Indiana Hoosiers', 'Indiana'), team('194', 'OSU', 'Ohio State Buckeyes', 'Ohio State')] } }, { name: 'Big 12 Conference', standings: { entries: [team('2628', 'TCU', 'TCU Horned Frogs', 'TCU')] } }] };
  const urls = [];
  const fetchJson = async u => { urls.push(u); if (u.includes('/standings')) return standings; throw new Error('the team list must not be used: ' + u); };
  const db = { leagues: { ncaaf: { name: 'x', short: 'NCAAF', group: 'college', layout: 'table', status: 'soon', droughts: LEAGUES.ncaaf.meta.droughts.map(d => ({ ...d })), teams: [
    { id: 'ncaaf-abi', abbr: 'abi', espnId: '2', name: 'Abilene Christian Wildcats', school: 'Abilene Christian', logo: 'z', division: 'NCAAF', lastChampionship: null, lastAppearance: null },
    { id: 'ncaaf-yal', abbr: 'yal', espnId: '43', name: 'Yale Bulldogs', school: 'Yale', logo: 'z', division: 'NCAAF', lastChampionship: '1927-12-01T00:00:00Z', lastAppearance: null }] } } };
  const keep = LEAGUES.ncaaf.minTeams; LEAGUES.ncaaf.minTeams = 1;                    // the real setting (100) stops a half-loaded list from deleting programs
  const { lines } = await runSync({ db, fetchJson, leagues: ['ncaaf'] }); LEAGUES.ncaaf.minTeams = keep;
  const L = db.leagues.ncaaf;
  assert.deepEqual(L.teams.map(t => t.abbr).sort(), ['iu', 'osu', 'tcu', 'yal']);       // Abilene removed (not FBS); Yale kept because it already carries a date
  assert.equal(L.teams.find(t => t.abbr === 'iu').division, 'Big Ten Conference');
  assert.equal(L.teams.find(t => t.abbr === 'tcu').school, 'TCU');
  assert.equal(L.seasonYear, undefined);                                               // set when the league is created, not on an existing one
  assert.match(lines[0], /3 teams from ESPN \(3 added, 0 updated, 1 removed/);
  assert.equal(urls.some(u => u.includes('/teams')), false);
});
test('Sync: a brand-new football league remembers to show season years', async () => {
  const standings = { children: [{ name: 'SEC', standings: { entries: [{ team: { id: '333', abbreviation: 'ALA', displayName: 'Alabama Crimson Tide', location: 'Alabama' } }] } }] };
  const db = { leagues: {} };
  await runSync({ db, fetchJson: async () => standings, leagues: ['ncaaf'] });
  assert.equal(db.leagues.ncaaf.seasonYear, true); assert.equal(db.leagues.ncaaf.status, 'soon');
});
test('Conferences: if the filtered standings address is empty, the plain one is tried', async () => {
  const standings = { children: [{ name: 'SEC', standings: { entries: [{ team: { id: '333' } }] } }] };
  const g = await fetchGroups(async u => (u.endsWith('standings') ? standings : { children: [] }), 'ncaaf');
  assert.equal(g.get('333'), 'SEC');
});

// ---------------- the audit ----------------
import { runAudit, renderReport } from '../src/audit.mjs';
test('Audit: replays the playoff games of a season, gives the exact title time, counts BCS finals for the title only, and reports games found against expected', async () => {
  const db = mkDb();
  db.leagues.ncaaf.teams.forEach(t => { t.lastChampionship = null; });
  T(db, 'ala').lastChampionship = '2013-01-01T00:00:00Z'; T(db, 'ala').approx = ['lastChampionship'];       // an estimate that is older than the real game
  const sf1 = fev({ id: 11, date: '2024-01-01T22:00:00Z', headline: 'College Football Playoff Semifinal at the Rose Bowl', a: 'OSU', b: 'ALA', aId: 194, bId: 333, aName: 'Ohio State Buckeyes', bName: 'Alabama Crimson Tide', sa: 27, sb: 20 });
  const fin = fev({ id: 12, date: '2024-01-09T01:30:00Z', headline: 'College Football Playoff National Championship Presented by AT&T', a: 'OSU', b: 'TEX', aId: 194, bId: 251, aName: 'Ohio State Buckeyes', bName: 'Texas Longhorns', sa: 34, sb: 13 });
  const bowl = fev({ id: 13, date: '2024-01-02T22:00:00Z', headline: 'Citrus Bowl', a: 'KSU', b: 'IU', aId: 2306, bId: 84, aName: 'Kansas State Wildcats', bName: 'Indiana Hoosiers' });
  const feed = async u => {
    if (u.includes('/scoreboard')) { const d = /dates=(\d{8})/.exec(u)[1]; return { events: d === '20240101' ? [sf1, bowl] : d === '20240109' ? [fin] : [] }; }
    throw new Error('404');
  };
  const res = await runAudit({ db, fetchJson: feed, years: [2024], nowMs: Date.parse('2026-12-20T00:00:00Z'), apply: true, allowEstimates: true, leagues: ['ncaaf'] });
  assert.ok(T(db, 'osu').lastChampionship.startsWith('2024-01-09T0'));         // exact, from the replayed final
  assert.ok(T(db, 'osu').lastAppearance);
  assert.ok(T(db, 'tex').lastAppearance && !T(db, 'tex').lastChampionship);
  assert.equal(T(db, 'ksu').lastAppearance, null);                             // an ordinary bowl never counts
  assert.equal(T(db, 'iu').lastAppearance, null);
  assert.deepEqual(T(db, 'osu').games.lastChampionship.slice(0, 2), ['12', '2024-01-08']);   // the final, kicked off 8:30 pm Eastern on the 8th
  assert.equal(res.report.gamesLinked >= 3, true);
  assert.equal(T(db, 'ala').games?.lastChampionship, undefined);                              // the older estimate belongs to no replayed game
  const md = renderReport(res, { nowMs: Date.now(), years: [2024], leagues: ['ncaaf'] });
  assert.match(md, /ncaaf/);
});

// ---------------- box scores: the game that set each clock ----------------
import { gameInfo } from '../src/engine.mjs';
import { applyManualDate } from '../src/manual.mjs';
test('Box score record: a live update saves the ESPN game id, the Eastern date, and the final score (home first)', async () => {
  const db = mkDb(); const NOW = Date.parse('2027-01-26T05:00:00Z');
  const base = fev({ id: 9, date: '2027-01-26T00:30:00Z', headline: 'College Football Playoff National Championship Presented by AT&T', a: 'MIA', b: 'IU', aId: 2390, bId: 84, aName: 'Miami Hurricanes', bName: 'Indiana Hoosiers', sa: 21, sb: 27 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaaf', etDate(NOW - 864e5))]: { events: [base] } }), nowMs: NOW, rng });
  assert.deepEqual(T(db, 'iu').games.lastChampionship, ['9', '2027-01-25', 'MIA', 21, 'IU', 27]);   // 7:30 pm Eastern on the 25th, not the 26th (UTC)
  assert.deepEqual(T(db, 'mia').games.lastAppearance, ['9', '2027-01-25', 'MIA', 21, 'IU', 27]);
  assert.equal(T(db, 'mia').games.lastChampionship, undefined);
  validateDb(db, NOW);
});
test('Box score record: needs a game id and two scores; a shootout adds its score', () => {
  const g = { id: '77', startsAt: '2026-05-10T19:00:00Z', teams: [{ abbr: 'ars', home: true, score: 1, shootout: 4 }, { abbr: 'chel', home: false, score: 1, shootout: 3 }] };
  assert.deepEqual(gameInfo(g), ['77', '2026-05-10', 'ARS', 1, 'CHEL', 1, 4, 3]);
  assert.equal(gameInfo({ ...g, id: '' }), null);
  assert.equal(gameInfo({ ...g, teams: [{ abbr: 'a', home: true, score: NaN }, { abbr: 'b', score: 2 }] }), null);
});
test('Box score record: setting a date by hand removes the old game record', () => {
  const db = mkDb(); T(db, 'iu').games = { lastChampionship: ['9', '2027-01-25', 'MIA', 21, 'IU', 27] };
  applyManualDate(db, { league: 'ncaaf', team: 'iu', field: 'lastChampionship', date: '2026-01-19 23:40' }, () => 5, Date.parse('2027-02-01T00:00:00Z'));
  assert.equal(T(db, 'iu').games, undefined);
});

test('Sync: a short or empty standings answer never deletes programs', async () => {
  const db = { leagues: { ncaaf: { name: 'x', short: 'NCAAF', group: 'college', layout: 'table', status: 'soon', droughts: LEAGUES.ncaaf.meta.droughts.map(d => ({ ...d })), teams: [
    { id: 'ncaaf-abi', abbr: 'abi', espnId: '2', name: 'Abilene', school: 'Abilene', logo: 'z', division: 'NCAAF', lastChampionship: null, lastAppearance: null }] } } };
  const standings = { children: [{ name: 'SEC', standings: { entries: [{ team: { id: '333', abbreviation: 'ALA', displayName: 'Alabama Crimson Tide', location: 'Alabama' } }] } }] };
  await runSync({ db, fetchJson: async () => standings, leagues: ['ncaaf'] });
  assert.equal(db.leagues.ncaaf.teams.length, 2);
});
test('Labels: every ESPN name seen in the audit for the playoff years counts, and bowls and the unlabelled 2002-2006 title games do not', () => {
  const ok = ['CFP Semifinal at the Rose Bowl Game Pres. by Prudential', 'Rose Bowl Game Presented by Northwestern Mutual - CFB Semifinal', 'Allstate Sugar Bowl - CFP Semifinal', 'Semifinal Bowl',
    'College Football Playoff First Round Presented by Allstate', 'CFP NATIONAL CHAMPIONSHIP GAME PRES. BY AT&T', 'VIZIO BCS NATIONAL CHAMPIONSHIP', 'CITI BCS NATIONAL CHAMPIONSHIP GAME',
    'College Football Playoff Quarterfinal at the Allstate Sugar Bowl - Rescheduled from Jan 1'];
  ok.forEach(l => assert.equal(countsAsPlayoffGame(norm(l)), true, l));
  ['Goodyear Cotton Bowl Classic', 'Union Home Mortgage Gasparilla Bowl', 'The Rose Bowl Game presented by Citi', 'AT TEMPE AZ', 'Tony the Tiger Sun Bowl'].forEach(l => assert.equal(countsAsPlayoffGame(norm(l)), false, l));
  assert.equal(norm('CFP NATIONAL CHAMPIONSHIP PRES. BY AT&T').isAppearance, true);
  assert.equal(norm('CITI BCS NATIONAL CHAMPIONSHIP GAME').isAppearance, false);
  assert.equal(norm('Allstate Sugar Bowl - CFP Semifinal').isAppearance, true);
  assert.equal(norm('Rose Bowl Game Presented by Northwestern Mutual - CFB Semifinal').isAppearance, true);    // ESPN wrote CFB, not CFP, for some years
});
test('FCS: the "NCAA Division I Football Championship" semifinals are not College Football Playoff games', () => {
  assert.equal(countsAsPlayoffGame(norm('NCAA DIVISION I FOOTBALL CHAMPIONSHIP - SEMIFINAL')), false);
  assert.equal(countsAsPlayoffGame(norm('NCAA Division I Football Championship - Semifinal')), false);
  assert.equal(countsAsPlayoffGame(norm('Allstate Sugar Bowl - CFP Semifinal')), true);
});
test('Sync: wrong FCS playoff dates are cleared, and a program with no national title and no date is dropped', async () => {
  const mk = (abbr, name, extra = {}) => ({ id: `ncaaf-${abbr}`, abbr, espnId: abbr, name, school: name, logo: 'z', division: 'x', lastChampionship: null, lastAppearance: null, ...extra });
  const db = { leagues: { ncaaf: { name: 'x', short: 'NCAAF', group: 'college', layout: 'table', status: 'soon', droughts: LEAGUES.ncaaf.meta.droughts.map(d => ({ ...d })), teams: [
    mk('jsu', 'Jacksonville State Gamecocks', { lastAppearance: '2015-12-19T19:20:58-05:00', approx: ['lastAppearance'] }),
    mk('ndsu', 'North Dakota State Bison', { lastAppearance: '2016-12-17T00:29:01-05:00', games: { lastAppearance: ['1', '2016-12-16', 'A', 1, 'B', 2] } }),
    mk('mia', 'Miami Hurricanes', { lastAppearance: '2026-12-20T00:09:00-05:00' }),
    mk('chi', 'Chicago Maroons', { lastChampionship: '1913-12-01T00:00:00-05:00' })] } } };
  const entries = (list) => list.map(([id, a, n]) => ({ team: { id, abbreviation: a, displayName: n, location: n } }));
  const names = Array.from({ length: 110 }, (_, i) => [String(900 + i), `T${i}`, `Team ${i}`]);
  const standings = { children: [{ name: 'SEC', standings: { entries: entries([['2390', 'MIA', 'Miami Hurricanes'], ['55', 'JSU', 'Jacksonville State Gamecocks'], ...names]) } }] };
  const lines = await runSync({ db, fetchJson: async () => standings, leagues: ['ncaaf'] });
  const L = db.leagues.ncaaf.teams;
  assert.equal(L.find(t => t.abbr === 'jsu').lastAppearance, null);
  assert.equal(L.find(t => t.abbr === 'jsu').approx, undefined);
  assert.equal(L.find(t => t.abbr === 'ndsu'), undefined);
  assert.ok(L.find(t => t.abbr === 'mia').lastAppearance);
  assert.ok(L.find(t => t.abbr === 'chi'));
  assert.match(JSON.stringify(lines), /2 wrong playoff date/);
});

test('Conference title: the winner of a conference championship game gets lastConference, and nothing else', async () => {
  const db = mkDb(); const NOW = Date.parse('2026-12-06T12:00:00Z');
  const ev = fev({ id: 501, date: '2026-12-06T01:00:00Z', headline: 'SEC Championship Game', a: 'IU', b: 'OSU', aId: 84, bId: 194, aName: 'Indiana Hoosiers', bName: 'Ohio State Buckeyes', sa: 31, sb: 20, type: 2 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaaf', etDate(NOW - 864e5))]: { events: [ev] } }), nowMs: NOW, rng });
  assert.ok(T(db, 'iu').lastConference);
  assert.equal(T(db, 'iu').lastAppearance, null);
  assert.equal(T(db, 'iu').lastChampionship, null);
  assert.equal(T(db, 'osu').lastConference ?? null, null);
});
