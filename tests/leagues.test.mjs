import test from 'node:test';
import assert from 'node:assert/strict';
import { runUpdate } from '../src/update.mjs';
import { runAudit, renderReport } from '../src/audit.mjs';
import { runSync } from '../src/sync.mjs';
import { validateDb } from '../src/validate.mjs';
import { scoreboardUrl, teamsUrl, standingsUrl, summaryUrl } from '../src/espn.mjs';
import { etDate } from '../src/time.mjs';

const NOW = Date.parse('2024-12-08T05:00:00Z');                  // Dec 8, 2024, midnight ET: the day after MLS Cup 2024
const TODAY = etDate(NOW), YESTERDAY = etDate(NOW - 864e5);
const rng = () => 9;
const team = (lk, abbr, id, extra = {}) => ({ id: `${lk}-${abbr}`, abbr, espnId: String(id), name: abbr.toUpperCase() + ' FC', lastChampionship: null, lastSeriesWin: null, lastAppearance: null, ...extra });
const mkDb = () => ({ leagues: {
  mls: { status: 'soon', teams: [team('mls', 'aaa', 1), team('mls', 'bbb', 2), team('mls', 'ccc', 3)] },
  wnba: { status: 'soon', teams: [team('wnba', 'aaa', 11), team('wnba', 'bbb', 12)] },
  nwsl: { status: 'soon', teams: [team('nwsl', 'aaa', 21), team('nwsl', 'bbb', 22)] },
} });
const find = (db, lk, abbr) => db.leagues[lk].teams.find(t => t.abbr === abbr);

// ESPN-shaped event. type: season type (3 = postseason), winner: abbr or null (draw)
function ev({ id, start, headline, a, b, winner = null, scoreA, scoreB, type = 3, slug, leg, advance, agg, series, aId, bId, aName, bName }) {
  if (scoreA === undefined) scoreA = winner === a ? 2 : winner === b ? 0 : 1;
  if (scoreB === undefined) scoreB = winner === b ? 2 : winner === a ? 0 : 1;
  return {
    id, date: start, name: headline, season: { year: 2024, type, slug: slug || (type === 3 ? 'postseason' : 'regular-season') },
    competitions: [{
      status: { type: { completed: true } }, notes: [{ headline }], ...(leg ? { leg: { value: leg } } : {}),
      competitors: [
        { id: String(aId), team: { id: String(aId), abbreviation: a.toUpperCase(), displayName: aName || a.toUpperCase() + ' FC' }, score: String(scoreA), winner: winner === a, ...(advance === a ? { advance: true } : {}), ...(agg ? { aggregateScore: agg[0] } : {}) },
        { id: String(bId), team: { id: String(bId), abbreviation: b.toUpperCase(), displayName: bName || b.toUpperCase() + ' FC' }, score: String(scoreB), winner: winner === b, ...(advance === b ? { advance: true } : {}), ...(agg ? { aggregateScore: agg[1] } : {}) },
      ],
      ...(series ? { series: { totalCompetitions: series.bestOf, completed: !!series.completed, competitors: [{ id: String(aId), wins: series.wins[0] }, { id: String(bId), wins: series.wins[1] }] } } : {}),
    }],
  };
}
const feed = (boards = {}, other = {}) => async url => { if (url in boards) return boards[url]; if (url in other) { if (other[url] === 'FAIL') throw new Error('x'); return other[url]; } if (url.includes('/scoreboard')) return { events: [] }; throw new Error('404'); };
const run = (db, boards, other) => runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feed(boards, other), nowMs: NOW, rng });
const MLS = d => scoreboardUrl('mls', d);

test('MLS: a single knockout match: both teams appear, the winner advances, nobody wins the title yet', async () => {
  const db = mkDb();
  const g = ev({ id: 'm1', start: '2024-12-07T01:00Z', headline: 'Western Conference Final', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2 });
  const { changes } = await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'aaa').lastSeriesWin, null);
  assert.equal(find(db, 'mls', 'bbb').lastSeriesWin, null);
  assert.notEqual(find(db, 'mls', 'bbb').lastAppearance, null);
  assert.equal(find(db, 'mls', 'aaa').lastChampionship, null);
  assert.equal(changes.length, 3);
});

test('MLS Cup: the winner gets the championship, the runner-up only the appearance', async () => {
  const db = mkDb();
  const g = ev({ id: 'm2', start: '2024-12-08T01:00Z', headline: 'MLS Cup', slug: 'mls-cup', a: 'aaa', b: 'ccc', winner: 'ccc', scoreA: 1, scoreB: 1, aId: 1, bId: 3 });   // won on penalties: ESPN flags the winner
  await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'ccc').lastChampionship, null);
  assert.equal(find(db, 'mls', 'aaa').lastChampionship, null);
  assert.notEqual(find(db, 'mls', 'aaa').lastAppearance, null);
});

test('MLS: playoff games are recognised from the headline when ESPN has no season type (season type 2 never counts)', async () => {
  const db = mkDb();
  const hinted = ev({ id: 'm3', start: '2024-12-07T01:00Z', headline: 'Eastern Conference Semifinal', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2, type: 0 });
  const regular = ev({ id: 'm4', start: '2024-12-07T02:00Z', headline: 'Regular Season', a: 'bbb', b: 'ccc', winner: 'bbb', aId: 2, bId: 3, type: 2 });
  const { changes } = await run(db, { [MLS(TODAY)]: { events: [hinted, regular] } });
  assert.equal(changes.length, 3);                                  // only the hinted game
  assert.equal(find(db, 'mls', 'ccc').lastAppearance, null);
});

test('MLS: the All-Star game is ignored', async () => {
  const db = mkDb();
  const g = ev({ id: 'm5', start: '2024-12-07T01:00Z', headline: 'MLS All-Star Game', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2 });
  const { changes } = await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.equal(changes.length, 0);
});

test('Soccer: a drawn first leg gives both teams an appearance but no series win; the second leg decides', async () => {
  const db = mkDb();
  const leg1 = ev({ id: 'l1', start: '2024-11-24T01:00Z', headline: 'Conference Semifinal, 1st Leg', a: 'aaa', b: 'bbb', winner: null, scoreA: 1, scoreB: 1, leg: 1, aId: 1, bId: 2 });
  const t1 = Date.parse('2024-11-24T05:00:00Z');
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feed({ [MLS(etDate(t1))]: { events: [leg1] } }), nowMs: t1, rng });
  assert.notEqual(find(db, 'mls', 'aaa').lastAppearance, null);
  assert.equal(find(db, 'mls', 'aaa').lastSeriesWin, null);
  const leg2 = ev({ id: 'l2', start: '2024-12-07T01:00Z', headline: 'Conference Semifinal, 2nd Leg', a: 'bbb', b: 'aaa', winner: 'bbb', scoreA: 2, scoreB: 1, leg: 2, advance: 'aaa', agg: [3, 3], aId: 2, bId: 1 });   // lost the match, went through on away goals / penalties
  await run(db, { [MLS(TODAY)]: { events: [leg2] } });
  assert.notEqual(find(db, 'mls', 'aaa').lastSeriesWin, null);      // ESPN's "advance" flag wins over the match result
  assert.equal(find(db, 'mls', 'bbb').lastSeriesWin, null);
});

test('Soccer: with no "advance" flag the aggregate score decides a two-legged tie', async () => {
  const db = mkDb();
  const leg2 = ev({ id: 'l3', start: '2024-12-07T01:00Z', headline: 'Semifinal, 2nd Leg', a: 'aaa', b: 'bbb', winner: 'bbb', scoreA: 0, scoreB: 1, leg: 2, agg: [1, 3], aId: 1, bId: 2 });
  await run(db, { [MLS(TODAY)]: { events: [leg2] } });
  assert.notEqual(find(db, 'mls', 'bbb').lastSeriesWin, null);
  assert.equal(find(db, 'mls', 'aaa').lastSeriesWin, null);
});

test('Soccer: a best-of-three round (ESPN gives series info) only clinches on the second win', async () => {
  const db = mkDb(); const state = { processed: [], series: {} };
  const g1 = ev({ id: 'b1', start: '2024-12-07T01:00Z', headline: 'Round One', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2, series: { bestOf: 3, wins: [1, 0] } });
  await runUpdate({ db, state, fetchJson: feed({ [MLS(TODAY)]: { events: [g1] } }), nowMs: NOW, rng });
  assert.equal(find(db, 'mls', 'aaa').lastSeriesWin, null);
  const g2 = ev({ id: 'b2', start: '2024-12-07T23:00Z', headline: 'Round One', a: 'bbb', b: 'aaa', winner: 'aaa', aId: 2, bId: 1, series: { bestOf: 3, wins: [0, 2], completed: true } });
  await runUpdate({ db, state, fetchJson: feed({ [MLS(TODAY)]: { events: [g2] } }), nowMs: NOW + 10 * 3600e3, rng });
  assert.notEqual(find(db, 'mls', 'aaa').lastSeriesWin, null);
});

test('NWSL: the championship game crowns a champion; the semifinal does not', async () => {
  const db = mkDb();
  const semi = ev({ id: 'n1', start: '2024-11-17T01:00Z', headline: 'Semifinal', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 21, bId: 22 });
  const final = ev({ id: 'n2', start: '2024-11-23T01:00Z', headline: 'NWSL Championship', slug: 'finals', a: 'aaa', b: 'bbb', winner: 'bbb', aId: 21, bId: 22 });
  const now = Date.parse('2024-11-23T05:00:00Z');
  const r = await runUpdate({ db, state: { processed: [], series: {} }, nowMs: now, rng, fetchJson: feed({ [scoreboardUrl('nwsl', etDate(now))]: { events: [final] }, [scoreboardUrl('nwsl', etDate(now - 864e5))]: { events: [semi] } }) });
  assert.equal(find(db, 'nwsl', 'aaa').lastChampionship, null);
  assert.notEqual(find(db, 'nwsl', 'bbb').lastChampionship, null);
  assert.ok(r.changes.length >= 4);
});

test('WNBA: best-of-five Finals; the clincher is the title, earlier games are not', async () => {
  const db = mkDb(); const state = { processed: [], series: {} };
  const W = d => scoreboardUrl('wnba', d);
  const g = (id, h, wins, done) => ev({ id, start: '2024-12-07T23:00Z', headline: 'WNBA Finals', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 11, bId: 12, series: { bestOf: 5, wins, completed: done } });
  await runUpdate({ db, state, fetchJson: feed({ [W(TODAY)]: { events: [g('w1', 'x', [2, 1], false)] } }), nowMs: NOW, rng });
  assert.equal(find(db, 'wnba', 'aaa').lastChampionship, null);
  await runUpdate({ db, state, fetchJson: feed({ [W(TODAY)]: { events: [g('w2', 'x', [3, 1], true)] } }), nowMs: NOW + 3600e3 * 24, rng });
  assert.notEqual(find(db, 'wnba', 'aaa').lastChampionship, null);
  assert.equal(find(db, 'wnba', 'bbb').lastChampionship, null);
});

test('Teams are matched by ESPN id first, then abbreviation, then name', async () => {
  const db = mkDb();
  find(db, 'mls', 'aaa').abbr = 'oldabbr';                         // abbreviation changed; id still matches
  const g = ev({ id: 'i1', start: '2024-12-07T01:00Z', headline: 'MLS Cup', slug: 'mls-cup', a: 'zzz', b: 'ccc', winner: 'zzz', aId: 1, bId: 3 });
  const { warnings } = await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'oldabbr').lastChampionship, null);
  assert.equal(warnings.filter(w => w.includes('not found')).length, 0);
});

test('A live result clears the "estimated" flag, because it carries a real end time', async () => {
  const db = mkDb();
  Object.assign(find(db, 'mls', 'aaa'), { lastAppearance: '2020-12-01T00:00:00Z', approx: ['lastAppearance', 'lastChampionship'] });
  const g = ev({ id: 'a1', start: '2024-12-07T01:00Z', headline: 'MLS Cup', slug: 'mls-cup', a: 'aaa', b: 'ccc', winner: 'ccc', aId: 1, bId: 3 });   // aaa loses the final: only its appearance is refreshed
  await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.deepEqual(find(db, 'mls', 'aaa').approx, ['lastChampionship']);       // only the field that was just refreshed is cleared
});

// ---------------- Sync teams ----------------
const teamsJson = { sports: [{ leagues: [{ teams: [
  { team: { id: '100', abbreviation: 'LAFC', displayName: 'Los Angeles FC', logos: [{ href: 'https://x/lafc.png' }] } },
  { team: { id: '101', abbreviation: 'SEA', displayName: 'Seattle Sounders FC', logos: [{ href: 'https://x/sea.png' }] } },
] }] }] };
const standingsJson = { children: [{ name: 'Western Conference', standings: { entries: [{ team: { id: '100' } }, { team: { id: '101' } }] } }] };

test('Sync teams: creates a new league from ESPN with logos, conferences and empty drought dates', async () => {
  const db = { leagues: {} };
  const fj = feed({ [teamsUrl('mls')]: teamsJson, [standingsUrl('mls')]: standingsJson });
  const { lines } = await runSync({ db, fetchJson: fj, leagues: ['mls'] });
  const L = db.leagues.mls;
  assert.equal(L.status, 'soon');
  assert.equal(L.teams.length, 2);
  assert.deepEqual(L.droughts.map(d => d.key), ['championship', 'seriesWin', 'appearance']);
  const lafc = L.teams.find(t => t.abbr === 'lafc');
  assert.equal(lafc.espnId, '100'); assert.equal(lafc.logo, 'https://x/lafc.png'); assert.equal(lafc.division, 'Western Conference');
  assert.equal(lafc.lastChampionship, null);
  assert.match(lines[0], /2 added/);
  validateDb(db);
});

test('Sync teams: running again keeps every drought date, refreshes names, and reports teams ESPN no longer lists', async () => {
  const db = { leagues: {} };
  const fj = feed({ [teamsUrl('mls')]: teamsJson, [standingsUrl('mls')]: standingsJson });
  await runSync({ db, fetchJson: fj, leagues: ['mls'] });
  db.leagues.mls.teams[0].lastChampionship = '2022-11-05T23:00:00Z';
  db.leagues.mls.teams.push({ id: 'mls-gone', abbr: 'gone', name: 'Vanished SC', lastChampionship: null, lastSeriesWin: null, lastAppearance: null });
  const { lines } = await runSync({ db, fetchJson: fj, leagues: ['mls'], status: 'live' });
  assert.equal(db.leagues.mls.teams[0].lastChampionship, '2022-11-05T23:00:00Z');
  assert.equal(db.leagues.mls.teams.length, 3);                                   // nothing deleted
  assert.match(lines[0], /0 added/); assert.match(lines[0], /Vanished SC/);
  assert.equal(db.leagues.mls.status, 'live');
});

test('Sync teams: a feed failure is reported, not fatal; an unconfigured league is skipped', async () => {
  const db = { leagues: {} };
  const { lines } = await runSync({ db, fetchJson: feed({}, { [teamsUrl('wnba')]: 'FAIL' }), leagues: ['wnba', 'curling'] });
  assert.match(lines[0], /could not fetch/); assert.match(lines[1], /no sync settings/);
  assert.deepEqual(Object.keys(db.leagues), []);
});

// ---------------- Audit / backfill ----------------
const season = (year) => {                                          // two MLS playoff games in a given year
  const d = (m, day) => `${year}-${m}-${day}`;
  return [
    ev({ id: `${year}a`, start: `${d('11', '28')}T01:00Z`, headline: 'Western Conference Final', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2 }),
    ev({ id: `${year}b`, start: `${d('12', '08')}T01:00Z`, headline: 'MLS Cup', slug: 'mls-cup', a: 'aaa', b: 'ccc', winner: 'aaa', aId: 1, bId: 3 }),
  ];
};
const boardsFor = (year) => { const out = {}; for (const e of season(year)) out[scoreboardUrl('mls', e.date.slice(0, 10).replaceAll('-', ''))] = { events: season(year).filter(x => x.date.slice(0, 10) === e.date.slice(0, 10)) }; return out; };

test('Backfill: fills a brand-new league from the estimate, flags those times as approximate, and checks one champion per season', async () => {
  const db = mkDb();
  const out = await runAudit({ db, fetchJson: feed({ ...boardsFor(2023), ...boardsFor(2024) }), years: [2023, 2024], nowMs: NOW, apply: true, allowEstimates: true, leagues: ['mls'] });
  const a = find(db, 'mls', 'aaa');
  assert.ok(a.lastChampionship.startsWith('2024-12-08'));
  assert.deepEqual([...a.approx].sort(), ['lastAppearance', 'lastChampionship', 'lastSeriesWin']);
  assert.equal(out.report.estimatedFilled > 0, true);
  assert.deepEqual(out.report.coverage.mls[2023].champions, ['AAA FC']);
  const md = renderReport(out, { nowMs: NOW, years: [2023, 2024], leagues: ['mls'] });
  assert.match(md, /Season-by-season check/); assert.match(md, /Western Conference Final \(2\)/); assert.ok(!md.includes('⚠'));
  validateDb(db);
});

test('Backfill: without --allow-estimates a league is only filled where ESPN has the real game clock', async () => {
  const db = mkDb();
  const clock = { [summaryUrl('mls', '2024b')]: { plays: [{ text: 'Full Time', wallclock: '2024-12-08T03:02:00Z' }] } };
  const out = await runAudit({ db, fetchJson: feed({ ...boardsFor(2024) }, clock), years: [2024], nowMs: NOW, apply: true, leagues: ['mls'] });
  assert.ok(find(db, 'mls', 'aaa').lastChampionship.startsWith('2024-12-08T03:02'));    // real clock: filled, and NOT flagged
  assert.equal(find(db, 'mls', 'aaa').approx, undefined);
  assert.equal(find(db, 'mls', 'aaa').lastAppearance, find(db, 'mls', 'aaa').lastChampionship);   // same game, same stamp
  assert.ok(out.report.skippedApply.length > 0);                                                   // the conference final has no clock: left empty
  assert.equal(find(db, 'mls', 'bbb').lastAppearance, null);
});

test('Coverage check warns about a season with no games, one with no champion, and respects "no playoffs" years', async () => {
  const db = mkDb();
  db.leagues.nwsl.teams = [team('nwsl', 'aaa', 21), team('nwsl', 'bbb', 22)];
  const semi = ev({ id: 's1', start: '2021-11-14T01:00Z', headline: 'Semifinal', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 21, bId: 22 });
  const out = await runAudit({ db, fetchJson: feed({ [scoreboardUrl('nwsl', '20211114')]: { events: [semi] } }), years: [2019, 2020, 2021], nowMs: NOW, leagues: ['nwsl'] });
  const md = renderReport(out, { nowMs: NOW, years: [2019, 2020, 2021], leagues: ['nwsl'] });
  assert.match(md, /\| 2019 \| 0 \(none\) \| 0 \| ⚠ no playoff games found/);
  assert.match(md, /\| 2020 \| 0 \(none\) \| 0 \| no playoffs that year/);
  assert.match(md, /\| 2021 \| 1 \(type 3: 1\) \| 1 \| ⚠ games found but no champion detected/);
});

test('Audit only looks at seasons a league existed, and uses the pandemic-year playoff windows', async () => {
  const urls = [];
  const db = { leagues: { wnba: { teams: [team('wnba', 'aaa', 11)] }, nba: { teams: [team('nba', 'bos', 2)] } } };
  const fj = async url => { urls.push(url); return { events: [] }; };
  await runAudit({ db, fetchJson: fj, years: [1995, 2001, 2002, 2020], nowMs: NOW, leagues: ['wnba', 'nba'] });
  assert.ok(!urls.some(u => u.includes('basketball/wnba') && /dates=(1995|2001)/.test(u)));    // before ESPN's WNBA records
  assert.ok(urls.some(u => u.includes('basketball/wnba') && /dates=20020[89]/.test(u)));
  assert.ok(urls.some(u => u.includes('basketball/nba') && u.includes('dates=20200901')));     // the 2020 bubble playoffs
  assert.ok(!urls.some(u => u.includes('basketball/nba') && u.includes('dates=20200501')));    // not the normal April-June window
});

// ---------------- Validation ----------------
test('Validation accepts new leagues with empty dates and rejects bad status, bad dates and future dates', () => {
  const ok = { leagues: { mls: { status: 'soon', droughts: [{ field: 'lastChampionship' }], teams: [{ id: 'mls-a', name: 'A', lastChampionship: null }] } } };
  validateDb(ok);
  const bad = (mut) => { const d = JSON.parse(JSON.stringify(ok)); mut(d); return () => validateDb(d, Date.parse('2026-01-01T00:00:00Z')); };
  assert.throws(bad(d => { d.leagues.mls.status = 'maybe'; }), /status/);
  assert.throws(bad(d => { d.leagues.mls.teams[0].lastChampionship = '2026-22-46T21:38:15'; }), /Bad date/);
  assert.throws(bad(d => { d.leagues.mls.teams[0].lastChampionship = '2027-01-01T00:00:00Z'; }), /Future/);
  assert.throws(bad(d => { d.leagues.mls.teams[0].approx = 'lastChampionship'; }), /approx/);
});

// ---------------- Franchise matching, finals, and diagnostics ----------------
import { ESPN_BASE } from '../src/config.mjs';

test('Leagues synced from ESPN are matched strictly by ESPN id: a defunct team with the same abbreviation or name is NOT mixed in', async () => {
  const db = mkDb();
  find(db, 'wnba', 'aaa').name = 'Houston Comets'; find(db, 'wnba', 'aaa').abbr = 'hou';       // the relocated franchise
  const W = d => scoreboardUrl('wnba', d);
  const old = ev({ id: 'o1', start: '2024-12-07T23:00Z', headline: 'WNBA FINALS - GAME 3', a: 'hou', b: 'bbb', winner: 'hou', aId: 999, bId: 12, aName: 'Houston Comets', series: { bestOf: 3, wins: [2, 1], completed: true } });   // the ORIGINAL Comets: different id
  const { warnings } = await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feed({ [W(TODAY)]: { events: [old] } }), nowMs: NOW, rng });
  assert.equal(find(db, 'wnba', 'hou').lastChampionship, null);                                  // not credited to the new team
  assert.ok(warnings.some(w => w.includes('Houston Comets') && w.includes('id 999')));           // reported, with enough detail to decide what to do
  assert.notEqual(find(db, 'wnba', 'bbb').lastAppearance, null);                                 // the opponent still gets its appearance
});

test('Older ESPN ids and abbreviations of the same franchise can be listed on the team (aliasIds / aliases)', async () => {
  const db = mkDb();
  Object.assign(find(db, 'wnba', 'aaa'), { aliasIds: ['999'], aliases: ['con'] });
  const old = ev({ id: 'o2', start: '2024-12-07T23:00Z', headline: 'First Round - Game 2', a: 'con', b: 'bbb', winner: 'con', aId: 999, bId: 12, series: { bestOf: 3, wins: [2, 0] } });
  await runUpdate({ db, state: { processed: [], series: {} }, fetchJson: feed({ [scoreboardUrl('wnba', TODAY)]: { events: [old] } }), nowMs: NOW, rng });
  assert.notEqual(find(db, 'wnba', 'aaa').lastSeriesWin, null);
});

test('MLS: the title game is recognised because it is the only playoff match between the two conferences (ESPN names no rounds)', async () => {
  const db = mkDb();
  Object.assign(find(db, 'mls', 'aaa'), { division: 'Eastern Conference' }); Object.assign(find(db, 'mls', 'bbb'), { division: 'Eastern Conference' }); Object.assign(find(db, 'mls', 'ccc'), { division: 'Western Conference' });
  const confFinal = ev({ id: 'x1', start: '2024-12-01T01:00Z', headline: 'Series tied 1-1', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2 });
  const cup = ev({ id: 'x2', start: '2024-12-08T01:00Z', headline: 'Vancouver at New England', a: 'ccc', b: 'aaa', winner: 'ccc', aId: 3, bId: 1 });
  await run(db, { [MLS(YESTERDAY)]: { events: [confFinal] }, [MLS(TODAY)]: { events: [cup] } });
  assert.notEqual(find(db, 'mls', 'ccc').lastChampionship, null);
  assert.equal(find(db, 'mls', 'aaa').lastChampionship, null);       // won a conference final, not the cup
});

test('The title game is recognised from ANY label ESPN attaches (event name, round type, notes), not just the headline', async () => {
  const db = mkDb();
  const g = ev({ id: 'x3', start: '2024-12-07T01:00Z', headline: 'Series tied 1-1', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 21, bId: 22, name: 'x' });
  g.competitions[0].type = { id: '9', text: 'NWSL Championship', abbreviation: 'FINAL' };
  const NW = d => scoreboardUrl('nwsl', d);
  await run(db, { [NW(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'nwsl', 'aaa').lastChampionship, null);
});

test('WNBA: early seasons call the finals just "FINALS" (best-of-3), conference finals are not the title', async () => {
  const db = mkDb(); const state = { processed: [], series: {} };
  db.leagues.wnba.teams.push(team('wnba', 'ccc', 13));
  const W = d => scoreboardUrl('wnba', d);
  const g = (id, headline) => ev({ id, start: '2003-09-14T23:00Z', headline, a: 'aaa', b: /FINALS$/.test(headline) ? 'ccc' : 'bbb', winner: 'aaa', aId: 11, bId: /FINALS$/.test(headline) ? 13 : 12 });        // no series info from ESPN; the finals are against a different team
  const t = Date.parse('2003-09-15T04:00:00Z');
  const go = (events, now) => runUpdate({ db, state, fetchJson: feed({ [W(etDate(now))]: { events } }), nowMs: now, rng });
  await go([g('e1', 'EASTERN CONFERENCE FINALS - GAME 2')], t);
  await go([g('e2', 'EASTERN CONFERENCE FINALS - GAME 3')], t + 864e5);
  assert.equal(find(db, 'wnba', 'aaa').lastChampionship, null);       // best-of-3 conference finals won, but not the title
  assert.notEqual(find(db, 'wnba', 'aaa').lastSeriesWin, null);
  await go([g('f1', 'FINALS')], t + 2 * 864e5);
  assert.equal(find(db, 'wnba', 'aaa').lastChampionship, null);       // 1-0 in a best-of-3 finals
  await go([g('f2', 'FINALS')], t + 3 * 864e5);
  assert.notEqual(find(db, 'wnba', 'aaa').lastChampionship, null);    // 2-0: champion
});

test('Playoff windows now outlast late finals: WNBA to mid-November, MLS to year end', async () => {
  const { windowsFor, LEAGUES } = await import('../src/config.mjs');
  assert.deepEqual(windowsFor(LEAGUES.wnba, 2026), [['08-15', '11-15']]);
  assert.deepEqual(windowsFor(LEAGUES.mls, 2026), [['10-01', '12-31']]);
});

test('Audit report shows every finished game vs counted ones, the last game of seasons with no champion, and games that were NOT counted', async () => {
  const db = mkDb();
  const cup = ev({ id: 'd1', start: '2024-12-08T01:00Z', headline: 'Series tied 1-1', a: 'aaa', b: 'ccc', winner: 'aaa', aId: 1, bId: 3, name: 'Team A at Team C' });
  const reg = ev({ id: 'd2', start: '2024-12-07T01:00Z', headline: 'Regular finale', a: 'bbb', b: 'ccc', winner: 'bbb', aId: 2, bId: 3, type: 2 });
  const out = await runAudit({ db, fetchJson: feed({ [MLS('20241207')]: { events: [reg] }, [MLS('20241208')]: { events: [cup] } }), years: [2024], nowMs: NOW, leagues: ['mls'] });
  const md = renderReport(out, { nowMs: NOW, years: [2024], leagues: ['mls'] });
  assert.match(md, /\| 2024 \| 2 \(type 2: 1, type 3: 1\) \| 1 \| ⚠ games found but no champion detected/);
  assert.match(md, /Last counted game of seasons with no champion/);
  assert.match(md, /AAA FC vs CCC FC/);
  assert.match(md, /NOT counted/); assert.match(md, /not marked postseason \(season type 2\)/);
  assert.ok([...out.report.unknownTeams].length === 0);
});

test('Audit lists unmatched ESPN teams with their name and id so franchise moves can be decided', async () => {
  const db = mkDb();
  const g = ev({ id: 'u1', start: '2024-12-07T01:00Z', headline: 'MLS Cup', slug: 'mls-cup', a: 'chv', b: 'ccc', winner: 'ccc', aId: 777, bId: 3, aName: 'Chivas USA' });
  const out = await runAudit({ db, fetchJson: feed({ [MLS('20241207')]: { events: [g] } }), years: [2024], nowMs: NOW, leagues: ['mls'] });
  assert.ok([...out.report.unknownTeams].some(t => t.includes('Chivas USA') && t.includes('777')));
});

// ---------------- Soccer phases come from ESPN's season slug ----------------
test('MLS: ESPN gives soccer odd numeric season types; the slug "mls-cup" marks the title game, "regular-season" never counts', async () => {
  const db = mkDb();
  const cup = ev({ id: 's1', start: '2024-12-08T01:00Z', headline: 'New England Revolution at Vancouver Whitecaps', a: 'ccc', b: 'aaa', winner: 'ccc', aId: 3, bId: 1, type: 12312, slug: 'mls-cup' });
  const reg = ev({ id: 's2', start: '2024-12-07T01:00Z', headline: 'Team at Team', a: 'bbb', b: 'ccc', winner: 'bbb', aId: 2, bId: 3, type: 13846, slug: 'regular-season' });
  const { changes } = await run(db, { [MLS(TODAY)]: { events: [cup] }, [MLS(YESTERDAY)]: { events: [reg] } });
  assert.notEqual(find(db, 'mls', 'ccc').lastChampionship, null);
  assert.equal(find(db, 'mls', 'bbb').lastAppearance, null);                     // the regular-season game was ignored
  assert.equal(changes.length, 4);                                               // 3 for the winner (title, round win, appearance) + 1 for the runner-up
});

test('MLS conference finals slugs count as playoffs but are not the title game', async () => {
  const db = mkDb();
  const g = ev({ id: 's3', start: '2024-12-07T01:00Z', headline: 'Team at Team', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 1, bId: 2, type: 8620, slug: 'eastern-conference-playoffs---finals' });
  await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'aaa').lastSeriesWin, null);
  assert.equal(find(db, 'mls', 'aaa').lastChampionship, null);
});

test('NWSL: the old slugs "semifinals" and "finals" are playoff games; "finals" is the championship', async () => {
  const db = mkDb();
  const semi = ev({ id: 'w1', start: '2013-08-24T23:00Z', headline: 'Team at Team', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 21, bId: 22, type: 4612, slug: 'semifinals' });
  const fin = ev({ id: 'w2', start: '2013-08-31T23:00Z', headline: 'Team at Team', a: 'aaa', b: 'bbb', winner: 'bbb', aId: 21, bId: 22, type: 4613, slug: 'finals' });
  const reg = ev({ id: 'w3', start: '2013-08-17T23:00Z', headline: 'Team at Team', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 21, bId: 22, type: 4611, slug: 'regular-season' });
  const out = await runAudit({ db, fetchJson: feed({ [scoreboardUrl('nwsl', '20130824')]: { events: [semi] }, [scoreboardUrl('nwsl', '20130831')]: { events: [fin] }, [scoreboardUrl('nwsl', '20130817')]: { events: [reg] } }), years: [2013], nowMs: NOW, leagues: ['nwsl'] });
  assert.deepEqual(out.report.coverage.nwsl[2013].champions, ['BBB FC']);
  assert.equal(out.report.coverage.nwsl[2013].games, 2);
});

test('Old WNBA seasons label every game "PLAYOFFS": the title game is the last game of the season, so there is exactly one champion', async () => {
  const db = mkDb();
  db.leagues.wnba.teams.push(team('wnba', 'ccc', 13));
  const games = Array.from({ length: 11 }, (_, i) => ev({ id: `p${i}`, start: `2005-09-${String(1 + i).padStart(2, '0')}T23:00Z`, headline: 'PLAYOFFS', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 11, bId: 12 }));
  const boards = {};
  for (const g of games) boards[scoreboardUrl('wnba', g.date.slice(0, 10).replaceAll('-', ''))] = { events: [g] };
  const out = await runAudit({ db, fetchJson: feed(boards), years: [2005], nowMs: NOW, leagues: ['wnba'] });
  assert.deepEqual(out.report.coverage.wnba[2005].champions, ['AAA FC']);       // one, not one per series game
  // a thin season (too few games to trust) is NOT guessed
  const db2 = mkDb();
  const out2 = await runAudit({ db: db2, fetchJson: feed({ [scoreboardUrl('wnba', '20030826')]: { events: [ev({ id: 'q1', start: '2003-08-26T23:00Z', headline: 'PLAYOFFS', a: 'aaa', b: 'bbb', winner: 'aaa', aId: 11, bId: 12 })] } }), years: [2003], nowMs: NOW, leagues: ['wnba'] });
  assert.deepEqual(out2.report.coverage.wnba[2003].champions, []);
});

test('Sync teams keeps configured teams off the site (Houston Comets) and says so', async () => {
  const db = { leagues: {} };
  const tj = { sports: [{ leagues: [{ teams: [
    { team: { id: '6', abbreviation: 'HOU', displayName: 'Houston Comets', logos: [{ href: 'https://x/hou.png' }] } },
    { team: { id: '20', abbreviation: 'SEA', displayName: 'Seattle Storm', logos: [{ href: 'https://x/sea.png' }] } },
  ] }] }] };
  const { lines } = await runSync({ db, fetchJson: feed({ [teamsUrl('wnba')]: tj }), leagues: ['wnba'] });
  const L = db.leagues.wnba;
  assert.equal(L.teams.find(t => t.name === 'Houston Comets').hidden, true);
  assert.equal(L.teams.find(t => t.name === 'Seattle Storm').hidden, undefined);
  assert.match(lines[0], /kept off the site: Houston Comets/);
  validateDb(db);
});

test('Sync teams on a big-four league only refreshes logos: no teams added, no dates touched, no strict matching switched on', async () => {
  const db = { leagues: { nfl: { droughts: [], teams: [
    { id: 'nfl-no', abbr: 'no', name: 'New Orleans Saints', logo: 'https://a.espncdn.com/i/teamlogos/nhl/500/no.png', lastChampionship: '2010-02-07T23:00:00Z', lastSeriesWin: '2019-01-01T00:00:00Z', lastAppearance: '2020-01-01T00:00:00Z' },
    { id: 'nfl-gb', abbr: 'gb', name: 'Green Bay Packers', logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/gb.png', lastChampionship: null, lastSeriesWin: null, lastAppearance: null },
  ] } } };
  const tj = { sports: [{ leagues: [{ teams: [
    { team: { id: '18', abbreviation: 'NO', displayName: 'New Orleans Saints', logos: [{ href: 'https://a.espncdn.com/i/teamlogos/nfl/500/no.png' }] } },
    { team: { id: '9', abbreviation: 'GB', displayName: 'Green Bay Packers', logos: [{ href: 'https://a.espncdn.com/i/teamlogos/nfl/500/gb.png' }] } },
    { team: { id: '99', abbreviation: 'XYZ', displayName: 'Expansion Team', logos: [{ href: 'https://x/xyz.png' }] } },
  ] }] }] };
  const before = JSON.stringify(db.leagues.nfl.teams[0]);
  const { lines } = await runSync({ db, fetchJson: feed({ [teamsUrl('nfl')]: tj }), leagues: ['nfl'] });
  const [no, gb] = db.leagues.nfl.teams;
  assert.equal(no.logo, 'https://a.espncdn.com/i/teamlogos/nfl/500/no.png');
  assert.equal(no.lastChampionship, '2010-02-07T23:00:00Z');
  assert.equal(db.leagues.nfl.teams.length, 2);                // the unknown ESPN team was not added
  assert.equal(no.espnId, undefined);
  assert.match(lines[0], /refreshed 1 logo/);
});

// ---------------- Old soccer data: winners from the score, the shootout, or the notes ----------------
test('Soccer: the score decides the winner even when ESPN\'s own winner flag is missing or wrong', async () => {
  const db = mkDb();
  const g = ev({ id: 'k1', start: '2024-12-07T01:00Z', headline: 'Team at Team', a: 'aaa', b: 'bbb', scoreA: 1, scoreB: 2, aId: 1, bId: 2, type: 8620, slug: 'western-conference-playoffs---final' });
  g.competitions[0].competitors[0].winner = true;                     // ESPN flags the loser (seen in old MLS records)
  await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'bbb').lastSeriesWin, null);
  assert.equal(find(db, 'mls', 'aaa').lastSeriesWin, null);
});

test('Soccer: a final level after extra time is decided by the shootout score (MLS Cup 2006)', async () => {
  const db = mkDb();
  const g = ev({ id: 'k2', start: '2024-12-07T01:00Z', headline: 'Houston at New England', a: 'aaa', b: 'bbb', scoreA: 1, scoreB: 1, aId: 1, bId: 2, type: 1426, slug: 'final' });
  g.competitions[0].competitors[0].shootoutScore = 4; g.competitions[0].competitors[1].shootoutScore = 3;
  await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'aaa').lastChampionship, null);
  assert.equal(find(db, 'mls', 'bbb').lastChampionship, null);
});

test('Soccer: with no flag and no shootout score, the winner named in the notes is used (NWSL 2016: "win 3-2 on penalties")', async () => {
  const db = mkDb();
  const g = ev({ id: 'k3', start: '2024-12-07T01:00Z', headline: 'AAA FC at BBB FC', a: 'aaa', b: 'bbb', scoreA: 2, scoreB: 2, aId: 21, bId: 22, type: 6799, slug: 'finals', aName: 'Washington Spirit', bName: 'North Carolina Courage' });
  g.competitions[0].notes = [{ headline: 'North Carolina Courage win 3-2 on penalties' }];
  await run(db, { [scoreboardUrl('nwsl', TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'nwsl', 'bbb').lastChampionship, null);
  assert.equal(find(db, 'nwsl', 'aaa').lastChampionship, null);
});

test('Two-legged tie: the team named as advancing on aggregate gets the series win, even if it lost the second leg', async () => {
  const db = mkDb();
  const g = ev({ id: 'k4', start: '2024-12-07T01:00Z', headline: '2nd Leg - AAA FC win 3-2 on aggregate', a: 'bbb', b: 'aaa', scoreA: 1, scoreB: 0, aId: 2, bId: 1, type: 3000, slug: 'eastern-conference-semifinals', aName: 'BBB FC', bName: 'AAA FC' });   // bbb won the match
  await run(db, { [MLS(TODAY)]: { events: [g] } });
  assert.notEqual(find(db, 'mls', 'aaa').lastSeriesWin, null);
  assert.equal(find(db, 'mls', 'bbb').lastSeriesWin, null);
});

test('Backfill: if several games in a season are flagged as the title game, only the LAST one is; the others stay ordinary rounds', async () => {
  const db = mkDb();
  const mk = (id, day, slug, w) => ev({ id, start: `2013-11-${day}T23:00Z`, headline: 'Team at Team', a: 'aaa', b: 'bbb', winner: w, aId: 1, bId: 2, type: 4000, slug });
  const games = [mk('t1', '02', 'final', 'aaa'), mk('t2', '09', 'final', 'bbb')];     // an earlier game wrongly carries the final slug
  const out = await runAudit({ db, fetchJson: feed({ [MLS('20131102')]: { events: [games[0]] }, [MLS('20131109')]: { events: [games[1]] } }), years: [2013], nowMs: NOW, leagues: ['mls'] });
  assert.deepEqual(out.report.coverage.mls[2013].champions, ['BBB FC']);
});

test('Backfill: seasons ESPN only labels "YYYY-playoffs" use the last game as the title game; unlabelled partial seasons are not guessed', async () => {
  const mkGame = (id, date, slug, w) => ev({ id, start: `${date}T23:00Z`, headline: 'Team at Team', a: 'aaa', b: 'ccc', winner: w, aId: 1, bId: 3, type: 1602, slug });
  const db = mkDb();
  const out = await runAudit({ db, fetchJson: feed({ [MLS('20071110')]: { events: [mkGame('y1', '2007-11-10', '2007-playoffs', 'aaa')] }, [MLS('20071118')]: { events: [mkGame('y2', '2007-11-18', '2007-playoffs', 'ccc')] } }), years: [2007], nowMs: NOW, leagues: ['mls'] });
  assert.deepEqual(out.report.coverage.mls[2007].champions, ['CCC FC']);
  const db2 = mkDb();
  const out2 = await runAudit({ db: db2, fetchJson: feed({ [MLS('20041031')]: { events: [mkGame('z1', '2004-10-31', 'eastern-conference-semi-finals', 'aaa')] } }), years: [2004], nowMs: NOW, leagues: ['mls'] });
  assert.deepEqual(out2.report.coverage.mls[2004].champions, []);          // the final is missing from ESPN: left empty, never guessed
});

test('The "only match between the two conferences" rule is not used for old seasons (conferences were not strict brackets)', async () => {
  const db = mkDb();
  Object.assign(find(db, 'mls', 'aaa'), { division: 'Eastern Conference' }); Object.assign(find(db, 'mls', 'ccc'), { division: 'Western Conference' });
  const g = ev({ id: 'q1', start: '2008-11-09T23:00Z', headline: 'Team at Team', a: 'aaa', b: 'ccc', winner: 'aaa', aId: 1, bId: 3, type: 2131, slug: 'conference-semifinals' });
  const out = await runAudit({ db, fetchJson: feed({ [MLS('20081109')]: { events: [g] } }), years: [2008], nowMs: NOW, leagues: ['mls'] });
  assert.deepEqual(out.report.coverage.mls[2008].champions, []);
});

// ---------------- Set a date by hand ----------------
import { applyManualDate } from '../src/manual.mjs';
import { etWallToIso } from '../src/time.mjs';

test('Manual dates are entered in US Eastern time with daylight saving handled', () => {
  assert.equal(etWallToIso('2004-11-14 17:30:15', () => 0), '2004-11-14T22:30:15Z');   // November: EST, UTC-5
  assert.equal(etWallToIso('2022-07-04 20:00:00', () => 0), '2022-07-05T00:00:00Z');   // July: EDT, UTC-4
  assert.match(etWallToIso('1998-11-01 17:15', () => 42), /^1998-11-01T22:15:42Z$/);    // seconds are random unless given
  assert.throws(() => etWallToIso('Nov 14 2004', () => 0), /must look like/);
  assert.throws(() => etWallToIso('2004-13-14 17:30', () => 0), /not valid/);
});

test('Set a date by hand: finds the team by name, accepts a clock key, flags estimates, can clear, refuses nonsense', () => {
  const db = { leagues: { mls: { droughts: [{ key: 'championship', field: 'lastChampionship' }, { key: 'appearance', field: 'lastAppearance' }], teams: [{ id: 'mls-dc', abbr: 'dc', name: 'D.C. United', lastChampionship: null, lastAppearance: null }] } } };
  const r = applyManualDate(db, { league: 'mls', team: 'd.c. united', field: 'championship', date: '2004-11-14 17:30', approx: true }, () => 7, Date.parse('2026-12-20T00:00:00Z'));
  assert.equal(r.after, '2004-11-14T22:30:07Z');
  assert.equal(db.leagues.mls.teams[0].lastChampionship, '2004-11-14T22:30:07Z');
  assert.deepEqual(db.leagues.mls.teams[0].approx, ['lastChampionship']);
  validateDb(db);
  applyManualDate(db, { league: 'mls', team: 'D.C. United', field: 'lastChampionship', date: '2004-11-14 17:30:00', approx: false }, () => 7);
  assert.equal(db.leagues.mls.teams[0].approx, undefined);                                   // an exact entry removes the estimate flag
  applyManualDate(db, { league: 'mls', team: 'dc', field: 'championship', clear: true }, () => 0);
  assert.equal(db.leagues.mls.teams[0].lastChampionship, null);
  assert.throws(() => applyManualDate(db, { league: 'mls', team: 'Nobody FC', field: 'championship', date: '2004-11-14 17:30' }, () => 0), /No team/);
  assert.throws(() => applyManualDate(db, { league: 'mls', team: 'dc', field: 'nonsense', date: '2004-11-14 17:30' }, () => 0), /not a clock/);
  assert.throws(() => applyManualDate(db, { league: 'mls', team: 'dc', field: 'championship', date: '2030-01-01 12:00' }, () => 0, Date.parse('2026-12-20T00:00:00Z')), /future/);
  assert.throws(() => applyManualDate(db, { league: 'xfl', team: 'dc', field: 'championship', date: '2004-11-14 17:30' }, () => 0), /Unknown league/);
});

test('MLS live: a cross-conference FIRST-ROUND game (2022) is not the title game; the real MLS Cup still is', async () => {
  const db = mkDb();
  Object.assign(find(db, 'mls', 'aaa'), { division: 'Western Conference' }); Object.assign(find(db, 'mls', 'bbb'), { division: 'Eastern Conference' }); Object.assign(find(db, 'mls', 'ccc'), { division: 'Western Conference' });
  const early = ev({ id: 'e1', start: '2024-12-07T01:00Z', headline: 'Team at Team', a: 'bbb', b: 'aaa', winner: 'aaa', aId: 2, bId: 1, type: 10589, slug: 'western-conference-playoffs---first-round' });
  await run(db, { [MLS(YESTERDAY)]: { events: [early] } });
  assert.equal(find(db, 'mls', 'aaa').lastChampionship, null);
  const cup = ev({ id: 'e2', start: '2024-12-08T01:00Z', headline: 'Team at Team', a: 'bbb', b: 'ccc', winner: 'ccc', aId: 2, bId: 3, type: 10586, slug: 'mls-playoffs-championship-match' });   // an unfamiliar title-game slug: the cross-conference rule is the safety net
  await run(db, { [MLS(TODAY)]: { events: [cup] } });
  assert.notEqual(find(db, 'mls', 'ccc').lastChampionship, null);
});

test('Known gaps are labelled in the report instead of raising warnings', async () => {
  const db = mkDb();
  const out = await runAudit({ db, fetchJson: feed({}), years: [2004], nowMs: NOW, leagues: ['mls'] });
  const md = renderReport(out, { nowMs: NOW, years: [2004], leagues: ['mls'] });
  assert.match(md, /known gap: ESPN has no 2004 MLS Cup/);
  assert.match(md, /Seasons that need attention \(no games, or not exactly one champion\): 0/);
});
