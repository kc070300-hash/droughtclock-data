// The only file that knows what ESPN's data looks like.
// If ESPN changes, this is the only file to fix. Everything else works on the "normalized game" it returns.
import { LEAGUES, ESPN_BASE } from './config.mjs';

export const scoreboardUrl = (league, yyyymmdd) => `${ESPN_BASE}/${LEAGUES[league].espn}/scoreboard?dates=${yyyymmdd}&limit=300`;
export const teamsUrl = league => `${ESPN_BASE}/${LEAGUES[league].espn}/teams?limit=100`;
export const summaryUrl = (league, id) => `${ESPN_BASE}/${LEAGUES[league].espn}/summary?event=${id}`;

function inferBestOf(text) {
  if (/wild ?card/i.test(text)) return 3;
  if (/division|alds|nlds/i.test(text)) return 5;
  return 7;
}

export function normalizeEvent(league, ev) {
  const cfg = LEAGUES[league];
  const comp = ev?.competitions?.[0];
  if (!comp || !Array.isArray(comp.competitors) || comp.competitors.length !== 2) return null;

  const st = comp.status?.type || ev.status?.type || {};
  const headline = comp.notes?.[0]?.headline || ev.notes?.[0]?.headline || '';
  const text = `${headline} ${comp.series?.title || ''}`;
  const seasonType = ev.season?.type ?? comp.season?.type;
  const slug = ev.season?.slug || '';

  const teams = comp.competitors.map(c => ({
    id: String(c.team?.id ?? ''),
    abbr: String(c.team?.abbreviation || '').toLowerCase(),
    name: String(c.team?.displayName || c.team?.name || ''),
    score: Number(c.score),
    winner: c.winner === true,
  }));
  if (!teams.some(t => t.winner) && teams[0].score !== teams[1].score && !Number.isNaN(teams[0].score)) {
    (teams[0].score > teams[1].score ? teams[0] : teams[1]).winner = true;
  }

  let series = null;
  if (comp.series && cfg.format === 'series') {
    const wins = {};
    for (const sc of comp.series.competitors || []) {
      const t = teams.find(x => x.id === String(sc.id));
      if (t && sc.wins != null) wins[t.abbr] = Number(sc.wins);
    }
    series = {
      bestOf: Number(comp.series.totalCompetitions) || cfg.defaultBestOf || inferBestOf(text),
      wins: Object.keys(wins).length === 2 ? wins : null,
      completed: !!comp.series.completed,
    };
  } else if (cfg.format === 'series') {
    series = { bestOf: cfg.defaultBestOf || inferBestOf(text), wins: null, completed: false };
  }

  return {
    id: String(ev.id),
    league,
    startsAt: ev.date || comp.date,
    final: st.completed === true,
    postseason: seasonType === 3 || /post/i.test(slug),
    playIn: seasonType === 5 || /play-?in/i.test(text),
    excluded: !!(cfg.exclude && (cfg.exclude.test(text) || cfg.exclude.test(ev.name || ''))),
    headline: headline || comp.series?.title || ev.name || '',
    isFinalRound: cfg.finalRound.test(text),
    teams,
    series,
  };
}

export function normalizeScoreboard(league, json) {
  return (json?.events || []).map(e => normalizeEvent(league, e)).filter(Boolean);
}

// A game counts only if it is a finished, real playoff game (NBA play-in and exhibitions never count).
export const countsAsPlayoffGame = g => g.final && g.postseason && !g.playIn && !g.excluded;

// ESPN's game summary stamps plays with a real-world clock time ("wallclock").
// We prefer the "End of Game" entry; if there is none we use the latest play. Timestamps that are implausibly
// late (more than the league's longest realistic game after the start) are ignored.
// Returns { endMs, method, tail } or null. `tail` = the last few plays we saw (shown in the audit for diagnosis).
const END_OF_GAME = /end of game|end game|game end|game over|^final$/i;

export async function lookupEndDetail(fetchJson, game, nowMs) {
  try {
    const json = await fetchJson(summaryUrl(game.league, game.id));
    const plays = [];
    (function walk(x) {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object') {
        if (typeof x.wallclock === 'string') {
          const t = Date.parse(x.wallclock);
          if (!Number.isNaN(t)) plays.push({ t, text: String(x.text || x.shortText || x.description || ''), type: String(x.type?.text || '') });
        }
        for (const v of Object.values(x)) walk(v);
      }
    })(json);
    const start = Date.parse(game.startsAt);
    const max = LEAGUES[game.league].maxMinutes || 360;
    const ok = plays.filter(p => p.t > start + 20 * 60000 && p.t <= nowMs + 60000 && p.t < start + max * 60000);
    if (!ok.length) return null;
    const enders = ok.filter(p => END_OF_GAME.test(p.text) || END_OF_GAME.test(p.type));
    const pick = (enders.length ? enders : ok).reduce((a, b) => (b.t > a.t ? b : a));
    const tail = [...ok].sort((a, b) => b.t - a.t).slice(0, 4).map(p => ({ t: p.t, text: p.text || p.type }));
    return { endMs: pick.t, method: enders.length ? 'end-of-game play' : 'latest play', tail };
  } catch {
    return null;
  }
}

export async function lookupEndTime(fetchJson, game, nowMs) {
  return (await lookupEndDetail(fetchJson, game, nowMs))?.endMs ?? null;
}

// Every team ESPN lists for a league: [{ abbr, name }]. Used by the audit to catch name/abbreviation mismatches early.
export async function fetchTeamList(fetchJson, league) {
  const json = await fetchJson(teamsUrl(league));
  const teams = json?.sports?.[0]?.leagues?.[0]?.teams || [];
  return teams.map(t => ({ abbr: String(t.team?.abbreviation || '').toLowerCase(), name: String(t.team?.displayName || '') })).filter(t => t.abbr);
}
