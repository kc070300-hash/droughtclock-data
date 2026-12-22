// One entry per league. To add a league: add an entry here, run "Sync teams" (it fills in the teams), then run the Audit.
//   espn:        ESPN's path for the league
//   format:      'single' = every playoff game is its own round (NFL)
//                'series' = best-of-N series (NBA, NHL, MLB, WNBA)
//                'soccer' = single matches, two-legged ties, or short series (MLS, NWSL); draws are possible
//   finalRound:  text that appears in the game's headline only for the championship round
//   exclude:     games that look like playoffs but must not count (e.g. the Pro Bowl, other cups)
//   postseasonHint: headline text that marks a playoff game when ESPN's season type is missing (soccer)
//   typicalMinutes / windows: only used by the audit (rough game length, and when playoffs happen)
//   windowsByYear: playoff dates that differ in particular years (pandemic seasons)
//   minMinutes / maxMinutes: shortest and longest plausible game. An "End of Game" entry earlier than start + min is
//                not believed; any ESPN timestamp later than start + max is ignored
//   knownGaps: seasons ESPN cannot supply, with the reason; shown in the report as a known gap, not a warning
//   firstSeason: first year the audit looks at (where ESPN's records for the league start); noPlayoffYears: years with no playoffs at all
//   finalWhenCrossGroup: the title game is the only playoff game between teams from different conferences (MLS)
//   postseasonSlug / finalSlug: ESPN's season "slug" says which phase a soccer game belongs to; these patterns pick out playoff and title games
//   finalIsLastGameWhen: when a season has no game with a title-game slug, the last game counts as the title game if its slug matches this
//   finalIsLastGameBefore / minPlayoffGames: for old seasons whose rounds are not labelled, the title game is the last game of the season (backfill only)
//   hiddenTeams: teams kept in the data but kept off the site (set by "Sync teams")
//   meta:        what "Sync teams" writes into droughts.json for a league that is new to the data file
// The single clock for the table leagues (World Soccer)
const TITLE_CLOCK = { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last League Title', clockLabel: 'Since Last League Title', thresholds: [1095, 3650, 7300], featuredYears: 10, short: 'League Title' };

export const LEAGUES = {
  nfl: { name: 'NFL', espn: 'football/nfl',   format: 'single', defaultBestOf: null, finalRound: /super bowl/i,        exclude: /pro bowl/i, typicalMinutes: 200, minMinutes: 120, maxMinutes: 270, windows: [['01-01', '02-28']] },
  mlb: { name: 'MLB', espn: 'baseball/mlb',   format: 'series', defaultBestOf: null, finalRound: /world series/i,       exclude: null,        typicalMinutes: 185, minMinutes: 105, maxMinutes: 480, windows: [['09-25', '11-10']],
         windowsByYear: { 2020: [['09-29', '10-30']] } },
  nba: { name: 'NBA', espn: 'basketball/nba', format: 'series', defaultBestOf: 7,    finalRound: /nba finals/i,         exclude: /all-star/i, typicalMinutes: 150, minMinutes: 105, maxMinutes: 240, windows: [['04-10', '06-30']],
         windowsByYear: { 2020: [['08-15', '10-15']], 2021: [['05-18', '07-23']] } },
  nhl: { name: 'NHL', espn: 'hockey/nhl',     format: 'series', defaultBestOf: 7,    finalRound: /stanley cup final/i,  exclude: null,        typicalMinutes: 155, minMinutes: 110, maxMinutes: 270, windows: [['04-10', '07-05']],
         windowsByYear: { 2020: [['08-01', '09-30']], 2021: [['05-15', '07-08']] } },

  wnba: {
    name: 'WNBA', espn: 'basketball/wnba', format: 'series', defaultBestOf: null,
    finalRound: /^(?!.*(conference|semi|round)).*\bfinals?\b/i, exclude: /all-star|commissioner|skills/i,
    typicalMinutes: 130, minMinutes: 90, maxMinutes: 210, firstSeason: 2002, windows: [['08-15', '11-15']],
    finalIsLastGameBefore: 2008, minPlayoffGames: 10,
    // Houston: the Connecticut Sun franchise moves there in 2027 and takes the old Comets name; whether it keeps the Sun's (or the old Comets') history is undecided, so the team stays off the site for now
    hiddenTeams: ['Houston Comets'],
    // ESPN usually states the length of each series; this is only the fallback: finals and semifinals best-of-5, earlier rounds best-of-3
    // Series length by round and year (finals were best-of-3 until 2004, best-of-5 after; best-of-7 from 2025 is taken from ESPN)
    inferBestOf: (text, year) => {
      const t = String(text).toLowerCase();
      if (/finals?\b/.test(t) && !/semi|conference/.test(t)) return year >= 2005 ? 5 : 3;
      if (/semifinal/.test(t) && !/conference/.test(t)) return year >= 2016 ? 5 : 3;
      if (/conference/.test(t)) return 3;
      return year >= 2016 && year <= 2021 ? 1 : 3;     // 2016-2021: the first two rounds were single games
    },
    meta: {
      name: "Women's National Basketball Association", short: 'WNBA', group: 'us-pro', layout: 'cards',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last WNBA Championship',    clockLabel: 'Since Last WNBA Championship',    thresholds: [730, 2190, 3650], featuredYears: 10 },
        { key: 'seriesWin',    field: 'lastSeriesWin',    icon: '🎯', label: 'Last Playoff Series Win',   clockLabel: 'Since Last Playoff Series Win',   thresholds: [365, 1460, null], featuredYears: 6, short: 'Series Win' },
        { key: 'appearance',   field: 'lastAppearance',   icon: '📅', label: 'Last Playoff Appearance',   clockLabel: 'Since Last Playoff Appearance',   thresholds: [365, 1095, null], featuredYears: 4 },
      ],
    },
  },
  mls: {
    name: 'MLS', espn: 'soccer/usa.1', format: 'soccer', defaultBestOf: null,
    finalRound: /(?!)/, finalWhenCrossGroup: true, exclude: /all-star|skills/i,
    // ESPN gives soccer games odd numeric season types; the phase name is in the season "slug" (regular-season, mls-cup, western-conference-playoffs---final ...)
    postseasonSlug: /playoff|final|semifinal|quarterfinal|round-one|knockout|wild-?card|first-round|second-round|mls-cup|conference/i,
    finalSlug: /^(mls-cup|mls-cup-final|final|finals|championship)$/i,
    finalIsLastGameWhen: /^\d{4}-playoffs$/i,        // seasons ESPN labels only "2007-playoffs": the last game is the MLS Cup
    postseasonHint: /round one|wild card|conference (semi)?finals?|eastern conference|western conference|mls cup|playoff/i,
    typicalMinutes: 115, minMinutes: 90, maxMinutes: 200, firstSeason: 2002,
    knownGaps: { 2004: 'ESPN has no 2004 MLS Cup (D.C. United won; enter it with "Set a date by hand")', 2006: 'the final went to penalties and ESPN records no winner (Houston won, and won again in 2007)' }, windows: [['10-01', '12-31']],
    meta: {
      name: 'Major League Soccer', short: 'MLS', group: 'us-pro', layout: 'cards',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last MLS Cup',             clockLabel: 'Since Last MLS Cup',             thresholds: [730, 2190, 3650], featuredYears: 10 },
        { key: 'seriesWin',    field: 'lastSeriesWin',    icon: '🎯', label: 'Last Playoff Round Win',   clockLabel: 'Since Last Playoff Round Win',   thresholds: [365, 1460, null], featuredYears: 6, short: 'Round Win' },
        { key: 'appearance',   field: 'lastAppearance',   icon: '📅', label: 'Last Playoff Appearance',  clockLabel: 'Since Last Playoff Appearance',  thresholds: [365, 1095, null], featuredYears: 4 },
      ],
    },
  },
  nwsl: {
    name: 'NWSL', espn: 'soccer/usa.nwsl', format: 'soccer', defaultBestOf: null,
    finalRound: /\bchampionship\b/i, exclude: /all-star/i,
    postseasonSlug: /playoff|final|semifinal|quarterfinal|first-round|championship/i,
    finalSlug: /^(final|finals|championship)$/i,
    postseasonHint: /quarterfinal|semifinal|championship|playoff/i,
    typicalMinutes: 115, minMinutes: 90, maxMinutes: 200, firstSeason: 2013, noPlayoffYears: [2020],
    knownGaps: { 2013: 'ESPN has no score for the 2013 final (Portland won; they have won since)' }, windows: [['08-15', '12-10']],
    meta: {
      name: "National Women's Soccer League", short: 'NWSL', group: 'us-pro', layout: 'cards',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last NWSL Championship',   clockLabel: 'Since Last NWSL Championship',   thresholds: [730, 2190, 3650], featuredYears: 8 },
        { key: 'seriesWin',    field: 'lastSeriesWin',    icon: '🎯', label: 'Last Playoff Round Win',   clockLabel: 'Since Last Playoff Round Win',   thresholds: [365, 1460, null], featuredYears: 5, short: 'Round Win' },
        { key: 'appearance',   field: 'lastAppearance',   icon: '📅', label: 'Last Playoff Appearance',  clockLabel: 'Since Last Playoff Appearance',  thresholds: [365, 1095, null], featuredYears: 4 },
      ],
    },
  },

  // ---------------- World Soccer: league tables (one clock each: time since the last league title) ----------------
  // secondTier = ESPN's list for the division below: those clubs are kept as "not in the league this season" (searchable, and ready for promotion).
  // format 'table': no playoffs. The title is won when it is mathematically clinched. tz = where the league plays (for kickoff times in the results files).
  // footballData = the results file code on football-data.co.uk (1993-94 onward). overrides = seasons that did not end normally.
  epl: {
    name: 'Premier League', espn: 'soccer/eng.1', secondTier: 'soccer/eng.2', format: 'table', finalRound: /(?!)/, exclude: null, typicalMinutes: 105,
    tz: 'Europe/London', footballData: 'E0', pointsForWin: () => 3, seasonEnd: [5, 1],
    meta: { name: 'Premier League', short: 'EPL', group: 'table', layout: 'table', droughts: [TITLE_CLOCK] },
  },
  laliga: {
    name: 'La Liga', espn: 'soccer/esp.1', secondTier: 'soccer/esp.2', format: 'table', finalRound: /(?!)/, exclude: null, typicalMinutes: 105,
    tz: 'Europe/Madrid', footballData: 'SP1', pointsForWin: y => (y <= 1995 ? 2 : 3), seasonEnd: [5, 1],
    meta: { name: 'La Liga', short: 'La Liga', group: 'table', layout: 'table', droughts: [TITLE_CLOCK] },
  },
  bundesliga: {
    name: 'Bundesliga', espn: 'soccer/ger.1', secondTier: 'soccer/ger.2', format: 'table', finalRound: /(?!)/, exclude: null, typicalMinutes: 105,
    tz: 'Europe/Berlin', footballData: 'D1', pointsForWin: y => (y <= 1995 ? 2 : 3), seasonEnd: [5, 20], seasonEndBefore1964: [6, 15],
    meta: { name: 'Bundesliga', short: 'Bundesliga', group: 'table', layout: 'table', droughts: [TITLE_CLOCK] },
  },
  seriea: {
    name: 'Serie A', espn: 'soccer/ita.1', secondTier: 'soccer/ita.2', format: 'table', finalRound: /(?!)/, exclude: null, typicalMinutes: 105,
    tz: 'Europe/Rome', footballData: 'I1', pointsForWin: y => (y <= 1994 ? 2 : 3), seasonEnd: [5, 20], seasonEndBefore1930: [6, 1],
    overrides: { 2006: { at: '2006-07-26T15:00:00Z', how: 'title awarded to Inter on 26 July 2006 after the Calciopoli ruling' } },
    meta: { name: 'Serie A', short: 'Serie A', group: 'table', layout: 'table', droughts: [TITLE_CLOCK] },
  },
  ligue1: {
    name: 'Ligue 1', espn: 'soccer/fra.1', secondTier: 'soccer/fra.2', format: 'table', finalRound: /(?!)/, exclude: null, typicalMinutes: 105,
    tz: 'Europe/Paris', footballData: 'F1', pointsForWin: y => (y <= 1994 ? 2 : 3), seasonEnd: [5, 15],
    overrides: { 2020: { at: '2020-04-30T15:00:00Z', how: 'season stopped by COVID-19; PSG were awarded the title on 30 April 2020' } },
    meta: { name: 'Ligue 1', short: 'Ligue 1', group: 'table', layout: 'table', droughts: [TITLE_CLOCK] },
  },

  // ---------------- College: men's basketball (365 Division I programs; two clocks: last national title, last NCAA Tournament appearance) ----------------
  // Only the NCAA Tournament counts: ESPN tournament id 22. The NIT (21), the College Basketball Crown (161), the CBI and conference tournaments do not.
  // ESPN only returns older seasons when the all-Division-I filter (groups=50) is on.
  ncaab: {
    name: "NCAA Men's Basketball", espn: 'basketball/mens-college-basketball', scoreboardQuery: 'groups=50',
    format: 'single', defaultBestOf: null,
    tournamentIds: ['22'],
    tournamentLabel: /\bncaa\b|national championship|final four|first four|regional (semi)?final|sweet (16|sixteen)|elite (8|eight)/i,   // used only when ESPN gives no tournament id (older seasons)
    finalRound: /national championship(?!s)/i,
    exclude: /\bnit\b|national invitation|college basketball crown|collegeinsider|college basketball invitational|\bcbi\b|\bcit\b|women/i,
    typicalMinutes: 130, minMinutes: 90, maxMinutes: 220, firstSeason: 1939, noPlayoffYears: [2020],
    windows: [['03-09', '04-12']],
    // Old seasons label the rounds loosely: the title game is the last game of the tournament (only trusted when most of the tournament is there)
    finalIsLastGameBefore: 2010, minPlayoffGames: 60,
    // 63 games (64 teams) 1985-2000, 65 with the 2001-2010 opening-round game, 67 since the First Four (2011). Used to spot missing coverage in the audit.
    expectedGames: y => (y === 2020 ? 0 : y === 2021 ? 66 : y >= 2011 ? 67 : y >= 2001 ? 64 : y >= 1985 ? 63 : null), expectedTolerance: 0,
    // Games the NCAA played that ESPN does not have: the play-in game of 2002-2008, and two First Four games in 2017. (The official list covers the teams involved.)
    espnMissing: { 2002: 1, 2003: 1, 2004: 1, 2005: 1, 2006: 1, 2007: 1, 2008: 1, 2017: 2 },
    knownGaps: { 2013: "the NCAA vacated Louisville's 2013 title, so no champion is recorded for that year" },
    // A current Division I program that ESPN's team list leaves out (it plays in the tournament, so its games name it)
    extraTeams: [{ id: '2598', abbr: 'sfpa', name: 'Saint Francis Red Wolves', location: 'Saint Francis', conference: 'Northeast Conference', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/2598.png' }],   // 2001-2010: 65 teams = 64 games; 2021: VCU forfeited
    // ESPN has no games for 2001 and only the Sweet 16 onward for 1985-2000: older appearances come from the NCAA's official list instead
    partialCoverageThrough: 2001, partialNote: 'ESPN is incomplete before 2002 (no 2001 games; only the Sweet 16 onward before that). Appearances for these years come from the NCAA list',
    vacatedTitles: { 2013: 'Louisville' },          // the NCAA vacated Louisville's 2013 title: it counts as an appearance, not a championship
    liveOnlyInWindows: true,                        // the 5-minute updater only looks at college basketball during the tournament
    // Appearances the NCAA vacated do not count (the NCAA's own record books leave them out). Keyed by year; school names as ESPN spells them.
    vacatedAppearances: { 2002: ['Ohio State', "St. John's", 'Georgia'], 2004: ['Louisiana'], 2005: ['Louisiana'], 2008: ['Arizona', 'Memphis', 'USC'], 2010: ['Arkansas-Pine Bluff'], 2011: ['Northern Colorado'],
      2012: ['Louisville'], 2013: ['Louisville'], 2014: ['Louisville'], 2015: ['Stephen F. Austin'], 2016: ['Stephen F. Austin'], 2017: ['Arizona'], 2018: ['Kansas', 'Arizona', 'Stephen F. Austin'] },
    // names in the NCAA list that ESPN spells differently ("location" in ESPN's team data)
    schoolAliases: { 'Miami (FL)': ['Miami'], 'UMass': ['Massachusetts'], 'Cal Baptist': ['California Baptist'], 'IU Indy': ['IU Indianapolis'], 'LIU': ['Long Island University', 'LIU Brooklyn'], 'Louisiana-Monroe': ['UL Monroe'],
      'Loyola (MD)': ['Loyola Maryland'], 'Albany': ['UAlbany'], 'American': ['American University'], 'Appalachian State': ['App State'], 'Queens': ['Queens University'], 'Southeastern Louisiana': ['SE Louisiana'],
      'Seattle': ['Seattle U'], 'San Jose State': ['San José State'], 'FIU': ['Florida International'], 'Grambling State': ['Grambling'], 'New Orleans': ['UNO', 'LSU New Orleans'], 'Saint Francis': ['Saint Francis (PA)'], 'Hawaii': ["Hawai'i"] },
    seed: [
      { file: 'ncaab-champions.json', field: 'lastChampionship', kind: 'champions' },
      { file: 'ncaab-appearances.json', field: 'lastAppearance', kind: 'lastYear' },        // the NCAA's official "most recent bid" for every school
    ],
    meta: {
      name: "Men's College Basketball", short: 'NCAAB', group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been. Click a program for its live clocks.',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last National Championship',       clockLabel: 'Since Last National Championship',       thresholds: [1825, 7300, 14600], featuredYears: 10, short: 'Championship' },
        { key: 'appearance',   field: 'lastAppearance',   icon: '🏀', label: 'Last NCAA Tournament Appearance',  clockLabel: 'Since Last NCAA Tournament Appearance',  thresholds: [365, 1825, 5475],  featuredYears: 5,  short: 'Tournament' },
      ],
    },
  },

  // ---------------- College: football (FBS programs; two clocks: last national championship, last College Football Playoff appearance) ----------------
  // Titles: the champions the NCAA recognizes (data/history/ncaaf-champions.json); the title game's real end time comes from ESPN for the BCS/CFP years.
  // Playoff appearances: only College Football Playoff games (2014 on) count. Bowl games and the BCS title game (2006-2013, a title but not a playoff) do not.
  ncaaf: {
    name: 'NCAA Football (FBS)', espn: 'football/college-football', scoreboardQuery: 'groups=80', teamsFromStandings: true, minTeams: 100,
    format: 'single', defaultBestOf: null,
    titleOnlyKeep: 'lastChampionship',                    // a program that is no longer (or never was) in the FBS stays only if it holds a national title
    retract: [{ field: 'lastAppearance', teams: ['Jacksonville State', 'Sam Houston', 'North Dakota State'], before: '2018-01-01' }],   // FCS semifinals an earlier version wrote as playoff appearances
    labelOnly: true,                                     // every bowl is "postseason" on ESPN: only games whose label names the playoff or the national championship count
    tournamentLabel: /college football playoff|\bcfp\b|\bsemifinal\b|\bbcs\b.*national championship|bowl championship series.*championship|national championship game/i,
    appearanceLabel: /college football playoff|\bcfp\b|\bsemifinal\b/i,
    finalRound: /national championship(?!s)/i,
    exclude: /\bfcs\b|division i football championship|women|celebration|all-?star|hall of fame|bowl subdivision championship/i,
    typicalMinutes: 200, minMinutes: 120, maxMinutes: 330, firstSeason: 1998, noPlayoffYears: [],
    windows: [['01-01', '01-31'], ['12-14', '12-31']],
    // Before the playoff (2014) the BCS title game was always in January; since then the semifinals can fall on December 28-31 and the first round is in December
    windowsByYear: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [1998 + i, [['01-01', '01-31']]])),
    // Playoff games per calendar year (the semifinals of Dec 28-31 count in the year they were played): the BCS title game alone 2007-2014, then by the calendar of each season
    expectedGames: y => (y >= 2007 && y <= 2014 ? 1 : ({ 2015: 5, 2016: 3, 2017: 1, 2018: 5, 2019: 3, 2020: 1, 2021: 5, 2022: 3, 2023: 1, 2024: 7, 2025: 11, 2026: 11 })[y] ?? null), expectedTolerance: 0,
    vacatedTitles: { 2005: 'USC' },                        // USC's 2004 BCS title (played January 2005) was vacated
    partialCoverageThrough: 2006, partialNote: 'ESPN does not label the 2002-2006 title games (they are listed under the bowl name only); those title dates come from the saved list',
    liveOnlyInWindows: true,
    schoolAliases: { 'Miami (FL)': ['Miami'], 'Pittsburgh': ['Pitt'] },
    seed: [{ file: 'ncaaf-champions.json', field: 'lastChampionship', kind: 'champions' }],
    meta: {
      name: 'College Football', short: 'NCAAF', group: 'college', layout: 'table', seasonYear: true,
      intro: 'Every FBS program, ranked by how long it has been. Titles are the national champions the NCAA recognizes; playoff appearances count from the first College Football Playoff (2014).',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last National Championship',        clockLabel: 'Since Last National Championship',       thresholds: [1825, 7300, 14600], featuredYears: 10, short: 'Championship' },
        { key: 'appearance',   field: 'lastAppearance',   icon: '🏈', label: 'Last Playoff Appearance',           clockLabel: 'Since Last College Football Playoff Appearance', thresholds: [365, 1095, 3650], featuredYears: 5, short: 'Playoff' },
      ],
    },
  },
};

// Printed at the top of the sync and audit reports, so you can see at a glance which version of the code actually ran
export const VERSION = 19;

export const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
export const ESPN_V2 = 'https://site.api.espn.com/apis/v2/sports';

// Playoff date windows for one league in one year
export const windowsFor = (cfg, year) => (cfg.windowsByYear && cfg.windowsByYear[year]) || cfg.windows;

// Safety limits
export const SAME_GAME_WINDOW_MIN = 90;   // a new result within 90 minutes of the stored time is treated as the same game
export const MAX_FIELD_CHANGES_PER_RUN = 60;
