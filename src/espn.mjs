// The only file that knows what ESPN's data looks like.
// If ESPN changes, this is the only file to fix. Everything else works on the "normalized game" it returns.
import { LEAGUES, ESPN_BASE, ESPN_V2 } from './config.mjs';

export const scoreboardUrl = (league, yyyymmdd) => `${ESPN_BASE}/${LEAGUES[league].espn}/scoreboard?dates=${yyyymmdd}${LEAGUES[league].scoreboardQuery ? '&' + LEAGUES[league].scoreboardQuery : ''}&limit=300`;
export const teamsUrlFor = (path, query) => `${ESPN_BASE}/${path}/teams?limit=500${query ? '&' + query : ''}`;     // college basketball alone has 365 teams
export const teamsUrl = league => teamsUrlFor(LEAGUES[league].espn, LEAGUES[league].teamsQuery);
export const standingsUrl = (league, query) => `${ESPN_V2}/${LEAGUES[league].espn}/standings${query ? '?' + query : ''}`;
export const summaryUrl = (league, id) => `${ESPN_BASE}/${LEAGUES[league].espn}/summary?event=${id}`;

const norm1 = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// ESPN writes the result of tied-on-the-day games in the notes: "North Carolina Courage win 3-2 on penalties",
// "2nd Leg - Real Salt Lake win 3-2 on aggregate", "2nd Leg - Tied on aggregate - Colorado Rapids advance 3-1 on penalties"
function namedWinner(labels) {
  for (const l of labels) {
    const m = /([A-Za-z0-9.'\u2019&\u00C0-\u024F ]+?)\s+(?:wins?|advances?)\s+\d+-\d+\s+on\s+(?:penalties|aggregate)/i.exec(String(l));
    if (m && !/^(tied|level)/i.test(m[1].trim())) return m[1].trim();
  }
  return null;
}

// College basketball: season type 3 also holds the NIT, the CBI, the Crown ...; only the NCAA Tournament (ESPN tournament id 22) is a playoff game for us.
// Older seasons have no tournament id: then the round labels decide.
function onlyTournament(cfg, tournamentId, labels, isPost) {
  if (cfg.labelOnly) {                                                              // every bowl is "postseason" (football), volleyball's tournament is "regular season" on ESPN: the label alone decides
    const lab = labels.join(' | ');
    return (cfg.labelAlone || isPost) && (cfg.tournamentLabel.test(lab) || !!(cfg.conferenceLabel && cfg.conferenceLabel.test(lab)));
  }
  if (!cfg.tournamentIds) return isPost;
  if (cfg.tournamentIds.includes(tournamentId)) return true;                       // ESPN's own tournament id is conclusive, whatever the season type says
  return isPost && tournamentId === '' && cfg.tournamentLabel.test(labels.join(' | '));
}

function inferBestOf(cfg, text, year) {
  if (cfg.inferBestOf) return cfg.inferBestOf(text, year);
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
  const year = new Date(ev.date || comp.date).getUTCFullYear();
  // Every piece of text ESPN attaches to the game: the round is not always in the headline (MLS and NWSL put series status there)
  const labels = [ev.name, ev.shortName, comp.type?.text, comp.type?.abbreviation, slug, comp.series?.title, comp.series?.summary,
    ...(comp.notes || []).flatMap(n => [n.headline, n.text])].filter(x => typeof x === 'string' && x.trim());

  const teams = comp.competitors.map(c => ({
    id: String(c.team?.id ?? ''),
    abbr: String(c.team?.abbreviation || '').toLowerCase(),
    name: String(c.team?.displayName || c.team?.name || ''),
    score: Number(c.score),
    home: c.homeAway === 'home',
    winner: c.winner === true,
    shootout: c.shootoutScore != null ? Number(c.shootoutScore) : null,
    advance: c.advance === true,                                   // soccer: the team that goes through a two-legged tie
    aggregate: c.aggregateScore != null ? Number(c.aggregateScore) : null,
  }));
  const named = namedWinner(labels);
  const tournamentId = String(comp.tournamentId ?? ev.tournamentId ?? '');
  if (cfg.format === 'soccer') {
    // Old soccer records often carry no (or wrong) winner flag. Decide from the score, then the shootout, then the notes; ESPN's flag is the last resort.
    const flagged = teams.find(t => t.winner) || null;
    teams.forEach(t => { t.winner = false; });
    const [a, b] = teams;
    let w = null;
    if (Number.isFinite(a.score) && Number.isFinite(b.score) && a.score !== b.score) w = a.score > b.score ? a : b;
    else if (a.shootout != null && b.shootout != null && a.shootout !== b.shootout) w = a.shootout > b.shootout ? a : b;
    else if (named) w = teams.find(t => norm1(t.name) === norm1(named)) || null;
    if (!w) w = flagged;
    if (w) w.winner = true;
  } else if (!teams.some(t => t.winner) && teams[0].score !== teams[1].score && !Number.isNaN(teams[0].score)) {
    (teams[0].score > teams[1].score ? teams[0] : teams[1]).winner = true;
  }

  let series = null;
  if (comp.series && (cfg.format === 'series' || cfg.format === 'soccer')) {
    const wins = {};
    for (const sc of comp.series.competitors || []) {
      const t = teams.find(x => x.id === String(sc.id));
      if (t && sc.wins != null) wins[t.abbr] = Number(sc.wins);
    }
    series = {
      bestOf: Number(comp.series.totalCompetitions) || cfg.defaultBestOf || (cfg.format === 'series' ? inferBestOf(cfg, text, year) : 1),
      wins: Object.keys(wins).length === 2 ? wins : null,
      completed: !!comp.series.completed,
    };
  } else if (cfg.format === 'series') {
    series = { bestOf: cfg.defaultBestOf || inferBestOf(cfg, text, year), wins: null, completed: false };
  }

  // two-legged ties (soccer): ESPN gives the leg number, or it is in the headline
  const leg = comp.leg?.value ?? (/\b(1st|first) leg\b/i.test(text) ? 1 : /\b(2nd|second) leg\b/i.test(text) ? 2 : null);

  return {
    id: String(ev.id),
    league,
    startsAt: ev.date || comp.date,
    final: st.completed === true,
    seasonType,
    slug,
    named,
    labels,
    rawInfo: JSON.stringify({ season: ev.season, type: comp.type, notes: comp.notes, name: ev.name, seriesTitle: comp.series?.title, seriesSummary: comp.series?.summary }).slice(0, 600),
    tournamentId,
    postseason: onlyTournament(cfg, tournamentId, labels,
      seasonType === 3 || /post|playoff/i.test(slug) || !!cfg.windowIsPostseason ||
      (!!cfg.postseasonSlug && cfg.postseasonSlug.test(slug) && !/^(regular|pre-?season|off-?season)/i.test(slug)) ||
      (seasonType !== 2 && !!(cfg.postseasonHint && cfg.postseasonHint.test(text)))),
    playIn: (seasonType === 5 && !cfg.labelOnly) || /play-?in/i.test(text),   // ESPN's season type 5 is the NBA play-in; in sports that go by labels (college baseball's World Series) it is a normal phase
    excluded: !!(cfg.exclude && (cfg.exclude.test(text) || cfg.exclude.test(ev.name || '') || (cfg.excludeAnyLabel && cfg.exclude.test(labels.join(' | '))))),
    headline: headline || comp.series?.title || ev.name || '',
    isConference: !!cfg.conferenceLabel && cfg.conferenceLabel.test(labels.join(' | ')) && !(cfg.tournamentLabel && cfg.tournamentLabel.test(labels.join(' | '))),   // a conference championship game (football)
    isAppearance: !cfg.appearanceLabel || cfg.appearanceLabel.test(labels.join(' | ')),    // college football: a BCS title game wins the title but is not a playoff appearance
    isFinalRound: [text, ...labels].some(l => cfg.finalRound.test(l)) || !!(cfg.finalSlug && cfg.finalSlug.test(slug)),
    leg,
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
// How we pick the end of the game:
//   1. Ignore timestamps that are impossibly late for the sport.
//   2. Ignore a cluster of 3+ entries sharing one identical timestamp that sits >10 minutes after everything else.
//      (ESPN sometimes stamps the last entries of a game in bulk, after the fact. Seen in a real NFL playoff game.)
//   3. If an "End of Game" entry exists, use the latest one, but only if it is at least as far into the game as the
//      shortest realistic game (an "end game" entry 29 minutes after kickoff, seen in a real NFL playoff game, is not the end).
//      Otherwise use the latest remaining play.
// Returns { endMs, method, tail } or null. `tail` = the last few plays seen (shown in the audit for diagnosis).
const END_OF_GAME = /end of game|end game|game end|game over|full time|match end|^final$/i;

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
    let ok = plays.filter(p => p.t > start + 20 * 60000 && p.t <= nowMs + 60000 && p.t < start + max * 60000);
    if (!ok.length) return null;

    let bulkDropped = 0;
    for (let i = 0; i < 3; i++) {
      const top = Math.max(...ok.map(p => p.t));
      const cluster = ok.filter(p => p.t === top);
      const before = ok.filter(p => p.t < top);
      if (cluster.length >= 3 && before.length && top - Math.max(...before.map(p => p.t)) > 10 * 60000) { ok = before; bulkDropped += cluster.length; } else break;
    }

    const latest = Math.max(...ok.map(p => p.t));
    const minEnd = start + (LEAGUES[game.league].minMinutes || 90) * 60000;
    const enders = ok.filter(p => (END_OF_GAME.test(p.text) || END_OF_GAME.test(p.type)) && p.t >= minEnd);
    const endMs = enders.length ? Math.max(...enders.map(p => p.t)) : latest;
    const method = (enders.length ? 'end-of-game play' : 'latest play') + (bulkDropped ? ` (ignored ${bulkDropped} bulk-stamped late entries)` : '');
    const tail = [...ok].sort((a, b) => b.t - a.t).slice(0, 4).map(p => ({ t: p.t, text: p.text || p.type }));
    return { endMs, method, tail };
  } catch {
    return null;
  }
}

export async function lookupEndTime(fetchJson, game, nowMs) {
  return (await lookupEndDetail(fetchJson, game, nowMs))?.endMs ?? null;
}

// Every team ESPN lists for a league: [{ abbr, name, id, logo }]. Used by the audit and by "Sync teams".
export async function fetchTeamList(fetchJson, league) { return fetchTeamListFor(fetchJson, LEAGUES[league].espn, LEAGUES[league].teamsQuery); }
export async function fetchTeamListFor(fetchJson, espnPath, query) {
  const json = await fetchJson(teamsUrlFor(espnPath, query));
  const teams = json?.sports?.[0]?.leagues?.[0]?.teams || [];
  return teams.map(t => ({
    abbr: String(t.team?.abbreviation || '').toLowerCase(),
    name: String(t.team?.displayName || ''),
    location: String(t.team?.location || ''),
    id: String(t.team?.id ?? ''),
    logo: t.team?.logos?.[0]?.href || '',
  })).filter(t => t.abbr);
}

// The standings list every team of a conference, and for college football they are the only complete list of the FBS: ESPN's team list ignores the FBS filter and stops at 500 of ~700 programs.
// Returns { groups: Map(teamId -> "Big Ten Conference"), teams: [same shape as fetchTeamListFor] }.
export async function fetchStandings(fetchJson, league) {
  const groups = new Map(), teams = new Map();
  const walkInto = json => {
    (function walk(node, group) {
      if (!node || typeof node !== 'object') return;
      const kids = Array.isArray(node.children) ? node.children : [];
      kids.forEach(c => walk(c, c.name || group));
      const entries = node.standings?.entries;
      if (Array.isArray(entries)) entries.forEach(e => {
        const t = e.team || {}, id = String(t.id ?? '');
        if (!id) return;
        if (group) groups.set(id, group);
        const abbr = String(t.abbreviation || '').toLowerCase();
        if (abbr && !teams.has(id)) teams.set(id, { abbr, name: String(t.displayName || ''), location: String(t.location || ''), id, logo: t.logos?.[0]?.href || '' });
      });
    })(json, null);
  };
  // some sports need a filter to list conferences (college football: group=80); try that first, then the plain address
  for (const q of [LEAGUES[league].standingsQuery, null]) {
    if (q === undefined) continue;
    try { walkInto(await fetchJson(standingsUrl(league, q))); } catch { /* conferences are a nice-to-have */ }
    if (groups.size) break;
  }
  return { groups, teams: [...teams.values()] };
}
export async function fetchGroups(fetchJson, league) { return (await fetchStandings(fetchJson, league)).groups; }
