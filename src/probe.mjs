// "Probe": look at what ESPN actually returns for a league before building anything on it. Writes a short plain report.
import { ESPN_BASE, ESPN_V2 } from './config.mjs';

const uniq = a => [...new Set(a.filter(x => x !== undefined && x !== null && x !== ''))];
const top = (arr, n = 8) => { const c = {}; arr.forEach(x => { c[x] = (c[x] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} (${v})`); };

export async function runProbe({ fetchJson, espn, dates }) {
  const out = [`# ESPN probe: ${espn}`, '', 'What ESPN returns today. Nothing here changes your data.', ''];
  const get = async url => { try { return { json: await fetchJson(url) }; } catch (e) { return { error: e.message }; } };

  out.push('## Teams');
  for (const [label, q] of [['no filter', 'limit=500'], ['Division I (groups=50)', 'groups=50&limit=500']]) {
    const r = await get(`${ESPN_BASE}/${espn}/teams?${q}`);
    if (r.error) { out.push(`- ${label}: FAILED (${r.error})`); continue; }
    const teams = r.json?.sports?.[0]?.leagues?.[0]?.teams || [];
    out.push(`- ${label}: ${teams.length} teams${teams.length ? `; for example ${teams.slice(0, 4).map(t => `${t.team?.displayName} (id ${t.team?.id}, ${t.team?.abbreviation})`).join('; ')}` : ''}`);
  }

  out.push('', '## Conferences (standings)');
  const st = await get(`${ESPN_V2}/${espn}/standings`);
  if (st.error) out.push(`- FAILED (${st.error})`);
  else {
    const groups = []; let entries = 0;
    (function walk(n) { if (!n || typeof n !== 'object') return; (n.children || []).forEach(c => { groups.push(c.name); walk(c); }); entries += (n.standings?.entries || []).length; })(st.json);
    out.push(`- ${groups.length} groups, ${entries} team rows${groups.length ? `; for example ${uniq(groups).slice(0, 6).join(', ')}` : ''}`);
  }

  out.push('', '## Scoreboards (one block per day and filter)');
  for (const d of dates) {
    for (const [label, q] of [['tournament filter (groups=100)', 'groups=100'], ['all Division I (groups=50)', 'groups=50'], ['no filter', '']]) {
      const r = await get(`${ESPN_BASE}/${espn}/scoreboard?dates=${d}${q ? '&' + q : ''}&limit=400`);
      if (r.error) { out.push(`- ${d}, ${label}: FAILED (${r.error})`); continue; }
      const ev = r.json?.events || [];
      const comp = e => e.competitions?.[0] || {};
      const done = ev.filter(e => (e.status?.type?.completed ?? comp(e).status?.type?.completed) === true).length;
      const heads = ev.flatMap(e => (comp(e).notes || []).map(n => n.headline || n.text));
      const first = ev[0];
      out.push(`- **${d}, ${label}**: ${ev.length} games, ${done} finished` +
        (ev.length ? `; season type(s) ${uniq(ev.map(e => e.season?.type)).join('/') || '?'}; season slug(s) ${uniq(ev.map(e => e.season?.slug)).join('/') || '?'}; tournament id(s) ${uniq(ev.map(e => comp(e).tournamentId)).join('/') || 'none'}` +
          `; round labels: ${top(heads).join(' | ') || 'none'}` +
          `; example: ${first.name} (${first.status?.type?.description || '?'}; ${(comp(first).competitors || []).map(c => `${c.team?.abbreviation} ${c.score ?? ''}`).join(' - ')})` : ''));
    }
  }
  out.push('');
  return out;
}
