import { APPLIANCES, TABLES, type OilTest, type TableKey } from './config';

/** One row of a table: column key → raw value typed by the cook. */
export type Row = Readonly<Record<string, string>>;

export interface Huile {
  readonly test: OilTest;
  /** ISO dates (yyyy-mm-dd) or '' */
  readonly changeeLe: string;
  readonly filtreeLe: string;
}

/** One day's sheet. Every value stays a string so blank fields are preserved as typed. */
export interface Releve {
  /** ISO date yyyy-mm-dd */
  readonly date: string;
  readonly temperatures: Readonly<Record<string, string>>;
  readonly huile: Huile;
  readonly tables: Readonly<Record<TableKey, readonly Row[]>>;
  readonly remarques: string;
}

export function emptyReleve(date: string): Releve {
  return {
    date,
    temperatures: Object.fromEntries(APPLIANCES.map((a) => [a.id, ''])),
    huile: { test: '', changeeLe: '', filtreeLe: '' },
    tables: { cuissonBT: [], remiseTemp: [], congelateur: [] },
    remarques: '',
  };
}

/**
 * Start a new day from the previous sheet: the oil change/filter dates and the
 * freezer items still in the freezer carry over; everything daily starts blank.
 */
export function newReleveFrom(previous: Releve | null, date: string): Releve {
  const blank = emptyReleve(date);
  if (!previous) return blank;

  return {
    ...blank,
    huile: { ...blank.huile, changeeLe: previous.huile.changeeLe, filtreeLe: previous.huile.filtreeLe },
    tables: {
      ...blank.tables,
      congelateur: previous.tables.congelateur.filter((row) => !row.dateSortie),
    },
  };
}

export function setTemperature(releve: Releve, applianceId: string, value: string): Releve {
  return { ...releve, temperatures: { ...releve.temperatures, [applianceId]: value } };
}

export function setOil<K extends keyof Huile>(releve: Releve, field: K, value: Huile[K]): Releve {
  return { ...releve, huile: { ...releve.huile, [field]: value } };
}

export function setRemarques(releve: Releve, remarques: string): Releve {
  return { ...releve, remarques };
}

export function setDate(releve: Releve, date: string): Releve {
  return { ...releve, date };
}

function withTable(releve: Releve, key: TableKey, rows: readonly Row[]): Releve {
  return { ...releve, tables: { ...releve.tables, [key]: rows } };
}

export function blankRow(key: TableKey): Row {
  const table = TABLES.find((t) => t.key === key);
  if (!table) throw new Error(`Unknown table: ${key}`);
  return Object.fromEntries(table.columns.map((c) => [c.key, '']));
}

export function addRow(releve: Releve, key: TableKey): Releve {
  return withTable(releve, key, [...releve.tables[key], blankRow(key)]);
}

export function removeRow(releve: Releve, key: TableKey, index: number): Releve {
  return withTable(releve, key, releve.tables[key].filter((_, i) => i !== index));
}

export function setRowCell(releve: Releve, key: TableKey, index: number, column: string, value: string): Releve {
  const rows = releve.tables[key].map((row, i) => (i === index ? { ...row, [column]: value } : row));
  return withTable(releve, key, rows);
}
