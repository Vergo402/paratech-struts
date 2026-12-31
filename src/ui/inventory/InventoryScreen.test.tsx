// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { InventoryScreen } from './InventoryScreen';
import { ImportExport } from './ImportExport';
import type { Apparatus, StockRow, Operation, Permissions } from '@core/schema';
import { ADMIN_PERMISSIONS, DEFAULT_PERMISSIONS } from '@core/schema';

const mockInventory = vi.fn((): StockRow[] => []);
const mockApparatus = vi.fn(() => ({ roster: [] as Apparatus[], add: vi.fn(), remove: vi.fn() }));
const mockOperation = vi.fn((): Operation | null => null);
const mockPermissions = vi.fn((): Permissions => ADMIN_PERMISSIONS);
const actions = {
  addOne: vi.fn(),
  increment: vi.fn(),
  decrement: vi.fn(),
  setQuantity: vi.fn(),
  remove: vi.fn(),
  exportCsv: () => '',
  templateCsv: () => '',
  importCsv: vi.fn(),
  importRows: vi.fn(),
};

vi.mock('@ui/hooks', async () => ({
  // real pure CSV helpers the barrel re-exports (ImportFlow needs them); hooks stay mocked
  ...(await vi.importActual<typeof import('@data/inventory/excel')>('@data/inventory/excel')),
  useInventory: () => mockInventory(),
  useApparatus: () => mockApparatus(),
  useInventoryActions: () => actions,
  useOperation: () => mockOperation(),
  usePermissions: () => mockPermissions(),
  useApparatusTypes: () => ({ types: [], allNames: ['Engine', 'Ladder'], add: vi.fn(), remove: vi.fn() }),
  useDepartment: () => ({ department: null, role: null }),
}));

const rig = (id: string, name: string): Apparatus => ({ id, name, type: 'Engine' });
const item = (id: string, apparatusId: string, apparatus: string, model: string): StockRow => ({
  id,
  type: 'strut',
  model,
  system: model.startsWith('LS') ? 'LongShore' : 'AcmeThread',
  apparatus,
  apparatusId,
  quantity: 1,
  held: 0,
  available: 1,
});

describe('InventoryScreen', () => {
  beforeEach(() => {
    mockInventory.mockReturnValue([]);
    mockApparatus.mockReturnValue({ roster: [], add: vi.fn(), remove: vi.fn() });
    mockOperation.mockReturnValue(null);
    mockPermissions.mockReturnValue(ADMIN_PERMISSIONS);
  });

  it('shows the first-run empty state when there are no apparatus', () => {
    render(<InventoryScreen />);
    expect(screen.getByText('No apparatus yet')).toBeInTheDocument();
  });

  it('scopes the equipment list to the selected apparatus tab', async () => {
    const user = userEvent.setup();
    mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1'), rig('r2', 'Rescue 2')], add: vi.fn(), remove: vi.fn() });
    mockInventory.mockReturnValue([item('a', 'e1', 'Engine 1', 'AT 25-36'), item('b', 'r2', 'Rescue 2', 'LS 203')]);
    render(<InventoryScreen />);
    // default selection is the first rig alphabetically (Engine 1)
    expect(screen.getByText('AT 25-36')).toBeInTheDocument();
    expect(screen.queryByText('LS 203')).toBeNull();
    await user.click(screen.getByRole('tab', { name: /Rescue 2/ }));
    expect(screen.getByText('LS 203')).toBeInTheDocument();
    expect(screen.queryByText('AT 25-36')).toBeNull();
  });

  it('totals: "on hand" clamps an over-allocated row at 0; "deployed" sums what is held (#499)', () => {
    mockApparatus.mockReturnValue({ roster: [rig('r1', 'Rescue 1')], add: vi.fn(), remove: vi.fn() });
    mockInventory.mockReturnValue([
      { ...item('i1', 'r1', 'Rescue 1', 'AT 56-88'), quantity: 2, held: 3, available: -1 }, // over-allocated
      { ...item('i2', 'r1', 'Rescue 1', 'LS 203'), quantity: 4, held: 1, available: 3 },
    ]);
    render(<InventoryScreen />);
    const stats = document.querySelector('.fs-inv-stats')!;
    expect(stats).toHaveTextContent(/3\s*on hand/);
    expect(stats).toHaveTextContent(/4\s*deployed/);
  });

  it('hides management controls for a member without manageInventory but keeps stock visible (#380)', () => {
    mockPermissions.mockReturnValue(DEFAULT_PERMISSIONS);
    mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1')], add: vi.fn(), remove: vi.fn() });
    mockInventory.mockReturnValue([item('a', 'e1', 'Engine 1', 'AT 25-36')]);
    render(<InventoryScreen />);
    // read access: the stock + its count are still visible
    expect(screen.getByText('AT 25-36')).toBeInTheDocument();
    // but every back-office control is hidden (hide treatment)
    expect(screen.queryByRole('button', { name: 'Add equipment' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add apparatus' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import and export inventory' })).toBeNull();
    // no ± steppers — the row is read-only
    expect(screen.queryByRole('button', { name: /Increase/ })).toBeNull();
  });

  it('allows CSV import while an operation is active (the store guards deployed gear; warned in-flow)', async () => {
    const user = userEvent.setup();
    mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1')], add: vi.fn(), remove: vi.fn() });
    mockOperation.mockReturnValue({ id: 'op-1', name: 'Surfside', multiBuilding: false, inlineDeploy: false, divisions: [1], saws: ['A'], status: 'active', createdAt: 1, currentPeriod: 1, periods: [{ number: 1, startedAt: 1 }] });
    render(<InventoryScreen />);
    await user.click(screen.getByRole('button', { name: 'Import and export inventory' }));
    expect(await screen.findByRole('button', { name: /Import inventory/ })).toBeEnabled();
  });

  describe('Remove a stocked rig (#513)', () => {
    const stocked = (): StockRow[] => [
      { ...item('i1', 'e1', 'Engine 1', 'LS 203'), quantity: 4, available: 4 },
      { ...item('i2', 'e1', 'Engine 1', 'AT 25-36'), quantity: 2, available: 2 },
      { ...item('i3', 'e1', 'Engine 1', 'AT 56-88'), quantity: 6, available: 6 },
    ];
    const setup = (remove = vi.fn().mockResolvedValue(undefined), inv: StockRow[] = stocked()) => {
      mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1')], add: vi.fn(), remove });
      mockInventory.mockReturnValue(inv);
      render(<InventoryScreen />);
      return remove;
    };

    it('renders Remove on a stocked rig for a manageInventory member', () => {
      setup();
      expect(screen.getByRole('button', { name: 'Remove Engine 1' })).toBeEnabled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('does not render Remove on a stocked rig for a read-only member', () => {
      mockPermissions.mockReturnValue(DEFAULT_PERMISSIONS);
      setup();
      expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    });

    it('opens a destructive confirm with the item/unit counts, focusing Cancel; nothing is removed yet', async () => {
      const user = userEvent.setup();
      const remove = setup();
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Remove Engine 1?')).toBeInTheDocument();
      expect(dialog).toHaveTextContent(
        '3 items (12 units) stocked on Engine 1 will be removed from inventory. This cannot be undone.',
      );
      expect(within(dialog).getByText('Cancel').closest('button')).toHaveFocus();
      expect(remove).not.toHaveBeenCalled();
    });

    it('uses singular forms for one item of one unit', async () => {
      const user = userEvent.setup();
      setup(undefined, [item('i1', 'e1', 'Engine 1', 'AT 25-36')]);
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      expect(await screen.findByRole('dialog')).toHaveTextContent(
        '1 item (1 unit) stocked on Engine 1 will be removed from inventory. This cannot be undone.',
      );
    });

    it('Cancel closes the confirm without removing', async () => {
      const user = userEvent.setup();
      const remove = setup();
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      await user.click(within(await screen.findByRole('dialog')).getByText('Cancel'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(remove).not.toHaveBeenCalled();
    });

    it('confirming removes the rig by id and closes the confirm', async () => {
      const user = userEvent.setup();
      const remove = setup();
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Remove Engine 1' }));
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith('e1');
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('is disabled, with the reason beside it, while any unit of the rig is deployed', () => {
      const inv = stocked().map((r) => (r.id === 'i2' ? { ...r, held: 1, available: 1 } : r));
      setup(undefined, inv);
      expect(screen.getByRole('button', { name: 'Remove Engine 1' })).toBeDisabled();
      expect(screen.getByText('Return deployed equipment first.')).toBeInTheDocument();
    });

    it('a store rejection (units deployed in a race) is shown inside the confirm, which stays open', async () => {
      const user = userEvent.setup();
      // Exact message thrown by apparatusStore.removeApparatus' L-8 guard (src/data/store/apparatusStore.ts).
      const remove = setup(vi.fn().mockRejectedValue(new Error('apparatus e1 has deployed equipment (L-8 abort)')));
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Remove Engine 1' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        "Couldn't remove — equipment from this rig is still deployed.",
      );
      expect(remove).toHaveBeenCalledOnce();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('any other store failure shows the generic retry text, not the deployed-equipment claim', async () => {
      const user = userEvent.setup();
      setup(vi.fn().mockRejectedValue(new Error('QuotaExceededError')));
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Remove Engine 1' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't remove Engine 1. Try again.");
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('the open confirm is frozen on the rig it was opened for, even if a peer removes that rig underneath it', async () => {
      const user = userEvent.setup();
      const remove = vi.fn().mockResolvedValue(undefined);
      mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1'), rig('r2', 'Rescue 2')], add: vi.fn(), remove });
      mockInventory.mockReturnValue([...stocked(), item('b', 'r2', 'Rescue 2', 'LS 203')]);
      const { rerender } = render(<InventoryScreen />);
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('3 items (12 units) stocked on Engine 1');
      // a peer removes Engine 1: the screen's active scope falls to Rescue 2
      mockApparatus.mockReturnValue({ roster: [rig('r2', 'Rescue 2')], add: vi.fn(), remove });
      mockInventory.mockReturnValue([item('b', 'r2', 'Rescue 2', 'LS 203')]);
      rerender(<InventoryScreen />);
      const open = screen.getByRole('dialog');
      expect(within(open).getByText('Remove Engine 1?')).toBeInTheDocument();
      expect(open).toHaveTextContent('3 items (12 units) stocked on Engine 1');
      await user.click(within(open).getByRole('button', { name: 'Remove Engine 1' }));
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith('e1');
    });

    it('Cancel never flashes a blanked-out confirm while the dialog is closing', async () => {
      const user = userEvent.setup();
      setup();
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      await screen.findByRole('dialog');
      // Record every piece of text React writes into the DOM from here on (the closing frame included).
      const written: string[] = [];
      const observer = new MutationObserver((records) => {
        for (const r of records) {
          if (r.type === 'characterData') written.push(r.target.textContent ?? '');
          r.addedNodes.forEach((n) => written.push(n.textContent ?? ''));
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true });
      await user.click(within(screen.getByRole('dialog')).getByText('Cancel'));
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      observer.disconnect();
      expect(written.join(' | ')).not.toMatch(/0 items|0 units|stocked on\s+will/);
    });

    it('after a removal the scope moves to the first remaining rig', async () => {
      const user = userEvent.setup();
      const roster = [rig('e1', 'Engine 1'), rig('r2', 'Rescue 2')];
      const inv = [item('a', 'e1', 'Engine 1', 'AT 25-36'), item('b', 'r2', 'Rescue 2', 'LS 203')];
      const remove = vi.fn(async () => {
        mockApparatus.mockReturnValue({ roster: [roster[0]!], add: vi.fn(), remove });
        mockInventory.mockReturnValue([inv[0]!]);
      });
      mockApparatus.mockReturnValue({ roster, add: vi.fn(), remove });
      mockInventory.mockReturnValue(inv);
      render(<InventoryScreen />);
      await user.click(screen.getByRole('tab', { name: /Rescue 2/ }));
      await user.click(screen.getByRole('button', { name: 'Remove Rescue 2' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove Rescue 2' }));
      expect(await screen.findByText('AT 25-36')).toBeInTheDocument();
      expect(screen.queryByText('LS 203')).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('removing the last rig lands on the no-apparatus empty state', async () => {
      const user = userEvent.setup();
      const remove = vi.fn(async () => {
        mockApparatus.mockReturnValue({ roster: [], add: vi.fn(), remove });
        mockInventory.mockReturnValue([]);
      });
      mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1')], add: vi.fn(), remove });
      mockInventory.mockReturnValue(stocked());
      const { rerender } = render(<InventoryScreen />);
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove Engine 1' }));
      await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
      rerender(<InventoryScreen />); // the store's live query re-renders the screen with the emptied roster
      expect(await screen.findByText('No apparatus yet')).toBeInTheDocument();
    });

    it('an EMPTY rig still removes immediately, with no confirm', async () => {
      const user = userEvent.setup();
      const remove = setup(undefined, []);
      await user.click(screen.getByRole('button', { name: 'Remove Engine 1' }));
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith('e1');
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

describe('the last unit asks before the line goes (A3-3, #585)', () => {
  const stock = (over: Partial<StockRow> = {}): StockRow => ({ ...item('a', 'e1', 'Engine 1', 'AT 56-88'), ...over });
  const show = (row: StockRow) => {
    mockInventory.mockReturnValue([row]);
    return render(<InventoryScreen />);
  };
  beforeEach(() => {
    for (const f of [actions.decrement, actions.setQuantity, actions.addOne]) f.mockReset();
    actions.remove.mockReset().mockResolvedValue(undefined);
    mockPermissions.mockReturnValue(ADMIN_PERMISSIONS);
    mockApparatus.mockReturnValue({ roster: [rig('e1', 'Engine 1')], add: vi.fn(), remove: vi.fn() });
  });
  const minus = () => screen.getByRole('button', { name: 'Decrease AT 56-88 quantity' });

  it('above 1, minus takes one off with no question', async () => {
    show(stock({ quantity: 2, available: 2 }));
    await userEvent.click(minus());
    expect(actions.decrement).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('at 1, minus asks; Keep it has the focus and changes nothing', async () => {
    show(stock());
    await userEvent.click(minus());
    const dialog = await screen.findByRole('dialog', { name: 'Remove AT 56-88 from Engine 1?' });
    expect(within(dialog).getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(actions.remove).not.toHaveBeenCalled();
    expect(actions.decrement).not.toHaveBeenCalled();
  });

  it('Remove it removes the line', async () => {
    show(stock());
    await userEvent.click(minus());
    await userEvent.click(await screen.findByRole('button', { name: 'Remove it' }));
    expect(actions.remove).toHaveBeenCalledWith('a');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a unit deployed while the question is open: the refusal shows and the question stays', async () => {
    actions.remove.mockRejectedValue(new Error('inventory item a has deployed units (cannot remove)'));
    show(stock());
    await userEvent.click(minus());
    await userEvent.click(await screen.findByRole('button', { name: 'Remove it' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn.t remove it/);
  });

  it('the question says the live count when a peer raises it, and closes when a peer deletes the line', async () => {
    const { rerender } = show(stock());
    await userEvent.click(minus());
    expect(await screen.findByRole('dialog')).toHaveTextContent('This is the last one Engine 1 owns');
    mockInventory.mockReturnValue([stock({ quantity: 5, available: 5 })]);
    rerender(<InventoryScreen />);
    expect(screen.getByRole('dialog')).toHaveTextContent('Engine 1 owns 5. All 5 go off the inventory.');
    mockInventory.mockReturnValue([]);
    rerender(<InventoryScreen />);
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  describe('Add equipment (A3-11)', () => {
    const openSheet = async (row: StockRow) => {
      show(row);
      await userEvent.click(screen.getByRole('button', { name: 'Add equipment' }));
      const sheet = await screen.findByRole('dialog', { name: /Add equipment/ });
      await userEvent.click(within(sheet).getByRole('radio', { name: 'Acme thread' }));
      return sheet;
    };
    const type = async (sheet: HTMLElement, text: string) => {
      const box = within(sheet).getByRole('textbox', { name: 'AT 56-88 owned' });
      await userEvent.clear(box);
      if (text) await userEvent.type(box, text);
      await userEvent.tab();
      return box;
    };

    it('a tab shows only its own system, and each extension names it', async () => {
      const sheet = await openSheet(stock({ quantity: 2, available: 2 }));
      expect(within(sheet).queryByText('LS 203')).toBeNull();
      expect(within(sheet).getByRole('button', { name: 'Add one Acme thread 12″ extension' })).toBeInTheDocument();
      expect(within(sheet).queryByRole('button', { name: /LongShore 12″/ })).toBeNull();
    });

    it('one tap on a line the rig does not own adds one', async () => {
      const sheet = await openSheet(stock());
      await userEvent.click(within(sheet).getByRole('button', { name: 'Add one AT 25-36' }));
      expect(actions.addOne).toHaveBeenCalledWith(expect.objectContaining({ type: 'strut', model: 'AT 25-36', apparatusId: 'e1' }));
    });

    it('a typed count is the owned total', async () => {
      const sheet = await openSheet(stock({ quantity: 2, available: 2 }));
      await type(sheet, '12');
      expect(actions.setQuantity).toHaveBeenCalledTimes(1);
      expect(actions.setQuantity).toHaveBeenCalledWith('a', 12);
    });

    it('a count below the deployed units stops at them and says why', async () => {
      const sheet = await openSheet(stock({ quantity: 4, held: 2, available: 2 }));
      await type(sheet, '1');
      expect(actions.setQuantity).toHaveBeenCalledWith('a', 2);
      expect(within(sheet).getByRole('alert')).toHaveTextContent('2 are deployed, so the count stays at 2 or more.');
    });

    it('an empty box keeps the old count', async () => {
      const sheet = await openSheet(stock({ quantity: 4, available: 4 }));
      const box = await type(sheet, '');
      expect(box).toHaveValue('4');
      expect(actions.setQuantity).not.toHaveBeenCalled();
    });

    it('a typed 0 asks the same question, with the full count, and the sheet stays open', async () => {
      const sheet = await openSheet(stock({ quantity: 4, available: 4 }));
      const box = within(sheet).getByRole('textbox', { name: 'AT 56-88 owned' });
      await userEvent.clear(box);
      await userEvent.type(box, '0{Enter}'); // Enter leaves the focus on nothing
      expect(await screen.findByText('Remove AT 56-88 from Engine 1?')).toBeInTheDocument();
      expect(screen.getByText(/Engine 1 owns 4\. All 4 go off the inventory\./)).toBeInTheDocument();
      expect(actions.setQuantity).not.toHaveBeenCalled();
      await userEvent.click(screen.getByText('Keep it'));
      expect(sheet).toBeInTheDocument();
    });

    it('duplicate rows of one line offer no typed total, only "add one"', async () => {
      mockInventory.mockReturnValue([stock(), stock({ id: 'b', quantity: 3, available: 3 })]);
      render(<InventoryScreen />);
      await userEvent.click(screen.getByRole('button', { name: 'Add equipment' }));
      await userEvent.click(await screen.findByRole('radio', { name: 'Acme thread' }));
      expect(screen.getByRole('button', { name: 'Add one AT 56-88, 4 on rig' })).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'AT 56-88 owned' })).toBeNull();
    });

    it('lifts above an iPhone keyboard, not for a pinch zoom, and goes back down', async () => {
      const view = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
      vi.stubGlobal('visualViewport', view);
      const sheet = await openSheet(stock());
      const to = (next: Partial<typeof view>) => {
        Object.assign(view, next);
        view.dispatchEvent(new Event('resize'));
      };
      to({ height: window.innerHeight - 300 });
      expect(sheet.style.bottom).toBe('300px');
      to({ scale: 2 });
      expect(sheet.style.bottom).toBe('');
      to({ scale: 1, height: window.innerHeight });
      expect(sheet.style.bottom).toBe('');
      vi.unstubAllGlobals();
    });

    it('Done closes the sheet', async () => {
      const sheet = await openSheet(stock());
      await userEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
  });
});

describe('ImportExport', () => {
  it('opens the 4-step import flow from the Import button', async () => {
    const user = userEvent.setup();
    const importRows = vi.fn().mockResolvedValue({ imported: 1, skipped: { strand: 1, retype: 0 }, cloud: { status: 'synced', failed: 0, reverted: 0 } });
    render(
      <ImportExport opActive={false} canManage canExport exportCsv={() => ''} templateCsv={() => ''} importRows={importRows} />,
    );
    // rows variant (the Data management page shape) — Import opens the 4-step flow
    await user.click(screen.getByRole('button', { name: /Import inventory/ }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Pick your file/);
  });
});
