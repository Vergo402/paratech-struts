// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Hazard, Hazards } from '@core/hazard';
import type { Operation, ShorePoint, ShorePointStatus } from '@core/schema';
import { seedOrgState } from '@core/org';

let opStart = 1000;
const mockHazards = vi.fn((): Hazards => ({}));
const mockPoints = vi.fn((): ShorePoint[] => []);
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@ui/hooks', () => ({
  useOperation: () => ({ id: 'op-1', name: 'Test Op', createdAt: opStart }) as Operation,
  useOrg: () => seedOrgState('op-1', 'dev-1').positions,
  useHazards: () => mockHazards(),
  useShorePoints: () => mockPoints(),
}));

import { ICS201Brief } from './ICS201Brief';

let n = 0;
const sp = (status: ShorePointStatus, deletedAt?: number) => ({ id: `sp-${++n}`, status, deletedAt }) as ShorePoint;
const hazard = (id: string, over: Partial<Hazard>): Hazard => ({
  id, type: 'structural', location: 'Division 1', severity: 'low', reportedBy: 'd', reportedAt: 1, ...over,
});
const reg = (...hs: Hazard[]): Hazards => Object.fromEntries(hs.map((h) => [h.id, h]));

beforeEach(() => {
  mockHazards.mockReturnValue({});
  mockPoints.mockReturnValue([]);
});

describe('ICS201Brief', () => {
  it('counts every status — a standing strut never briefs as "0 set"', () => {
    mockPoints.mockReturnValue([sp('pending'), sp('strutset'), sp('cutting'), sp('cutting'), sp('secured'), sp('runner', 5)]);
    const { container } = render(<ICS201Brief />);
    expect(screen.getByText('Shore points · 5')).toBeInTheDocument(); // the deleted one is out
    expect([...container.querySelectorAll('.fs-201-counts li')].map((li) => li.textContent)).toEqual([
      'Pending1', 'Assigned0', 'Strut Set1', 'Cutting2', 'Runner0', 'Secured1', 'Returned0',
    ]);
  });

  it('names each open hazard worst first, and skips the mitigated ones', () => {
    mockHazards.mockReturnValue(
      reg(
        hazard('a', { severity: 'low', type: 'fall', location: 'Roof edge' }),
        hazard('b', { severity: 'high', location: 'Division 1, north wall' }),
        hazard('c', { severity: 'high', location: 'cleared', mitigatedAt: 9 }),
      ),
    );
    const { container } = render(<ICS201Brief />);
    expect(screen.getByText('Open hazards · 2')).toBeInTheDocument();
    expect([...container.querySelectorAll('.fs-201-hazards li')].map((li) => li.textContent)).toEqual([
      'HIGHStructural instability · Division 1, north wall',
      'LOWFall · Roof edge',
    ]);
  });

  it('caps a long list and says how many more', () => {
    mockHazards.mockReturnValue(reg(...['a', 'b', 'c', 'd', 'e'].map((id) => hazard(id, {}))));
    const { container } = render(<ICS201Brief />);
    expect(container.querySelectorAll('.fs-201-hazards .fs-badge')).toHaveLength(3);
    expect(screen.getByText('+2 more in the Hazard Log')).toBeInTheDocument();
  });

  it('names its clock Operation time, in the rail’s format (#582 A2-24)', () => {
    opStart = Date.now() - (14 * 60 + 6) * 60_000;
    render(<ICS201Brief />);
    expect(screen.getByText('Operation time').parentElement).toHaveTextContent('Operation time14h 6m');
    expect(screen.queryByText('Elapsed')).toBeNull();
  });

  it('says None with no open hazard', () => {
    render(<ICS201Brief />);
    expect(screen.getByText('None')).toBeInTheDocument();
  });
});
