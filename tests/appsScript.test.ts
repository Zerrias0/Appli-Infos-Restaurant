import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { toPayload } from '../src/payload';
import { addRow, emptyReleve, setRemarques, setRowCell, setTemperature } from '../src/releve';

const SOURCE = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');

const KDRIVE_PROPS = {
  TOKEN: 'secret',
  KDRIVE_ID: '123456',
  KDRIVE_TOKEN: 'api-token',
};
const API = 'https://api.infomaniak.com/3/drive/123456/';
/** The only methods Google's UrlFetchApp accepts; anything else throws, like the real one. */
const URLFETCH_METHODS = ['get', 'delete', 'patch', 'post', 'put'];

interface ApiRequest {
  method: string;
  url: URL;
  auth: string;
  contentType?: string;
  bytes?: number;
}

interface FetchParams {
  method: string;
  headers: Record<string, string>;
  contentType?: string;
  payload?: { getBytes(): number[] };
}

/**
 * In-memory stand-in for the Infomaniak kDrive API (v3): a folder tree rooted
 * at id 1, the upload endpoint (which creates missing folders) and directory
 * listing with cursor pagination.
 */
function fakeKDrive(existingFolders: string[], options: { rejectToken?: boolean; pageSize?: number; uploadError?: string } = {}) {
  const folders = new Map<number, { name: string; parent: number }>();
  const files = new Map<string, number>(); // path → number of versions
  const requests: ApiRequest[] = [];
  let nextId = 2;

  const childNamed = (parent: number, name: string) =>
    [...folders.entries()].find(([, f]) => f.parent === parent && f.name === name)?.[0];

  function ensurePath(path: string): number {
    let current = 1;
    for (const name of path.split('/').filter(Boolean)) {
      const existing = childNamed(current, name);
      if (existing) {
        current = existing;
      } else {
        folders.set(nextId, { name, parent: current });
        current = nextId++;
      }
    }
    return current;
  }
  existingFolders.forEach(ensurePath);
  const createdBefore = new Set(folders.keys());

  const json = (code: number, body: unknown) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
  const error = (code: number, description: string) => json(code, { result: 'error', error: { code: 'x', description } });

  function handle(rawUrl: string, params: FetchParams) {
    if (!URLFETCH_METHODS.includes(params.method.toLowerCase())) {
      throw new Error("Exception: Valeur incorrecte pour l'attribut : method");
    }
    const url = new URL(rawUrl);
    requests.push({
      method: params.method.toLowerCase(),
      url,
      auth: params.headers.Authorization,
      contentType: params.contentType,
      bytes: params.payload?.getBytes().length,
    });
    if (!rawUrl.startsWith(API)) return error(404, 'unknown drive');
    if (options.rejectToken || params.headers.Authorization !== 'Bearer api-token') return error(401, 'Unauthorized');

    const route = url.pathname.slice(new URL(API).pathname.length);
    if (params.method.toLowerCase() === 'post' && route === 'upload') {
      if (options.uploadError) return error(422, options.uploadError);
      const q = url.searchParams;
      if (Number(q.get('total_size')) !== params.payload?.getBytes().length) return error(422, 'size mismatch');
      ensurePath(q.get('directory_path') ?? '');
      const filePath = `${(q.get('directory_path') ?? '').replace(/^\//, '')}/${q.get('file_name')}`;
      if (files.has(filePath) && q.get('conflict') !== 'version') return error(409, 'conflict');
      files.set(filePath, (files.get(filePath) ?? 0) + 1);
      return json(200, { result: 'success', data: { id: 999, name: q.get('file_name') } });
    }

    const listing = /^files\/(\d+)\/files$/.exec(route);
    if (params.method.toLowerCase() === 'get' && listing) {
      const parent = Number(listing[1]);
      if (parent !== 1 && !folders.has(parent)) return error(404, 'not found');
      const children = [...folders.entries()]
        .filter(([, f]) => f.parent === parent)
        .map(([id, f]) => ({ id, name: f.name, type: 'dir' }));
      const size = options.pageSize ?? 100;
      const start = Number(url.searchParams.get('cursor') ?? 0);
      const page = children.slice(start, start + size);
      const hasMore = start + size < children.length;
      return json(200, { result: 'success', data: page, has_more: hasMore, cursor: hasMore ? String(start + size) : null });
    }
    return error(404, 'no route');
  }

  const createdFolders = () => [...folders.keys()].filter((id) => !createdBefore.has(id)).map((id) => folders.get(id)!.name);

  return { files, requests, handle, createdFolders };
}

function loadScript(props: Record<string, string>, kdrive = fakeKDrive(['CUISINE/TABLEAU DE BORD'])) {
  const store = { ...props };
  const logs: string[] = [];
  const blob = (content: string, type: string, name: string) => ({
    content,
    type,
    name,
    getAs: (t: string) => blob(content, t, name),
    getBytes: () => [...Buffer.from(`%PDF ${content}`, 'utf8')],
  });
  const sandbox = {
    console: { error: () => undefined },
    Logger: { log: (m: string) => void logs.push(m) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => store[k] ?? null,
        setProperty: (k: string, v: string) => void (store[k] = v),
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }) },
    Utilities: { newBlob: blob, getUuid: () => 'aaaa-bbbb-cccc-dddd-eeee' },
    UrlFetchApp: { fetch: (url: string, params: FetchParams) => kdrive.handle(url, params) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({ setMimeType: () => ({ text }) }),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox);
  return {
    script: sandbox as unknown as Record<string, (...args: unknown[]) => unknown>,
    kdrive,
    props: store,
    logs,
  };
}

function post(script: Record<string, (...args: unknown[]) => unknown>, body: unknown) {
  const out = script.doPost({ postData: { contents: JSON.stringify(body) } }) as { text: string };
  return JSON.parse(out.text) as { ok: boolean; error?: string; path?: string };
}

const samplePayload = (date = '2026-12-05') => {
  let r = setTemperature(emptyReleve(date), 'frigo_cuisine', '2');
  r = addRow(r, 'cuissonBT');
  r = setRowCell(r, 'cuissonBT', 0, 'plat', 'Œuf <b>mollet</b>');
  return toPayload(setRemarques(r, 'RAS'));
};

describe('kdrivePath_', () => {
  it('builds year / MONTH / day.pdf with French uppercase month names', () => {
    const { script } = loadScript({});

    expect(script.kdrivePath_('2026-12-05')).toEqual(['2026', 'DÉCEMBRE', '05.pdf']);
    expect(script.kdrivePath_('2027-02-15')).toEqual(['2027', 'FÉVRIER', '15.pdf']);
    expect(script.kdrivePath_('2027-08-01')).toEqual(['2027', 'AOÛT', '01.pdf']);
  });
});

describe('Apps Script doPost → kDrive API', () => {
  it('rejects a wrong secret code without touching kDrive', () => {
    const { script, kdrive } = loadScript(KDRIVE_PROPS);

    expect(post(script, { token: 'nope', payload: samplePayload() })).toEqual({ ok: false, error: 'Code secret invalide.' });
    expect(kdrive.requests).toHaveLength(0);
  });

  it('asks for setup when no secret exists yet', () => {
    const { script } = loadScript({});

    expect(post(script, { token: 'x', payload: samplePayload() }).error).toMatch(/setup/);
  });

  it('explains which kDrive setting is missing', () => {
    const { script } = loadScript({ TOKEN: 'secret', KDRIVE_ID: '123456' });

    expect(post(script, { token: 'secret', payload: samplePayload() }).error).toMatch(/KDRIVE_TOKEN/);
  });

  it('uploads the PDF in one POST to CUISINE/TABLEAU DE BORD/<année>/<MOIS>/<jour>.pdf', () => {
    const { script, kdrive } = loadScript(KDRIVE_PROPS);

    const res = post(script, { token: 'secret', payload: samplePayload('2026-12-05') });

    expect(res).toEqual({ ok: true, path: 'CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf' });
    const upload = kdrive.requests[0];
    expect(upload.method).toBe('post');
    expect(upload.auth).toBe('Bearer api-token');
    expect(upload.contentType).toBe('application/octet-stream');
    expect(upload.url.searchParams.get('directory_path')).toBe('/CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE');
    expect(upload.url.searchParams.get('file_name')).toBe('05.pdf');
    expect(upload.url.searchParams.get('conflict')).toBe('version');
    expect(Number(upload.url.searchParams.get('total_size'))).toBe(upload.bytes);
    expect(kdrive.files.get('CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf')).toBe(1);
  });

  it('only uses HTTP methods that Google UrlFetchApp supports', () => {
    const { script, kdrive } = loadScript(KDRIVE_PROPS);

    post(script, { token: 'secret', payload: samplePayload() });
    script.setup();

    expect(kdrive.requests.length).toBeGreaterThan(1);
    expect(kdrive.requests.every((r) => URLFETCH_METHODS.includes(r.method))).toBe(true);
  });

  it('lets kDrive create the year and month folders', () => {
    const { script, kdrive } = loadScript(KDRIVE_PROPS);

    post(script, { token: 'secret', payload: samplePayload('2026-12-05') });
    post(script, { token: 'secret', payload: samplePayload('2026-12-06') });

    expect(kdrive.createdFolders()).toEqual(['2026', 'DÉCEMBRE']);
    expect([...kdrive.files.keys()]).toEqual([
      'CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf',
      'CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/06.pdf',
    ]);
  });

  it('replaces the PDF with a new version when the same day is sent again', () => {
    const { script, kdrive } = loadScript(KDRIVE_PROPS);

    post(script, { token: 'secret', payload: samplePayload() });
    const again = post(script, { token: 'secret', payload: samplePayload() });

    expect(again.ok).toBe(true);
    expect(kdrive.files.size).toBe(1);
    expect(kdrive.files.get('CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf')).toBe(2);
  });

  it('honours a custom base folder, ignoring stray slashes', () => {
    const kdrive = fakeKDrive(['Common documents/CUISINE/TABLEAU DE BORD']);
    const { script } = loadScript({ ...KDRIVE_PROPS, KDRIVE_DOSSIER: '/Common documents/CUISINE/TABLEAU DE BORD/' }, kdrive);

    const res = post(script, { token: 'secret', payload: samplePayload() });

    expect(res.path).toBe('Common documents/CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf');
  });

  it('reports a refused API token clearly', () => {
    const { script } = loadScript(KDRIVE_PROPS, fakeKDrive(['CUISINE/TABLEAU DE BORD'], { rejectToken: true }));

    expect(post(script, { token: 'secret', payload: samplePayload() }).error).toMatch(/Jeton kDrive refusé/);
  });

  it('passes on the reason given by kDrive', () => {
    const { script } = loadScript(KDRIVE_PROPS, fakeKDrive(['CUISINE/TABLEAU DE BORD'], { uploadError: 'Quota exceeded' }));

    expect(post(script, { token: 'secret', payload: samplePayload() }).error).toBe('kDrive a refusé l’envoi : Quota exceeded');
  });

  it('returns a readable error for malformed requests', () => {
    const { script } = loadScript(KDRIVE_PROPS);

    expect(post(script, { token: 'secret', payload: { date: 'hier' } }).error).toBe('Date invalide.');
    const raw = script.doPost({ postData: { contents: '{oops' } }) as { text: string };
    expect(JSON.parse(raw.text).error).toBe('Requête illisible.');
  });
});

describe('setup', () => {
  it('creates the secret code once and sets the default folder', () => {
    const { script, props } = loadScript({});

    script.setup();
    const first = props.TOKEN;
    script.setup();

    expect(first).toHaveLength(16);
    expect(props.TOKEN).toBe(first);
    expect(props.KDRIVE_DOSSIER).toBe('CUISINE/TABLEAU DE BORD');
  });

  it('lists the kDrive settings still to fill in', () => {
    const { script, logs } = loadScript({});

    script.setup();

    expect(logs.join('\n')).toMatch(/KDRIVE_ID.*KDRIVE_TOKEN/s);
  });

  it('confirms the connection and the folder when everything is right', () => {
    const { script, logs, kdrive } = loadScript(KDRIVE_PROPS);

    script.setup();

    expect(logs.join('\n')).toMatch(/kDrive OK/);
    expect(kdrive.files.size).toBe(0);
  });

  it('shows the folders it can see when the base folder is not found', () => {
    const kdrive = fakeKDrive(['Common documents/CUISINE/TABLEAU DE BORD', 'Private']);
    const { script, logs } = loadScript(KDRIVE_PROPS, kdrive);

    script.setup();

    const log = logs.join('\n');
    expect(log).toMatch(/introuvable/);
    expect(log).toMatch(/Common documents.*Private|Private.*Common documents/);
    expect(kdrive.createdFolders()).toEqual([]);
  });

  it('follows pagination when a folder has many entries', () => {
    const kdrive = fakeKDrive(['A', 'B', 'C', 'D', 'CUISINE/TABLEAU DE BORD'], { pageSize: 2 });
    const { script, logs } = loadScript(KDRIVE_PROPS, kdrive);

    script.setup();

    expect(logs.join('\n')).toMatch(/kDrive OK/);
  });

  it('reports a refused token during setup', () => {
    const { script, logs } = loadScript(KDRIVE_PROPS, fakeKDrive([], { rejectToken: true }));

    script.setup();

    expect(logs.join('\n')).toMatch(/Jeton kDrive refusé/);
  });
});

describe('PDF layout', () => {
  it('escapes what the cook typed and shows every section', () => {
    const { script } = loadScript({});
    const payload = script.validatePayload_(samplePayload());

    const html = script.buildHtml_(payload) as string;

    expect(html).toContain('Tableau journalier — 05/12/2026');
    expect(html).toContain('Frigo cuisine</th><td>2 °C');
    expect(html).toContain('Œuf &lt;b&gt;mollet&lt;/b&gt;');
    expect(html).not.toContain('<b>mollet');
    expect(html).toContain('Rien à signaler');
  });

  it('drops unknown fields and rejects oversized input', () => {
    const { script } = loadScript({});
    const payload = { ...samplePayload(), extra: 'x' };

    expect(script.validatePayload_(payload)).not.toHaveProperty('extra');
    expect(() => script.validatePayload_({ ...payload, remarques: 'x'.repeat(5000) })).toThrow('Texte trop long.');
  });
});
