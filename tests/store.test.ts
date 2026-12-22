import { beforeEach, describe, expect, it } from 'vitest';
import { toPayload } from '../src/payload';
import { emptyReleve, setTemperature } from '../src/releve';
import { createStore, validateSettings, type KeyValueStorage, type Store } from '../src/store';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('store', () => {
  let storage: ReturnType<typeof memoryStorage>;
  let store: Store;

  beforeEach(() => {
    storage = memoryStorage();
    store = createStore(storage);
  });

  it('round-trips the draft and clears it', () => {
    const draft = setTemperature(emptyReleve('2026-11-07'), 'frigo_cuisine', '3');

    store.saveDraft(draft);
    expect(store.loadDraft()).toEqual(draft);

    store.clearDraft();
    expect(store.loadDraft()).toBeNull();
  });

  it('returns null instead of crashing on corrupted data', () => {
    storage.setItem('releves.draft', '{not json');
    storage.setItem('releves.settings', '"just a string"');

    expect(store.loadDraft()).toBeNull();
    expect(store.loadSettings()).toBeNull();
  });

  it('round-trips the last sent sheet', () => {
    const sheet = emptyReleve('2026-11-06');
    store.saveLastSent(sheet);
    expect(store.loadLastSent()).toEqual(sheet);
  });

  it('stores settings trimmed', () => {
    store.saveSettings({ scriptUrl: '  https://script.google.com/macros/s/abc/exec ', token: ' secret ' });

    expect(store.loadSettings()).toEqual({ scriptUrl: 'https://script.google.com/macros/s/abc/exec', token: 'secret' });
  });

  it('keeps one queued sheet per day, the latest replacing the previous', () => {
    const first = toPayload(emptyReleve('2026-11-07'));
    const corrected = toPayload(setTemperature(emptyReleve('2026-11-07'), 'frigo_cuisine', '4'));
    const otherDay = toPayload(emptyReleve('2026-11-08'));

    store.enqueue(first);
    store.enqueue(otherDay);
    store.enqueue(corrected);

    const queue = store.loadQueue();
    expect(queue.map((p) => p.date)).toEqual(['2026-11-08', '2026-11-07']);
    expect(queue[1]).toEqual(corrected);
  });

  it('removes a sent sheet from the queue', () => {
    store.enqueue(toPayload(emptyReleve('2026-11-07')));
    store.enqueue(toPayload(emptyReleve('2026-11-08')));

    store.dequeue('2026-11-07');

    expect(store.loadQueue().map((p) => p.date)).toEqual(['2026-11-08']);
  });

  it('treats a corrupted queue as empty', () => {
    storage.setItem('releves.queue', '{"oops":1}');
    expect(store.loadQueue()).toEqual([]);
  });
});

describe('validateSettings', () => {
  it('accepts an Apps Script web-app URL and a code, trimmed', () => {
    expect(validateSettings(' https://script.google.com/macros/s/abc/exec ', ' code ')).toEqual({
      ok: true,
      settings: { scriptUrl: 'https://script.google.com/macros/s/abc/exec', token: 'code' },
    });
  });

  it('rejects a missing or foreign URL', () => {
    expect(validateSettings('', 'code')).toMatchObject({ ok: false });
    expect(validateSettings('https://evil.example/exec', 'code')).toMatchObject({ ok: false });
  });

  it('rejects an empty code', () => {
    expect(validateSettings('https://script.google.com/macros/s/abc/exec', '  ')).toMatchObject({ ok: false });
  });
});
