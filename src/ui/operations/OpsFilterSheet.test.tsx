// @vitest-environment jsdom
import { createRef } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OpsFilterSheet, type OpsFilterSheetProps } from './OpsFilterSheet';

function renderSheet(over: Partial<OpsFilterSheetProps>) {
  const noop = vi.fn();
  render(
    <OpsFilterSheet
      open
      onClose={noop}
      anchor={createRef<HTMLButtonElement>()}
      layout="lanes"
      mineOn={false}
      mineAvailable={false}
      myRoleTitle={null}
      onMine={noop}
      sortMode="location"
      onSortMode={noop}
      listSort="status"
      onListSort={noop}
      buildingsPresent={[]}
      filterBuilding={null}
      onBuilding={noop}
      divisionsPresent={[]}
      filterDivision={null}
      onDivision={noop}
      areasPresent={[]}
      filterArea={null}
      onArea={noop}
      apparatusPresent={[]}
      filterApparatus={null}
      onApparatus={noop}
      hasActiveFilters={false}
      onClearAll={noop}
      {...over}
    />,
  );
  return screen.getByRole('radio', { name: /^Mine/ });
}

// #580 A1-16: the row said "set your role first" to a person whose role was set.
describe('OpsFilterSheet: why Mine is not available', () => {
  it('no role: asks for the role', () => {
    const mine = renderSheet({});
    expect(mine).toHaveTextContent('set your role first');
    expect(mine).not.toHaveTextContent('You:');
  });

  it('a role with no apparatus: gives that reason and names the role', () => {
    const mine = renderSheet({ myRoleTitle: 'Incident Commander' });
    expect(mine).toHaveTextContent('your role has no apparatus');
    expect(mine).toHaveTextContent('You: Incident Commander. Tap to change your role.');
    expect(mine).not.toHaveTextContent('set your role first');
  });

  it('available: names the role and gives no reason', () => {
    const mine = renderSheet({ myRoleTitle: 'Rescue Group Supervisor', mineAvailable: true });
    expect(mine).toHaveTextContent('points');
    expect(mine).toHaveTextContent('You: Rescue Group Supervisor.');
    expect(mine).not.toHaveTextContent('Tap to change');
  });
});
