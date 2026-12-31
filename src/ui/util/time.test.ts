import { describe, it, expect } from 'vitest';
import { clock } from './time';

describe('clock — 24-hour, date only for another day (#582 A2-24)', () => {
  const now = new Date(2026, 11, 28, 9, 0).getTime();
  it('shows HH:MM today', () => {
    expect(clock(new Date(2026, 11, 28, 0, 5).getTime(), now)).toBe('00:05');
  });
  it('adds the date for a previous day', () => {
    expect(clock(new Date(2026, 11, 27, 23, 17).getTime(), now)).toMatch(/ · 23:17$/);
  });
});
