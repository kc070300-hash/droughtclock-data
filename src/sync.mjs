// "Sync teams": make droughts.json know about a league's teams (names, logos, conferences) straight from ESPN.
// It creates the league if it is new (status "soon"), adds missing teams with empty drought dates, and refreshes names/logos.
// It never touches existing drought dates. Run the Audit afterwards to fill the dates in.
import { LEAGUES } from './config.mjs';
import { fetchTeamList, fetchTeamListFor, fetchStandings } from './espn.mjs';
import { norm } from './engine.mjs';
import { clubKey } from './names.mjs';

export async function runSync({ db, fetchJson, leagues, status = null }) {
  const lines = [];
  for (const lk of leagues) {
    const cfg = LEAGUES[lk];
    const logosOnly = !!cfg && !cfg.meta && !!db.leagues[lk];          // the big four: refresh logos, never touch teams or dates
    if (!cfg || (!cfg.meta && !logosOnly)) { lines.push(`${lk}: no sync settings in config.mjs (skipped)`); continue; }
    let list, standings = null;
    try {
      if (cfg.manual) {                                // no ESPN feed (IPL): the ten franchises come from the config, dates from the saved lists and "Set a date by hand"
        list = cfg.manualTeams.map(x => ({ abbr: x.abbr.toLowerCase(), name: x.name, location: x.name, id: `manual-${x.abbr.toLowerCase()}`, logo: x.logo || '' }));
      } else if (cfg.teamsFromStandings) {                  // college football: the conference standings are the list of FBS programs
        standings = await fetchStandings(fetchJson, lk); list = standings.teams;
      } else list = await fetchTeamList(fetchJson, lk);
    } catch (e) { lines.push(`${lk}: could not fetch ESPN's team list (${e.message})`); continue; }
    if (!list.length) { lines.push(`${lk}: ESPN returned no teams (skipped)`); continue; }
    // Baseball, softball and soccer: ESPN's list also holds smaller divisions. Keep only the schools that already play Division I basketball (synced first).
    let schoolDivision = null, filteredOut = 0;
    if (cfg.sameSchoolAs) {
      const known = new Map();
      const al = cfg.schoolAliases || {};
      for (const base of cfg.sameSchoolAs) for (const t of (db.leagues[base]?.teams || [])) if (t.school && !known.has(norm(t.school))) known.set(norm(t.school), t.division);
      if (!known.size) { lines.push(`${lk}: needs the Division I school list first: run Sync teams for ${cfg.sameSchoolAs.join(' and ')}, then this one (skipped)`); continue; }
      const reverse = new Map();
      for (const [a, list2] of Object.entries(al)) for (const b of list2) { reverse.set(norm(b), a); }
      const keyOf = loc => [norm(loc), reverse.has(norm(loc)) ? norm(reverse.get(norm(loc))) : null, ...(al[loc] || []).map(norm)].filter(Boolean).find(k => known.has(k));
      schoolDivision = new Map();
      const kept = [];
      for (const e of list) { const k = keyOf(e.location); if (k) { kept.push(e); schoolDivision.set(e.id, known.get(k)); } }
      filteredOut = list.length - kept.length; list = kept;
      if (!list.length) { lines.push(`${lk}: none of ESPN's teams matched a Division I basketball school (skipped)`); continue; }
    }
    if (logosOnly) {
      let fixed = 0;
      for (const t of db.leagues[lk].teams) {
        const e = list.find(x => x.abbr === t.abbr || norm(x.name) === norm(t.name));
        if (e && e.logo && e.logo !== t.logo) { t.logo = e.logo; fixed++; }
      }
      lines.push(`${lk}: refreshed ${fixed} logo(s) from ESPN's team list (teams and drought dates untouched)`);
      continue;
    }
    const groups = cfg.manual ? new Map() : standings ? standings.groups : (schoolDivision ? schoolDivision : (await fetchStandings(fetchJson, lk)).groups);

    const created = !db.leagues[lk];
    const L = (db.leagues[lk] ||= { name: cfg.meta.name, short: cfg.meta.short, group: cfg.meta.group, layout: cfg.meta.layout, status: 'soon', droughts: [], teams: [], ...(cfg.meta.intro ? { intro: cfg.meta.intro } : {}), ...(cfg.meta.seasonYear ? { seasonYear: true } : {}) });
    let newClocks = 0;
    if (!L.droughts || !L.droughts.length) L.droughts = cfg.meta.droughts.map(d => ({ ...d }));
    else if (JSON.stringify(L.droughts) !== JSON.stringify(cfg.meta.droughts)) {          // a clock was added or renamed since the league was created (e.g. football's conference title)
      newClocks = cfg.meta.droughts.filter(d => !L.droughts.some(x => x.field === d.field)).length;
      L.droughts = cfg.meta.droughts.map(d => ({ ...d }));
    }
    L.teams ||= [];
    const fields = L.droughts.map(d => d.field);
    for (const t of L.teams) for (const f of fields) if (!(f in t)) t[f] = null;

    const byEspn = new Map(L.teams.filter(t => t.espnId).map(t => [t.espnId, t]));
    const byAbbr = new Map(L.teams.map(t => [t.abbr, t]));
    const byName = new Map(L.teams.map(t => [norm(t.name), t]));
    const seen = new Set();
    let added = 0, updated = 0;
    for (const e of list) {
      const sameAbbr = byAbbr.get(e.abbr);
      let t = byEspn.get(e.id) || (sameAbbr && sameAbbr.espnId && sameAbbr.espnId !== e.id ? null : sameAbbr) || byName.get(norm(e.name));   // the same abbreviation on a different ESPN id is a different club
      const division = groups.get(e.id) || cfg.meta.short;
      if (!t) {
        let id = `${lk}-${e.abbr}`; if (L.teams.some(x => x.id === id)) id = `${id}-${e.id}`;       // two programs can share an abbreviation
        t = { id, abbr: e.abbr, espnId: e.id, name: e.name, logo: e.logo, division };
        if (cfg.meta.group === 'college') t.school = e.location;
        if (cfg.meta.sport) t.sport = cfg.meta.sport;
        for (const f of fields) t[f] = null;
        L.teams.push(t); added++;
      } else {
        const before = JSON.stringify([t.espnId, t.name, t.logo, t.abbr, t.division]);
        t.espnId = e.id; t.name = e.name || t.name; t.abbr = e.abbr || t.abbr;
        if (cfg.meta.group === 'college' && e.location) t.school = e.location;
        if (cfg.meta.sport) t.sport = cfg.meta.sport;
        if (e.logo) t.logo = e.logo;
        if (groups.get(e.id)) t.division = groups.get(e.id); else t.division ||= division;
        if (JSON.stringify([t.espnId, t.name, t.logo, t.abbr, t.division]) !== before) updated++;
      }
      seen.add(t);
    }
    for (const x of cfg.extraTeams || []) {                 // programs ESPN's team list leaves out but its games name
      const have = L.teams.find(t => t.espnId === x.id);
      if (have) { seen.add(have); continue; }
      let id = `${lk}-${x.abbr}`; if (L.teams.some(t => t.id === id)) id = `${id}-${x.id}`;
      const t = { id, abbr: x.abbr, espnId: x.id, name: x.name, logo: x.logo, division: x.conference || cfg.meta.short, school: x.location };
      for (const f of fields) t[f] = null;
      L.teams.push(t); seen.add(t); added++;
    }
    let retracted = 0;
    for (const r of cfg.retract || []) {                    // dates an earlier version wrote by mistake (e.g. FCS semifinals counted as playoff games)
      for (const t of L.teams) {
        if (!r.teams.some(n => norm(t.name).startsWith(norm(n))) || !t[r.field] || t[r.field] >= r.before) continue;
        t[r.field] = null; retracted++;
        if (t.approx) { t.approx = t.approx.filter(f => f !== r.field); if (!t.approx.length) delete t.approx; }
        if (t.games) { delete t.games[r.field]; if (!Object.keys(t.games).length) delete t.games; }
      }
    }
    let reset = 0;
    if (cfg.resetOnce && !(L.resetsDone || []).includes(cfg.resetOnce.id)) {      // one-time clean-up of dates an earlier version wrote by mistake (college soccer: every game in the window counted)
      for (const t of L.teams) for (const f of cfg.resetOnce.fields) {
        if (!t[f] || t[f] < cfg.resetOnce.since) continue;
        t[f] = null; reset++;
        if (t.approx) { t.approx = t.approx.filter(x => x !== f); if (!t.approx.length) delete t.approx; }
        if (t.games) { delete t.games[f]; if (!Object.keys(t.games).length) delete t.games; }
      }
      L.resetsDone = [...(L.resetsDone || []), cfg.resetOnce.id];
    }
    let pruned = 0;
    if (cfg.teamsFromStandings && list.length >= (cfg.minTeams || 1)) {             // an earlier sync used a longer, unfiltered list: drop what is not in the FBS, but never a program that already has a date
      const keep = L.teams.filter(t => seen.has(t) || (fields.some(f => t[f]) && (!cfg.titleOnlyKeep || t[cfg.titleOnlyKeep])));
      pruned = L.teams.length - keep.length; L.teams = keep;
    }
    const missing = L.teams.filter(t => !seen.has(t)).map(t => t.name);
    // League tables (World Soccer): clubs on ESPN's list are in the league this season; the rest are kept as "former" (still searchable, hidden from the default table)
    let membership = '';
    if (cfg.format === 'table') {
      if (list.length < 14) membership = `; ESPN listed only ${list.length} clubs, so who is in the league was left unchanged`;
      else {
        const left = [], back = [];
        for (const t of L.teams) {
          if (seen.has(t)) { if (t.former) { delete t.former; back.push(t.name); } }
          else if (!t.former) { t.former = true; left.push(t.name); }
        }
        let below = 0, belowError = null;
        if (cfg.secondTier) {
          try {
            for (const e of await fetchTeamListFor(fetchJson, cfg.secondTier)) {
              const k = clubKey(e.name);
              if (L.teams.some(t => (t.espnId && t.espnId === e.id) || (k && clubKey(t.name) === k))) continue;
              let id = `${lk}-${e.abbr}`; if (L.teams.some(t => t.id === id)) id = `${lk}-${e.abbr}-${e.id}`;
              const t = { id, abbr: e.abbr, espnId: e.id, name: e.name, logo: e.logo, division: cfg.meta.short, former: true };
              for (const f of fields) t[f] = null;
              L.teams.push(t); below++;
            }
          } catch (err) { belowError = err.message; }
        }
        // every club that has ever played in the league (the Premier League's 51) must be searchable, whatever division it is in today: look them up in the lower divisions for ESPN's id and logo
        let everAdded = 0;
        if (cfg.everMembers) {
          const pool = [];
          for (const tier of cfg.lowerTiers || []) { try { pool.push(...await fetchTeamListFor(fetchJson, tier)); } catch { /* a division ESPN cannot list: those clubs get a lettered badge */ } }
          for (const nm of cfg.everMembers) {
            const k = clubKey(nm);
            if (L.teams.some(t => clubKey(t.name) === k)) continue;
            const e = pool.find(x => clubKey(x.name) === k);
            const abbr = e ? e.abbr : nm.split(/\s+/).map(w => w[0]).join('').slice(0, 4).toLowerCase();
            let id = `${lk}-${abbr}`; if (L.teams.some(t => t.id === id)) id = `${id}-${e ? e.id : k.slice(0, 6)}`;
            const t = { id, abbr, ...(e ? { espnId: e.id } : {}), name: nm, logo: e ? e.logo : '', division: cfg.meta.short, former: true };
            for (const f of fields) t[f] = null;
            L.teams.push(t); everAdded++;
          }
        }
        membership = `; ${left.length ? `left the league: ${left.join(', ')}` : 'no club left the league'}${back.length ? `; back in the league: ${back.join(', ')}` : ''}` +
          `${cfg.secondTier ? (belowError ? `; could not read the division below (${belowError})` : `; ${below} club(s) from the division below added as "not in the league this season"`) : ''}${everAdded ? `; ${everAdded} former Premier League club(s) added from the lower divisions or by name` : ''}`;
      }
    }
    const hide = (cfg.hiddenTeams || []).map(norm);
    const hidden = L.teams.filter(t => hide.includes(norm(t.name)));
    hidden.forEach(t => { t.hidden = true; });
    if (status) L.status = status;
    lines.push(`${lk}: ${created ? 'created league, ' : ''}${list.length} teams from ESPN${filteredOut ? ` (${filteredOut} smaller-division programs left out)` : ''}${newClocks ? ` (${newClocks} new clock(s) added to every team)` : ''} (${added} added, ${updated} updated${retracted ? `, ${retracted} wrong playoff date(s) cleared` : ''}${reset ? `, ${reset} wrong date(s) from an earlier version cleared (the saved lists put them back)` : ''}${pruned ? `, ${pruned} removed because they are not on ESPN's list` : ''})` +
      `${groups.size ? `, conferences found for ${groups.size}` : ', no conference info'}` +
      `${missing.length && cfg.format !== 'table' ? `; in your data but not on ESPN's list (left alone): ${missing.join(', ')}` : ''}${membership}` +
      `${hidden.length ? `; kept off the site: ${hidden.map(t => t.name).join(', ')}` : ''}` +
      `${status ? `; status is now "${L.status}"` : ''}`);
  }
  return { db, lines };
}
