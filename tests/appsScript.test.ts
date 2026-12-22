import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { toPayload } from '../src/payload';
import { addRow, emptyReleve, setRemarques, setRowCell, setTemperature } from '../src/releve';

const SOURCE = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');

interface FakeFile {
  name: string;
  trashed: boolean;
  blob: FakeBlob;
}
interface FakeBlob {
  content: string;
  type: string;
  name: string;
}

/** Minimal stand-ins for the Google services the script uses. */
function fakeGoogle(props: Record<string, string> = {}) {
  const files: FakeFile[] = [];
  const folders = new Map<string, ReturnType<typeof makeFolder>>();

  function makeFolder(id: string, name: string) {
    const children = new Map<string, ReturnType<typeof makeFolder>>();
    const own: FakeFile[] = [];
    const iter = <T>(items: T[]) => {
      let i = 0;
      return { hasNext: () => i < items.length, next: () => items[i++] };
    };
    const folder = {
      getId: () => id,
      getUrl: () => `https://drive/${id}`,
      isTrashed: () => false,
      getFoldersByName: (n: string) => iter(children.has(n) ? [children.get(n)!] : []),
      createFolder: (n: string) => {
        const child = makeFolder(`${id}/${n}`, n);
        children.set(n, child);
        folders.set(child.getId(), child);
        return child;
      },
      getFilesByName: (n: string) => iter(own.filter((f) => f.name === n && !f.trashed).map((f) => ({ setTrashed: (t: boolean) => void (f.trashed = t) }))),
      createFile: (blob: FakeBlob) => {
        const file = { name: blob.name, trashed: false, blob };
        own.push(file);
        files.push(file);
        return { getUrl: () => `https://drive/file/${blob.name}` };
      },
      name,
    };
    return folder;
  }

  const blob = (content: string, type: string, name: string): FakeBlob & Record<string, unknown> => {
    const b = {
      content,
      type,
      name,
      getAs: (t: string) => blob(content, t, name),
      setName: (n: string) => {
        b.name = n;
        return b;
      },
    };
    return b;
  };

  const store = { ...props };
  const sandbox = {
    console: { error: () => undefined },
    Logger: { log: () => undefined },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => store[k] ?? null,
        setProperty: (k: string, v: string) => void (store[k] = v),
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }) },
    DriveApp: {
      createFolder: (n: string) => {
        const f = makeFolder(`root-${n}`, n);
        folders.set(f.getId(), f);
        return f;
      },
      getFolderById: (id: string) => {
        const f = folders.get(id);
        if (!f) throw new Error('not found');
        return f;
      },
    },
    Utilities: { newBlob: blob, getUuid: () => 'aaaa-bbbb-cccc-dddd-eeee' },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({ setMimeType: () => ({ text }) }),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox);
  return { script: sandbox as unknown as Record<string, (...args: unknown[]) => unknown>, files, props: store };
}

function post(script: Record<string, (...args: unknown[]) => unknown>, body: unknown) {
  const out = script.doPost({ postData: { contents: JSON.stringify(body) } }) as { text: string };
  return JSON.parse(out.text) as { ok: boolean; error?: string; fileUrl?: string };
}

const samplePayload = () => {
  let r = setTemperature(emptyReleve('2026-11-07'), 'frigo_cuisine', '2');
  r = addRow(r, 'cuissonBT');
  r = setRowCell(r, 'cuissonBT', 0, 'plat', 'Œuf <b>mollet</b>');
  return toPayload(setRemarques(r, 'RAS'));
};

describe('Apps Script doPost', () => {
  it('rejects a wrong secret code', () => {
    const { script, files } = fakeGoogle({ TOKEN: 'secret' });

    const res = post(script, { token: 'nope', payload: samplePayload() });

    expect(res).toEqual({ ok: false, error: 'Code secret invalide.' });
    expect(files).toHaveLength(0);
  });

  it('asks for setup when no secret exists yet', () => {
    const { script } = fakeGoogle();

    expect(post(script, { token: 'x', payload: samplePayload() }).error).toMatch(/setup/);
  });

  it('stores a PDF named after the day, in a month folder', () => {
    const { script, files } = fakeGoogle({ TOKEN: 'secret' });

    const res = post(script, { token: 'secret', payload: samplePayload() });

    expect(res.ok).toBe(true);
    expect(res.fileUrl).toBe('https://drive/file/Relevé 2026-11-07.pdf');
    expect(files).toHaveLength(1);
    expect(files[0].blob.type).toBe('application/pdf');
  });

  it('replaces the previous PDF when the same day is sent again', () => {
    const { script, files } = fakeGoogle({ TOKEN: 'secret' });

    post(script, { token: 'secret', payload: samplePayload() });
    post(script, { token: 'secret', payload: samplePayload() });

    expect(files.filter((f) => !f.trashed)).toHaveLength(1);
    expect(files.filter((f) => f.trashed)).toHaveLength(1);
  });

  it('returns a readable error for malformed requests', () => {
    const { script } = fakeGoogle({ TOKEN: 'secret' });

    expect(post(script, { token: 'secret', payload: { date: 'hier' } }).error).toBe('Date invalide.');
    const raw = script.doPost({ postData: { contents: '{oops' } }) as { text: string };
    expect(JSON.parse(raw.text).error).toBe('Requête illisible.');
  });

  it('setup creates a secret code once and keeps it', () => {
    const { script, props } = fakeGoogle();

    script.setup();
    const first = props.TOKEN;
    script.setup();

    expect(first).toHaveLength(16);
    expect(props.TOKEN).toBe(first);
    expect(props.FOLDER_ID).toBeTruthy();
  });
});

describe('Apps Script PDF layout', () => {
  it('escapes what the cook typed and shows every section', () => {
    const { script } = fakeGoogle();
    const payload = script.validatePayload_(samplePayload());

    const html = script.buildHtml_(payload) as string;

    expect(html).toContain('Tableau journalier — 07/11/2026');
    expect(html).toContain('Frigo cuisine</th><td>2 °C');
    expect(html).toContain('Œuf &lt;b&gt;mollet&lt;/b&gt;');
    expect(html).not.toContain('<b>mollet');
    expect(html).toContain('Remise en température');
    expect(html).toContain('Rien à signaler');
  });

  it('drops unknown fields and rejects oversized input', () => {
    const { script } = fakeGoogle();
    const payload = { ...samplePayload(), extra: 'x' };

    expect(script.validatePayload_(payload)).not.toHaveProperty('extra');
    expect(() => script.validatePayload_({ ...payload, remarques: 'x'.repeat(5000) })).toThrow('Texte trop long.');
  });
});
