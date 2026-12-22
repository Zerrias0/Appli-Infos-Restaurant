import { APPLIANCES, OIL_TEST_LABELS, TABLES } from './config';
import type { Releve } from './releve';

export interface LabelledValue {
  readonly label: string;
  readonly value: string;
}

export interface PayloadTable {
  readonly title: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/**
 * What the Apps Script receives. Everything is already labelled and formatted,
 * so the PDF layout never has to know the form's structure.
 */
export interface Payload {
  readonly date: string;
  readonly dateLabel: string;
  readonly temperatures: readonly LabelledValue[];
  readonly huile: readonly LabelledValue[];
  readonly tables: readonly PayloadTable[];
  readonly remarques: string;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDateFr(value: string): string {
  const match = ISO_DATE.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function toPayload(releve: Releve): Payload {
  return {
    date: releve.date,
    dateLabel: formatDateFr(releve.date),
    temperatures: APPLIANCES.map((a) => ({ label: a.label, value: releve.temperatures[a.id] ?? '' })),
    huile: [
      { label: 'Test', value: releve.huile.test ? OIL_TEST_LABELS[releve.huile.test] : '' },
      { label: 'Huile changée le', value: formatDateFr(releve.huile.changeeLe) },
      { label: 'Huile filtrée le', value: formatDateFr(releve.huile.filtreeLe) },
    ],
    tables: TABLES.map((table) => ({
      title: table.title,
      headers: table.columns.map((c) => c.label),
      rows: releve.tables[table.key]
        .filter((row) => table.columns.some((c) => (row[c.key] ?? '').trim() !== ''))
        .map((row) =>
          table.columns.map((c) => {
            const value = (row[c.key] ?? '').trim();
            return c.type === 'date' ? formatDateFr(value) : value;
          }),
        ),
    })),
    remarques: releve.remarques.trim(),
  };
}
