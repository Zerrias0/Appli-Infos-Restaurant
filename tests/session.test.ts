import { describe, expect, it } from 'vitest';
import { emptyReleve, setOil, setTemperature } from '../src/releve';
import { initialReleve, todayIso } from '../src/session';

describe('todayIso', () => {
  it('uses the local calendar day, zero-padded', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});

describe('initialReleve', () => {
  const today = '2026-11-07';

  it('resumes an unsent draft, whatever its day', () => {
    const draft = setTemperature(emptyReleve('2026-11-06'), 'frigo_cuisine', '3');

    expect(initialReleve(draft, null, today)).toEqual(draft);
  });

  it("reopens today's sheet after it was sent, so it can be corrected", () => {
    const sent = setTemperature(emptyReleve(today), 'frigo_cuisine', '3');

    expect(initialReleve(null, sent, today)).toEqual(sent);
  });

  it("starts a new day from yesterday's sheet", () => {
    const yesterday = setOil(emptyReleve('2026-11-06'), 'changeeLe', '2026-11-03');

    const result = initialReleve(null, yesterday, today);

    expect(result.date).toBe(today);
    expect(result.huile.changeeLe).toBe('2026-11-03');
  });

  it('starts blank on first use', () => {
    expect(initialReleve(null, null, today)).toEqual(emptyReleve(today));
  });
});
