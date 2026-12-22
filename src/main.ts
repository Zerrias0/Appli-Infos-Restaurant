import { registerSW } from 'virtual:pwa-register';
import { toPayload } from './payload';
import { emptyReleve, setDate, type Releve } from './releve';
import { flushQueue } from './sender';
import { initialReleve, todayIso } from './session';
import { createStore, validateSettings } from './store';
import { renderForm, type FormContext } from './ui/form';
import './styles.css';

registerSW({ immediate: true });

const store = createStore(window.localStorage);

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const formRoot = byId<HTMLElement>('form');
const dateInput = byId<HTMLInputElement>('releve-date');
const statusEl = byId<HTMLParagraphElement>('status');
const banner = byId<HTMLDivElement>('queue-banner');
const sendButton = byId<HTMLButtonElement>('send');
const settingsDialog = byId<HTMLDialogElement>('settings');
const urlInput = byId<HTMLInputElement>('script-url');
const tokenInput = byId<HTMLInputElement>('script-token');

let state: Releve = initialReleve(store.loadDraft(), store.loadLastSent(), todayIso());
let sending = false;

const ctx: FormContext = {
  getState: () => state,
  update: (change) => {
    state = change(state);
    store.saveDraft(state);
  },
  today: () => todayIso(),
};

function render(): void {
  dateInput.value = state.date;
  renderForm(formRoot, ctx);
}

function setStatus(message: string, tone: 'info' | 'ok' | 'error' = 'info'): void {
  statusEl.textContent = message;
  statusEl.dataset.tone = tone;
}

function refreshBanner(): void {
  const pending = store.loadQueue().length;
  banner.hidden = pending === 0;
  banner.textContent =
    pending === 1 ? '1 relevé en attente d’envoi' : `${pending} relevés en attente d’envoi`;
}

function openSettings(): void {
  const settings = store.loadSettings();
  urlInput.value = settings?.scriptUrl ?? '';
  tokenInput.value = settings?.token ?? '';
  settingsDialog.showModal();
}

/** Sends whatever is queued. Safe to call often: it does nothing when idle or unconfigured. */
async function flush(): Promise<void> {
  const settings = store.loadSettings();
  if (sending || !settings || store.loadQueue().length === 0) return;

  sending = true;
  sendButton.disabled = true;
  try {
    const result = await flushQueue(store, settings, (input, init) => fetch(input, init));
    if (result.error) setStatus(result.error, 'error');
    else if (result.sent > 0) setStatus('Envoyé sur Google Drive ✓', 'ok');
  } finally {
    sending = false;
    sendButton.disabled = false;
    refreshBanner();
  }
}

function countEmptyTemperatures(releve: Releve): number {
  return Object.values(releve.temperatures).filter((v) => v === '').length;
}

async function onSend(): Promise<void> {
  if (!store.loadSettings()) {
    openSettings();
    return;
  }
  const missing = countEmptyTemperatures(state);
  if (missing > 0 && !window.confirm(`${missing} température(s) non remplie(s). Envoyer quand même ?`)) return;

  store.enqueue(toPayload(state));
  store.saveLastSent(state);
  store.clearDraft();
  setStatus('Envoi en cours…');
  refreshBanner();
  await flush();
}

dateInput.addEventListener('change', () => {
  if (dateInput.value) ctx.update((r) => setDate(r, dateInput.value));
});

byId('open-settings').addEventListener('click', openSettings);

settingsDialog.addEventListener('close', () => {
  if (settingsDialog.returnValue !== 'save') return;
  const check = validateSettings(urlInput.value, tokenInput.value);
  if (!check.ok) {
    setStatus(check.error, 'error');
    return;
  }
  store.saveSettings(check.settings);
  setStatus('Réglages enregistrés.', 'ok');
  void flush();
});

byId('reset').addEventListener('click', () => {
  if (!window.confirm('Effacer tout le relevé affiché ?')) return;
  state = emptyReleve(todayIso());
  store.clearDraft();
  render();
  setStatus('');
});

sendButton.addEventListener('click', () => void onSend());

// iOS has no background sync: retry whenever the app comes back to the foreground or the network returns.
window.addEventListener('online', () => void flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void flush();
});

render();
refreshBanner();
void flush();
