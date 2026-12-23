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


// Shared by the other-college sports
const colChamp = { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last National Championship', clockLabel: 'Since Last National Championship', thresholds: [1825, 7300, 14600], featuredYears: 10, short: 'Championship' };
const colApp = (icon, label, clockLabel, short = 'Tournament') => ({ key: 'appearance', field: 'lastAppearance', icon, label, clockLabel, thresholds: [365, 1825, 5475], featuredYears: 5, short });
// School names in the saved lists that ESPN spells differently ("location" in ESPN's team data)
// ESPN's conference-tournament labels ("Hockey East - Final", "NCHC - Semifinal" ...): never NCAA tournament games
const HOCKEY_CONFERENCE = /\b(hockey east|big ten|nchc|ecac(?: hockey)?|atlantic hockey(?: america)?|ccha|wcha|newha|aha)\s*-\s*(final|semifinal|quarterfinal|championship|first round|1st round|playoff)/i;
const SCHOOL_ALIASES = {
  'Penn': ['Pennsylvania'], 'Pennsylvania': ['Penn'],
  'Miami (FL)': ['Miami'], 'UMass': ['Massachusetts'], 'Cal Baptist': ['California Baptist'], 'California Baptist': ['Cal Baptist'], 'IU Indy': ['IU Indianapolis'], 'LIU': ['Long Island University', 'LIU Brooklyn'],
  'Louisiana-Monroe': ['UL Monroe'], 'Loyola (MD)': ['Loyola Maryland'], 'Albany': ['UAlbany'], 'American': ['American University'], 'Appalachian State': ['App State'], 'Southeastern Louisiana': ['SE Louisiana'],
  'Seattle': ['Seattle U'], 'San Jose State': ['San José State'], 'FIU': ['Florida International'], 'Grambling State': ['Grambling'], 'Grambling': ['Grambling State'], 'New Orleans': ['UNO', 'LSU New Orleans'],
  'Saint Francis': ['Saint Francis (PA)'], 'Saint Francis (PA)': ['Saint Francis'], 'Hawaii': ["Hawai'i"], 'UConn': ['Connecticut'], 'Tennessee\u2013Martin': ['UT Martin'], 'UT Martin': ['Tennessee-Martin'],
  'Southern Mississippi': ['Southern Miss'], 'McNeese State': ['McNeese'], 'Nicholls State': ['Nicholls'], 'Texas A&M-Corpus Christi': ['Texas A&M-CC', 'A&M-Corpus Christi'], 'SIU Edwardsville': ['SIUE'],
  'Little Rock': ['Arkansas-Little Rock'], 'Kansas City': ['UMKC'], 'Houston Christian': ['Houston Baptist'], 'Charleston': ['College of Charleston'], 'Cal State Northridge': ['CSU Northridge'],
  'UT Rio Grande Valley': ['UTRGV'], 'Pitt': ['Pittsburgh'], 'Green Bay': ['Wisconsin-Green Bay'], 'Omaha': ['Nebraska Omaha'], 'USC': ['Southern California'], 'Boston University': ['Boston U'],
  'Mississippi Valley State': ['Mississippi Valley'], 'Alabama Huntsville': ['Alabama-Huntsville', 'Alabama Huntsville'], 'UMass Lowell': ['UMass-Lowell'], 'RIT': ['Rochester Institute of Technology'],
  'Purdue Fort Wayne': ['Purdue-Fort Wayne', 'Fort Wayne'], 'Maryland Eastern Shore': ['UMES'], 'UC San Diego': ['UC San Diego'], 'Saint Mary\'s': ["Saint Mary's (CA)"], 'St. Thomas': ['St. Thomas-Minnesota'],
};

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

  // ---------------- NRL (Australian rugby league): ESPN files the finals as ordinary-season games, the finals season slug carries the word "final"; the grand final is the last game of the year ----------------
  nrl: {
    name: 'NRL', espn: 'rugby-league/3', teamsFromStandings: true, minTeams: 15,
    format: 'single', defaultBestOf: null,
    postseasonSlug: /final/i, finalRound: /grand final/i, finalIsLastGameBefore: 2100, minPlayoffGames: 7,
    exclude: /all[- ]stars?|state of origin|world club|pre-?season|charity shield|anzac|city vs country|trial/i,
    typicalMinutes: 105, minMinutes: 75, maxMinutes: 190, firstSeason: 2010,
    windows: [['08-28', '10-12']], windowsByYear: { 2020: [['10-01', '11-02']], 2021: [['09-08', '10-06']] },
    expectedGames: y => (y >= 2012 ? 9 : null), expectedTolerance: 0,
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of the NRL before about 2015 is unknown; older dates come from the saved lists',
    liveOnlyInWindows: true,
    schoolAliases: {
      'Sydney Roosters': ['Roosters'], 'South Sydney Rabbitohs': ['Rabbitohs'], 'Canterbury-Bankstown Bulldogs': ['Bulldogs', 'Canterbury Bulldogs'], 'New Zealand Warriors': ['Warriors'],
      'Manly-Warringah Sea Eagles': ['Sea Eagles', 'Manly Sea Eagles'], 'Cronulla-Sutherland Sharks': ['Sharks', 'Cronulla Sharks'], 'St. George Illawarra Dragons': ['Dragons', 'St George Illawarra Dragons'],
      'Wests Tigers': ['Tigers'], 'North Queensland Cowboys': ['Cowboys'], 'Gold Coast Titans': ['Titans'], 'Parramatta Eels': ['Eels'], 'Penrith Panthers': ['Panthers'],
      'Newcastle Knights': ['Knights'], 'Canberra Raiders': ['Raiders'], 'Brisbane Broncos': ['Broncos'], 'Melbourne Storm': ['Storm'], 'Dolphins': ['Redcliffe Dolphins'],
    },
    seed: [{ file: 'nrl-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'nrl-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: {
      name: 'National Rugby League', short: 'NRL', group: 'us-pro', layout: 'cards',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last NRL Premiership',     clockLabel: 'Since Last NRL Premiership',     thresholds: [1095, 3652, 7305], featuredYears: 12 },
        { key: 'appearance',   field: 'lastAppearance',   icon: '📅', label: 'Last Finals Appearance',   clockLabel: 'Since Last Finals Appearance',   thresholds: [365, 1460, null], featuredYears: 5, short: 'Finals' },
      ],
    },
  },

  // ---------------- IPL (cricket): ESPN's standard feed does not carry it (the probe got a 404 and no games), so there is no live updater and no audit: ten franchises from the config, dates from the saved lists, the new season by hand ("Set a date by hand") ----------------
  ipl: {
    name: 'IPL', espn: null, manual: true, liveUpdate: false, format: 'single', finalRound: /(?!)/, exclude: null, typicalMinutes: 240,
    manualTeams: [
      { abbr: 'CSK', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335974.png', name: 'Chennai Super Kings' }, { abbr: 'DC', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335975.png', name: 'Delhi Capitals' }, { abbr: 'GT', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/1298769.png', name: 'Gujarat Titans' }, { abbr: 'KKR', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335971.png', name: 'Kolkata Knight Riders' },
      { abbr: 'LSG', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/1298768.png', name: 'Lucknow Super Giants' }, { abbr: 'MI', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335978.png', name: 'Mumbai Indians' }, { abbr: 'PBKS', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335973.png', name: 'Punjab Kings' }, { abbr: 'RR', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335977.png', name: 'Rajasthan Royals' },
      { abbr: 'RCB', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/335970.png', name: 'Royal Challengers Bengaluru' }, { abbr: 'SRH', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/628333.png', name: 'Sunrisers Hyderabad' },
    ],
    seed: [{ file: 'ipl-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ipl-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: {
      name: 'Indian Premier League', short: 'IPL', group: 'us-pro', layout: 'cards',
      droughts: [
        { key: 'championship', field: 'lastChampionship', icon: '🏆', label: 'Last IPL Title',          clockLabel: 'Since Last IPL Title',          thresholds: [730, 1825, 3650], featuredYears: 5 },
        { key: 'appearance',   field: 'lastAppearance',   icon: '📅', label: 'Last Playoff Appearance', clockLabel: 'Since Last Playoff Appearance', thresholds: [365, 1095, null], featuredYears: 3, short: 'Playoffs' },
      ],
    },
  },

  // ---------------- World Soccer: league tables (one clock each: time since the last league title) ----------------
  // secondTier = ESPN's list for the division below: those clubs are kept as "not in the league this season" (searchable, and ready for promotion).
  // format 'table': no playoffs. The title is won when it is mathematically clinched. tz = where the league plays (for kickoff times in the results files).
  // footballData = the results file code on football-data.co.uk (1993-94 onward). overrides = seasons that did not end normally.
  epl: {
    name: 'Premier League', espn: 'soccer/eng.1', secondTier: 'soccer/eng.2', lowerTiers: ['soccer/eng.3', 'soccer/eng.4', 'soccer/eng.5'],
    everMembers: ['Arsenal', 'Aston Villa', 'Barnsley', 'Birmingham City', 'Blackburn Rovers', 'Blackpool', 'Bolton Wanderers', 'Bournemouth', 'Bradford City', 'Brentford', 'Brighton & Hove Albion', 'Burnley', 'Cardiff City', 'Charlton Athletic', 'Chelsea', 'Coventry City', 'Crystal Palace', 'Derby County', 'Everton', 'Fulham', 'Huddersfield Town', 'Hull City', 'Ipswich Town', 'Leeds United', 'Leicester City', 'Liverpool', 'Luton Town', 'Manchester City', 'Manchester United', 'Middlesbrough', 'Newcastle United', 'Norwich City', 'Nottingham Forest', 'Oldham Athletic', 'Portsmouth', 'Queens Park Rangers', 'Reading', 'Sheffield United', 'Sheffield Wednesday', 'Southampton', 'Stoke City', 'Sunderland', 'Swansea City', 'Swindon Town', 'Tottenham Hotspur', 'Watford', 'West Bromwich Albion', 'West Ham United', 'Wigan Athletic', 'Wimbledon', 'Wolverhampton Wanderers'], format: 'table', finalRound: /(?!)/, exclude: null, typicalMinutes: 105,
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
    labelAlone: true,                                    // some conference championship games are "regular season" on ESPN: the label alone decides
    // Conference championship games ("SEC Championship", "Big Ten Championship Game" ...): any label with "championship" that is not a national, playoff or bowl title
    conferenceLabel: /^(?!.*(national|playoff|\bcfp\b|\bbcs\b|division i football|subdivision|bowl|celebration)).*\bchampionship\b/i,
    tournamentLabel: /college football playoff|\bcfp\b|\bsemifinal\b|\bbcs\b.*national championship|bowl championship series.*championship|national championship game/i,
    appearanceLabel: /college football playoff|\bcfp\b|\bsemifinal\b/i,
    finalRound: /national championship(?!s)/i,
    exclude: /\bfcs\b|division i football championship|women|celebration|all-?star|hall of fame|bowl subdivision championship/i,
    typicalMinutes: 200, minMinutes: 120, maxMinutes: 330, firstSeason: 1998, noPlayoffYears: [],
    // Playoff games are in January and (since 2014) in December; conference championship games are played in the last days of November and the first week of December
    windows: [['01-01', '01-31'], ['11-26', '12-31']],
    windowsByYear: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [1998 + i, [['01-01', '01-31'], ['11-28', '12-12']]])),
    expectedGames: () => null,                           // the count now includes conference championship games (about ten a year), so there is no fixed number to expect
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
        { key: 'conference',   field: 'lastConference',   icon: '🎖️', label: 'Last Conference Title Game Win',     clockLabel: 'Since Last Conference Championship Game Win', thresholds: [730, 2555, 5110], featuredYears: 5, short: 'Conference', neverLabel: 'None since 2002' },
      ],
    },
  },

  // ================= Other college sports (each sport is its own league; the site's "Other College" page merges them) =================
  // Two clocks each: last national championship, and last NCAA tournament appearance (baseball and softball: last College World Series appearance, since no complete
  // history of the regionals exists). Titles and the older appearances come from saved lists in data/history/; ESPN's games take over wherever it has them.
  // The 8 sports share the Division I school list: ESPN's lists for baseball, softball and soccer also hold smaller divisions, so they are filtered with sameSchoolAs.

  // ---------------- Women's basketball (ESPN tournament id 22, same layout as the men's) ----------------
  ncaaw: {
    name: "NCAA Women's Basketball", espn: 'basketball/womens-college-basketball', scoreboardQuery: 'groups=50',
    format: 'single', defaultBestOf: null, tournamentIds: ['22'],
    tournamentLabel: /ncaa women's basketball championship|national championship|final four|first four|regional|sweet (16|sixteen)|elite (8|eight)|^championship at\b/i,   // only used when ESPN gives no tournament id (2001, 2005)
    finalRound: /national championship(?!s)|^championship at\b/i,
    exclude: /\bwnit\b|\bwbit\b|invitation|\bwbi\b/i,
    typicalMinutes: 130, minMinutes: 90, maxMinutes: 220, firstSeason: 1982, noPlayoffYears: [2020],
    windows: [['03-12', '04-12']],
    finalIsLastGameBefore: 2010, minPlayoffGames: 60,
    expectedGames: y => (y === 2020 ? 0 : y >= 2022 ? 67 : y >= 1994 ? 63 : null), expectedTolerance: 0,
    partialCoverageThrough: 2001, partialNote: 'ESPN is incomplete in the early years; older appearances come from the saved list',
    liveOnlyInWindows: true,
    schoolAliases: SCHOOL_ALIASES,
    // Programs that play in the tournament but are missing from ESPN's team list
    extraTeams: [
      { id: '2542', abbr: 'sav', name: 'Savannah State Tigers', location: 'Savannah State', conference: 'SWAC', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/2542.png' },
      { id: '2597', abbr: 'sfbk', name: 'St. Francis Brooklyn Terriers', location: 'St. Francis Brooklyn', conference: 'NEC', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/2597.png' },
      { id: '2598', abbr: 'sfpa', name: 'Saint Francis Red Wolves', location: 'Saint Francis', conference: 'NEC', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/2598.png' },
    ],
    seed: [{ file: 'ncaaw-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaaw-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "Women's College Basketball", short: 'WBB', sport: "Women's Basketball", group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been.',
      droughts: [colChamp, colApp('🏀', 'Last NCAA Tournament Appearance', 'Since Last NCAA Tournament Appearance')] },
  },

  // ---------------- Women's volleyball (NCAA tournament games are filed as "regular season" on ESPN: the label alone decides) ----------------
  ncaawv: {
    name: "NCAA Women's Volleyball", espn: 'volleyball/womens-college-volleyball', teamsFromStandings: true, standingsQuery: 'level=3', minTeams: 300,
    format: 'single', defaultBestOf: null, labelOnly: true, labelAlone: true,
    tournamentLabel: /ncaa women's volleyball championship/i,
    finalRound: /^ncaa women's volleyball championship( pres\. by northwestern mutual| - championship)?$/i, exclude: null,     // the title game's label changed over the years
    typicalMinutes: 130, minMinutes: 60, maxMinutes: 240, firstSeason: 2010, noPlayoffYears: [2020], splitSeasonAt: 8,
    windows: [['11-25', '12-28']], windowsByYear: { 2020: [], 2021: [['04-01', '04-30'], ['11-25', '12-28']] },   // spring 2021: the 2020 season was moved to the spring
    knownGaps: { 2021: 'two tournaments: the 2020 season (spring 2021) and the 2021 season (December)' },
    // 64 teams: 63 matches (47 in spring 2021, so 110 that year)
    expectedGames: y => (y === 2020 ? 0 : y === 2021 ? 110 : y >= 2010 ? 63 : null), expectedTolerance: 2,
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of volleyball before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaawv-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaawv-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "Women's College Volleyball", short: 'WVB', sport: "Women's Volleyball", group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been.',
      droughts: [colChamp, colApp('🏐', 'Last NCAA Tournament Appearance', 'Since Last NCAA Tournament Appearance')] },
  },

  // ---------------- Men's hockey ----------------
  ncaamh: {
    name: "NCAA Men's Hockey", espn: 'hockey/mens-college-hockey', teamsFromStandings: true, minTeams: 50,
    format: 'single', defaultBestOf: null,
    // ESPN labels the NCAA games only since 2023 (before that they carry just "Playoff Series" or nothing), so the date window decides; conference finals are labelled and excluded
    postseasonSlug: /./, windowIsPostseason: true, exclude: HOCKEY_CONFERENCE, excludeAnyLabel: true, tournamentLabel: /ncaa men's hockey (championship|national championship)/i, finalRound: /national championship/i,
    typicalMinutes: 150, minMinutes: 80, maxMinutes: 300, firstSeason: 2010, noPlayoffYears: [2020],
    windows: [['03-23', '04-16']],
    // the regionals start on a Thursday-Saturday in the last week of March: a window that starts the day before would pick up conference finals
    windowsByYear: { 2015: [['03-27', '04-16']], 2016: [['03-25', '04-16']], 2017: [['03-24', '04-16']], 2018: [['03-23', '04-16']], 2019: [['03-29', '04-16']], 2020: [], 2021: [['03-26', '04-16']], 2022: [['03-24', '04-16']] },
    finalIsLastGameBefore: 2100, minPlayoffGames: 10,
    extraTeams: [{ id: '2022', abbr: 'aic', name: 'American International Yellow Jackets', location: 'American International', conference: 'Atlantic Hockey America', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/2022.png' }],
    expectedGames: y => (y === 2020 ? 0 : y >= 2013 ? 15 : null), expectedTolerance: 1,
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of college hockey before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaamh-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaamh-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "Men's College Hockey", short: 'MHK', sport: "Men's Hockey", group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been.',
      droughts: [colChamp, colApp('🏒', 'Last NCAA Tournament Appearance', 'Since Last NCAA Tournament Appearance')] },
  },

  // ---------------- Women's hockey ----------------
  ncaawh: {
    name: "NCAA Women's Hockey", espn: 'hockey/womens-college-hockey', teamsFromStandings: true, minTeams: 35,
    format: 'single', defaultBestOf: null,
    postseasonSlug: /./, windowIsPostseason: true, exclude: HOCKEY_CONFERENCE, excludeAnyLabel: true, tournamentLabel: /ncaa women's ice hockey championship/i, finalRound: /^ncaa women's ice hockey championship$/i,
    typicalMinutes: 150, minMinutes: 80, maxMinutes: 300, firstSeason: 2010, noPlayoffYears: [2020],
    windows: [['03-07', '03-31']], windowsByYear: { 2020: [] },
    finalIsLastGameBefore: 2100, minPlayoffGames: 6,
    expectedGames: y => (y === 2020 ? 0 : y >= 2022 ? 10 : y >= 2015 ? 7 : null), expectedTolerance: 1,
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of women\'s hockey before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaawh-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaawh-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "Women's College Hockey", short: 'WHK', sport: "Women's Hockey", group: 'college', layout: 'table', intro: 'Every program, ranked by how long it has been.',
      droughts: [colChamp, colApp('🏒', 'Last NCAA Tournament Appearance', 'Since Last NCAA Tournament Appearance')] },
  },

  // ---------------- Baseball (clock = College World Series, Omaha; the final is a best-of-three since 2003) ----------------
  ncaabsb: {
    name: "NCAA Baseball", espn: 'baseball/college-baseball', sameSchoolAs: ['ncaab', 'ncaaw'],
    format: 'series', defaultBestOf: null, labelOnly: true, labelAlone: true,
    inferBestOf: (text, y) => (/championship finals?/i.test(text) && y >= 2003 ? 3 : 1),
    tournamentLabel: /college world series|\bmcws\b/i, finalRound: /championship finals?\b/i, exclude: null,
    typicalMinutes: 195, minMinutes: 100, maxMinutes: 360, firstSeason: 2010, noPlayoffYears: [2020],
    windows: [['06-08', '06-30']], finalIsLastGameBefore: 2100, minPlayoffGames: 8,
    expectedGames: y => (y === 2020 ? 0 : null),
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of college baseball before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaabsb-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaabsb-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "College Baseball", short: 'BSB', sport: 'Baseball', group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been. Appearances count the College World Series in Omaha.',
      droughts: [colChamp, colApp('⚾', 'Last College World Series Appearance', 'Since Last College World Series Appearance', 'World Series')] },
  },

  // ---------------- Softball (clock = Women's College World Series, Oklahoma City; the final is a best-of-three since 2005) ----------------
  ncaasb: {
    name: "NCAA Softball", espn: 'baseball/college-softball', sameSchoolAs: ['ncaab', 'ncaaw'],
    format: 'series', defaultBestOf: null, labelOnly: true, labelAlone: true,
    inferBestOf: (text, y) => (/championship finals?/i.test(text) && y >= 2005 ? 3 : 1),
    tournamentLabel: /college world series|\bwcws\b/i, finalRound: /championship finals?\b/i, exclude: null,
    typicalMinutes: 150, minMinutes: 80, maxMinutes: 300, firstSeason: 2010, noPlayoffYears: [2020],
    windows: [['05-25', '06-12']], finalIsLastGameBefore: 2100, minPlayoffGames: 8,
    expectedGames: y => (y === 2020 ? 0 : null),
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of college softball before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaasb-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaasb-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "College Softball", short: 'SB', sport: 'Softball', group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been. Appearances count the Women\'s College World Series.',
      droughts: [colChamp, colApp('🥎', 'Last Women\'s College World Series Appearance', 'Since Last Women\'s College World Series Appearance', 'World Series')] },
  },

  // ---------------- Men's soccer (ESPN labels no rounds: the NCAA tournament is found by date window; the title game is the last game of the window) ----------------
  ncaams: {
    name: "NCAA Men's Soccer", espn: 'soccer/usa.ncaa.m.1', sameSchoolAs: ['ncaab', 'ncaaw'],
    format: 'soccer', defaultBestOf: null, postseasonSlug: /./, finalRound: /(?!)/, exclude: null,
    typicalMinutes: 125, minMinutes: 80, maxMinutes: 220, firstSeason: 2010, noPlayoffYears: [2020], splitSeasonAt: 8,
    windows: [['11-18', '12-20']], windowsByYear: { 2020: [], 2021: [['04-01', '05-20'], ['11-18', '12-20']] },
    // ESPN marks no round and no tournament: the audit rebuilds the bracket backwards from the last game between two Division I schools (4 rounds), and only the audit credits soccer
    bracketBack: { rounds: 4, maxGapDays: 8 }, liveUpdate: false,
    knownGaps: { 2021: 'two tournaments: the 2020 season (spring 2021) and the 2021 season (fall)' },
    resetOnce: { id: 'soccer-bracket-v21', since: '2015-01-01', fields: ['lastAppearance', 'lastChampionship'] },   // the first audit counted every game in the window: start clean
    expectedGames: () => null,
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of college soccer before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaams-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaams-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "Men's College Soccer", short: 'MSOC', sport: "Men's Soccer", group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been.',
      droughts: [colChamp, colApp('⚽', 'Last NCAA Tournament Appearance', 'Since Last NCAA Tournament Appearance')] },
  },

  // ---------------- Women's soccer ----------------
  ncaaws: {
    name: "NCAA Women's Soccer", espn: 'soccer/usa.ncaa.w.1', sameSchoolAs: ['ncaab', 'ncaaw'],
    format: 'soccer', defaultBestOf: null, postseasonSlug: /./, finalRound: /(?!)/, exclude: null,
    typicalMinutes: 125, minMinutes: 80, maxMinutes: 220, firstSeason: 2010, noPlayoffYears: [2020], splitSeasonAt: 8,
    windows: [['11-06', '12-12']], windowsByYear: { 2020: [], 2021: [['04-01', '05-20'], ['11-06', '12-12']] },
    // ESPN marks no round and no tournament: the audit rebuilds the bracket backwards from the last game between two Division I schools (6 rounds), and only the audit credits soccer
    bracketBack: { rounds: 6, maxGapDays: 8 }, liveUpdate: false,
    knownGaps: { 2021: 'two tournaments: the 2020 season (spring 2021) and the 2021 season (fall)' },
    resetOnce: { id: 'soccer-bracket-v21', since: '2015-01-01', fields: ['lastAppearance', 'lastChampionship'] },   // the first audit counted every game in the window: start clean
    expectedGames: () => null,
    partialCoverageThrough: 2014, partialNote: 'ESPN coverage of college soccer before about 2015 is unknown; older appearances come from the saved list',
    liveOnlyInWindows: true, schoolAliases: SCHOOL_ALIASES,
    seed: [{ file: 'ncaaws-champions.json', field: 'lastChampionship', kind: 'champions' }, { file: 'ncaaws-appearances.json', field: 'lastAppearance', kind: 'lastYear' }],
    meta: { name: "Women's College Soccer", short: 'WSOC', sport: "Women's Soccer", group: 'college', layout: 'table', intro: 'Every Division I program, ranked by how long it has been.',
      droughts: [colChamp, colApp('⚽', 'Last NCAA Tournament Appearance', 'Since Last NCAA Tournament Appearance')] },
  },
};

// Printed at the top of the sync and audit reports, so you can see at a glance which version of the code actually ran
export const VERSION = 28;

export const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
export const ESPN_V2 = 'https://site.api.espn.com/apis/v2/sports';

// Playoff date windows for one league in one year
export const windowsFor = (cfg, year) => (cfg.windowsByYear && cfg.windowsByYear[year]) || cfg.windows;

// Safety limits
export const SAME_GAME_WINDOW_MIN = 90;   // a new result within 90 minutes of the stored time is treated as the same game
export const MAX_FIELD_CHANGES_PER_RUN = 60;
