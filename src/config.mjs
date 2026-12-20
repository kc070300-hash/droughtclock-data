// One entry per league. To add a league: add an entry here, add its teams to data/droughts.json.
//   espn:        ESPN's path for the league
//   format:      'single' = every playoff game is its own round (NFL)
//                'series' = best-of-N series (NBA, NHL, MLB)
//   finalRound:  text that appears in the game's headline only for the championship round
//   exclude:     games that look like playoffs but must not count (e.g. the Pro Bowl)
//   typicalMinutes / windows: only used by the audit (rough game length, and when playoffs happen)
//   minMinutes / maxMinutes: shortest and longest plausible game. An "End of Game" entry earlier than start + min is
//                not believed; any ESPN timestamp later than start + max is ignored
export const LEAGUES = {
  nfl: { name: 'NFL', espn: 'football/nfl',   format: 'single', defaultBestOf: null, finalRound: /super bowl/i,        exclude: /pro bowl/i, typicalMinutes: 200, minMinutes: 120, maxMinutes: 270, windows: [['01-01', '02-28']] },
  mlb: { name: 'MLB', espn: 'baseball/mlb',   format: 'series', defaultBestOf: null, finalRound: /world series/i,       exclude: null,        typicalMinutes: 185, minMinutes: 105, maxMinutes: 480, windows: [['09-25', '11-10']] },
  nba: { name: 'NBA', espn: 'basketball/nba', format: 'series', defaultBestOf: 7,    finalRound: /nba finals/i,         exclude: /all-star/i, typicalMinutes: 150, minMinutes: 105, maxMinutes: 240, windows: [['04-10', '06-30']] },
  nhl: { name: 'NHL', espn: 'hockey/nhl',     format: 'series', defaultBestOf: 7,    finalRound: /stanley cup final/i,  exclude: null,        typicalMinutes: 155, minMinutes: 110, maxMinutes: 270, windows: [['04-10', '07-05']] },
};

export const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports';

// Safety limits
export const SAME_GAME_WINDOW_MIN = 90;   // a new result within 90 min of the stored time is treated as the same game
export const MAX_FIELD_CHANGES_PER_RUN = 60;
