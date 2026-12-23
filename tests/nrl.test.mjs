import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEAGUES } from '../src/config.mjs';
import { normalizeEvent, countsAsPlayoffGame } from '../src/espn.mjs';
import { applySeed, championSeed, applyLastYear, lastYearSeed } from '../src/titles.mjs';

const hist = f => JSON.parse(fs.readFileSync(new URL(`../data/history/${f}`, import.meta.url), 'utf8'));
const CLUBS = ['Brisbane Broncos', 'Canberra Raiders', 'Canterbury-Bankstown Bulldogs', 'Cronulla-Sutherland Sharks', 'Dolphins', 'Gold Coast Titans', 'Manly-Warringah Sea Eagles', 'Melbourne Storm',
  'Newcastle Knights', 'New Zealand Warriors', 'North Queensland Cowboys', 'Parramatta Eels', 'Penrith Panthers', 'South Sydney Rabbitohs', 'St. George Illawarra Dragons', 'Sydney Roosters', 'Wests Tigers'];
const db = names => ({ leagues: { nrl: { teams: names.map((name, i) => ({ id: 'nrl-' + i, name, lastChampionship: null, lastAppearance: null })) } } });
const game = (slug, extra = {}) => normalizeEvent('nrl', {
  id: '1', date: '2026-10-04T08:30:00Z', name: 'Newcastle Knights at Sydney Roosters', season: { year: 2026, type: 2, slug },
  status: { type: { completed: true } },
  competitions: [{ status: { type: { completed: true } }, notes: extra.headline ? [{ headline: extra.headline }] : [], competitors: [
    { id: '1', homeAway: 'home', team: { id: '1', abbreviation: 'SYD', displayName: 'Sydney Roosters' }, score: '19', winner: true },
    { id: '2', homeAway: 'away', team: { id: '2', abbreviation: 'NEW', displayName: 'Newcastle Knights' }, score: '18' }] }],
});

test('NRL has two clocks and saved lists with every current club', () => {
  const c = LEAGUES.nrl;
  assert.deepEqual(c.meta.droughts.map(d => d.field), ['lastChampionship', 'lastAppearance']);
  assert.equal(hist('nrl-champions.json').champions.length, 120);
  assert.equal(hist('nrl-appearances.json').schools.length, 17);
  assert.deepEqual(hist('nrl-appearances.json').schools.map(s => s[0]).sort(), [...CLUBS].sort());
});

test('Finals games (the slug says final) count; regular-season games do not; the last game is the grand final', () => {
  assert.equal(countsAsPlayoffGame(game('2026-final-nrl')), true);
  assert.equal(countsAsPlayoffGame(game('2026-regular-season-nrl')), false);
  assert.equal(countsAsPlayoffGame(game('2026-final-nrl', { headline: 'All Stars' })), false);
});

test('Seeding by club name: full names, and nickname-only names as ESPN may list them', () => {
  for (const names of [CLUBS, ['Panthers', 'Warriors', 'Wests Tigers', 'Rabbitohs', 'Bulldogs', 'Storm', 'Dolphins', 'Knights', 'Broncos', 'Eels', 'Roosters', 'Sharks', 'Cowboys', 'Raiders', 'Sea Eagles', 'Dragons', 'Titans']]) {
    const d = db(names), al = LEAGUES.nrl.schoolAliases;
    const r = applySeed(d, 'nrl', championSeed(hist('nrl-champions.json')), 'lastChampionship', al);
    const yr = n => new Date(d.leagues.nrl.teams.find(t => t.name === n).lastChampionship).getUTCFullYear();
    const pick = (a, b) => names.includes(a) ? a : b;
    assert.equal(yr(pick('Sydney Roosters', 'Roosters')), 2026);
    assert.equal(yr(pick('Brisbane Broncos', 'Broncos')), 2025);
    assert.equal(yr(pick('Melbourne Storm', 'Storm')), 2020);          // 2007 and 2009 were stripped
    assert.equal(yr(pick('Parramatta Eels', 'Eels')), 1986);
    assert.equal(yr(pick('St. George Illawarra Dragons', 'Dragons')), 2010);
    assert.equal(yr(pick('Wests Tigers', 'Wests Tigers')), 2005);
    assert.equal(d.leagues.nrl.teams.find(t => /Dolphins/.test(t.name)).lastChampionship, null);
    assert.equal(r.unmatched.length, 0, r.unmatched.join(', '));
    const a = applyLastYear(d, 'nrl', lastYearSeed(hist('nrl-appearances.json')), 'lastAppearance', al, 2026, '08-31');
    assert.equal(a.unmatched.length, 0);
    assert.equal(new Date(d.leagues.nrl.teams.find(t => /Tigers/.test(t.name)).lastAppearance).getUTCFullYear(), 2011);
  }
});

test('College seeding still matches by school', () => {
  const d = { leagues: { x: { teams: [{ name: 'Michigan Wolverines', school: 'Michigan' }, { name: 'Michigan State Spartans', school: 'Michigan State' }] } } };
  const r = applySeed(d, 'x', [{ school: 'Michigan', y: 2018, at: '2018-04-01T00:00:00Z' }], 'lastChampionship');
  assert.equal(d.leagues.x.teams[0].lastChampionship, '2018-04-01T00:00:00Z'); assert.equal(d.leagues.x.teams[1].lastChampionship, undefined); assert.equal(r.unmatched.length, 0);
});

test('NRL audit end to end: nine finals games, the last is the grand final, regular season ignored', async () => {
  const { runAudit } = await import('../src/audit.mjs');
  const { scoreboardUrl } = await import('../src/espn.mjs');
  const T = { SYD: 'Sydney Roosters', NEW: 'Newcastle Knights', PEN: 'Penrith Panthers', WAR: 'New Zealand Warriors', DOL: 'Dolphins', CRO: 'Cronulla-Sutherland Sharks', SOU: 'South Sydney Rabbitohs', NQ: 'North Queensland Cowboys', BRI: 'Brisbane Broncos' };
  const mk = (id, date, a, b, w, slug) => ({ id, date, name: `${b} at ${a}`, season: { year: 2026, type: 2, slug },
    competitions: [{ status: { type: { completed: true } }, notes: [], competitors: [
      { id: a, homeAway: 'home', team: { id: a, abbreviation: a, displayName: T[a] }, score: w === a ? '20' : '10', winner: w === a },
      { id: b, homeAway: 'away', team: { id: b, abbreviation: b, displayName: T[b] }, score: w === b ? '20' : '10', winner: w === b }] }] });
  const F = '2026-final-nrl';
  const games = [
    mk('r', '2026-08-30T08:00:00Z', 'BRI', 'SYD', 'BRI', '2026-regular-season-nrl'),
    mk('1', '2026-09-12T08:00:00Z', 'PEN', 'SYD', 'PEN', F), mk('2', '2026-09-12T10:00:00Z', 'WAR', 'DOL', 'WAR', F),
    mk('3', '2026-09-13T08:00:00Z', 'CRO', 'SOU', 'CRO', F), mk('4', '2026-09-13T10:00:00Z', 'NEW', 'NQ', 'NEW', F),
    mk('5', '2026-09-19T08:00:00Z', 'SYD', 'CRO', 'SYD', F), mk('6', '2026-09-20T08:00:00Z', 'NEW', 'DOL', 'NEW', F),
    mk('7', '2026-09-26T08:00:00Z', 'SYD', 'PEN', 'SYD', F), mk('8', '2026-09-27T08:00:00Z', 'NEW', 'WAR', 'NEW', F),
    mk('9', '2026-10-04T08:30:00Z', 'SYD', 'NEW', 'SYD', F),
  ];
  const fetchJson = async url => {
    for (const g of games) { const d = g.date.slice(0, 10).replaceAll('-', ''); if (url === scoreboardUrl('nrl', d)) return { events: games.filter(x => x.date.startsWith(g.date.slice(0, 10))) }; }
    return { events: [] };
  };
  const db = { leagues: { nrl: { teams: Object.entries(T).filter(([k]) => k !== 'BRI').map(([abbr, name]) => ({ id: 'nrl-' + abbr, abbr, name, lastChampionship: null, lastAppearance: null })).concat([{ id: 'nrl-BRI', abbr: 'BRI', name: T.BRI, lastChampionship: null, lastAppearance: null }]) } } };
  const out = await runAudit({ db, fetchJson, years: [2026], nowMs: Date.parse('2026-12-23T00:00:00Z'), leagues: ['nrl'], apply: true, allowEstimates: true });
  const row = out.report.coverage?.nrl?.[2026] || null;
  const t = n => db.leagues.nrl.teams.find(x => x.abbr === n);
  assert.ok(String(t('SYD').lastChampionship).startsWith('2026-10-04'), String(t('SYD').lastChampionship));
  assert.equal(t('NEW').lastChampionship, null);
  assert.ok(String(t('NEW').lastAppearance).startsWith('2026-10-04'));
  assert.ok(String(t('NQ').lastAppearance).startsWith('2026-09-13'));
  assert.equal(t('BRI').lastAppearance, null);                       // a regular-season game is not a finals appearance
  assert.ok(out.report.games >= 9);
});

test('IPL: the probe is set up for ESPN cricket series 8048, and the saved lists cover every franchise', async () => {
  const { COLLEGE_SPORTS } = await import('../src/probe.mjs');
  const p = COLLEGE_SPORTS.find(s => s.key === 'ipl');
  assert.equal(p.espn, 'cricket/8048'); assert.ok(p.dates.length >= 5);
  const c = hist('ipl-champions.json').champions;
  assert.equal(c.length, 19); assert.equal(c.at(-1)[1], 'Royal Challengers Bengaluru');
  assert.equal(hist('ipl-appearances.json').schools.length, 10);
});

test('Probe report always says the code version, and says so when nothing matched', async () => {
  const { runProbeCollege } = await import('../src/probe.mjs');
  const none = (await runProbeCollege({ fetchJson: async () => ({}), only: 'nosuchsport' })).join('\n');
  assert.match(none, /Code version \d+/); assert.match(none, /Nothing matched "nosuchsport"/); assert.match(none, /ipl/);
  const ok = (await runProbeCollege({ fetchJson: async () => ({ events: [] }), only: 'ipl' })).join('\n');
  assert.match(ok, /ESPN probe: cricket\/8048/);
});

test('IPL has no ESPN feed: sync builds its ten franchises from the config, audit and live update skip it, the saved lists seed both clocks', async () => {
  const { runSync } = await import('../src/sync.mjs');
  const { runAudit } = await import('../src/audit.mjs');
  const db = { leagues: {} };
  const lines = await runSync({ db, fetchJson: async () => { throw new Error('ESPN must not be called'); }, leagues: ['ipl'], status: 'unchanged' }).then(r => r.lines || r);
  const L = db.leagues.ipl;
  assert.equal(L.teams.length, 10, JSON.stringify(lines));
  assert.deepEqual(L.droughts.map(d => d.field), ['lastChampionship', 'lastAppearance']);
  const al = LEAGUES.ipl.schoolAliases;
  const r = applySeed(db, 'ipl', championSeed(hist('ipl-champions.json')), 'lastChampionship', al);
  const t = n => L.teams.find(x => x.name === n);
  assert.ok(String(t('Royal Challengers Bengaluru').lastChampionship).startsWith('2026-05-31'));
  assert.ok(String(t('Chennai Super Kings').lastChampionship).startsWith('2023-05-29'));
  assert.equal(t('Delhi Capitals').lastChampionship, null);
  assert.equal(r.unmatched.length, 0, r.unmatched.join(', '));
  const a = applyLastYear(db, 'ipl', lastYearSeed(hist('ipl-appearances.json')), 'lastAppearance', al, 2026, '05-15');
  assert.equal(a.unmatched.length, 0);
  assert.equal(new Date(t('Delhi Capitals').lastAppearance).getUTCFullYear(), 2021);
  const out = await runAudit({ db, fetchJson: async () => { throw new Error('no ESPN'); }, years: [2026], nowMs: Date.parse('2026-12-23T00:00:00Z'), leagues: ['ipl'] });
  assert.equal(out.report.games, 0);
});
