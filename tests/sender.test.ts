import { describe, expect, it, vi } from 'vitest';
import { toPayload } from '../src/payload';
import { emptyReleve } from '../src/releve';
import { flushQueue, sendPayload, type FetchLike } from '../src/sender';
import { createStore, type KeyValueStorage } from '../src/store';

const settings = { scriptUrl: 'https://script.google.com/macros/s/abc/exec', token: 'secret' };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('sendPayload', () => {
  const payload = toPayload(emptyReleve('2026-11-07'));

  it('posts the token and payload as plain text to avoid a CORS preflight', async () => {
    const fetchFn = vi.fn<FetchLike>().mockResolvedValue(jsonResponse({ ok: true, path: 'CUISINE/TABLEAU DE BORD/2026/NOVEMBRE/07.pdf' }));

    const result = await sendPayload(settings, payload, fetchFn);

    expect(result).toEqual({ path: 'CUISINE/TABLEAU DE BORD/2026/NOVEMBRE/07.pdf' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(settings.scriptUrl);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('text/plain;charset=utf-8');
    expect(JSON.parse(String(init?.body))).toEqual({ token: 'secret', payload });
  });

  it('surfaces the error message returned by the script', async () => {
    const fetchFn = vi.fn<FetchLike>().mockResolvedValue(jsonResponse({ ok: false, error: 'Code secret invalide' }));

    await expect(sendPayload(settings, payload, fetchFn)).rejects.toThrow('Code secret invalide');
  });

  it('reports HTTP failures', async () => {
    const fetchFn = vi.fn<FetchLike>().mockResolvedValue(new Response('nope', { status: 500 }));

    await expect(sendPayload(settings, payload, fetchFn)).rejects.toThrow('500');
  });

  it('reports a non-JSON answer (wrong URL, Google login page…)', async () => {
    const fetchFn = vi.fn<FetchLike>().mockResolvedValue(new Response('<html>login</html>', { status: 200 }));

    await expect(sendPayload(settings, payload, fetchFn)).rejects.toThrow(/réponse inattendue/i);
  });
});

describe('flushQueue', () => {
  it('sends every queued sheet and empties the queue', async () => {
    const store = createStore(memoryStorage());
    store.enqueue(toPayload(emptyReleve('2026-11-07')));
    store.enqueue(toPayload(emptyReleve('2026-11-08')));
    const fetchFn = vi.fn<FetchLike>().mockImplementation(async () => jsonResponse({ ok: true, path: 'p' }));

    const result = await flushQueue(store, settings, fetchFn);

    expect(result).toEqual({ sent: 2, remaining: 0, error: null });
    expect(store.loadQueue()).toEqual([]);
  });

  it('stops at the first failure and keeps the unsent sheets', async () => {
    const store = createStore(memoryStorage());
    store.enqueue(toPayload(emptyReleve('2026-11-07')));
    store.enqueue(toPayload(emptyReleve('2026-11-08')));
    const fetchFn = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(jsonResponse({ ok: true, path: 'p' }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const result = await flushQueue(store, settings, fetchFn);

    expect(result.sent).toBe(1);
    expect(result.remaining).toBe(1);
    expect(result.error).toMatch(/connexion/i);
    expect(store.loadQueue().map((p) => p.date)).toEqual(['2026-11-08']);
  });

  it('does nothing when the queue is empty', async () => {
    const fetchFn = vi.fn<FetchLike>();

    const result = await flushQueue(createStore(memoryStorage()), settings, fetchFn);

    expect(result).toEqual({ sent: 0, remaining: 0, error: null });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
