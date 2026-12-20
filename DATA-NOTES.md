# Data notes (updated)

All team dates live in `data/droughts.json`. Times are stored in UTC (ending in `Z`); the site shows them in each visitor's local time.

## Corrections applied (supplied by you)

| Team | Field | Result |
|---|---|---|
| Philadelphia Phillies | last appearance | 2026-10-01 10:46:44 PM ET |
| Golden State Warriors | last championship | 2022-06-16 11:34:43 PM ET (was 2024 on team page) |
| Kansas City Chiefs | last championship | 2024-02-11 10:45:54 PM ET (matches team.html) |
| Baltimore Ravens | last appearance | 2025-01-19 9:24:33 PM ET |
| Philadelphia 76ers | last appearance | 2026-05-10 5:51:37 PM ET (year fixed from 2025) |
| Montreal Canadiens | last appearance | 2026-05-29 10:44:18 PM ET (league page value) |
| Jacksonville Jaguars | last appearance | 2026-01-11 4:07:25 PM ET (now equals Bills' win) |
| Houston Astros | last appearance | 2026-09-30 5:05:11 PM ET (now equals White Sox' win) |

**Knicks / Featured Drought:** fixed. The homepage had its own stale copy of the data (showing a 1973 title). That copy is gone. The Knicks (2026 champions) are not eligible.

## Eastern-time normalization

You said every time on the site is Eastern. Some old entries carried a wrong offset (for example `-05:00` in September, or Central-time offsets for Chicago and Houston teams). All times were re-interpreted as Eastern wall-clock time with the correct daylight-saving offset. **16 stored values moved by exactly one hour** as a result. Most are old titles (Dolphins, White Sox, Guardians, Astros, Rangers, Braves, Cubs, Dodgers, Hawks, Kings) plus White Sox, Rangers and Braves series wins, and a few recent appearances (Blue Jays, Rangers, Diamondbacks).

## Audit result

After the corrections, the consistency audit finds **0 issues**: dates in a sensible order, no future dates, all inside each league's playoff months, one champion per season, and every series-ending game matches at the exact same time on both teams.

This proves the data agrees with itself. It cannot prove a date is true in the real world. The "audit" workflow in the GitHub project does that by comparing against real game results.

## Not errors, but worth knowing

- Utah Mammoth has no "series win" date (shows NEVER). Decide if franchise history should carry over from Arizona.
- Team History paragraphs ("blurbs") are static text and mention things like 2026 championships. They will not update by themselves.
