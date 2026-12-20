// Command line entry point:
//   node src/run.mjs update [--dry] [--force]
//   node src/run.mjs audit [--years 2025,2026] [--apply [--min-gap 45 | --all]]
import fs from 'node:fs';
import { randomInt } from 'node:crypto';
import { runUpdate } from './update.mjs';
import { runAudit, renderReport } from './audit.mjs';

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

function validate(db) {
  if (!db?.leagues) throw new Error('droughts.json has no leagues');
  for (const [lk, L] of Object.entries(db.leagues)) for (const t of L.teams) for (const f of ['lastChampionship', 'lastSeriesWin', 'lastAppearance']) {
    const v = t[f];
    if (v !== null && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)) throw new Error(`Bad date for ${lk} ${t.name} ${f}: ${v}`);
    if (v && Date.parse(v) > Date.now() + 10 * 60000) throw new Error(`Future date for ${lk} ${t.name} ${f}: ${v}`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const nowMs = Date.now();
const rng = () => randomInt(0, 60);

if (cmd === 'update') {
  const db = read(DATA), state = read(STATE);
  const before = JSON.stringify(db);
  const out = await runUpdate({ db, state, fetchJson, nowMs, rng, log: m => console.log(m), force: flag('--force') });
  out.warnings.forEach(w => console.warn('WARNING:', w));
  validate(out.db);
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
} else if (cmd === 'audit') {
  const db = read(DATA);
  const thisYear = new Date(nowMs).getUTCFullYear();
  const years = (opt('--years') || `${thisYear - 1},${thisYear}`).split(',').map(Number);
  const result = await runAudit({ db, fetchJson, years, nowMs, apply: flag('--apply'), minGapMin: flag('--all') ? 0 : Number(opt('--min-gap') ?? 45), log: m => console.log(m) });
  const md = renderReport(result, { nowMs, years });
  fs.mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../reports/audit-latest.md', import.meta.url), md);
  if (flag('--apply') && result.applied.length) { validate(db); write(DATA, db); }
  console.log(md);
} else {
  console.log('usage: node src/run.mjs update [--dry] [--force] | audit [--years 2025,2026] [--apply]');
  process.exit(2);
}
