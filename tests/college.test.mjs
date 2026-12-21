import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEAGUES } from '../src/config.mjs';
import { scoreboardUrl, normalizeEvent, countsAsPlayoffGame, teamsUrl, standingsUrl } from '../src/espn.mjs';
import { runUpdate } from '../src/update.mjs';
import { runAudit, renderReport } from '../src/audit.mjs';
import { runSync } from '../src/sync.mjs';
import { applySeed, championSeed, applyLastYear, lastYearSeed } from '../src/titles.mjs';
import { validateDb } from '../src/validate.mjs';
import { etDate } from '../src/time.mjs';

const rng = () => 7;
const champs = JSON.parse(fs.readFileSync(new URL('../data/history/ncaab-champions.json', import.meta.url), 'utf8'));

// ---- helpers ----
const cev = ({ id, date, tid = '22', headline, a, b, sa = 70, sb = 60, type = 3, aId, bId, aName, bName }) => ({
  id: String(id), date, name: `${bName} at ${aName}`, shortName: `${b} @ ${a}`,
  season: { year: 2027, type, slug: type === 3 ? 'post-season' : 'regular-season' },
  status: { type: { completed: true } },
  competitions: [{ ...(tid === null ? {} : { tournamentId: tid }), status: { type: { completed: true } }, notes: headline ? [{ headline }] : [],
    competitors: [
      { id: String(aId), homeAway: 'home', team: { id: String(aId), abbreviation: a, displayName: aName }, score: String(sa), winner: sa > sb },
      { id: String(bId), homeAway: 'away', team: { id: String(bId), abbreviation: b, displayName: bName }, score: String(sb), winner: sb > sa },
    ] }],
});
const TEAMS = [['150', 'DUKE', 'Duke Blue Devils', 'Duke'], ['97', 'LOU', 'Louisville Cardinals', 'Louisville'], ['130', 'MICH', 'Michigan Wolverines', 'Michigan'], ['127', 'MSU', 'Michigan State Spartans', 'Michigan State'], ['41', 'CONN', 'UConn Huskies', 'UConn'], ['2509', 'PUR', 'Purdue Boilermakers', 'Purdue']];
const mkDb = () => ({ updatedAt: '2026-12-20T00:00:00Z', leagues: { ncaab: { name: "Men's College Basketball", short: 'NCAAB', group: 'college', layout: 'table', status: 'live',
  droughts: LEAGUES.ncaab.meta.droughts.map(d => ({ ...d })),
  teams: TEAMS.map(([id, abbr, name, school]) => ({ id: `ncaab-${abbr.toLowerCase()}`, abbr: abbr.toLowerCase(), espnId: id, name, school, logo: 'x', division: 'Conf', lastChampionship: null, lastAppearance: null })) } } });
const T = (db, abbr) => db.leagues.ncaab.teams.find(t => t.abbr === abbr);
const feedOf = routes => async url => { if (url in routes) return routes[url]; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404 ' + url); };
const NCHAMP = "NCAA Men's Basketball Championship - National Championship";

// ---------------- the champions file ----------------
test('Champions file: 87 seasons (1939-2026, no 2020), programs have the right number of titles', () => {
  const c = champs.champions;
  assert.equal(c.length, 87);
  assert.deepEqual(c.map(r => r[0]), [...Array(88).keys()].map(i => 1939 + i).filter(y => y !== 2020));
  const n = s => c.filter(r => r[1] === s).length;
  assert.deepEqual(['UCLA', 'Kentucky', 'North Carolina', 'UConn', 'Duke', 'Indiana', 'Kansas', 'Louisville', 'Villanova', 'Florida', 'Michigan', 'Michigan State'].map(n), [11, 8, 6, 6, 5, 5, 4, 3, 3, 3, 2, 2]);
  assert.equal(c.find(r => r[0] === 2026)[1], 'Michigan');            // from ESPN: Michigan 69, UConn 63
  assert.deepEqual(c.find(r => r[0] === 2013), [2013, 'Louisville', 'vacated']);
});
test('Seeding: programs are matched by school (Michigan is not Michigan State), the newest title wins, vacated and non-Division-I are handled', () => {
  const db = mkDb();
  const r = applySeed(db, 'ncaab', championSeed(champs), 'lastChampionship');
  assert.equal(T(db, 'mich').lastChampionship, '2026-03-20T00:00:00Z');
  assert.equal(T(db, 'msu').lastChampionship, '2000-03-20T00:00:00Z');
  assert.equal(T(db, 'conn').lastChampionship, '2024-03-20T00:00:00Z');
  assert.equal(T(db, 'lou').lastChampionship, '1986-03-20T00:00:00Z');   // 2013 vacated
  assert.equal(T(db, 'pur').lastChampionship, null);                      // never
  assert.deepEqual(T(db, 'duke').approx, ['lastChampionship']);
  assert.ok(!r.unmatched.some(u => /CCNY/.test(u)));                      // silently skipped
  assert.ok(r.unmatched.includes('UCLA (1995)'));                         // not in this 6-team test data: reported so a misspelling is noticed
  validateDb(db);
  db.leagues.ncaab.teams[0].lastChampionship = '2027-04-05T03:00:00Z';   // a real, newer value is never overwritten
  applySeed(db, 'ncaab', championSeed(champs), 'lastChampionship');
  assert.equal(db.leagues.ncaab.teams[0].lastChampionship, '2027-04-05T03:00:00Z');
});

// ---------------- which games count ----------------
test('Only NCAA Tournament games count: not the NIT, the Crown, conference tournaments or the regular season', () => {
  const base = { date: '2027-03-19T23:00:00Z', a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers' };
  const counts = o => countsAsPlayoffGame(normalizeEvent('ncaab', cev({ id: 1, ...base, ...o })));
  assert.equal(counts({ tid: '22', headline: "NCAA Men's Basketball Championship - East Region - 1st Round" }), true);
  assert.equal(counts({ tid: '22', headline: "NCAA Men's Basketball Championship - West Region - First Four" }), true);      // the First Four is an appearance
  assert.equal(counts({ tid: '21', headline: 'NIT - 1st Round' }), false);
  assert.equal(counts({ tid: '161', headline: 'College Basketball Crown - Semifinals' }), false);
  assert.equal(counts({ tid: '22', type: 2, headline: 'whatever' }), true);                                                   // ESPN's own tournament id is conclusive, whatever the season type says
  assert.equal(counts({ tid: null, type: 2, headline: 'Duke at Purdue' }), false);                                            // regular season
  assert.equal(counts({ tid: null, headline: 'NCAA CHAMPIONSHIP' }), true);                                                   // older seasons: no id, the label decides
  assert.equal(counts({ tid: null, headline: 'ACC Tournament - Quarterfinals' }), false);
  assert.equal(counts({ tid: null, headline: 'NIT - 2nd Round' }), false);
});
test('The scoreboard is always asked for all of Division I (older seasons are empty without it)', () => {
  assert.match(scoreboardUrl('ncaab', '20240408'), /basketball\/mens-college-basketball\/scoreboard\?dates=20240408&groups=50&limit=300/);
  assert.doesNotMatch(scoreboardUrl('nfl', '20250209'), /groups/);
});

// ---------------- live updates during the tournament ----------------
const NOW = Date.parse('2027-03-20T05:00:00Z');
test('Live: every tournament game gives both programs an appearance; no third clock is written; the title game crowns the winner', async () => {
  const db = mkDb(), YEST = etDate(NOW - 864e5), TODAY = etDate(NOW);
  const r1 = cev({ id: 1, date: '2027-03-19T23:00:00Z', headline: "NCAA Men's Basketball Championship - East Region - 1st Round", a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers', sa: 80, sb: 61 });
  const nit = cev({ id: 2, date: '2027-03-19T23:00:00Z', tid: '21', headline: 'NIT - 1st Round', a: 'MSU', b: 'LOU', aId: 127, bId: 97, aName: 'Michigan State Spartans', bName: 'Louisville Cardinals' });
  const out = await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaab', YEST)]: { events: [r1, nit] } }), nowMs: NOW, rng });
  assert.ok(T(db, 'duke').lastAppearance && T(db, 'pur').lastAppearance);
  assert.equal(T(db, 'duke').lastChampionship, null);
  assert.equal(T(db, 'msu').lastAppearance, null);                      // NIT: nothing
  assert.equal('lastSeriesWin' in T(db, 'duke'), false);                // only this league's two clocks
  validateDb(db, NOW);
  const NOW2 = Date.parse('2027-04-06T05:00:00Z');
  const fin = cev({ id: 9, date: '2027-04-06T01:20:00Z', headline: NCHAMP, a: 'MICH', b: 'CONN', aId: 130, bId: 41, aName: 'Michigan Wolverines', bName: 'UConn Huskies', sa: 69, sb: 63 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaab', etDate(NOW2 - 864e5))]: { events: [fin] } }), nowMs: NOW2, rng });
  assert.ok(T(db, 'mich').lastChampionship && T(db, 'mich').lastAppearance);
  assert.equal(T(db, 'conn').lastChampionship, null);                   // the runner-up appears, does not win
  assert.ok(T(db, 'conn').lastAppearance);
});
test('Live: what the NCAA vacated (Louisville 2013: the title AND the appearance) does not count; the opponent still appears', async () => {
  const db = mkDb(), N = Date.parse('2013-04-09T05:00:00Z');
  const fin = cev({ id: 5, date: '2013-04-09T01:20:00Z', headline: NCHAMP, a: 'LOU', b: 'MICH', aId: 97, bId: 130, aName: 'Louisville Cardinals', bName: 'Michigan Wolverines', sa: 82, sb: 76 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaab', etDate(N - 864e5))]: { events: [fin] }, [scoreboardUrl('ncaab', etDate(N))]: { events: [] } }), nowMs: N, rng });
  assert.equal(T(db, 'lou').lastChampionship, null);
  assert.equal(T(db, 'lou').lastAppearance, null);
  assert.ok(T(db, 'mich').lastAppearance);
});
test('The 5-minute updater ignores college basketball outside the tournament window (no requests at all)', async () => {
  const db = mkDb(); const urls = [];
  const june = Date.parse('2027-06-15T12:00:00Z');
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: async u => { urls.push(u); return { events: [] }; }, nowMs: june, rng });
  assert.equal(urls.filter(u => u.includes('mens-college-basketball')).length, 0);
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: async u => { urls.push(u); return { events: [] }; }, nowMs: NOW, rng });
  assert.ok(urls.filter(u => u.includes('mens-college-basketball')).length >= 2);
});

// ---------------- the audit ----------------
test('Audit: each season shows how many tournament games were found against how many there should be; a thin season is flagged', async () => {
  const db = mkDb();
  const lastDay = cev({ id: 7, date: '2024-04-09T01:20:00Z', headline: "Men's Basketball Championship - National Championship", a: 'CONN', b: 'PUR', aId: 41, bId: 2509, aName: 'UConn Huskies', bName: 'Purdue Boilermakers', sa: 75, sb: 60 });
  const fj = async url => { if (url.includes('dates=20240408')) return { events: [lastDay] }; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
  const out = await runAudit({ db, fetchJson: fj, years: [2024], nowMs: Date.parse('2026-12-20T00:00:00Z'), leagues: ['ncaab'] });
  const md = renderReport(out, { nowMs: Date.parse('2026-12-20T00:00:00Z'), years: [2024], leagues: ['ncaab'] });
  assert.match(md, /\| 2024 \|[^|]*\| 1 \(expect 67\) \|.*UConn Huskies.*expected 67 tournament games, found 1/);
  assert.ok(out.report.coverage.ncaab[2024].champions.includes('UConn Huskies'));
});
test('Audit: old seasons whose rounds are labelled loosely use the last game of the tournament as the title game', async () => {
  const db = mkDb(); const evs = [];
  for (let i = 0; i < 62; i++) evs.push(cev({ id: 100 + i, date: `2005-03-${String(17 + Math.floor(i / 8)).padStart(2, '0')}T23:00:00Z`, tid: '22', headline: 'NCAA CHAMPIONSHIP', a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers' }));
  const finalG = cev({ id: 999, date: '2005-04-05T01:20:00Z', tid: '22', headline: 'NCAA CHAMPIONSHIP', a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers', sa: 75, sb: 70 });
  const fj = async url => { const m = /dates=(\d{8})/.exec(url); if (m && m[1].startsWith('200503')) return { events: evs.filter(e => e.date.slice(0, 10).replaceAll('-', '') === m[1]) }; if (m && m[1] === '20050404') return { events: [finalG] }; return { events: [] }; };
  const out = await runAudit({ db, fetchJson: fj, years: [2005], nowMs: Date.parse('2026-12-20T00:00:00Z'), leagues: ['ncaab'] });
  assert.equal(out.report.coverage.ncaab[2005].champions.length, 1);    // every game says "NCAA CHAMPIONSHIP": still exactly one champion
});

// ---------------- syncing the programs ----------------
test('Sync: 365-style team list becomes programs with their conference and school name; duplicate abbreviations get distinct ids', async () => {
  const mk = (id, abbr, name, loc) => ({ team: { id, abbreviation: abbr, displayName: name, location: loc, logos: [{ href: `https://logo/${id}.png` }] } });
  const teams = { sports: [{ leagues: [{ teams: [mk('150', 'DUKE', 'Duke Blue Devils', 'Duke'), mk('41', 'CONN', 'UConn Huskies', 'UConn'), mk('9001', 'DUKE', 'Duke Imposters', 'Duke Imposters')] }] }] };
  const standings = { children: [{ name: 'Atlantic Coast Conference', standings: { entries: [{ team: { id: '150' } }] } }, { name: 'Big East Conference', standings: { entries: [{ team: { id: '41' } }] } }] };
  const db = { updatedAt: '2026-12-20T00:00:00Z', leagues: {} };
  const { lines } = await runSync({ db, fetchJson: async u => (u === teamsUrl('ncaab') ? teams : u === standingsUrl('ncaab') ? standings : (() => { throw new Error('404'); })()), leagues: ['ncaab'] });
  const L = db.leagues.ncaab;
  assert.equal(L.status, 'soon'); assert.equal(L.droughts.length, 2); assert.equal(L.teams.length, 4);          // 3 from ESPN + Saint Francis from the config
  assert.deepEqual([L.teams[0].division, L.teams[0].school, L.teams[1].school], ['Atlantic Coast Conference', 'Duke', 'UConn']);
  assert.equal(new Set(L.teams.map(t => t.id)).size, 4);
  assert.match(lines.join(' '), /created league/);
  validateDb(db);
});

// ---------------- the NCAA's official list ----------------
const appear = JSON.parse(fs.readFileSync(new URL('../data/history/ncaab-appearances.json', import.meta.url), 'utf8'));
test('Official list: every school has a most recent bid; vacated-only programs are left out; spot checks', () => {
  const by = Object.fromEntries(appear.schools.map(r => [r[0], r]));
  assert.equal(appear.through, 2026);
  assert.ok(appear.schools.length > 330);
  assert.equal(by['Kentucky'][2], 2026); assert.equal(by['Pepperdine'][2], 2002); assert.equal(by['Navy'][2], 1998); assert.equal(by['Cal Baptist'][2], 2026);
  assert.equal(by['Stephen F. Austin'][2], 2014);                              // 2015, 2016 and 2018 were vacated
  assert.equal(lastYearSeed(appear).some(e => e.school === 'Northern Colorado' || e.school === 'Arkansas-Pine Bluff'), false);
  for (const [, first, last, bids] of appear.schools) assert.ok(first <= last && bids >= 0);
});
test('Last-year reconcile: the official year wins unless an exact date in that year exists; newer-than-the-list values are never touched; aliases and unmatched are handled', () => {
  const db = mkDb();
  const [duke, lou, mich, msu, conn, pur] = ['duke', 'lou', 'mich', 'msu', 'conn', 'pur'].map(a => T(db, a));
  duke.lastAppearance = '2025-03-21T23:11:09Z';        // exact ESPN time in the official year: kept
  lou.lastAppearance = '1998-03-20T00:00:00Z';         // ESPN only saw the Sweet 16 of 1998, the official list says 2026: official wins
  mich.lastAppearance = '2027-03-20T22:00:00Z';        // set live after the list was written: never touched
  conn.lastAppearance = '2018-03-17T20:00:00Z';        // ESPN counts a year the NCAA vacated (official: 2014): official wins
  const entries = [{ school: 'Duke', year: 2025 }, { school: 'Louisville', year: 2026 }, { school: 'Michigan', year: 2026 }, { school: 'Michigan State', year: 2026 }, { school: 'UConn', year: 2014 }, { school: 'Miami (FL)', year: 2026 }, { school: 'Atlantis', year: 1999 }];
  const r = applyLastYear(db, 'ncaab', entries, 'lastAppearance', { 'Miami (FL)': ['Miami'] }, 2026);
  assert.equal(duke.lastAppearance, '2025-03-21T23:11:09Z');
  assert.equal(lou.lastAppearance, '2026-03-20T00:00:00Z');
  assert.equal(mich.lastAppearance, '2027-03-20T22:00:00Z');
  assert.equal(msu.lastAppearance, '2026-03-20T00:00:00Z');        // was empty: filled
  assert.equal(conn.lastAppearance, '2014-03-20T00:00:00Z');
  assert.equal(pur.lastAppearance, null);
  assert.deepEqual(lou.approx, ['lastAppearance']);
  assert.deepEqual(r.unmatched.sort(), ['Atlantis (1999)', 'Miami (FL) (2026)']);   // no Miami in this 6-team test data; reported, not guessed
  validateDb(db, Date.parse('2027-12-01T00:00:00Z'));
});
test('Vacated appearances are not credited (Kansas 2018), but the opponent still appears', async () => {
  const db = mkDb(); db.leagues.ncaab.teams.push({ id: 'ncaab-ku', abbr: 'ku', espnId: '2305', name: 'Kansas Jayhawks', school: 'Kansas', logo: 'x', division: 'Big 12', lastChampionship: null, lastAppearance: null });
  const N = Date.parse('2018-03-24T05:00:00Z');
  const g = cev({ id: 3, date: '2018-03-24T01:00:00Z', headline: "NCAA Men's Basketball Championship - Midwest Region - 2nd Round", a: 'KU', b: 'PUR', aId: 2305, bId: 2509, aName: 'Kansas Jayhawks', bName: 'Purdue Boilermakers', sa: 80, sb: 70 });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feedOf({ [scoreboardUrl('ncaab', etDate(N - 864e5))]: { events: [g] } }), nowMs: N, rng });
  assert.equal(db.leagues.ncaab.teams.find(t => t.abbr === 'ku').lastAppearance, null);
  assert.ok(T(db, 'pur').lastAppearance);
});
test('ESPN lists up to 500 teams per request (college basketball has 365)', () => {
  assert.match(teamsUrl('ncaab'), /limit=500/);
});

// ---------------- audit extras ----------------
test('Audit: pre-2002 seasons are reported as a known gap (not a warning); 2021 expects 66 games; the official-list cross-check names disagreements', async () => {
  const db = mkDb();
  const mk = (id, date, a, b, aId, bId, aName, bName, sa) => cev({ id, date, headline: "NCAA Men's Basketball Championship - East Region - 1st Round", a, b, aId, bId, aName, bName, sa, sb: 60 });
  const fj = async url => { if (url.includes('dates=20240321')) return { events: [mk(1, '2024-03-21T23:00:00Z', 'PUR', 'DUKE', 2509, 150, 'Purdue Boilermakers', 'Duke Blue Devils', 75)] }; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
  const out = await runAudit({ db, fetchJson: fj, years: [2001, 2021, 2024], nowMs: Date.parse('2026-12-20T00:00:00Z'), leagues: ['ncaab'],
    appearanceLists: { ncaab: [{ school: 'Duke', year: 2024 }, { school: 'Purdue', year: 2026 }, { school: 'Louisville', year: 1998 }] } });
  const md = renderReport(out, { nowMs: Date.parse('2026-12-20T00:00:00Z'), years: [2001, 2021, 2024], leagues: ['ncaab'] });
  assert.match(md, /\| 2001 \|.*known gap: ESPN is incomplete before 2002/);
  assert.match(md, /\| 2021 \|[^|]*\| 0 \(expect 66\) \|/);
  const a = out.report.appearanceCheck.ncaab;
  assert.deepEqual([a.compared, a.agree], [2, 1]);                       // Duke agrees; Purdue's official 2026 is not in the replayed games; Louisville (1998) is before the replay and is not compared
  assert.deepEqual(a.rows, [{ team: 'Purdue Boilermakers', feed: 2024, official: 2026 }]);
  assert.match(md, /Last appearance: ESPN's replay against the NCAA's official list/);
});
test('Audit: in a short season, tournament-looking games that were not counted are listed so the missing ones can be found', async () => {
  const db = mkDb();
  const odd = cev({ id: 5, date: '2017-03-17T23:00:00Z', tid: null, headline: 'Some unfamiliar label', a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers' });
  const fj = async url => { if (url.includes('dates=20170317')) return { events: [odd] }; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
  const out = await runAudit({ db, fetchJson: fj, years: [2017], nowMs: Date.parse('2026-12-20T00:00:00Z'), leagues: ['ncaab'] });
  const md = renderReport(out, { nowMs: Date.parse('2026-12-20T00:00:00Z'), years: [2017], leagues: ['ncaab'] });
  assert.match(md, /Games ESPN returned in short seasons that were NOT counted[\s\S]*Some unfamiliar label/);
});

// ---------------- after the first real audit ----------------
test('Audit: a saved-list ESTIMATE that is newer than the game is replaced by the better estimate; a value that is not an estimate is never guessed over', async () => {
  const db = mkDb(); const duke = T(db, 'duke'), pur = T(db, 'pur'), msu = T(db, 'msu');
  duke.lastAppearance = '2024-03-20T00:00:00Z'; duke.approx = ['lastAppearance'];          // a guess from the saved list
  pur.lastAppearance = '2024-03-20T00:00:00Z';                                             // real (entered by hand): its game is not in this replay
  const g = cev({ id: 1, date: '2024-03-16T23:00:00Z', headline: "Men's Basketball Championship - East Region - 1st Round", a: 'DUKE', b: 'MSU', aId: 150, bId: 127, aName: 'Duke Blue Devils', bName: 'Michigan State Spartans', sa: 70, sb: 60 });
  const fj = async url => { if (url.includes('dates=20240316')) return { events: [g] }; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
  await runAudit({ db, fetchJson: fj, years: [2024], nowMs: Date.parse('2026-12-20T00:00:00Z'), leagues: ['ncaab'], apply: true, allowEstimates: true });
  assert.equal(duke.lastAppearance.slice(0, 10), '2024-03-17');                             // the guess became the game's estimated end (23:00 UTC + 130 minutes)
  assert.deepEqual(duke.approx, ['lastAppearance']);                                        // and is still marked as an estimate
  assert.equal(msu.lastAppearance.slice(0, 10), '2024-03-17');                              // the opponent was empty: filled with the same stamp
  assert.equal(pur.lastAppearance, '2024-03-20T00:00:00Z');                                 // not guessed over
});
test('Audit: games ESPN is known to lack are not flagged; any OTHER shortfall still is', async () => {
  const db = mkDb(); const NOWX = Date.parse('2026-12-20T00:00:00Z');
  const g = (id, y) => cev({ id, date: `${y}-03-21T23:00:00Z`, headline: "Men's Basketball Championship - East Region - 1st Round", a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers' });
  const events = (y, n) => Array.from({ length: n }, (_, i) => cev({ id: `${y}${i}`, date: `${y}-03-21T23:00:00Z`, headline: "Men's Basketball Championship - East Region - 1st Round", a: 'DUKE', b: 'PUR', aId: 150, bId: 2509, aName: 'Duke Blue Devils', bName: 'Purdue Boilermakers' }));
  const fj = async url => { if (url.includes('dates=20170321')) return { events: events(2017, 65) }; if (url.includes('dates=20180321')) return { events: events(2018, 65) }; if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
  const out = await runAudit({ db, fetchJson: fj, years: [2017, 2018], nowMs: NOWX, leagues: ['ncaab'] });
  const md = renderReport(out, { nowMs: NOWX, years: [2017, 2018], leagues: ['ncaab'] });
  assert.match(md, /\| 2017 \|[^|]*\| 65 \(expect 67, ESPN lacks 2\) \|(?![^\n]*expected 6)/);   // 65 found, 2 known to be missing: fine
  assert.match(md, /\| 2018 \|[^|]*\| 65 \(expect 67\) \|[^\n]*expected 67 tournament games, found 65/);   // an unexplained shortfall is flagged
});
test('Sync: a Division I program missing from ESPN\'s team list but named in its games is added from the config', async () => {
  const mk = (id, abbr, name, loc) => ({ team: { id, abbreviation: abbr, displayName: name, location: loc, logos: [{ href: 'x' }] } });
  const teams = { sports: [{ leagues: [{ teams: [mk('150', 'DUKE', 'Duke Blue Devils', 'Duke')] }] }] };
  const db = { updatedAt: '2026-12-20T00:00:00Z', leagues: {} };
  await runSync({ db, fetchJson: async u => (u === teamsUrl('ncaab') ? teams : u === standingsUrl('ncaab') ? { children: [] } : (() => { throw new Error('404'); })()), leagues: ['ncaab'] });
  const sf = db.leagues.ncaab.teams.find(t => t.espnId === '2598');
  assert.deepEqual([sf.name, sf.school, sf.division], ['Saint Francis Red Wolves', 'Saint Francis', 'Northeast Conference']);
  await runSync({ db, fetchJson: async u => (u === teamsUrl('ncaab') ? teams : u === standingsUrl('ncaab') ? { children: [] } : (() => { throw new Error('404'); })()), leagues: ['ncaab'] });
  assert.equal(db.leagues.ncaab.teams.filter(t => t.espnId === '2598').length, 1);      // not added twice
  validateDb(db);
});
