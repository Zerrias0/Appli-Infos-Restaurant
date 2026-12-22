import type { Payload } from './payload';
import type { Releve } from './releve';

/** The subset of the Web Storage API we use; lets tests pass an in-memory map. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Settings {
  /** URL of the deployed Apps Script web app (…/exec) */
  readonly scriptUrl: string;
  /** Shared secret checked by the script */
  readonly token: string;
}

export type SettingsCheck = { ok: true; settings: Settings } | { ok: false; error: string };

const SCRIPT_URL_PREFIX = 'https://script.google.com/';

/** Checks what was typed in the settings dialog; the URL must point to Google Apps Script. */
export function validateSettings(scriptUrl: string, token: string): SettingsCheck {
  const url = scriptUrl.trim();
  const code = token.trim();
  if (!url.startsWith(SCRIPT_URL_PREFIX)) {
    return { ok: false, error: 'L’adresse doit commencer par https://script.google.com/' };
  }
  if (code === '') return { ok: false, error: 'Le code secret est obligatoire.' };
  return { ok: true, settings: { scriptUrl: url, token: code } };
}

const KEYS = {
  draft: 'releves.draft',
  lastSent: 'releves.lastSent',
  settings: 'releves.settings',
  queue: 'releves.queue',
} as const;

export interface Store {
  loadDraft(): Releve | null;
  saveDraft(releve: Releve): void;
  clearDraft(): void;
  loadLastSent(): Releve | null;
  saveLastSent(releve: Releve): void;
  loadSettings(): Settings | null;
  saveSettings(settings: Settings): void;
  /** Sheets waiting to be sent, oldest first, at most one per day. */
  loadQueue(): readonly Payload[];
  enqueue(payload: Payload): void;
  dequeue(date: string): void;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isReleve(value: unknown): value is Releve {
  return isObject(value) && typeof value.date === 'string' && isObject(value.temperatures) && isObject(value.tables);
}

function isSettings(value: unknown): value is Settings {
  return (
    isObject(value) &&
    typeof value.scriptUrl === 'string' &&
    typeof value.token === 'string' &&
    validateSettings(value.scriptUrl, value.token).ok
  );
}

function isPayload(value: unknown): value is Payload {
  return isObject(value) && typeof value.date === 'string' && Array.isArray(value.temperatures);
}

export function createStore(storage: KeyValueStorage): Store {
  /** Reads and validates JSON; corrupted or unexpected data counts as missing. */
  function read<T>(key: string, guard: (v: unknown) => v is T): T | null {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return guard(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  const write = (key: string, value: unknown): void => storage.setItem(key, JSON.stringify(value));

  const isPayloadList = (v: unknown): v is Payload[] => Array.isArray(v) && v.every(isPayload);

  function loadQueue(): readonly Payload[] {
    return read(KEYS.queue, isPayloadList) ?? [];
  }

  return {
    loadDraft: () => read(KEYS.draft, isReleve),
    saveDraft: (releve) => write(KEYS.draft, releve),
    clearDraft: () => storage.removeItem(KEYS.draft),
    loadLastSent: () => read(KEYS.lastSent, isReleve),
    saveLastSent: (releve) => write(KEYS.lastSent, releve),
    loadSettings: () => read(KEYS.settings, isSettings),
    saveSettings: (settings) =>
      write(KEYS.settings, { scriptUrl: settings.scriptUrl.trim(), token: settings.token.trim() }),
    loadQueue,
    enqueue: (payload) => write(KEYS.queue, [...loadQueue().filter((p) => p.date !== payload.date), payload]),
    dequeue: (date) => write(KEYS.queue, loadQueue().filter((p) => p.date !== date)),
  };
}
