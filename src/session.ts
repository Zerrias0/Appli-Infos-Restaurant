import { newReleveFrom, type Releve } from './releve';

/** Today's date as yyyy-mm-dd in the phone's local time zone. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Which sheet to show when the app opens:
 * an unsent draft first, then today's already-sent sheet (to correct it),
 * otherwise a fresh sheet for today built from the last one sent.
 */
export function initialReleve(draft: Releve | null, lastSent: Releve | null, today: string): Releve {
  if (draft) return draft;
  if (lastSent && lastSent.date === today) return lastSent;
  return newReleveFrom(lastSent, today);
}
