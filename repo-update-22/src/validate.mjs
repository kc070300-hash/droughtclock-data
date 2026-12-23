// Refuse to save a data file that is malformed. Called before every write.
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;

export function validateDb(db, nowMs = Date.now()) {
  if (!db || !db.leagues) throw new Error('droughts.json has no leagues');
  for (const [lk, L] of Object.entries(db.leagues)) {
    if (L.status && !['live', 'soon'].includes(L.status)) throw new Error(`${lk}: status must be "live" or "soon", not "${L.status}"`);
    const fields = (L.droughts && L.droughts.length ? L.droughts : [{ field: 'lastChampionship' }, { field: 'lastSeriesWin' }, { field: 'lastAppearance' }]).map(d => d.field);
    for (const t of L.teams || []) {
      if (!t.id || !t.name) throw new Error(`${lk}: a team is missing its id or name`);
      for (const f of fields) {
        const v = t[f] === undefined ? null : t[f];
        if (v !== null && !ISO.test(v)) throw new Error(`Bad date for ${lk} ${t.name} ${f}: ${v}`);
        if (v && Date.parse(v) > nowMs + 10 * 60000) throw new Error(`Future date for ${lk} ${t.name} ${f}: ${v}`);
      }
      if (t.games !== undefined) {
        if (!t.games || typeof t.games !== 'object' || Array.isArray(t.games)) throw new Error(`${lk} ${t.name}: "games" must be an object`);
        for (const [f, g] of Object.entries(t.games)) if (!Array.isArray(g) || g.length < 6 || !/^\d{4}-\d{2}-\d{2}$/.test(g[1])) throw new Error(`${lk} ${t.name}: "games.${f}" is not a game record`);
      }
      if (t.approx !== undefined && !Array.isArray(t.approx)) throw new Error(`${lk} ${t.name}: "approx" must be a list`);
    }
  }
}
