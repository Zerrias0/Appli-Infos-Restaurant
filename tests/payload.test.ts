import { describe, expect, it } from 'vitest';
import { formatDateFr, toPayload } from '../src/payload';
import { addRow, emptyReleve, setOil, setRowCell, setTemperature } from '../src/releve';

describe('formatDateFr', () => {
  it('turns an ISO date into dd/mm/yyyy', () => {
    expect(formatDateFr('2026-11-07')).toBe('07/11/2026');
  });

  it('leaves blank or malformed values untouched', () => {
    expect(formatDateFr('')).toBe('');
    expect(formatDateFr('hier')).toBe('hier');
  });
});

describe('toPayload', () => {
  it('labels every reading so the PDF needs no knowledge of the form', () => {
    let releve = emptyReleve('2026-11-07');
    releve = setTemperature(releve, 'frigo_cuisine', '2');
    releve = setTemperature(releve, 'congel_glaces', '-18');
    releve = setOil(releve, 'test', 'ok');
    releve = setOil(releve, 'changeeLe', '2026-11-03');

    const payload = toPayload(releve);

    expect(payload.date).toBe('2026-11-07');
    expect(payload.dateLabel).toBe('07/11/2026');
    expect(payload.temperatures).toContainEqual({ label: 'Frigo cuisine', value: '2' });
    expect(payload.temperatures).toContainEqual({ label: 'Congélateur glaces', value: '-18' });
    expect(payload.huile).toEqual([
      { label: 'Test', value: 'OK' },
      { label: 'Huile changée le', value: '03/11/2026' },
      { label: 'Huile filtrée le', value: '' },
    ]);
  });

  it('formats date cells and drops rows left completely empty', () => {
    let releve = addRow(addRow(emptyReleve('2026-11-07'), 'congelateur'), 'congelateur');
    releve = setRowCell(releve, 'congelateur', 0, 'produit', 'Saumon');
    releve = setRowCell(releve, 'congelateur', 0, 'dlc', '2027-02-01');

    const table = toPayload(releve).tables.find((t) => t.title === 'Gestion du congélateur');

    expect(table?.headers).toEqual(["Date d'entrée", 'Produit', 'Congélateur', 'DLC de congélation', 'Date de sortie']);
    expect(table?.rows).toEqual([['', 'Saumon', '', '01/02/2027', '']]);
  });
});
