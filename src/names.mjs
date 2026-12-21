// Club names differ between sources ("FC Bayern München" / "Bayern Munich" / "Bayern Munich" in ESPN's list, "Man United" in the results files).
// clubKey() reduces any spelling to one comparable key.
const STOP = new Set(['fc', 'cf', 'afc', 'sc', 'ac', 'as', 'ssc', 'us', 'sv', 'ss', 'rc', 'rcd', 'ud', 'cd', 'sd', 'ca', 'bv', 'vfb', 'vfl', 'tsv', 'fsv', 'fk', 'sk', 'og', 'ogc', 'hsc', 'uc',
  'club', 'football', 'association', 'sportive', 'de', 'la', 'le', 'del', 'of', 'the', '04']);
const TOKEN_ALIAS = { munchen: 'munich', internazionale: 'inter' };
// spellings that cannot be made equal by the rules above
const FULL_ALIAS = {
  intermilan: 'inter', ambrosianainter: 'inter',
  athleticbilbao: 'athletic', atleticoaviacion: 'atleticomadrid',
  genoa1893: 'genoa', hannoverscher96: 'hannover96', wednesday: 'sheffieldwednesday', prestonne: 'prestonnorthend',
  olympiquemarseille: 'marseille', olympiquelyon: 'lyon', olympiquelyonnais: 'lyon', lilleolympiquesporting: 'lille', olympiquelillois: 'lille',
  racinglens: 'lens', jeunesseauxerroise: 'auxerre', racingstrasbourg: 'strasbourg', girondinsbordeaux: 'bordeaux', olympiquegymnastenice: 'nice',
  hamburg: 'hamburger', cologne: 'koln', verona: 'hellasverona',
  stadereims: 'reims', sochauxmontbeliard: 'sochaux', racingparis: 'racingclubdeparis',
};
// the short names used in football-data.co.uk results files
const RESULTS_ALIAS = {
  manunited: 'manchesterunited', mancity: 'manchestercity', nottforest: 'nottinghamforest', tottenham: 'tottenhamhotspur', newcastle: 'newcastleunited',
  wolves: 'wolverhamptonwanderers', westham: 'westhamunited', leeds: 'leedsunited', leicester: 'leicestercity', blackburn: 'blackburnrovers',
  athmadrid: 'atleticomadrid', athbilbao: 'athletic', sociedad: 'realsociedad', parissg: 'parissaintgermain', dortmund: 'borussiadortmund',
  gladbach: 'borussiamonchengladbach', leverkusen: 'bayerleverkusen', einfrankfurt: 'eintrachtfrankfurt', deportivo: 'deportivocoruna', coruna: 'deportivocoruna',
};

export function clubKey(name) {
  const k = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/).filter(Boolean).map(t => TOKEN_ALIAS[t] || t).filter(t => t.length > 1 && !STOP.has(t)).join('');
  return FULL_ALIAS[k] || k;
}
export function resultsKey(name) { const k = clubKey(name); return RESULTS_ALIAS[k] || k; }
