/**
 * Relevés cuisine — receives a daily sheet from the phone app, turns it into a
 * PDF and stores it in Google Drive under "Relevés cuisine/<année-mois>/".
 *
 * Runs as the restaurant owner's Google account (deployed as a web app), so the
 * phone never has to sign in to Google. Access is protected by a shared secret.
 *
 * One-time setup: run `setup` from the editor, then deploy as a web app.
 * See README.md.
 */

var ROOT_FOLDER_NAME = 'Relevés cuisine';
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

/** Run once from the Apps Script editor: creates the secret code and the Drive folder. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    props.setProperty('TOKEN', token);
  }
  var folder = getRootFolder_();
  Logger.log('Code secret à saisir dans l’app : ' + token);
  Logger.log('Dossier Drive : ' + folder.getUrl());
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
    var file = savePdf_(payload);
    return json_({ ok: true, fileUrl: file.getUrl() });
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
// Drive
// ---------------------------------------------------------------------------

function getRootFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('FOLDER_ID');
  if (id) {
    try {
      var existing = DriveApp.getFolderById(id);
      if (!existing.isTrashed()) return existing;
    } catch (ignored) {
      // Folder deleted or inaccessible: recreate it below.
    }
  }
  var folder = DriveApp.createFolder(ROOT_FOLDER_NAME);
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

function getOrCreateSubfolder_(parent, name) {
  var matches = parent.getFoldersByName(name);
  return matches.hasNext() ? matches.next() : parent.createFolder(name);
}

/** Saves the PDF; re-sending the same day replaces the previous file. */
function savePdf_(payload) {
  var monthFolder = getOrCreateSubfolder_(getRootFolder_(), payload.date.slice(0, 7));
  var fileName = 'Relevé ' + payload.date + '.pdf';

  var previous = monthFolder.getFilesByName(fileName);
  while (previous.hasNext()) previous.next().setTrashed(true);

  var pdf = Utilities.newBlob(buildHtml_(payload), 'text/html', 'releve.html')
    .getAs('application/pdf')
    .setName(fileName);
  return monthFolder.createFile(pdf);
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
