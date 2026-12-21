// Command line entry point:
//   node src/run.mjs update [--dry] [--force]
//   node src/run.mjs sync-teams [--league wnba,mls,nwsl] [--status live|soon]
//   node src/run.mjs set --league mls --team "D.C. United" --field championship --date "2004-11-14 17:30" [--approx] [--clear]
//   node src/run.mjs audit [--league mls,wnba] [--from 1996 | --years 2025,2026] [--apply [--min-gap MINUTES] [--allow-estimates]]
import fs from 'node:fs';
import { randomInt } from 'node:crypto';
import { runUpdate } from './update.mjs';
import { runAudit, renderReport } from './audit.mjs';
import { runSync } from './sync.mjs';
import { validateDb } from './validate.mjs';
import { applyManualDate } from './manual.mjs';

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

const [cmd, ...args] = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = n => { const i = args.indexOf(n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null; };
const list = v => (v || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const nowMs = Date.now();
const rng = () => randomInt(0, 60);

if (cmd === 'update') {
  const db = read(DATA), state = read(STATE);
  const before = JSON.stringify(db);
  const out = await runUpdate({ db, state, fetchJson, nowMs, rng, log: m => console.log(m), force: flag('--force') });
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
  validateDb(db, nowMs);
  if (JSON.stringify(db) !== before) write(DATA, db);
  const md = `# Sync teams\n\n${lines.map(l => '- ' + l).join('\n')}\n`;
  fs.mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../reports/sync-latest.md', import.meta.url), md);
  console.log(md);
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
