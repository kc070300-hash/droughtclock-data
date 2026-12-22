// A rule says: "after this game, which teams get which drought reset?"
// `r` is the result of one finished playoff game:
//   r.teams             both teams (abbreviations)
//   r.winner, r.loser   team abbreviations (winner is null for a drawn first leg)
//   r.clinched          this game won the series / tie / knockout (always true in the NFL)
//   r.champion          this game won the title
// To add a new kind of drought later: add a rule here, add the field to data/droughts.json,
// and add its label to that league's "droughts" list. Nothing else changes.
export const RULES = [
  { field: 'lastAppearance',   teams: r => (r.appearance === false ? [] : r.teams) },                                          // any playoff game, win, lose or draw
  { field: 'lastSeriesWin',    teams: r => (r.clinched && r.winner ? [r.winner] : []) },       // NFL: any playoff win; soccer: advancing
  { field: 'lastConference',   teams: r => (r.conferenceTitle && r.winner ? [r.winner] : []) },                                       // college football: won a conference championship game
  { field: 'lastChampionship', teams: r => (r.champion && r.winner ? [r.winner] : []) },
];
