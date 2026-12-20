// A rule says: "after this game, which teams get which drought reset?"
// `r` is the result of one finished playoff game:
//   r.winner, r.loser   team abbreviations
//   r.clinched          this game won the series (always true in the NFL)
//   r.champion          this game won the title
// To add a new kind of drought later: add a rule here, add the field to data/droughts.json,
// and add its label to that league's "droughts" list. Nothing else changes.
export const RULES = [
  { field: 'lastAppearance',   teams: r => [r.winner, r.loser] },                 // any playoff game, win or lose
  { field: 'lastSeriesWin',    teams: r => (r.clinched ? [r.winner] : []) },      // NFL: any playoff win
  { field: 'lastChampionship', teams: r => (r.champion ? [r.winner] : []) },
];
