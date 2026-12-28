import { describe, expect, it } from 'vitest';
import { parseLoad } from './loadInput';

const RANGE = 'Load must be between 0 and 500,000 lbs';
const FORMAT = 'Write the load as 15000 or 15,000';

describe('parseLoad', () => {
  it.each([
    ['', 0],
    ['   ', 0],
    ['0', 0],
    ['15000', 15_000],
    ['15,000', 15_000],
    ['15 000', 15_000],
    [' 15,000 ', 15_000],
    ['500,000', 500_000],
    ['12500.5', 12_500.5], // an already saved decimal load must not lock the Edit form
  ])('accepts %j as %d', (text, loadNum) => {
    expect(parseLoad(text)).toEqual({ loadNum, loadValid: true, loadProblem: null });
  });

  it.each(['15,00', '1,5000', ',', '15,', ',500', '1500,000', '1,500 000', '15,,000', '15k', '1e4', '0x10', '--5'])(
    'refuses %j as badly written, never as a number',
    (text) => {
      const r = parseLoad(text);
      expect(r).toEqual({ loadNum: NaN, loadValid: false, loadProblem: FORMAT });
    },
  );

  it.each(['500001', '500,001', '1,500,000', '-5'])('refuses %j as out of range', (text) => {
    expect(parseLoad(text)).toMatchObject({ loadValid: false, loadProblem: RANGE });
  });
});
