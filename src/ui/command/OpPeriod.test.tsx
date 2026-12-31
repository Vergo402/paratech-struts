// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { Operation } from '@core/schema';

vi.mock('@ui/hooks', () => ({ useCommit: () => vi.fn(), useDeviceUid: () => vi.fn() }));
import { OpPeriodIndicator } from './OpPeriod';

const MIN = 60_000;
const op = (ranMin: number, plannedMin?: number) =>
  ({
    id: 'op1',
    currentPeriod: 2,
    periods: [{ number: 2, startedAt: Date.now() - ranMin * MIN - 5000, ...(plannedMin ? { plannedDurationMs: plannedMin * MIN } : {}) }],
  }) as unknown as Operation;
const block = (o: Operation) => {
  const { container, unmount } = render(<OpPeriodIndicator operation={o} onOpen={() => {}} />);
  const text = [...container.querySelectorAll('button > span')].map((e) => e.textContent!.trim());
  unmount();
  return text;
};

describe('OpPeriodIndicator (#582 A2-24)', () => {
  it('always names the period, and adds a line near and past the planned end', () => {
    expect(block(op(262))).toEqual(['OP 2 · Period', '4h 22m']);
    expect(block(op(695, 720))).toEqual(['OP 2 · Period', '11h 35m', '24m left']);
    expect(block(op(725, 720))).toEqual(['OP 2 · Period', '12h 5m', 'Due now']);
  });

  it('is a button with a chevron', () => {
    render(<OpPeriodIndicator operation={op(1)} onOpen={() => {}} />);
    expect(screen.getByRole('button', { name: /Operational period 2/ }).querySelector('svg')).not.toBeNull();
  });
});
