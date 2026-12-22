import type { Payload } from './payload';
import type { Settings, Store } from './store';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface SendResult {
  /** Where the PDF was stored, e.g. "CUISINE/TABLEAU DE BORD/2026/DÉCEMBRE/05.pdf" */
  readonly path: string;
}

export interface FlushResult {
  readonly sent: number;
  readonly remaining: number;
  /** User-facing message for the failure that stopped the flush, if any. */
  readonly error: string | null;
}

/**
 * Sends one sheet to the Apps Script web app.
 * The body is sent as text/plain: that keeps it a "simple" CORS request, which
 * Apps Script accepts (it cannot answer a preflight).
 */
export async function sendPayload(settings: Settings, payload: Payload, fetchFn: FetchLike): Promise<SendResult> {
  const response = await fetchFn(settings.scriptUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: settings.token, payload }),
  });

  if (!response.ok) {
    throw new Error(`Le script Google a répondu ${response.status}.`);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Réponse inattendue de Google : vérifie l'adresse du script dans les réglages.");
  }

  if (typeof body !== 'object' || body === null) {
    throw new Error("Réponse inattendue de Google : vérifie l'adresse du script dans les réglages.");
  }
  const { ok, path, error } = body as { ok?: unknown; path?: unknown; error?: unknown };
  if (ok !== true) {
    throw new Error(typeof error === 'string' ? error : "L'envoi a échoué.");
  }
  return { path: typeof path === 'string' ? path : '' };
}

function describeError(error: unknown): string {
  // fetch rejects with a TypeError when the network is unreachable.
  if (error instanceof TypeError) return 'Pas de connexion : le relevé partira automatiquement plus tard.';
  if (error instanceof Error) return error.message;
  return "L'envoi a échoué.";
}

/** Sends queued sheets oldest first; stops at the first failure so order is kept. */
export async function flushQueue(store: Store, settings: Settings, fetchFn: FetchLike): Promise<FlushResult> {
  let sent = 0;
  for (const payload of store.loadQueue()) {
    try {
      await sendPayload(settings, payload, fetchFn);
    } catch (error: unknown) {
      return { sent, remaining: store.loadQueue().length, error: describeError(error) };
    }
    store.dequeue(payload.date);
    sent += 1;
  }
  return { sent, remaining: store.loadQueue().length, error: null };
}
