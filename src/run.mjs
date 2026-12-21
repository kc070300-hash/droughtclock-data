// Command line entry point:
//   node src/run.mjs update [--dry] [--force]
//   node src/run.mjs sync-teams [--league wnba,mls,nwsl] [--status live|soon]
//   node src/run.mjs build-titles [--league epl,laliga,bundesliga,seriea,ligue1] [--from 1994]
//   node src/run.mjs probe --espn basketball/mens-college-basketball --dates 20260406,20260319
//   node src/run.mjs set --league mls --team "D.C. United" --field championship --date "2004-11-14 17:30" [--approx] [--clear]
//   node src/run.mjs audit [--league mls,wnba] [--from 1996 | --years 2025,2026] [--apply [--min-gap MINUTES] [--allow-estimates]]
import fs from 'node:fs';
import { randomInt } from 'node:crypto';
import { runUpdate } from './update.mjs';
import { runAudit, renderReport } from './audit.mjs';
import { runSync } from './sync.mjs';
import { validateDb } from './validate.mjs';
import { applyManualDate } from './manual.mjs';
import { buildTitleHistory } from './tables.mjs';
import { runProbe } from './probe.mjs';
import { applyTitles, applySeed, championSeed } from './titles.mjs';
import { parseStandings, detectClinch } from './tablelive.mjs';
import { standingsUrl } from './espn.mjs';
import { LEAGUES } from './config.mjs';
import { formatET } from './time.mjs';

const read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const write = (p, o) => fs.writeFileSync(new URL(p, import.meta.url), JSON.stringify(o, null, 2) + '\n');
const DATA = '../data/droughts.json', STATE = '../data/state.json', CHANGES = '../data/changes.json', BEAT = '../data/heartbeat.txt';

async function fetchJson(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'droughtclock-updater/1.0', accept: 'application/json' } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) { err = e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
  }
  throw err;
}

async function fetchText(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 30000);
      const res = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; droughtclock-updater/1.0)', accept: 'text/csv,text/plain,*/*' } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) { err = e; await new Promise(r => setTimeout(r, 1000 * (i + 1))); }
  }
  throw err;
}

const [cmd, ...args] = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = n => { const i = args.indexOf(n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null; };
const list = v => (v || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const nowMs = Date.now();
const rng = () => randomInt(0, 60);

if (cmd === 'update') {
  const db = read(DATA), state = read(STATE);
  const before = JSON.stringify(db);
  let titles = null; try { titles = read('../data/history/titles.json'); } catch { /* not built yet */ }
  const out = await runUpdate({ db, state, fetchJson, nowMs, rng, log: m => console.log(m), force: flag('--force'), titles });
  out.warnings.forEach(w => console.warn('WARNING:', w));
  validateDb(out.db, nowMs);
  if (flag('--dry')) { console.log(`dry run: ${out.changes.length} change(s)`); process.exit(0); }
  if (JSON.stringify(out.db) !== before) write(DATA, out.db);
  write(STATE, out.state);
  if (out.changes.length) {
    let log = []; try { log = read(CHANGES); } catch {}
    write(CHANGES, [...out.changes, ...log].slice(0, 500));
  }
  // one tiny commit a day keeps GitHub from pausing the schedule in a quiet off-season
  const today = new Date(nowMs).toISOString().slice(0, 10);
  let beat = ''; try { beat = fs.readFileSync(new URL(BEAT, import.meta.url), 'utf8').trim(); } catch {}
  if (beat !== today) fs.writeFileSync(new URL(BEAT, import.meta.url), today + '\n');
  console.log(`done: ${out.changes.length} change(s)`);
} else if (cmd === 'sync-teams') {
  const db = read(DATA);
  const leagues = list(opt('--league')).length ? list(opt('--league')) : ['wnba', 'mls', 'nwsl'];
  const status = opt('--status');
  if (status && !['live', 'soon'].includes(status)) { console.error('--status must be live or soon'); process.exit(2); }
  const before = JSON.stringify(db);
  const { lines } = await runSync({ db, fetchJson, leagues, status });
  try {                                                  // table leagues (World Soccer): new clubs get their title history straight away
    const titles = read('../data/history/titles.json');
    const tl = leagues.filter(l => LEAGUES[l] && LEAGUES[l].format === 'table');
    if (tl.length) { const r = applyTitles(db, titles, tl); lines.push(`titles: ${r.changes.length} club(s) given their last league title from the saved history`); }
  } catch { /* no saved history yet: run "Build World Soccer titles" */ }
  for (const lk of leagues) {                            // leagues with a saved history (men's college basketball: the national champions)
    const seed = LEAGUES[lk] && LEAGUES[lk].seed;
    if (!seed || !db.leagues[lk]) continue;
    try {
      const r = applySeed(db, lk, championSeed(read(`../data/history/${seed.file}`)), seed.field);
      lines.push(`${lk}: ${r.changes.length} program(s) given their last national title from the saved history` + (r.unmatched.length ? `; NOT matched to a team (check the spelling): ${r.unmatched.join(', ')}` : ''));
    } catch (e) { lines.push(`${lk}: could not read the saved history (${e.message})`); }
  }
  validateDb(db, nowMs);
  if (JSON.stringify(db) !== before) write(DATA, db);
  const md = `# Sync teams\n\n${lines.map(l => '- ' + l).join('\n')}\n`;
  fs.mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../reports/sync-latest.md', import.meta.url), md);
  console.log(md);
} else if (cmd === 'probe') {
  const lines = await runProbe({ fetchJson, espn: opt('--espn'), dates: list(opt('--dates')) });
  fs.mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../reports/probe-latest.md', import.meta.url), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
} else if (cmd === 'build-titles') {
  const champions = read('../data/history/champions.json');
  const leagues = list(opt('--league')).length ? list(opt('--league')) : ['epl', 'laliga', 'bundesliga', 'seriea', 'ligue1'];
  const built = await buildTitleHistory({ champions, fetchText, leagues, fromYear: Number(opt('--from') || 1994), nowMs, rng, log: m => console.log(m) });
  let existing = { leagues: {} }; try { existing = read('../data/history/titles.json'); } catch {}
  const titles = { generatedAt: built.generatedAt, leagues: { ...existing.leagues, ...built.leagues } };
  write('../data/history/titles.json', titles);
  const db = read(DATA);
  const applied = applyTitles(db, titles, leagues);
  validateDb(db, nowMs);
  write(DATA, db);
  const md = ['# World Soccer: league titles', '', `Built ${built.generatedAt}. A date marked "estimated" means the exact day or minute is unknown; the team page says so.`, '', '## What happened', ...built.lines.map(l => '- ' + l), ''];
  for (const lk of leagues) {
    const list = (built.leagues[lk] || []).slice(-14).reverse();
    if (!list.length) continue;
    md.push(`## ${LEAGUES[lk].name}: most recent titles`, '', '| Season ended | Champion | Clock starts (ET) | How |', '|---|---|---|---|', ...list.map(e => `| ${e.y} | ${e.club} | ${formatET(e.at)} | ${e.how} |`), '');
  }
  md.push('## Clubs in your data that will show NEVER (check this list: every club here should truly never have won the league)', '');
  for (const lk of leagues) if (applied.never[lk]) md.push(`- **${LEAGUES[lk].name}**: ${applied.never[lk].join(', ') || '(none)'}`);
  md.push('', '## Past champions that are not in your data right now (relegated or defunct; they get their date back automatically if they return)', '');
  for (const lk of leagues) if (applied.unmatched[lk]) md.push(`- **${LEAGUES[lk].name}**: ${applied.unmatched[lk].join(', ') || '(none)'}`);
  md.push('', '## Live table check (is ESPN\'s league table being read correctly right now?)', '');
  for (const lk of leagues) {
    try {
      const entries = parseStandings(await fetchJson(standingsUrl(lk)));
      const det = detectClinch(entries, { pointsForWin: 3 });
      const top = [...entries].sort((a, b) => b.pts - a.pts).slice(0, 2).map(e => `${e.name} ${e.pts} pts (${e.gp} played)`).join(', ');
      md.push(`- **${LEAGUES[lk].name}**: read ${entries.length} clubs; top: ${top || 'n/a'}; status: ${det.status}${det.reason ? ' (' + det.reason + ')' : ''}`);
    } catch (e) { md.push(`- **${LEAGUES[lk].name}**: could not read ESPN's table (${e.message})`); }
  }
  md.push('', `## Dates written to the site: ${applied.changes.length}`, '', ...applied.changes.map(c => `- ${c.league}: ${c.team} (${c.season} title) -> ${formatET(c.after)}`), '');
  fs.mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../reports/titles-latest.md', import.meta.url), md.join('\n'));
  console.log(md.join('\n'));
} else if (cmd === 'set') {
  try {
    const db = read(DATA);
    const r = applyManualDate(db, { league: (opt('--league') || '').toLowerCase(), team: opt('--team'), field: opt('--field'), date: opt('--date'), approx: flag('--approx'), clear: flag('--clear') }, rng, nowMs);
    validateDb(db, nowMs);
    db.updatedAt = new Date(nowMs).toISOString().replace(/\.\d+Z/, 'Z');
    write(DATA, db);
    console.log(`${r.team} ${r.field}: ${r.before} -> ${r.after}${flag('--approx') ? ' (time of day marked as an estimate)' : ''}`);
  } catch (e) { console.error('ERROR: ' + e.message); process.exit(1); }
} else if (cmd === 'audit') {
  const db = read(DATA);
  const thisYear = new Date(nowMs).getUTCFullYear();
  let years;
  if (opt('--years')) years = opt('--years').split(',').map(Number);
  else if (opt('--from')) { years = []; for (let y = Number(opt('--from')); y <= thisYear; y++) years.push(y); }
  else years = [thisYear - 1, thisYear];
  const leagues = list(opt('--league'));
  const result = await runAudit({ db, fetchJson, years, nowMs, apply: flag('--apply'), minGapMin: Number(opt('--min-gap') ?? 0), allowEstimates: flag('--allow-estimates'), leagues, log: m => console.log(m) });
  const md = renderReport(result, { nowMs, years, leagues: leagues.length ? leagues : null });
  fs.mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../reports/audit-latest.md', import.meta.url), md);
  if (flag('--apply') && result.applied.length) { validateDb(db, nowMs); write(DATA, db); }
  console.log(md);
} else {
  console.log('usage: node src/run.mjs update [--dry] [--force] | set --league L --team T --field F --date "YYYY-MM-DD HH:MM" [--approx|--clear] | sync-teams [--league a,b] [--status live|soon] | audit [--league a,b] [--from YEAR | --years Y1,Y2] [--apply] [--min-gap N] [--allow-estimates]');
  process.exit(2);
}
