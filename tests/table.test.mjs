import test from 'node:test';
import assert from 'node:assert/strict';
import { clubKey, resultsKey } from '../src/names.mjs';
import { parseFootballDataCsv, clinchSeason, localToUtcMs, buildTitleHistory, seasonEndApprox, footballDataUrl } from '../src/tables.mjs';
import { applyTitles } from '../src/titles.mjs';
import { parseStandings, detectClinch } from '../src/tablelive.mjs';
import { runUpdate } from '../src/update.mjs';
import { runSync } from '../src/sync.mjs';
import { runAudit } from '../src/audit.mjs';
import { validateDb } from '../src/validate.mjs';
import { LEAGUES } from '../src/config.mjs';
import { scoreboardUrl, standingsUrl, teamsUrl } from '../src/espn.mjs';
import { etDate } from '../src/time.mjs';
import fs from 'node:fs';

const rng = () => 7;
const champions = JSON.parse(fs.readFileSync(new URL('../data/history/champions.json', import.meta.url), 'utf8'));

// ---------------- the saved champion lists ----------------
test('The saved champion lists match RSSSF\'s own totals, club by club', () => {
  const L = champions.leagues;
  assert.deepEqual([L.epl.length, L.laliga.length, L.bundesliga.length, L.seriea.length, L.ligue1.length], [127, 95, 114, 122, 87]);
  const count = (lk, club) => L[lk].filter(([, c]) => c === club).length;
  assert.deepEqual(['Manchester United', 'Liverpool', 'Arsenal', 'Manchester City', 'Chelsea', 'Everton'].map(c => count('epl', c)), [20, 20, 14, 10, 6, 9]);
  assert.deepEqual(['Real Madrid', 'FC Barcelona', 'Atlético Madrid'].map(c => count('laliga', c)), [36, 29, 11]);
  assert.deepEqual(['Bayern Munich', 'Borussia Dortmund'].map(c => count('bundesliga', c)), [35, 8]);
  assert.deepEqual(['Juventus', 'Inter Milan', 'AC Milan'].map(c => count('seriea', c)), [36, 21, 19]);
  assert.deepEqual(['Paris Saint-Germain', 'Marseille', 'Lyon'].map(c => count('ligue1', c)), [14, 9, 7]);
  for (const lk of Object.keys(L)) assert.equal(Math.max(...L[lk].map(([y]) => y)), 2026, `${lk} runs through 2025-26`);
  assert.equal(L.epl.at(-1)[1], 'Arsenal');
});

// ---------------- names ----------------
test('Club names match across sources, and clubs that merely sound alike stay apart', () => {
  const same = [['Inter Milan', 'FC Internazionale'], ['Bayern Munich', 'FC Bayern München'], ['Athletic Club', 'Athletic de Bilbao'], ['Atlético Madrid', 'Atlético de Madrid'],
    ['Paris Saint-Germain', 'Paris Saint-Germain Football Club'], ['Lyon', 'Olympique de Lyon'], ['Marseille', 'Olympique de Marseille'], ['AC Milan', 'Milan AC'],
    ['Borussia Dortmund', 'BV Borussia Dortmund'], ['Bayer Leverkusen', 'Bayer 04 Leverkusen'], ['Hannover 96', 'Hannoverscher SV 96'], ['Genoa', 'Genoa 1893'], ['Lille', 'Lille Olympique Sporting Club'], ['Hamburg SV', 'Hamburger SV'], ['FC Cologne', '1. FC Köln'], ['Verona', 'Hellas Verona']];
  for (const [a, b] of same) assert.equal(clubKey(a), clubKey(b), `${a} / ${b}`);
  assert.notEqual(clubKey('Union Berlin'), clubKey('Union 92 Berlin'));            // different clubs, 100 years apart
  assert.notEqual(clubKey('Manchester United'), clubKey('Manchester City'));
  assert.notEqual(clubKey('Paris FC'), clubKey('Paris Saint-Germain'));
  assert.notEqual(clubKey('Real Madrid'), clubKey('Atlético Madrid'));
  assert.equal(resultsKey('Man United'), clubKey('Manchester United'));            // football-data.co.uk's short names
  assert.equal(resultsKey("Nott'm Forest"), clubKey('Nottingham Forest'));
  assert.equal(resultsKey('Ath Madrid'), clubKey('Atlético Madrid'));
  assert.equal(resultsKey('Paris SG'), clubKey('Paris Saint-Germain'));
});

// ---------------- the results file ----------------
test('Results files: old and new date styles, optional kickoff time, unplayed rows skipped, byte-order mark tolerated', () => {
  const csv = '\uFEFFDiv,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR\r\nE0,27/04/25,16:30,Liverpool,Tottenham,5,1,H\r\nE0,01/05/2025,,Arsenal,Chelsea,2,2,D\r\nE0,05/05/2025,20:00,Everton,Wolves,,,\r\n\r\n';
  const rows = parseFootballDataCsv(csv);
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].date, rows[0].time, rows[0].home, rows[0].hg], ['2025-04-27', '16:30', 'Liverpool', 5]);
  assert.deepEqual([rows[1].date, rows[1].time], ['2025-05-01', null]);
  assert.equal(parseFootballDataCsv('Div,Date,HomeTeam,AwayTeam,FTHG,FTAG\nE0,15/08/93,Arsenal,Coventry,0,3')[0].date, '1993-08-15');   // two-digit years
  assert.equal(parseFootballDataCsv('Div,Date,HomeTeam,AwayTeam,FTHG,FTAG\nE0,10/08/05,A,B,1,0')[0].date, '2005-08-10');
  assert.deepEqual(parseFootballDataCsv('not,a,results,file\n1,2,3,4'), []);
  assert.equal(footballDataUrl(LEAGUES.laliga, 1994), 'https://www.football-data.co.uk/mmz4281/9394/SP1.csv');
  assert.equal(footballDataUrl(LEAGUES.epl, 2026), 'https://www.football-data.co.uk/mmz4281/2526/E0.csv');
  assert.equal(footballDataUrl(LEAGUES.epl, 2000), 'https://www.football-data.co.uk/mmz4281/9900/E0.csv');
});

test('Kickoff times are converted from the league\'s own time zone, daylight saving included', () => {
  assert.equal(new Date(localToUtcMs('Europe/London', '2025-04-27', '16:30')).toISOString(), '2025-04-27T15:30:00.000Z');   // BST
  assert.equal(new Date(localToUtcMs('Europe/London', '2025-01-11', '15:00')).toISOString(), '2025-01-11T15:00:00.000Z');   // GMT
  assert.equal(new Date(localToUtcMs('Europe/Madrid', '2025-05-04', '21:00')).toISOString(), '2025-05-04T19:00:00.000Z');   // CEST
  assert.equal(new Date(localToUtcMs('Europe/Paris', '2025-12-14', '21:00')).toISOString(), '2025-12-14T20:00:00.000Z');    // CET
  assert.equal(new Date(localToUtcMs('Europe/London', '2025-04-27', null)).toISOString(), '2025-04-27T14:00:00.000Z');       // no time given: 15:00 local
});

// ---------------- the clinch ----------------
const row = (date, time, home, away, hg, ag, idx) => ({ date, time, home, away, hg, ag, idx });
// A four-team double round robin (6 matches each). A wins every match; it cannot be caught after matchday 4's B v A.
const MINI = [
  row('2025-03-01', '15:00', 'A', 'B', 2, 0, 0), row('2025-03-01', '17:30', 'C', 'D', 1, 1, 1),
  row('2025-03-08', '15:00', 'B', 'C', 1, 0, 2), row('2025-03-08', '17:30', 'D', 'A', 0, 3, 3),
  row('2025-03-15', '15:00', 'A', 'C', 1, 0, 4), row('2025-03-15', '17:30', 'B', 'D', 0, 0, 5),
  row('2025-04-05', '15:00', 'B', 'A', 0, 2, 6), row('2025-04-05', '17:30', 'D', 'C', 0, 0, 7),
  row('2025-04-12', '15:00', 'A', 'D', 3, 0, 8), row('2025-04-12', '17:30', 'C', 'B', 1, 0, 9),
  row('2025-04-19', '15:00', 'C', 'A', 0, 1, 10), row('2025-04-19', '17:30', 'D', 'B', 2, 2, 11),
];
test('The title is clinched at the first match after which no rival can catch the leader', () => {
  const s = clinchSeason(MINI);
  assert.deepEqual([s.teams, s.matchesPerClub, s.played, s.expected, s.complete, s.leader], [4, 6, 12, 12, true, 'A']);
  assert.equal(s.table[0].pts, 18);
  assert.deepEqual([s.clinch.team, s.clinch.row.home, s.clinch.row.away, s.clinch.row.date], ['A', 'B', 'A', '2025-04-05']);   // not the last day
});
test('Two points for a win (older seasons) change the arithmetic; a title decided only on tie-breaks has no strict clinch', () => {
  assert.equal(clinchSeason(MINI, { pointsForWin: 2 }).table[0].pts, 12);
  const level = [row('2025-03-01', null, 'A', 'B', 1, 0, 0), row('2025-03-02', null, 'B', 'A', 1, 0, 1)];
  const s = clinchSeason(level);
  assert.equal(s.clinch, null);                                                  // two teams, one win each: level on points
});
test('Matches in one file with and without kickoff times are ordered by date, then time, then file order', () => {
  const s = clinchSeason([row('2025-03-02', null, 'B', 'A', 0, 1, 0), row('2025-03-01', '15:00', 'A', 'B', 3, 0, 1)]);
  assert.equal(s.last.date, '2025-03-02');
});

// ---------------- building the history ----------------
const csvOf = rows => 'Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR\n' + rows.map(r => `E0,${r.date.split('-').reverse().join('/')},${r.time || ''},${r.home},${r.away},${r.hg},${r.ag},`).join('\n');
const MINI_UNITED = csvOf(MINI.map(r => ({ ...r, home: { A: 'Man United', B: 'Arsenal', C: 'Chelsea', D: 'Liverpool' }[r.home], away: { A: 'Man United', B: 'Arsenal', C: 'Chelsea', D: 'Liverpool' }[r.away] })));
test('History: exact clinch time from the results file, estimated dates for the rest, problems reported not hidden', async () => {
  const mini = { leagues: { epl: [[1962, 'Ipswich Town'], [1999, 'Manchester United'], [2025, 'Manchester United'], [2024, 'Arsenal']] } };
  const fetchText = async url => { if (url.includes('/2324/') || url.includes('/2425/')) return MINI_UNITED; throw new Error('HTTP 404'); };   // seasons ending 2024 and 2025
  const out = await buildTitleHistory({ champions: mini, fetchText, leagues: ['epl'], fromYear: 1994, nowMs: Date.parse('2026-12-20T00:00:00Z'), rng });
  const byY = Object.fromEntries(out.leagues.epl.map(e => [e.y, e]));
  assert.equal(byY[2025].at, '2025-04-05T15:45:07Z');                              // B v A kicked off 15:00 BST = 14:00Z, + 105 min
  assert.match(byY[2025].how, /clinched 2025-04-05: Arsenal v Man United/);        // the file's names; the clock belongs to the champion
  assert.equal(byY[2025].approx, true);
  assert.match(byY[1962].at, /^1962-05-01T15:00:07Z$/);                           // estimated end of season
  assert.match(byY[1962].how, /estimated end of the season/);
  assert.match(out.lines.join('\n'), /epl 1999 \(Manchester United\): could not get the results file/);     // 404: fell back and said so
  assert.match(out.lines.join('\n'), /epl 2024 \(Arsenal\): results file's points leader is Man United, not Arsenal/);   // file and champion list disagree: not trusted
  assert.match(byY[2024].how, /estimated/);
});
test('History: seasons that did not end normally use the recorded date (PSG 2020, Inter 2006)', async () => {
  const out = await buildTitleHistory({ champions: { leagues: { ligue1: [[2020, 'Paris Saint-Germain']], seriea: [[2006, 'Inter Milan']] } }, fetchText: async () => { throw new Error('must not be asked'); }, leagues: ['ligue1', 'seriea'], nowMs: Date.parse('2026-12-20T00:00:00Z'), rng });
  assert.match(out.leagues.ligue1[0].at, /^2020-04-30T15:00:07Z$/);
  assert.match(out.leagues.seriea[0].at, /^2006-07-26T15:00:07Z$/);
});
test('Estimated season ends are set per league and era', () => {
  assert.equal(new Date(seasonEndApprox(LEAGUES.bundesliga, 1957)).toISOString(), '1957-06-15T15:00:00.000Z');
  assert.equal(new Date(seasonEndApprox(LEAGUES.bundesliga, 1975)).toISOString(), '1975-05-20T15:00:00.000Z');
  assert.equal(new Date(seasonEndApprox(LEAGUES.seriea, 1910)).toISOString(), '1910-06-01T15:00:00.000Z');
});

// ---------------- putting titles on clubs ----------------
const mkTableDb = () => ({ updatedAt: '2026-12-20T00:00:00Z', leagues: { epl: { name: 'Premier League', short: 'EPL', group: 'table', layout: 'table', status: 'soon', droughts: LEAGUES.epl.meta.droughts.map(d => ({ ...d })), teams: [
  { id: 'epl-ars', abbr: 'ars', espnId: '359', name: 'Arsenal', logo: 'x', division: 'EPL', lastChampionship: null },
  { id: 'epl-liv', abbr: 'liv', espnId: '364', name: 'Liverpool', logo: 'x', division: 'EPL', lastChampionship: null },
  { id: 'epl-bha', abbr: 'bha', espnId: '331', name: 'Brighton & Hove Albion', logo: 'x', division: 'EPL', lastChampionship: null },
  { id: 'epl-tot', abbr: 'tot', espnId: '367', name: 'Tottenham Hotspur', logo: 'x', division: 'EPL', lastChampionship: null },
  { id: 'epl-whu', abbr: 'whu', espnId: '371', name: 'West Ham United', logo: 'x', division: 'EPL', lastChampionship: null },
] } } });
const TITLES = { leagues: { epl: [
  { y: 1989, club: 'Arsenal', key: clubKey('Arsenal'), at: '1989-05-26T20:00:01Z', approx: true },
  { y: 2026, club: 'Arsenal', key: clubKey('Arsenal'), at: '2026-05-02T16:00:09Z', approx: true },
  { y: 2025, club: 'Liverpool', key: clubKey('Liverpool'), at: '2025-04-27T17:45:12Z', approx: true },
  { y: 1961, club: 'Tottenham Hotspur', key: clubKey('Tottenham Hotspur'), at: '1961-05-01T15:00:00Z', approx: true },
  { y: 1898, club: 'Sheffield United', key: clubKey('Sheffield United'), at: '1898-05-01T15:00:00Z', approx: true },
] } };
test('Each club gets its LAST title; clubs that never won stay empty and are listed; past champions not in the league are listed', () => {
  const db = mkTableDb();
  const r = applyTitles(db, TITLES, ['epl']);
  const T = n => db.leagues.epl.teams.find(t => t.name === n);
  assert.equal(T('Arsenal').lastChampionship, '2026-05-02T16:00:09Z');
  assert.equal(T('Liverpool').lastChampionship, '2025-04-27T17:45:12Z');
  assert.equal(T('Tottenham Hotspur').lastChampionship, '1961-05-01T15:00:00Z');
  assert.equal(T('Brighton & Hove Albion').lastChampionship, null);
  assert.deepEqual(T('Arsenal').approx, ['lastChampionship']);
  assert.deepEqual(r.never.epl, ['Brighton & Hove Albion', 'West Ham United']);
  assert.deepEqual(r.unmatched.epl, ['Sheffield United (1898)']);
  validateDb(db);
  // a newer value (set live this season) is never overwritten; a club promoted later picks up its old title
  const db2 = mkTableDb(); db2.leagues.epl.teams[0].lastChampionship = '2027-05-04T18:00:00Z';
  applyTitles(db2, TITLES, ['epl']);
  assert.equal(db2.leagues.epl.teams[0].lastChampionship, '2027-05-04T18:00:00Z');
  db.leagues.epl.teams.push({ id: 'epl-shu', abbr: 'shu', espnId: '1', name: 'Sheffield United', logo: 'x', division: 'EPL', lastChampionship: null });
  applyTitles(db, TITLES, ['epl']);
  assert.equal(db.leagues.epl.teams.at(-1).lastChampionship, '1898-05-01T15:00:00Z');
});

// ---------------- reading ESPN's table ----------------
const standingsJson = (rows) => ({ children: [{ name: 'English Premier League', standings: { entries: rows.map(([id, name, pts, gp, rank]) => ({ team: { id, displayName: name }, stats: [{ name: 'points', value: pts }, { name: 'gamesPlayed', value: gp }, ...(rank ? [{ name: 'rank', value: rank }] : [])] })) } }] });
const club = i => [String(i), `Club ${i}`];
const table = (lead, second, gp, extra = {}) => standingsJson(Array.from({ length: 20 }, (_, i) => i === 0 ? [...club(1), lead, gp, extra.r1] : i === 1 ? [...club(2), second, gp, extra.r2] : [...club(i + 1), 40 - i, gp]));
test('ESPN standings are read into club / points / games played', () => {
  const e = parseStandings(table(80, 66, 34));
  assert.equal(e.length, 20);
  assert.deepEqual(e[0], { id: '1', name: 'Club 1', pts: 80, gp: 34, rank: null });
  assert.deepEqual(parseStandings({}), []);
  assert.deepEqual(parseStandings({ children: [{ standings: { entries: [{ team: { id: 1, displayName: 'X' }, stats: [] }] } }] }), []);   // no numbers: ignored, not guessed
});
test('Clinch detection: early season, open race, clinched, final-day tie, unreadable', () => {
  const d = t => detectClinch(parseStandings(t));
  assert.equal(d(table(30, 28, 15)).status, 'early');                              // 15 of 38: far too early to look
  assert.equal(d(table(70, 66, 33)).status, 'open');                               // 66 + 15 = 81 still possible
  assert.equal(d(table(80, 66, 34)).status, 'clinched');                           // 66 + 12 = 78 < 80
  assert.equal(d(table(79, 66, 34)).status, 'clinched');                           // 66 + 12 = 78 < 79
  assert.equal(d(table(78, 66, 34)).status, 'open');                               // 66 + 12 = 78 = 78: a rival could draw level, so not clinched yet
  assert.equal(d(standingsJson(Array.from({ length: 6 }, (_, i) => [String(i), `C${i}`, 10, 5]))).status, 'unreadable');      // a table with 6 clubs is not a league table
  assert.equal(d(table(80, 66, 39)).status, 'unreadable');                         // 39 matches played of 38: something is off, do not act
  // season over, level on points: ESPN's own rank applies the tie-break if it gives one, otherwise a human decides
  assert.equal(d(table(86, 86, 38, { r1: 1, r2: 2 })).champion.id, '1');
  assert.equal(d(table(86, 86, 38)).status, 'tied');
});

// ---------------- the updater ----------------
const NOW = Date.parse('2027-04-27T22:30:00Z');
const TODAY = etDate(NOW), YESTERDAY = etDate(NOW - 864e5);
const eplDb = () => { const db = mkTableDb(); db.leagues.epl.teams = Array.from({ length: 20 }, (_, i) => ({ id: `epl-c${i + 1}`, abbr: `c${i + 1}`, espnId: String(i + 1), name: `Club ${i + 1}`, logo: 'x', division: 'EPL', lastChampionship: i === 0 ? '2026-05-02T16:00:09Z' : null })); return db; };
const FINISHED = { events: [{ id: '9', date: '2027-04-27T15:30:00Z', status: { type: { completed: true } } }] };
function mockFeed(over = {}) {
  const calls = [];
  const f = async url => {
    calls.push(url);
    if (url === scoreboardUrl('epl', TODAY)) return over.today ?? FINISHED;
    if (url === scoreboardUrl('epl', YESTERDAY)) return over.yesterday ?? { events: [] };
    if (url === standingsUrl('epl')) { if (over.standingsFail) throw new Error('HTTP 500'); return over.standings ?? table(80, 66, 34); }
    throw new Error('404 ' + url);
  };
  f.calls = calls; return f;
}
const upd = (db, fetchJson, state = { processed: [], series: {} }) => runUpdate({ db, state, fetchJson, nowMs: NOW, rng });

test('Live: when the table shows a title clinched after a finished match, the champion\'s clock restarts (once)', async () => {
  const db = eplDb(), state = { processed: [], series: {} };
  const feed = mockFeed();
  let out = await upd(db, feed, state);
  const champ = db.leagues.epl.teams[0];
  assert.equal(out.changes.length, 1);
  assert.equal(champ.lastChampionship, '2027-04-27T17:15:07Z');                    // kickoff 15:30Z + 105 min = 17:15, seconds random
  assert.deepEqual(champ.approx, ['lastChampionship']);
  assert.equal(state.titles['epl:2027'], champ.lastChampionship);
  validateDb(db, NOW);
  out = await upd(db, mockFeed(), state);                                          // the next 5-minute run changes nothing
  assert.equal(out.changes.length, 0);
  assert.equal(champ.lastChampionship, '2027-04-27T17:15:07Z');
});
test('Live: nothing happens when the race is open, early in the season, or when no match has finished', async () => {
  for (const over of [{ standings: table(70, 66, 33) }, { standings: table(30, 28, 15) }]) {
    const db = eplDb(); const out = await upd(db, mockFeed(over));
    assert.equal(out.changes.length, 0); assert.equal(db.leagues.epl.teams[0].lastChampionship, '2026-05-02T16:00:09Z');
  }
  const db = eplDb(); const feed = mockFeed({ today: { events: [{ id: '1', date: '2027-04-27T19:00:00Z', status: { type: { completed: false } } }] } });
  const out = await upd(db, feed);
  assert.equal(out.changes.length, 0);
  assert.ok(!feed.calls.includes(standingsUrl('epl')), 'the table is only fetched on days a match has finished');
});
test('Live: a club that already has a title dated this season is left alone; unreadable or missing data raises a warning, never a change', async () => {
  const db = eplDb(); db.leagues.epl.teams[0].lastChampionship = '2027-04-20T16:00:00Z';     // e.g. entered by hand
  const out = await upd(db, mockFeed());
  assert.equal(out.changes.length, 0); assert.equal(db.leagues.epl.teams[0].lastChampionship, '2027-04-20T16:00:00Z');
  const db2 = eplDb(); const o2 = await upd(db2, mockFeed({ standingsFail: true }));
  assert.equal(o2.changes.length, 0); assert.match(o2.warnings.join(' '), /epl standings failed/);
  const db3 = eplDb(); db3.leagues.epl.teams.shift();                              // the leader is not in the data
  const o3 = await upd(db3, mockFeed());
  assert.equal(o3.changes.length, 0); assert.match(o3.warnings.join(' '), /Club 1 leads the table but is not in droughts.json/);
});
test('Table leagues are ignored by the playoff logic and by the playoff audit', async () => {
  const db = eplDb();
  const out = await runAudit({ db, fetchJson: async () => { throw new Error('should not be called'); }, years: [2025], nowMs: NOW, leagues: ['epl'] });
  assert.ok(out); // no crash, no playoff replay
});

// ---------------- syncing the clubs ----------------
test('Sync: a table league is created with exactly one clock, and clubs get their titles from the saved history', async () => {
  const mk = (id, abbr, name) => ({ team: { id, abbreviation: abbr, displayName: name, logos: [{ href: `https://logo/${abbr}.png` }] } });
  const teamsJson = { sports: [{ leagues: [{ teams: [mk('359', 'ARS', 'Arsenal'), mk('364', 'LIV', 'Liverpool'), mk('331', 'BHA', 'Brighton & Hove Albion')] }] }] };
  const fj = async url => { if (url === teamsUrl('epl')) return teamsJson; if (url === standingsUrl('epl')) return standingsJson([['359', 'Arsenal', 1, 1]]); throw new Error('404'); };
  const db = { updatedAt: '2026-12-20T00:00:00Z', leagues: {} };
  const { lines } = await runSync({ db, fetchJson: fj, leagues: ['epl'] });
  const L = db.leagues.epl;
  assert.equal(L.status, 'soon'); assert.equal(L.layout, 'table'); assert.equal(L.droughts.length, 1);
  assert.deepEqual(L.droughts[0].field, 'lastChampionship');
  assert.equal(L.teams.length, 3);
  assert.match(lines.join(' '), /created league/);
  const r = applyTitles(db, TITLES, ['epl']);
  assert.equal(L.teams.find(t => t.abbr === 'ars').lastChampionship, '2026-05-02T16:00:09Z');
  assert.deepEqual(r.never.epl, ['Brighton & Hove Albion']);
  validateDb(db);
});

// ---------------- promotion and relegation ----------------
const NAMES16 = ['Arsenal', 'Aston Villa', 'Brentford', 'Chelsea', 'Everton', 'Fulham', 'Liverpool', 'Newcastle United', 'Tottenham Hotspur', 'West Ham United', 'Wolverhampton Wanderers', 'Burnley', 'Crystal Palace', 'Sunderland', 'Leeds United', 'Nottingham Forest'];
const mkT = (id, abbr, name) => ({ team: { id: String(id), abbreviation: abbr, displayName: name, logos: [{ href: `https://logo/${abbr}.png` }] } });
const teamsOf = (arr) => ({ sports: [{ leagues: [{ teams: arr }] }] });
const idOf = n => (n === 'Leicester City' ? 500 : 100 + NAMES16.indexOf(n));                      // ESPN ids are stable per club
const topTier = names => teamsOf(names.map(n => mkT(idOf(n), n === 'Leicester City' ? 'LEI' : n.slice(0, 3).toUpperCase() + idOf(n), n)));
const dbWith = names => { const db = { updatedAt: '2026-12-20T00:00:00Z', leagues: { epl: { name: 'Premier League', short: 'EPL', group: 'table', layout: 'table', status: 'live', droughts: LEAGUES.epl.meta.droughts.map(d => ({ ...d })), teams: [] } } }; return db; };
const syncFeed = (top, below = teamsOf([])) => async url => { if (url === teamsUrl('epl')) return top; if (url.includes('eng.2/teams')) return below; if (url === standingsUrl('epl')) return { children: [] }; throw new Error('404 ' + url); };

test('Sync: clubs that drop off ESPN\'s list become "not in the league this season", the division below is loaded, nothing is deleted', async () => {
  const db = dbWith();
  const below = teamsOf([mkT(500, 'LEI', 'Leicester City'), mkT(501, 'DER', 'Derby County'), mkT(502, 'ARS', 'Arsenal Town')]);     // Arsenal Town shares an abbreviation with Arsenal
  await runSync({ db, fetchJson: syncFeed(topTier(NAMES16), below), leagues: ['epl'] });
  const T = n => db.leagues.epl.teams.find(t => t.name === n);
  assert.equal(db.leagues.epl.teams.filter(t => !t.former).length, 16);
  assert.ok(T('Leicester City').former && T('Derby County').former && T('Arsenal Town').former);
  assert.notEqual(T('Arsenal Town').id, T('Arsenal').id);                          // different clubs, never merged by abbreviation
  assert.equal(T('Arsenal').former, undefined);
  // relegation: Burnley go down, Leicester come up; nobody is deleted
  const names2 = NAMES16.filter(n => n !== 'Burnley').concat('Leicester City');
  const top2 = topTier(names2);
  const { lines } = await runSync({ db, fetchJson: syncFeed(top2, below), leagues: ['epl'] });
  assert.equal(T('Leicester City').former, undefined);                             // promoted: back in the league, same record
  assert.equal(T('Burnley').former, true);                                         // relegated: kept
  assert.equal(db.leagues.epl.teams.filter(t => !t.former).length, 16);
  assert.match(lines.join(' '), /left the league: Burnley/); assert.match(lines.join(' '), /back in the league: Leicester City/);
  assert.equal(db.leagues.epl.teams.filter(t => t.name === 'Leicester City').length, 1);   // not duplicated
  validateDb(db);
});
test('Sync: a half-loaded ESPN list never hides the league; a failing division-below list is reported, not fatal', async () => {
  const db = dbWith();
  await runSync({ db, fetchJson: syncFeed(topTier(NAMES16)), leagues: ['epl'] });
  const { lines } = await runSync({ db, fetchJson: syncFeed(topTier(NAMES16.slice(0, 5))), leagues: ['epl'] });
  assert.equal(db.leagues.epl.teams.filter(t => !t.former).length, 16);
  assert.match(lines.join(' '), /ESPN listed only 5 clubs/);
  const { lines: l2 } = await runSync({ db: dbWith(), fetchJson: async url => { if (url === teamsUrl('epl')) return topTier(NAMES16); if (url.includes('eng.2')) throw new Error('HTTP 404'); return { children: [] }; }, leagues: ['epl'] });
  assert.match(l2.join(' '), /could not read the division below \(HTTP 404\)/);
});
test('Updater: once a day the league membership is checked; promoted clubs arrive with their old title, relegated ones stay searchable', async () => {
  const db = dbWith();
  await runSync({ db, fetchJson: syncFeed(topTier(NAMES16), teamsOf([mkT(500, 'LEI', 'Leicester City')])), leagues: ['epl'] });
  const titles = { leagues: { epl: [{ y: 2016, club: 'Leicester City', key: clubKey('Leicester City'), at: '2016-05-02T20:00:09Z', approx: true }] } };
  const top2 = topTier(NAMES16.filter(n => n !== 'Burnley').concat('Leicester City'));
  let teamCalls = 0;
  const fj = async url => { if (url === teamsUrl('epl')) { teamCalls++; return top2; } if (url.includes('eng.2/teams')) return teamsOf([mkT(idOf('Burnley'), 'BUR', 'Burnley')]); if (url.includes('/scoreboard')) return { events: [] }; if (url === standingsUrl('epl')) return { children: [] }; throw new Error('404 ' + url); };
  const state = { processed: [], series: {} };
  const out = await runUpdate({ db, state, fetchJson: fj, nowMs: NOW, rng, titles });
  const T = n => db.leagues.epl.teams.find(t => t.name === n);
  assert.equal(T('Leicester City').former, undefined);
  assert.equal(T('Leicester City').lastChampionship, '2016-05-02T20:00:09Z');       // promoted club gets its title back
  assert.equal(T('Burnley').former, true);
  assert.deepEqual(out.changes.map(c => `${c.team}: ${c.before} -> ${c.after}`).sort(), ['Burnley: in the league -> not in the league', 'Leicester City: not in the league -> in the league']);
  const calls = teamCalls;
  await runUpdate({ db, state, fetchJson: fj, nowMs: NOW + 5 * 60000, rng, titles });
  assert.equal(teamCalls, calls, 'checked once per day, not every 5 minutes');
  validateDb(db, NOW);
});
test('Updater: an implausible team list is ignored with a warning (and not retried all day)', async () => {
  const db = dbWith();
  await runSync({ db, fetchJson: syncFeed(topTier(NAMES16)), leagues: ['epl'] });
  const state = { processed: [], series: {} };
  const fj = async url => { if (url === teamsUrl('epl')) return topTier(NAMES16.slice(0, 9)); if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
  const out = await runUpdate({ db, state, fetchJson: fj, nowMs: NOW, rng });
  assert.equal(db.leagues.epl.teams.filter(t => !t.former).length, 16);
  assert.match(out.warnings.join(' '), /ESPN lists 9 clubs but the site has 16/);
  assert.equal(state.membership.epl, new Date(NOW).toISOString().slice(0, 10));
});

// ---------------- the ESPN probe ----------------
import { runProbe } from '../src/probe.mjs';
test('Probe: reports team counts, conferences, and per-day game counts, round labels and season labels; failures are reported, not fatal', async () => {
  const ev = (name, type, slug, headline, done) => ({ name, season: { type, slug }, status: { type: { completed: done, description: done ? 'Final' : 'Scheduled' } }, competitions: [{ tournamentId: 22, notes: [{ headline }], competitors: [{ team: { abbreviation: 'UCONN' }, score: '75' }, { team: { abbreviation: 'PUR' }, score: '60' }] }] });
  const fj = async url => {
    if (url.includes('/teams?groups=50')) return { sports: [{ leagues: [{ teams: [mkT(41, 'CONN', 'UConn Huskies'), mkT(2, 'AUB', 'Auburn Tigers')] }] }] };
    if (url.includes('/teams?limit=500')) throw new Error('HTTP 500');
    if (url.includes('/standings')) return { children: [{ name: 'Big East Conference', standings: { entries: [{}, {}] } }, { name: 'SEC', standings: { entries: [{}] } }] };
    if (url.includes('dates=20240408') && url.includes('groups=100')) return { events: [ev('UConn vs Purdue', 3, 'post-season', "NCAA Men's Basketball Championship - National Championship", true), ev('x', 3, 'post-season', "NCAA Men's Basketball Championship - National Championship", true)] };
    if (url.includes('dates=20240408')) return { events: [] };
    throw new Error('HTTP 404');
  };
  const md = (await runProbe({ fetchJson: fj, espn: 'basketball/mens-college-basketball', dates: ['20240408'] })).join('\n');
  assert.match(md, /no filter: FAILED \(HTTP 500\)/);
  assert.match(md, /Division I \(groups=50\): 2 teams; for example UConn Huskies \(id 41, conn\)/i);
  assert.match(md, /2 groups, 3 team rows: Big East Conference \(2\), SEC \(1\)/);
  assert.match(md, /20240408, tournament filter \(groups=100\)\*\*: 2 games, 2 finished; season type\(s\) 3; season slug\(s\) post-season; tournament id\(s\) 22; round labels: NCAA Men's Basketball Championship - National Championship \(2\)/);
  assert.match(md, /20240408, all Division I \(groups=50\): 0 games/);
  const nf = (await runProbe({ fetchJson: async u => (u.includes('scoreboard') && !u.includes('groups=') ? { events: [ev('A at B', 3, 'post-season', 'Regional - Final', true)] } : u.includes('scoreboard') ? { events: [] } : { events: [] }), espn: 'x/y', dates: ['20240408'] })).join('\n');
  assert.match(nf, /\*\*20240408, no filter\*\*: 1 games, 1 finished; season type\(s\) 3; .*round labels: Regional - Final/);       // details come from the first filter that returns games, not only the first filter/);
  const rng = (await runProbe({ fetchJson: async u => { if (!u.includes('dates=2024040')) throw new Error('HTTP 404'); return { events: [] }; }, espn: 'x/y', dates: ['20240407-20240409'], filters: [['f', '']] })).join('\n');
  assert.match(rng, /20240407, f: 0 games/); assert.match(rng, /20240409, f: 0 games/); assert.doesNotMatch(rng, /20240407-20240409/);       // a range is asked one day at a time
});

test('Sync: every club that has ever played in the Premier League is searchable (found in a lower division with its logo, or added by name), none duplicated', async () => {
  const db = dbWith();
  const feed = async url => {
    if (url === teamsUrl('epl')) return topTier(NAMES16);
    if (url.includes('eng.2/teams')) return teamsOf([mkT(601, 'DER', 'Derby County')]);
    if (url.includes('eng.3/teams')) return teamsOf([mkT(700, 'BAR', 'Barnsley'), mkT(701, 'BLA', 'Blackpool')]);
    if (url === standingsUrl('epl')) return { children: [] };
    throw new Error('404 ' + url);                                               // eng.4 and eng.5 cannot be listed
  };
  const { lines } = await runSync({ db, fetchJson: feed, leagues: ['epl'] });
  const teams = db.leagues.epl.teams, T = n => teams.find(t => t.name === n);
  assert.equal(LEAGUES.epl.everMembers.length, 51);
  for (const n of LEAGUES.epl.everMembers) assert.equal(teams.filter(t => clubKey(t.name) === clubKey(n)).length, 1, n);
  assert.ok(T('Leicester City').former && T('Wimbledon').former);
  assert.equal(T('Barnsley').logo, 'https://logo/BAR.png'); assert.equal(T('Barnsley').espnId, '700');
  assert.equal(T('Wimbledon').logo, '');
  assert.equal(new Set(teams.map(t => t.id)).size, teams.length);
  assert.match(lines.join(' '), /former Premier League club/);
  validateDb(db);
});
