import { describe, expect, it } from 'vitest';
import {
  addRow,
  emptyReleve,
  newReleveFrom,
  removeRow,
  setOil,
  setRemarques,
  setRowCell,
  setTemperature,
  type Releve,
} from '../src/releve';

describe('emptyReleve', () => {
  it('creates a sheet for the given day with every appliance blank', () => {
    const releve = emptyReleve('2026-11-07');

    expect(releve.date).toBe('2026-11-07');
    expect(releve.temperatures.frigo_cuisine).toBe('');
    expect(releve.temperatures.congel_glaces).toBe('');
    expect(releve.huile).toEqual({ test: '', changeeLe: '', filtreeLe: '' });
    expect(releve.tables.cuissonBT).toEqual([]);
    expect(releve.tables.remiseTemp).toEqual([]);
    expect(releve.tables.congelateur).toEqual([]);
  });
});

describe('newReleveFrom', () => {
  const previous: Releve = {
    ...emptyReleve('2026-11-06'),
    temperatures: { ...emptyReleve('2026-11-06').temperatures, frigo_cuisine: '3' },
    huile: { test: 'ok', changeeLe: '2026-11-03', filtreeLe: '2026-11-05' },
    tables: {
      cuissonBT: [{ plat: 'Œuf', quantite: '3', temps: '2h', temperature: '63' }],
      remiseTemp: [{ plat: 'Sauce', quantite: '1', tempEntree: '', tempSortie: '', heureEntree: '', heureSortie: '' }],
      congelateur: [
        { dateEntree: '2026-11-01', produit: 'Saumon', congelateur: 'Stock', dlc: '2027-02-01', dateSortie: '' },
        { dateEntree: '2026-10-01', produit: 'Pain', congelateur: 'Stock', dlc: '2026-12-01', dateSortie: '2026-11-06' },
      ],
    },
    remarques: 'RAS',
  };

  it('carries over the oil change/filter dates but not the daily test', () => {
    const next = newReleveFrom(previous, '2026-11-07');

    expect(next.huile).toEqual({ test: '', changeeLe: '2026-11-03', filtreeLe: '2026-11-05' });
  });

  it('keeps only the freezer items that have not left the freezer', () => {
    const next = newReleveFrom(previous, '2026-11-07');

    expect(next.tables.congelateur.map((r) => r.produit)).toEqual(['Saumon']);
  });

  it('resets the daily readings and tables', () => {
    const next = newReleveFrom(previous, '2026-11-07');

    expect(next.date).toBe('2026-11-07');
    expect(next.temperatures.frigo_cuisine).toBe('');
    expect(next.tables.cuissonBT).toEqual([]);
    expect(next.tables.remiseTemp).toEqual([]);
    expect(next.remarques).toBe('');
  });

  it('starts blank when there is no previous sheet', () => {
    expect(newReleveFrom(null, '2026-11-07')).toEqual(emptyReleve('2026-11-07'));
  });
});

describe('updates are immutable', () => {
  const base = emptyReleve('2026-11-07');

  it('setTemperature returns a new sheet', () => {
    const next = setTemperature(base, 'frigo_cuisine', '4');

    expect(next.temperatures.frigo_cuisine).toBe('4');
    expect(base.temperatures.frigo_cuisine).toBe('');
  });

  it('setOil updates a single oil field', () => {
    const next = setOil(base, 'test', 'a_changer');

    expect(next.huile.test).toBe('a_changer');
    expect(base.huile.test).toBe('');
  });

  it('setRemarques sets the free-text notes', () => {
    expect(setRemarques(base, 'Livraison en retard').remarques).toBe('Livraison en retard');
  });

  it('addRow appends a blank row with every column of the table', () => {
    const next = addRow(base, 'cuissonBT');

    expect(next.tables.cuissonBT).toEqual([{ plat: '', quantite: '', temps: '', temperature: '' }]);
    expect(base.tables.cuissonBT).toEqual([]);
  });

  it('setRowCell edits one cell and removeRow deletes a row', () => {
    const withRows = addRow(addRow(base, 'cuissonBT'), 'cuissonBT');
    const edited = setRowCell(withRows, 'cuissonBT', 1, 'plat', 'Magret');

    expect(edited.tables.cuissonBT[1].plat).toBe('Magret');
    expect(withRows.tables.cuissonBT[1].plat).toBe('');

    const removed = removeRow(edited, 'cuissonBT', 0);
    expect(removed.tables.cuissonBT).toHaveLength(1);
    expect(removed.tables.cuissonBT[0].plat).toBe('Magret');
  });
});
