/* Drought Clock — shared data loader.
 * Every page gets its team data from /data/droughts.json (the single source of truth).
 * That file is updated automatically; nothing in the HTML needs editing when a game ends.
 */
(function () {
  // 1) Live data, kept up to date automatically by the GitHub updater.
  //    After you create your GitHub repo, replace YOUR-GITHUB-USERNAME below (and the repo name if you changed it).
  var LIVE_URL = window.DROUGHT_LIVE_URL ||
    'https://raw.githubusercontent.com/YOUR-GITHUB-USERNAME/droughtclock-data/main/data/droughts.json';
  // 2) Backup copy that ships with the site. Used only if the live file can't be loaded.
  var BUNDLED_URL = '/data/droughts.json';

  var cached = null;

  function getJson(url, timeoutMs) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, timeoutMs) : null;
    return fetch(url, { cache: 'no-cache', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
      return r.json();
    });
  }

  function looksValid(d) {
    return d && d.leagues && Object.keys(d.leagues).length > 0;
  }

  function fetchData() {
    if (!cached) {
      var usable = LIVE_URL.indexOf('YOUR-GITHUB-USERNAME') === -1;
      var live = usable
        ? getJson(LIVE_URL, 6000).then(function (d) { if (!looksValid(d)) throw new Error('live data malformed'); return d; })
        : Promise.reject(new Error('live URL not configured'));
      cached = live.catch(function (err) {
        if (usable) console.warn('Live drought data unavailable, using bundled copy:', err);
        return getJson(BUNDLED_URL, 10000);
      });
      cached.catch(function () { cached = null; }); // allow a retry on the next call
    }
    return cached;
  }

  // Adds the fields the pages expect (sport, page link, and the NFL's "lastPlayoffWin" alias)
  function decorate(leagueKey, league, team) {
    return Object.assign({}, team, {
      sport: leagueKey,
      page: league.teamPage,
      lastPlayoffWin: team.lastSeriesWin
    });
  }

  // loadDroughts('nfl') -> Promise<Team[]>
  window.loadDroughts = function (leagueKey) {
    return fetchData().then(function (data) {
      var league = data.leagues[leagueKey];
      if (!league) throw new Error('Unknown league: ' + leagueKey);
      return league.teams.map(function (t) { return decorate(leagueKey, league, t); });
    });
  };

  // loadDroughtsAll() -> Promise<{nfl: Team[], mlb: Team[], nba: Team[], nhl: Team[]}>
  window.loadDroughtsAll = function () {
    return fetchData().then(function (data) {
      var out = {};
      Object.keys(data.leagues).forEach(function (k) {
        out[k] = data.leagues[k].teams.map(function (t) { return decorate(k, data.leagues[k], t); });
      });
      return out;
    });
  };

  // loadDroughtConfig() -> Promise<full JSON> (league labels, colors, drought definitions)
  window.loadDroughtConfig = fetchData;

  window.showDroughtLoadError = function (err) {
    console.error(err);
    var msg = '<p style="text-align:center;color:#ff4444;padding:48px 24px;font-family:Segoe UI,sans-serif;">' +
              'Couldn\u2019t load drought data. Please refresh the page.</p>';
    var grid = document.getElementById('team-grid');
    if (grid) grid.innerHTML = msg; else document.body.insertAdjacentHTML('beforeend', msg);
  };
})();
