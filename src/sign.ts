/**
 * The iPhone decimal keypad has no minus key, so temperature fields pair a
 * digits-only input with a ± toggle. These helpers convert between the stored
 * value ("-18") and that pair.
 */

export interface SignedParts {
  readonly negative: boolean;
  readonly digits: string;
}

export function splitSigned(value: string, negativeByDefault: boolean): SignedParts {
  if (value === '') return { negative: negativeByDefault, digits: '' };
  return value.startsWith('-') ? { negative: true, digits: value.slice(1) } : { negative: false, digits: value };
}

export function joinSigned(negative: boolean, digits: string): string {
  const clean = digits.replace(',', '.').replace(/[^\d.]/g, '');
  if (clean === '') return '';
  return negative ? `-${clean}` : clean;
}
