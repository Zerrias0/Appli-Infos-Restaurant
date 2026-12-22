import { describe, expect, it } from 'vitest';
import { joinSigned, splitSigned } from '../src/sign';

describe('splitSigned', () => {
  it('reads the sign from a stored value', () => {
    expect(splitSigned('-18', false)).toEqual({ negative: true, digits: '18' });
    expect(splitSigned('3', true)).toEqual({ negative: false, digits: '3' });
  });

  it('falls back to the default sign when the value is empty', () => {
    expect(splitSigned('', true)).toEqual({ negative: true, digits: '' });
    expect(splitSigned('', false)).toEqual({ negative: false, digits: '' });
  });
});

describe('joinSigned', () => {
  it('prefixes a minus only when there is a number', () => {
    expect(joinSigned(true, '18')).toBe('-18');
    expect(joinSigned(false, '2')).toBe('2');
    expect(joinSigned(true, '')).toBe('');
  });

  it('normalises a French decimal comma and strips stray characters', () => {
    expect(joinSigned(false, ' 2,5 ')).toBe('2.5');
    expect(joinSigned(true, '-18')).toBe('-18');
  });
});
