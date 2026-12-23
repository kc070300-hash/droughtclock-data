// "Probe": look at what ESPN actually returns for a league before building anything on it. Writes a short plain report.
import { ESPN_BASE, ESPN_V2, VERSION } from './config.mjs';

const uniq = a => [...new Set(a.filter(x => x !== undefined && x !== null && x !== ''))];
export function expandDays(spec) {
  const m = /^(\d{8})-(\d{8})$/.exec(spec);
  if (!m) return [spec];
  const out = []; let t = Date.UTC(+m[1].slice(0, 4), +m[1].slice(4, 6) - 1, +m[1].slice(6)); const end = Date.UTC(+m[2].slice(0, 4), +m[2].slice(4, 6) - 1, +m[2].slice(6));
  for (; t <= end && out.length < 16; t += 864e5) { const d = new Date(t); out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`); }
  return out;
}
const top = (arr, n = 8) => { const c = {}; arr.forEach(x => { c[x] = (c[x] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} (${v})`); };

export async function runProbe({ fetchJson, espn, dates, filters = null, teamQueries = null }) {
  const out = [`# ESPN probe: ${espn}`, '', 'What ESPN returns today. Nothing here changes your data.', ''];
  const get = async url => { try { return { json: await fetchJson(url) }; } catch (e) { return { error: e.message }; } };

  out.push('## Teams');
  for (const [label, q] of (teamQueries || [['no filter', 'limit=500'], ['Division I (groups=50)', 'groups=50&limit=500']])) {
    const r = await get(`${ESPN_BASE}/${espn}/teams?${q}`);
    if (r.error) { out.push(`- ${label}: FAILED (${r.error})`); continue; }
    const teams = r.json?.sports?.[0]?.leagues?.[0]?.teams || [];
    out.push(`- ${label}: ${teams.length} teams${teams.length ? `; for example ${teams.slice(0, 4).map(t => `${t.team?.displayName} (id ${t.team?.id}, ${t.team?.abbreviation})`).join('; ')}` : ''}`);
    if (teams.length && label === (teamQueries ? teamQueries[0][0] : 'no filter')) {
      const t0 = teams[Math.floor(teams.length / 2)].team || {};
      out.push(`  - fields on a team: ${Object.keys(t0).join(', ')}; inactive: ${teams.filter(t => t.team?.isActive === false).length}; last team in the list: ${teams[teams.length - 1].team?.displayName}`);
      out.push(`  - raw sample (${t0.displayName}): ${JSON.stringify({ ...t0, logos: undefined, links: undefined }).slice(0, 420)}`);
    }
  }

  out.push('', '## Conferences (standings)');
  for (const [label, q] of [['plain', ''], ['level=3', '?level=3'], ['group=50', '?group=50'], ['group=80', '?group=80']]) {
    const st = await get(`${ESPN_V2}/${espn}/standings${q}`);
    if (st.error) { out.push(`- ${label}: FAILED (${st.error})`); continue; }
    const rows = []; let entries = 0;
    (function walk(n) { if (!n || typeof n !== 'object') return; (n.children || []).forEach(c => { rows.push(`${c.name} (${(c.standings?.entries || []).length})`); walk(c); }); entries += (n.standings?.entries || []).length; })(st.json);
    out.push(`- ${label}: ${rows.length} groups, ${entries} team rows${rows.length ? `: ${rows.slice(0, 14).join(', ')}${rows.length > 14 ? ', ...' : ''}` : ''}`);
  }

  out.push('', '## Scoreboards (one line per day and filter; ESPN refuses a range of days)');
  for (const spec of dates) {
    for (const d of expandDays(spec)) {
      let detailed = false;
      for (const [label, q] of (filters || [['tournament filter (groups=100)', 'groups=100'], ['all Division I (groups=50)', 'groups=50'], ['no filter', '']])) {
        const r = await get(`${ESPN_BASE}/${espn}/scoreboard?dates=${d}${q ? '&' + q : ''}&limit=400`);
        if (r.error) { out.push(`- ${d}, ${label}: FAILED (${r.error})`); continue; }
        const ev = r.json?.events || [];
        const comp = e => e.competitions?.[0] || {};
        if (!ev.length) { out.push(`- ${d}, ${label}: 0 games`); continue; }
        const done = ev.filter(e => (e.status?.type?.completed ?? comp(e).status?.type?.completed) === true).length;
        if (detailed) { out.push(`- ${d}, ${label}: ${ev.length} games, ${done} finished`); continue; }
        detailed = true;
        const heads = ev.flatMap(e => (comp(e).notes || []).map(n => n.headline || n.text));
        const first = ev[0];
        out.push(`- **${d}, ${label}**: ${ev.length} games, ${done} finished; season type(s) ${uniq(ev.map(e => e.season?.type)).join('/') || '?'}; season slug(s) ${uniq(ev.map(e => e.season?.slug)).join('/') || '?'}; tournament id(s) ${uniq(ev.map(e => comp(e).tournamentId)).join('/') || 'none'}` +
          `; round labels: ${top(heads).join(' | ') || 'none'}; competition types: ${top(ev.map(e => comp(e).type?.text || comp(e).type?.abbreviation)).join(' | ') || 'none'}` +
          `; example: ${first.name} (${first.status?.type?.description || '?'}; ${(comp(first).competitors || []).map(c => `${c.team?.abbreviation} ${c.score ?? ''}`).join(' - ')})`);
      }
    }
  }
  out.push('');
  return out;
}

// Every new sport in one report (the college sports, and the NRL): the dates built in show how ESPN labels the championship and tournament games.
// Run it as: espn = college (everything) or college:softball (one sport). dates are built in.
export const COLLEGE_SPORTS = [
  { key: 'football', espn: 'football/college-football', teamQ: [['no filter', '']], filters: [['FBS (groups=80)', 'groups=80']],
    dates: ['20260119'] },
  { key: 'womens-basketball', espn: 'basketball/womens-college-basketball', filters: [['all Division I (groups=50)', 'groups=50'], ['no filter', '']],
    dates: ['20260403-20260405', '20260319-20260322', '20050403-20050405', '20010318-20010320'] },
  { key: 'baseball', espn: 'baseball/college-baseball', filters: [['all Division I (groups=50)', 'groups=50'], ['no filter', '']],
    dates: ['20250620-20250624', '20250530-20250601', '20050620-20050628', '20010601-20010603'] },
  { key: 'softball', espn: 'baseball/college-softball', filters: [['all Division I (groups=50)', 'groups=50'], ['no filter', '']],
    dates: ['20250603-20250607', '20250522-20250524', '20050601-20050608', '20010520-20010522'] },
  { key: 'mens-hockey', espn: 'hockey/mens-college-hockey', filters: [['all Division I (groups=50)', 'groups=50'], ['no filter', '']],
    dates: ['20260409-20260411', '20260326-20260328', '20050407-20050409', '20010405-20010407'] },
  { key: 'womens-hockey', espn: 'hockey/womens-college-hockey', filters: [['all Division I (groups=50)', 'groups=50'], ['no filter', '']],
    dates: ['20260319-20260322', '20260305-20260308', '20060316-20060319'] },
  { key: 'mens-soccer', espn: 'soccer/usa.ncaa.m.1', filters: [['no filter', '']],
    dates: ['20251205-20251208', '20251114-20251117', '20051209-20051211', '20011207-20011209'] },
  { key: 'womens-soccer', espn: 'soccer/usa.ncaa.w.1', filters: [['no filter', '']],
    dates: ['20251205-20251208', '20251113-20251116', '20051202-20051204', '20011207-20011209'] },
  { key: 'womens-volleyball', espn: 'volleyball/womens-college-volleyball', filters: [['all Division I (groups=50)', 'groups=50'], ['no filter', '']],
    dates: ['20251218-20251221', '20251205-20251207', '20051215-20051217', '20011213-20011215'] },
  // cricket: the IPL (ESPN's cricket series 8048). One day at a time: playoffs and finals of several seasons, to see how ESPN labels them and what its scores look like
  { key: 'ipl', espn: 'cricket/8048', teamQ: [['no filter', '']], filters: [['no filter', '']],
    dates: ['20260526-20260531', '20250529-20250603', '20240521-20240526', '20220524-20220529', '20150519-20150524', '20090522-20090524'] },
  // not college: the NRL (Australian rugby league), which replaces the NLL on the site
  { key: 'nrl', espn: 'rugby-league/3', filters: [['no filter', '']],
    dates: ['20251003-20251006', '20250919-20250921', '20241004-20241007', '20150930-20151004', '20050930-20051003'] },
];

export async function runProbeCollege({ fetchJson, only = null }) {
  const wanted = only ? String(only).split(',').map(x => x.trim()).filter(Boolean) : [];
  const sports = COLLEGE_SPORTS.filter(s => !wanted.length || wanted.some(w => s.key === w || s.key.includes(w)));
  const parts = await Promise.all(sports.map(async sp => {
    try {
      const lines = await runProbe({ fetchJson, espn: sp.espn, dates: sp.dates, filters: sp.filters,
        teamQueries: (sp.teamQ || [['no filter', 'limit=500'], ['Division I (groups=50)', 'groups=50&limit=500']]).map(([l, q]) => [l, q.includes('limit') ? q : (q ? q + '&' : '') + 'limit=500']) });
      return [`# ===== ${sp.key} =====`, ...lines];
    } catch (e) { return [`# ===== ${sp.key} =====`, `FAILED: ${e.message}`, '']; }
  }));
  const head = ['# College sports probe', '', `Code version ${VERSION}.`, ''];
  if (!sports.length) head.push(`Nothing matched "${only}". The probe knows: ${COLLEGE_SPORTS.map(x => x.key).join(', ')}. (If "ipl" is missing from that list, the code in your repo is older than version 26.)`, '');
  return [...head, ...parts.flat()];
}
