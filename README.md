# Drought Clock data updater

This small project keeps `data/droughts.json` up to date by itself. Every 5 minutes it checks for
finished playoff games and, when one ends, restarts the right drought clocks:

| Event | What restarts |
|---|---|
| Any playoff game ends (win, lose or draw) | **Playoff appearance** clock for both teams |
| A team wins a playoff series / round / two-legged tie (NFL: any playoff game) | **Series or round win** clock for the winner |
| A team wins the title | **Championship** clock for the winner |

Rules you chose: the MLB wild-card round counts, the NBA play-in does not, and a drought ends after the
**final whistle of the first playoff game**, not when a spot is clinched. The minute comes from the game's end;
the seconds are random, picked once and then stored.

Leagues it can track: NFL, MLB, NBA, NHL, WNBA, MLS, NWSL (all from ESPN's public feed).
Not covered: NLL (ESPN does not carry it as far as we know), IPL, the European leagues and college sports. Each needs its own settings and data source.

Cost: free (a public GitHub repository gets unlimited Actions minutes).

---

## The workflows (Actions tab)

| Name | When it runs | What it does |
|---|---|---|
| **Update droughts** | by itself, every 5 minutes | Looks at today's and yesterday's games and restarts clocks |
| **Sync teams (run by hand)** | when you add a league | Reads a league's teams, logos and conferences from ESPN into `droughts.json`. Never touches drought dates |
| **Audit / backfill (run by hand)** | when you add a league, or to double-check | Replays past seasons and compares with the data. Can fix differences and fill in history |
| **Build World Soccer titles (run by hand)** | to add or refresh the five leagues | Works out when each league title was clinched (results files from 1993-94 on; estimated dates before that) and puts each club's last title on the site data. The report ends with a live check that ESPN's table is being read correctly |
| **Probe ESPN (run by hand)** | before adding a new league | Asks ESPN what it has for a league (teams, conferences, what a game day looks like, how rounds are labelled) and writes `reports/probe-latest.md`. Changes nothing |
| **Set a date by hand (run by hand)** | when a fact is in no data feed | Sets or clears one team's date. You type US Eastern time, for example `2004-11-14 17:30`; it handles daylight saving, and can mark the time of day as an estimate |
| *(the website)* | | Reads `data/droughts.json` from here |

All of them share one queue, so they never collide. A long backfill pauses the 5-minute updates until it finishes,
so do backfills in the off-season, not during playoffs.

---

## Putting a new league on the site (WNBA, MLS, NWSL)

Do these in order. Nothing shows on the public site until step 6.

1. **Sync teams.** Actions → *Sync teams* → Run workflow. Leave the defaults (`wnba,mls,nwsl`, status `unchanged`).
   Open `reports/sync-latest.md` to see what it found. The leagues are created with status `soon`, so the site still shows "coming soon".
2. **Look at the history (don't fix anything yet).** Actions → *Audit / backfill* → Run workflow:
   leagues `wnba,mls,nwsl`, from_year `1996`, **leave both boxes unchecked**. It takes several minutes.
   Open `reports/audit-latest.md` and read:
   - **Season-by-season check**: every season should show exactly one champion. A "⚠" means a rule needs tuning (send me the report).
   - **Round names ESPN used**: this tells us whether the league's rules match ESPN's wording.
   - **Team list check**: any team that does not match.
3. **Fill in the history.** Run the audit again with **apply** and **allow_estimates** both checked.
   - Where ESPN has the game clock, the exact minute is used.
   - Where it does not (usually older seasons), the time of day is estimated and the team page says so ("Exact end time unavailable for this game").
   - Each league starts at the first season ESPN has records for (WNBA 2002, MLS 2002, NWSL 2013). A team with no date for a clock has not done that since then.
4. **Add the few facts ESPN does not have** with *Set a date by hand* (for example D.C. United's 2004 MLS Cup, Chicago Fire's 1998 one).
   Type the time in US Eastern, and leave "approx" ticked if the time of day is a guess.
5. **Look at it on the real site before publishing.** Open `droughtclock.com/mls.html?showsoon=1`. The site shows leagues that are not published yet,
   with their real data, and a banner says so. It is remembered for that browser tab; `?showsoon=0` turns it off. Everyone else still sees "coming soon".
6. **Publish.** Actions → *Sync teams* → status `live`. The league appears on the site within about 5 minutes.
   To hide it again, run it with status `soon`.

From then on the **Update droughts** workflow keeps the league current by itself.

---

## Keeping a team off the site (Houston Comets)

`hiddenTeams` in `src/config.mjs` lists teams that stay in the data but never appear on the site. *Sync teams* sets `"hidden": true` on them.
Houston (the Connecticut Sun franchise, moving in 2027) is hidden because whether it inherits the Sun's or the old Comets' history is undecided.
To show it, delete `"hidden": true` from the team in `data/droughts.json` and remove its name from `hiddenTeams`.

## Refreshing logos

*Sync teams* with leagues `nfl,mlb,nba,nhl` only refreshes logo links from ESPN's team lists. It adds no teams and touches no dates.

## When a team moves, renames, or has a defunct predecessor

Teams in synced leagues (WNBA, MLS, NWSL) are matched to ESPN games **strictly by ESPN's team id**, so a folded team with the same name
(the original Houston Comets) is never mixed up with a new one. Games from teams that are not in your data are ignored, and the audit lists them
under "Unmatched team abbreviations" with their name and id.

If a franchise's history should carry over (a relocation or rename), add the old ESPN id to the current team in `data/droughts.json`:
`"aliasIds": ["14"]` (and, if useful, `"aliases": ["con"]` for old abbreviations). The next audit then credits that history to the team.

## Fixing something by hand

Edit `data/droughts.json` right on github.com (pencil icon). Use UTC times ending in `Z`.
Your fix sticks: the updater only ever moves a date *forward* and ignores any result within 90 minutes of the stored time.

## What it records

- `data/changes.json`: a log of every automatic change (which game, which team, when it was detected).
- `data/heartbeat.txt`: touched once a day so GitHub does not pause the schedule in a quiet off-season.
  GitHub may still pause scheduled runs after long inactivity and will email you. If so, open the Actions tab and click **Enable workflow**.
- Team field `approx`: the clocks whose time of day is an estimate (the site shows a small note).

## Where the data comes from

| League | Source | Notes |
|---|---|---|
| NFL, MLB, NBA, NHL, WNBA | ESPN | Full history to the early 2000s; exact end times from ESPN's game clock |
| MLS (from 2002), NWSL (from 2013) | ESPN | ESPN labels soccer playoff games with a season "slug" (for example `mls-cup`, `finals`), which is what the code reads. Winners come from the score, then the shootout, then ESPN's notes ("win 3-2 on penalties") |
| MLS before 2002, and a few missing games | Not in ESPN | Chicago Fire's 1998 title and D.C. United's 2004 title (ESPN lacks the 2004 final): enter them with *Set a date by hand* |
| European soccer leagues | Planned: ESPN, with the free `openfootball` dataset on GitHub as a backup | Titles are decided by the table, not playoffs |
| IPL, NLL, some college sports | To be decided league by league | Each is first tried against ESPN with the audit; if ESPN falls short, another source gets its own small adapter |

## Honest limits

- **The data source is ESPN's unofficial public feed.** Free and widely used, but undocumented and could change.
  All the ESPN-specific code is in `src/espn.mjs`. Check ESPN's terms before relying on it commercially.
- **Soccer playoffs are the least certain part.** Ties can be single matches, two legs, or short series, and ESPN labels them differently by year.
  The season-by-season check exists to catch exactly this; expect to tune a rule or two after the first backfill.
- **Old history:** ESPN may not cover a league's earliest seasons. Those years are listed in the report. Anything older has to be entered by hand.
- **Timing:** GitHub runs the schedule roughly every 5 minutes but sometimes late. When ESPN supplies a real clock time for the
  last play, that is used; otherwise the end is estimated about 3 minutes before detection.
- **Safety brakes:** it refuses an unusually large batch of changes in one run, never moves a date backwards, refuses to save a malformed data file,
  and ignores anything that is not a finished playoff game.

## Adding another league later

Add one entry to `src/config.mjs` (ESPN path, format, final-round wording, playoff months, clock definitions), then follow the steps above.
New kinds of clocks (for example "last Supporters' Shield") are one rule in `src/rules.mjs` plus a line in the league's `droughts` list.

## For developers

`npm test` runs the tests with simulated ESPN data (117 tests). No dependencies. Node 22.
Commands: `node src/run.mjs update | sync-teams | audit` (see the top of `src/run.mjs` for options).


## World Soccer (Premier League, La Liga, Bundesliga, Serie A, Ligue 1)

One clock per club: **time since its last league title**. The clock restarts at the final whistle of the match that mathematically clinched the title
(the leader has more points than any rival can still reach), not on the last day of the season.

1. **Sync teams** with leagues `epl,laliga,bundesliga,seriea,ligue1` (status stays `soon`). This adds the clubs and logos from ESPN.
2. **Build World Soccer titles** (defaults are fine). Read `reports/titles-latest.md`:
   - "Clubs that will show NEVER": every club on that list must truly never have won its league. If a club that has won appears here, its name is spelled differently from the champion list: send me the report.
   - "Live table check": confirms ESPN's current table is being read (club count, leader, status).
3. Look at it on the real site with `droughtclock.com/world-soccer.html?showsoon=1`.
4. **Sync teams** again with status `live` to publish.

Where the dates come from:
- **1993-94 onward:** match results from football-data.co.uk. The clinch match is found by replaying the season; its end is kickoff time + about 105 minutes (the file has kickoff times for recent seasons, otherwise 15:00 local is assumed).
- **Before that:** the champion lists are from RSSSF (the football statistics archive, updated June 2026) and the date is an estimated end of that season.
  Both are marked as estimates on the club page.
- **Two seasons that did not end normally** are set by hand in `config.mjs`: Ligue 1 2019-20 (PSG awarded the title on 30 April 2020) and Serie A 2005-06 (Inter awarded the title on 26 July 2006).
- **Promoted clubs** get their old title automatically the next time *Sync teams* runs (the history is saved in `data/history/titles.json`).
- **Next April and May:** the 5-minute updater reads ESPN's table on any day a league match has finished. When the leader cannot be caught, it starts that club's clock by itself.
  If the top two finish level on points, it does nothing and warns you instead; use *Set a date by hand*.

### Promotion and relegation

Handled automatically, once a day, inside the normal 5-minute update (you do not need to do anything):
- A club that is on ESPN's list for the league is **in the league**. A club that was and no longer is becomes **"not in the league this season"**: it is left out of the default table,
  but still found by search (with its title clock), and its club page says so. Nothing is ever deleted.
- The division below each league is loaded the same way (England `eng.2`, Spain `esp.2`, Germany `ger.2`, Italy `ita.2`, France `fra.2`). That is why a relegated club such as Leicester City can be searched,
  and why a promoted club is already in the data when ESPN moves it up. It then gets its old title back automatically.
- Safety: if ESPN's list looks wrong (fewer than 14 clubs, or very different from the current size) it is ignored and the update log says so.
- ESPN usually updates the list when the new season's fixtures load (July or August). Until then last season's clubs stay in the league. *Sync teams* does the same thing by hand.
- Clubs further down than the second division are not loaded. If you want a specific one searchable, tell me.

## Men's college basketball (NCAAB)

Two clocks per program: **last national championship** and **last NCAA Tournament appearance** (the First Four counts as an appearance). All 365 Division I programs, grouped by conference.

**Where the data comes from, and why**
- **2002 to now: ESPN.** Complete, with exact game-end times. Only the NCAA Tournament counts (ESPN tournament id 22); the NIT (21), the College Basketball Crown (161), the CBI and conference tournaments never do.
  ESPN only returns older seasons for the "all Division I" view, so every request uses it. The 2002-2008 files lack the one opening-round game; 2001 is missing entirely.
- **Before 2002: the NCAA's official records.** ESPN has only the Sweet 16 onward for 1985-2000, so each program's last appearance before 2002 comes from the NCAA's "most recent bid" list
  (`data/history/ncaab-appearances.json`, from Wikipedia's *bids by school* table, which follows the NCAA record book and leaves out vacated appearances) and the champions from `ncaab-champions.json`.
  Dates from these lists are estimates (20 March of that year), and the program page says so.
- **After a tournament**, the live updater (9 March to 12 April only) keeps both clocks current to the minute.

**What counts**
- Vacated appearances do not count, as in the NCAA record book (for example Kansas 2018, Stephen F. Austin 2015/2016/2018). They are listed in `vacatedAppearances` in `config.mjs`.
- **Louisville's 2013 title** was vacated, so it counts as neither a championship nor an appearance (Louisville's last title is 1986). To change that, remove `vacatedTitles` and `vacatedAppearances` for 2013.
- Old seasons label the rounds loosely, so before 2010 the title game is the last game of the tournament (only trusted when at least 60 games were found that year).

**To set it up**
1. **Sync teams** with leagues `ncaab` (status stays `soon`). It adds all 365 programs and conferences, then fills the last national title and the official last-appearance year for every program.
   The report names any program or champion it could not match to a team (a spelling difference: send it to me).
2. **Audit / backfill**, leagues `ncaab`, from_year `2002`, both boxes unchecked. Read the season table: games found against games expected (64 for 2001-2010, 67 since 2011, 66 in 2021).
   The report also compares ESPN's last-appearance year for each program with the NCAA's official list, and lists any tournament-looking games ESPN returned that were not counted.
3. The same audit with **apply** and **allow_estimates** checked: it puts ESPN's exact times in (and replaces the 20 March placeholder dates with the best estimate where ESPN has no game clock), then reconciles with the NCAA list automatically.
   A handful of programs differ between ESPN and the NCAA list because ESPN lacks a few games (the 2002-2008 play-in games and two 2017 First Four games): the NCAA list is right for those and is applied.
4. Look at it with `ncaab.html?showsoon=1`, then **Sync teams** with status `live`.

## College football (NCAAF)

Two clocks per FBS program: **last national championship** and **last College Football Playoff appearance**.

- **Titles** are the national champions the NCAA recognizes (`data/history/ncaaf-champions.json`, 1869 on; years with several champions give every one of them a title; USC's vacated 2004 title is left out). Football title games in the BCS and CFP years get their real end time from ESPN; older titles are dated by estimate (December of the season before 1968, early January after).
- **Playoff appearances** count only College Football Playoff games (2014 on, including the 12-team format from December 2024). Ordinary bowl games do not count. The BCS title game (2006-2013) gives the winner a title but is not a playoff appearance.
- The football page shows the **season** (the 2025 champion, crowned in January 2026, shows 2025).
- The 5-minute updater only watches football from 14 December to 31 January.
- The list of programs comes from ESPN's conference standings (138 FBS programs): ESPN's own team list ignores the FBS filter and cuts off at 500 of about 700 programs. A Sync removes programs left over from an earlier, longer list unless they already carry a date.
- Title games of 2002-2006 are not labelled by ESPN, so those titles keep the dates from the saved list. Semifinals (ESPN calls some of them "CFB Semifinal") and the December first round count as playoff games.
- Steps: Actions -> **Sync teams** (`ncaaf`, status `soon`), then **Audit / backfill** (`ncaaf`, from 2002, apply + allow estimates), preview at `/ncaaf.html?showsoon=1`, then Sync teams again with status `live`.

## Probing several new sports at once

Actions -> **Probe ESPN** with `espn` = `college` and `dates` = `auto` (ESPN refuses a range of days, so the probe asks one day at a time) runs the nine college sports and the NRL in one go and writes one report (`reports/probe-latest.md`). `college:softball` (or any part of a sport's name) runs just that one.

---

## Box scores on the team pages

Every time a clock is set, the updater also saves the game that set it: `team.games.<clock> = [ESPN game id, date (US Eastern), home team, home score, away team, away score]` (plus the shootout score for a penalty shootout). The team page shows a small button next to the clock's title; hovering (or tapping on a phone) shows the final score and date, and a **Box score** link:

- NFL -> Pro-Football-Reference, NBA -> Basketball-Reference, NHL -> Hockey-Reference, MLB -> Baseball-Reference (built from the date and the home team's code), with an "or on ESPN" link underneath.
- Every other league -> ESPN's box score page.

From now on the live updater adds this by itself. For clocks that were set earlier, run **Audit / backfill** with *apply* on: it replays the seasons and saves the game wherever the stored date is that game's end ("Box-score links saved for N dates" in the report). Dates from the saved lists (old titles) have no game, so they show no button. A date set by hand removes its game record, because the old game no longer explains the date.

## Charts page (`/charts.html`)

A page that plots every team of the chosen leagues: a **timeline** (dots, rows by league, or by division when one league is chosen; time runs left to right, as years ago or calendar years) and **ranked bars**. Filters: league presets (4 US sports, all US pro, World Soccer, College, ALL) or any combination of leagues, and the clock (championship, playoff series win, playoff appearance) where the league has it. It reads the same data file, so new leagues appear on their own once they are live.

---

## Updating the code: how to be sure it landed

Every sync and audit report starts with **"code version N"**. After uploading an update, run *Sync teams* (any league) and look at that line in `reports/sync-latest.md`: if it shows the version from the update's name, the new code is running.
If it does not, the upload did not reach the **main** branch. Check that:
- you chose **"Commit directly to the main branch"** (not "Create a new branch");
- the repo's top level shows the `src` and `tests` folders directly (not inside another folder such as `repo-update-14`);
- on the repo's main page, the branch selector says `main`.
You can also open `src/config.mjs` on main and search for `VERSION`.


### Probing a few college sports
`espn` = `college:baseball,softball,mens-hockey,womens-hockey,womens-volleyball` probes only those (comma-separated); `college` probes all of them.

## Other college sports (version 21)

Eight leagues, one Other College page: `ncaaw` (women's basketball), `ncaawv` (women's volleyball), `ncaamh` / `ncaawh` (men's / women's hockey), `ncaabsb` (baseball), `ncaasb` (softball), `ncaams` / `ncaaws` (men's / women's soccer).
Each has two clocks: last national championship and last NCAA tournament appearance (baseball and softball: last College World Series appearance).

Order of the steps:
1. Sync teams `ncaab,ncaaw` first (they supply the Division I school list), then `ncaawv,ncaamh,ncaawh,ncaabsb,ncaasb,ncaams,ncaaws`. Football: sync `ncaaf` again to add the conference clock.
2. The saved lists in `data/history/<league>-appearances.json` / `-champions.json` are applied as estimates (marked approximate). The Audit replaces them with real game times wherever ESPN has the games.
3. Audit each league with `--from 2015` (apply + allow estimates). Leagues are created with status `soon` and stay hidden until flipped to `live`.

Football also has a third clock, "Last Conference Title Game Win" (conference championship games, replayed from 2002; no saved list, "None since 2002" for programs that have not won one).

### Version 22 changes (after the first other-college audit)
- Volleyball: the title game's older labels are recognised, and 2021 (spring 2020 season + fall 2021 season) gets one champion per tournament. 2020 has no tournament.
- Men's and women's hockey: ESPN labels the NCAA games only since 2023, so the date window decides (conference finals are excluded by their label); the last game of the window is the title game.
- College soccer: ESPN marks no tournament, so the audit rebuilds the bracket backwards from the last game between two Division I schools. Live updating is off for soccer (only the audit credits it). The first Sync after this update clears the wrong soccer dates once; the saved lists put them back.
- Women's basketball: three tournament teams missing from ESPN's team list are added; "Penn" now matches "Pennsylvania".

### Version 23
- Hockey (both): games ESPN files as "regular season" inside the NCAA tournament window now count (2015-2022 men's, 2016-2024 women's); labelled conference finals are still excluded.

## NRL (version 25)

The NRL (ESPN `rugby-league/3`) has two clocks: **Last NRL Premiership** and **Last Finals Appearance**. ESPN files the finals as ordinary-season games, but the season slug carries the word "final" (`2026-final-nrl`), so that decides what counts. The grand final is the last game of the year. Teams come from ESPN's standings (17 clubs).

- Saved lists: `data/history/nrl-champions.json` (every premier since 1908; old clubs are shown under today's club; Melbourne's stripped 2007 and 2009 titles are marked vacated) and `data/history/nrl-appearances.json` (each club's most recent finals year). The ESPN audit replaces their estimated dates with real game times from 2015 on.
- To start: run **Sync teams** for `nrl` (status unchanged), then **Audit/backfill** for `nrl` from 2015 with apply and allow estimates. The league stays "soon" (visible with `?showsoon=1`) until you flip it to live.
- Seeding by name now also works for clubs (no school): the full name, or a nickname such as "Roosters", as long as it matches one club.

## IPL (version 27)

ESPN's standard feed does not carry the IPL (the probe got a 404 for the team list and no games on any playoff day), so the IPL is a **manual league**: no live updater, no audit. `config.mjs` lists the ten franchises (`manual: true`, `manualTeams`); **Sync teams** for `ipl` creates them with no ESPN call and fills both clocks (Last IPL Title, Last Playoff Appearance) from `data/history/ipl-champions.json` and `ipl-appearances.json`. The dates are the final's day at midnight UTC (champions) or 15 May (appearances), marked approximate.

Each year, after the season (the final is late May): run **Set a date by hand** for the champion's `championship` and for each of the four playoff teams' `appearance`, then run the seeds' lists again only if you want the saved files to match. Run **Sync teams** for `ipl` with status `unchanged`, then preview with `?showsoon=1` and flip it to live.
