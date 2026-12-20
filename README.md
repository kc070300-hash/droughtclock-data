# Drought Clock data updater

This small project keeps `data/droughts.json` up to date by itself. Every 5 minutes it checks for
finished playoff games and, when one ends, restarts the right drought clocks:

| Event | What restarts |
|---|---|
| Any playoff game ends (win or lose) | **Playoff appearance** clock for both teams |
| A team wins a playoff series (NFL: any playoff game) | **Series / playoff win** clock for the winner |
| A team wins the title | **Championship** clock for the winner |

Rules you chose: the MLB wild-card round counts. The NBA play-in does not. A drought ends after the
**final whistle of the first playoff game**, not when a spot is clinched. The minute comes from the game's end;
the seconds are random, picked once and then stored.

Cost: free (a public GitHub repository gets unlimited Actions minutes).

---

## One-time setup (about 15 minutes, no coding)

**1. Create a free GitHub account** at github.com if you do not have one.

**2. Create the repository.** Click **+ → New repository**. Name it `droughtclock-data`, choose **Public**,
leave everything else unticked, click **Create repository**.

**3. Upload the files.** On the empty repo page click **uploading an existing file**. Unzip the download, then drag in
*everything inside the folder* (`src`, `data`, `tests`, `package.json`, `README.md`) but **not** the `workflows` folder yet.
Click **Commit changes**.

**4. Add the two workflow files.** (They live in a hidden folder GitHub needs, so we create them by hand.)
- Click **Add file → Create new file**. In the name box type exactly `.github/workflows/update.yml`
  (typing the slashes creates the folders). Open `workflows/update.yml` from the download, copy everything, paste it in, click **Commit changes**.
- Repeat with the name `.github/workflows/audit.yml` and the contents of `workflows/audit.yml`.

**5. Allow it to save changes.** Go to **Settings → Actions → General**, scroll to **Workflow permissions**,
choose **Read and write permissions**, click **Save**.

**6. Run the audit once (important).** Go to the **Actions** tab → **Audit (run by hand)** → **Run workflow**.
Leave "Fix the differences" **unchecked**. After a minute or two open `reports/audit-latest.md` in your repo.
It compares everything on your site with real game results and lists what disagrees.
If the report looks right, run it again with the box **checked** to apply the fixes.
This is also where we will find out if ESPN's data looks the way the updater expects (see "Honest limits").

**7. Test the live updater.** **Actions → Update droughts → Run workflow.** Open the run and read the log.
Outside of playoffs it should say `done: 0 change(s)`. From now on it runs by itself every 5 minutes.

**8. Point your website at it.** Open `drought-data.js` in your website folder and replace
`YOUR-GITHUB-USERNAME` with your GitHub username. Re-deploy the website to Netlify Drop one last time.
(After this you only redeploy when you change the design, not when games end.)

---

## Fixing something by hand

Edit `data/droughts.json` right on github.com (pencil icon). Use UTC times ending in `Z`.
Your fix sticks: the updater only ever moves a date *forward* and ignores any result within 90 minutes of the stored time.

## What it records

- `data/changes.json`: a log of every automatic change (which game, which team, when it was detected).
- `data/heartbeat.txt`: touched once a day so GitHub does not pause the schedule in a quiet off-season.
  GitHub may still pause scheduled runs after long inactivity and will email you. If so, open the Actions tab and click **Enable workflow**.

## Honest limits

- **The data source is ESPN's unofficial public feed.** It is free and widely used, but it is not documented or guaranteed,
  and it could change. All the ESPN-specific code is in `src/espn.mjs`, so a change means fixing one file.
  Check ESPN's terms before relying on it commercially.
- **Timing:** GitHub runs the schedule roughly every 5 minutes but sometimes late. When ESPN supplies a real clock time for the
  last play, that is used. Otherwise the end time is estimated as about 3 minutes before detection. Expect results within a few minutes.
- **The site updates within about 5 minutes** after a change is saved (GitHub caches the file briefly).
- **Safety brakes:** it refuses to apply an unusually large batch of changes in one run, never moves a date backwards, and ignores
  anything that is not a finished playoff game.

## Adding a league or a new kind of drought later

- New league: add one entry in `src/config.mjs` and its teams to `data/droughts.json`.
- New drought type: add one rule in `src/rules.mjs` and the matching label in the league's `droughts` list.

## For developers

`npm test` runs 20 tests with simulated ESPN data. No dependencies. Node 22.
