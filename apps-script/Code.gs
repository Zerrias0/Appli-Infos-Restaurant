/**
 * Relevés cuisine — receives a daily sheet from the phone app, turns it into a
 * PDF and uploads it to the restaurant's kDrive with the Infomaniak API:
 *   <KDRIVE_DOSSIER>/<année>/<MOIS>/<jour>.pdf
 *   e.g. CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf
 *
 * Google Apps Script is only used as a free relay that builds the PDF and keeps
 * the kDrive token off the phone. Nothing is stored in Google Drive.
 *
 * Script properties (Paramètres du projet → Propriétés du script):
 *   TOKEN           secret code typed in the app (created by `setup`)
 *   KDRIVE_ID       kDrive number (digits after /drive/ in the kDrive web address)
 *   KDRIVE_TOKEN    Infomaniak API token with the "drive" scope
 *   KDRIVE_DOSSIER  base folder (default below); `setup` checks that it exists
 *
 * One-time setup: fill the properties, run `setup`, then deploy as a web app.
 * See README.md.
 */

var API_BASE = 'https://api.infomaniak.com';
/** kDrive's root directory id, used by `setup` to check the base folder. */
var ROOT_DIRECTORY_ID = 1;
var DEFAULT_KDRIVE_DOSSIER = 'CUISINE/TABLEAU DE BORD';
var KDRIVE_SETTINGS = ['KDRIVE_ID', 'KDRIVE_TOKEN'];
var MONTHS = [
  'JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN',
  'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE',
];
var MAX_LISTING_PAGES = 50;
var MAX_TEXT_LENGTH = 500;
var MAX_ROWS = 100;
var MAX_ITEMS = 30;
var ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Errors whose message is safe and useful to show on the phone. */
function UserError_(message) {
  this.name = 'UserError';
  this.message = message;
}
UserError_.prototype = Object.create(Error.prototype);

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/**
 * Run once from the Apps Script editor: creates the secret code, then checks
 * the kDrive settings and that the base folder exists. Read-only on kDrive,
 * safe to run again.
 */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    props.setProperty('TOKEN', token);
  }
  if (!props.getProperty('KDRIVE_DOSSIER')) props.setProperty('KDRIVE_DOSSIER', DEFAULT_KDRIVE_DOSSIER);
  Logger.log('Code secret à saisir dans l’app : ' + token);

  var missing = KDRIVE_SETTINGS.filter(function (key) { return !props.getProperty(key); });
  if (missing.length) {
    Logger.log('À ajouter dans Paramètres du projet → Propriétés du script : ' + missing.join(', '));
    return;
  }
  try {
    var config = kdriveConfig_();
    var check = findFolder_(config, config.dossier);
    if (check.found) {
      Logger.log('kDrive OK : les relevés iront dans « ' + config.dossier + '/<année>/<MOIS>/<jour>.pdf ».');
    } else {
      Logger.log(
        'Dossier kDrive introuvable : « ' + config.dossier + ' » (bloque à « ' + check.missing + ' »). ' +
        'Dossiers présents à cet endroit : ' + (check.siblings.join(', ') || 'aucun') + '. Corrige KDRIVE_DOSSIER.'
      );
    }
  } catch (err) {
    Logger.log('Problème kDrive : ' + (err instanceof UserError_ ? err.message : String(err)));
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = parseBody_(e);
    var expected = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!expected) throw new UserError_('Script pas encore configuré : lance la fonction "setup".');
    if (!tokensMatch_(String(body.token || ''), expected)) throw new UserError_('Code secret invalide.');

    var payload = validatePayload_(body.payload);
    lock.waitLock(20000);
    var path = uploadPdf_(kdriveConfig_(), payload);
    return json_({ ok: true, path: path });
  } catch (err) {
    if (err instanceof UserError_) return json_({ ok: false, error: err.message });
    console.error('doPost failed', err && err.stack ? err.stack : err);
    return json_({ ok: false, error: 'Erreur interne du script Google.' });
  } finally {
    lock.releaseLock();
  }
}

/** Lets you check the deployment URL in a browser. */
function doGet() {
  return json_({ ok: true, message: 'Relevés cuisine : script en ligne.' });
}

// ---------------------------------------------------------------------------
// kDrive (Infomaniak API v3)
// ---------------------------------------------------------------------------

function kdriveConfig_() {
  var props = PropertiesService.getScriptProperties();
  var missing = KDRIVE_SETTINGS.filter(function (key) { return !props.getProperty(key); });
  if (missing.length) {
    throw new UserError_('kDrive pas configuré dans le script : il manque ' + missing.join(', ') + '.');
  }
  var id = String(props.getProperty('KDRIVE_ID')).trim();
  if (!/^\d+$/.test(id)) throw new UserError_('KDRIVE_ID doit être le numéro du kDrive (chiffres uniquement).');

  return {
    driveUrl: API_BASE + '/3/drive/' + id + '/',
    token: String(props.getProperty('KDRIVE_TOKEN')).trim(),
    dossier: (props.getProperty('KDRIVE_DOSSIER') || DEFAULT_KDRIVE_DOSSIER).replace(/^\/+|\/+$/g, ''),
  };
}

/** ['2026', 'DÉCEMBRE', '05.pdf'] for '2026-12-05'. */
function kdrivePath_(isoDate) {
  var parts = isoDate.split('-');
  return [parts[0], MONTHS[Number(parts[1]) - 1], parts[2] + '.pdf'];
}

function query_(params) {
  return Object.keys(params)
    .map(function (key) { return encodeURIComponent(key) + '=' + encodeURIComponent(params[key]); })
    .join('&');
}

/** Calls the API (only GET/POST, the methods UrlFetchApp supports) and returns the parsed JSON body. */
function api_(config, method, route, extra) {
  var params = {
    method: method,
    headers: { Authorization: 'Bearer ' + config.token },
    muteHttpExceptions: true,
  };
  if (extra) {
    params.payload = extra.payload;
    params.contentType = extra.contentType;
  }
  var response = UrlFetchApp.fetch(config.driveUrl + route, params);
  var code = response.getResponseCode();
  if (code === 401 || code === 403) {
    throw new UserError_('Jeton kDrive refusé : vérifie KDRIVE_TOKEN (portée « drive ») et KDRIVE_ID.');
  }
  var body;
  try {
    body = JSON.parse(response.getContentText());
  } catch (err) {
    throw new UserError_('Réponse illisible de kDrive (code ' + code + ').');
  }
  if (code >= 300 || !body || body.result !== 'success') {
    var reason = body && body.error && body.error.description ? body.error.description : 'code ' + code;
    throw new UserError_('kDrive a refusé l’envoi : ' + reason);
  }
  return body;
}

/**
 * Uploads the PDF in a single request. kDrive creates the missing year/month
 * folders itself, and conflict=version replaces that day's file if it exists.
 */
function uploadPdf_(config, payload) {
  var parts = kdrivePath_(payload.date);
  var directory = config.dossier + '/' + parts[0] + '/' + parts[1];
  var pdf = Utilities.newBlob(buildHtml_(payload), 'text/html', 'releve.html').getAs('application/pdf');

  api_(config, 'post', 'upload?' + query_({
    total_size: pdf.getBytes().length,
    directory_path: '/' + directory,
    file_name: parts[2],
    conflict: 'version',
  }), { payload: pdf, contentType: 'application/octet-stream' });

  return directory + '/' + parts[2];
}

/** Lists every child of a directory, following cursor pagination. */
function listChildren_(config, directoryId) {
  var children = [];
  var cursor = null;
  for (var page = 0; page < MAX_LISTING_PAGES; page++) {
    var body = api_(config, 'get', 'files/' + directoryId + '/files' + (cursor ? '?' + query_({ cursor: cursor }) : ''));
    children = children.concat(body.data || []);
    if (!body.has_more || !body.cursor) break;
    cursor = body.cursor;
  }
  return children;
}

/** The API marks files with type 'file'; anything else in a listing is a folder. */
function isFolder_(item) {
  return item && item.type !== 'file';
}

/** Walks the folder path from the root; read-only, never creates anything. */
function findFolder_(config, path) {
  var current = ROOT_DIRECTORY_ID;
  var names = path.split('/').filter(function (n) { return n; });
  for (var i = 0; i < names.length; i++) {
    var children = listChildren_(config, current);
    var match = children.filter(function (c) { return c.name === names[i] && isFolder_(c); })[0];
    if (!match) {
      return {
        found: false,
        missing: names[i],
        siblings: children
          .filter(isFolder_)
          .map(function (c) { return c.name; }),
      };
    }
    current = match.id;
  }
  return { found: true };
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tests/appsScript.test.ts)
// ---------------------------------------------------------------------------

function parseBody_(e) {
  var raw = e && e.postData && e.postData.contents;
  if (!raw) throw new UserError_('Requête vide.');
  if (raw.length > 200000) throw new UserError_('Relevé trop volumineux.');
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new UserError_('Requête illisible.');
  }
}

/** Compares in constant time so the code can't be guessed character by character. */
function tokensMatch_(given, expected) {
  if (given.length !== expected.length) return false;
  var diff = 0;
  for (var i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function text_(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new UserError_('Champ invalide.');
  if (value.length > MAX_TEXT_LENGTH * 4) throw new UserError_('Texte trop long.');
  return value;
}

function list_(value, max) {
  if (!Array.isArray(value)) throw new UserError_('Relevé mal formé.');
  if (value.length > max) throw new UserError_('Relevé trop volumineux.');
  return value;
}

function labelled_(items) {
  return list_(items, MAX_ITEMS).map(function (item) {
    if (!item || typeof item !== 'object') throw new UserError_('Relevé mal formé.');
    return { label: text_(item.label), value: text_(item.value) };
  });
}

/** Rebuilds the payload from known fields only, rejecting anything malformed. */
function validatePayload_(payload) {
  if (!payload || typeof payload !== 'object') throw new UserError_('Relevé manquant.');
  if (typeof payload.date !== 'string' || !ISO_DATE.test(payload.date)) throw new UserError_('Date invalide.');

  return {
    date: payload.date,
    dateLabel: text_(payload.dateLabel) || payload.date,
    temperatures: labelled_(payload.temperatures),
    huile: labelled_(payload.huile),
    tables: list_(payload.tables, MAX_ITEMS).map(function (table) {
      if (!table || typeof table !== 'object') throw new UserError_('Relevé mal formé.');
      return {
        title: text_(table.title),
        headers: list_(table.headers, MAX_ITEMS).map(text_),
        rows: list_(table.rows, MAX_ROWS).map(function (row) {
          return list_(row, MAX_ITEMS).map(text_);
        }),
      };
    }),
    remarques: text_(payload.remarques),
  };
}

function escapeHtml_(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cell_(value) {
  return value === '' ? '<span class="blank">—</span>' : escapeHtml_(value);
}

function labelledTable_(items, unit) {
  return (
    '<table class="kv">' +
    items
      .map(function (item) {
        var value = item.value === '' ? cell_('') : escapeHtml_(item.value) + (unit || '');
        return '<tr><th>' + escapeHtml_(item.label) + '</th><td>' + value + '</td></tr>';
      })
      .join('') +
    '</table>'
  );
}

function gridTable_(table) {
  var head = '<tr>' + table.headers.map(function (h) { return '<th>' + escapeHtml_(h) + '</th>'; }).join('') + '</tr>';
  var body = table.rows.length
    ? table.rows
        .map(function (row) {
          return '<tr>' + row.map(function (v) { return '<td>' + cell_(v) + '</td>'; }).join('') + '</tr>';
        })
        .join('')
    : '<tr><td class="blank" colspan="' + table.headers.length + '">Rien à signaler</td></tr>';
  return '<h2>' + escapeHtml_(table.title) + '</h2><table class="grid">' + head + body + '</table>';
}

/** The PDF layout. Kept to simple HTML/CSS: Drive's converter ignores modern CSS. */
function buildHtml_(payload) {
  var style =
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;color:#1c2421;margin:24px;}' +
    'h1{font-size:18pt;margin:0 0 4px;color:#1f3a32;}' +
    '.sub{color:#5e6b66;margin:0 0 16px;}' +
    'h2{font-size:12pt;text-transform:uppercase;color:#c8623f;border-bottom:2px solid #c8623f;padding-bottom:3px;margin:18px 0 8px;}' +
    'table{border-collapse:collapse;width:100%;}' +
    'th,td{border:1px solid #cfc9bc;padding:5px 7px;text-align:left;vertical-align:top;}' +
    'th{background:#f1eee6;}' +
    '.kv th{width:55%;}' +
    '.blank{color:#9aa8a2;}' +
    '.notes{white-space:pre-wrap;border:1px solid #cfc9bc;padding:8px;min-height:30px;}';

  return (
    '<html><head><meta charset="utf-8"><style>' + style + '</style></head><body>' +
    '<h1>Tableau journalier — ' + escapeHtml_(payload.dateLabel) + '</h1>' +
    '<p class="sub">Relevés de la cuisine</p>' +
    '<h2>Relevés de température</h2>' + labelledTable_(payload.temperatures, ' °C') +
    '<h2>Gestion de l’huile friteuse</h2>' + labelledTable_(payload.huile) +
    payload.tables.map(gridTable_).join('') +
    '<h2>Remarques</h2><div class="notes">' + cell_(payload.remarques) + '</div>' +
    '</body></html>'
  );
}
