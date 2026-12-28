// @vitest-environment jsdom
// One-step Add Shore Point: the result-card Deploy buttons must honor the SAME
// form checks as Save as Pending. Uses the REAL RecommendationCard (the sibling
// test file mocks it to a bare button, which is exactly how the bypass hid —
// 2026-10-17 land-qf-rec merge review, High).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AddShorePointModal } from './AddShorePointModal';
import type { Operation, ShorePoint, StockRow } from '@core/schema';
import { findStrutCombinations } from '@core/load';

const mockCommit = vi.fn().mockResolvedValue({ ok: true });
const mockCommitMany = vi.fn().mockResolvedValue({ ok: true });

const INV: StockRow[] = [
  { id: 'inv-1', type: 'strut', model: 'LS 304', system: 'LongShore', apparatus: 'Rescue 2', apparatusId: 'a1', quantity: 4, held: 0, available: 4 },
];
// 48″ opening − 4×4 header/footer (3.5 + 3.5) = 41″ → LS 304 (36–50) fits.
const COMBO = findStrutCombinations(48, 0, 2, INV, null, { header: 3.5, sole: 3.5 })[0]!;
// Swappable per test (read lazily by the hook mocks below); defaults = the fixtures above.
let mockInv: StockRow[] = INV;
let mockRecs = [COMBO];

vi.mock('@ui/hooks', () => ({
  useOperation: () => OP,
  useShorePoints: () => [],
  useCommit: () => mockCommit,
  useCommitMany: () => mockCommitMany,
  useDeviceUid: () => () => Promise.resolve('device-test'),
  useInventory: () => mockInv,
  useRecommendations: (sp: unknown) => (sp ? mockRecs : []),
  w3wEnabled: () => false,
  convertToWords: () => Promise.resolve(''),
}));

const OP: Operation = {
  id: 'op-1', name: 'Surfside', multiBuilding: false, inlineDeploy: true, divisions: [1], saws: ['A'],
  status: 'active', createdAt: 1000, currentPeriod: 1, periods: [{ number: 1, startedAt: 1000 }],
};

async function openAndFind(user: ReturnType<typeof userEvent.setup>, shoreType = 'T-Shore') {
  render(<AddShorePointModal open onClose={() => {}} />);
  await user.click(within(screen.getByRole('radiogroup', { name: 'Shore type' })).getByRole('radio', { name: shoreType }));
  await user.type(screen.getByRole('textbox', { name: 'Feet' }), '4');
  for (const name of ['Header wood — required', 'Footer wood — required']) {
    const group = screen.getByRole('radiogroup', { name });
    if (!within(group).queryByRole('radio', { checked: true })) {
      await user.click(within(group).getByRole('radio', { name: '4×4' }));
    }
  }
  await user.click(screen.getByRole('button', { name: 'Find Available Struts' }));
  expect(deployButton()).toBeEnabled();
}
const deployButton = () => screen.getByRole('button', { name: /^Deploy/ });

describe('AddShorePointModal — card Deploy honors the form checks (real card)', () => {
  beforeEach(() => {
    mockCommit.mockClear();
    mockCommitMany.mockClear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('(a) 3-Post → Find → switch to T-Shore clears the wood: Deploy locks with the wood reason', async () => {
    const user = userEvent.setup();
    await openAndFind(user, '3-Post');
    await user.click(within(screen.getByRole('radiogroup', { name: 'Shore type' })).getByRole('radio', { name: 'T-Shore' }));
    expect(deployButton()).toBeDisabled();
    expect(deployButton().nextElementSibling).toHaveTextContent('Pick header and footer wood');
    await user.click(deployButton());
    expect(mockCommitMany).not.toHaveBeenCalled();
  });

  it('(b) an over-limit load typed after Find locks every card button with the load reason', async () => {
    const user = userEvent.setup();
    await openAndFind(user);
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '9999999');
    // Over-limit load → the ×N short-deploy card: its "anyway" button carries the reason too.
    const anyway = screen.getByRole('button', { name: /^Deploy 1 of \d+ anyway/ });
    // Acknowledge the short deploy — the ack alone used to be the only lock here.
    await user.click(screen.getByRole('checkbox', { name: /team acknowledges the over-capacity deploy/i }));
    expect(anyway).toBeDisabled();
    // The reason sits right under the card button, not only under Save as Pending.
    expect(anyway.nextElementSibling).toHaveTextContent('Load must be between 0 and 500,000 lbs');
    await user.click(anyway);
    expect(mockCommitMany).not.toHaveBeenCalled();
  });

  it('(c) a blank shore count after Find locks Deploy with the count reason — no dead buttons, no throw', async () => {
    const user = userEvent.setup();
    await openAndFind(user);
    await user.clear(screen.getByRole('textbox', { name: 'Number of Shore Sets' }));
    expect(deployButton()).toBeDisabled();
    expect(deployButton().nextElementSibling).toHaveTextContent(/whole number of 1 or more/);
    await user.click(deployButton());
    expect(mockCommitMany).not.toHaveBeenCalled();
    // Re-entering a count unlocks it — the lock is the form's, not a stuck in-flight flag.
    await user.type(screen.getByRole('textbox', { name: 'Number of Shore Sets' }), '1');
    expect(deployButton()).toBeEnabled();
  });
});

describe('AddShorePointModal — the count and Save sit above the cards after Find (#577)', () => {
  beforeEach(() => {
    mockCommitMany.mockClear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('counts by the struts that the shore has, as the cards do, and shows Save once, first', async () => {
    const user = userEvent.setup();
    await openAndFind(user); // T-Shore: 1 strut
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: '1 strut fits' })).toBeInTheDocument();
    const save = screen.getAllByRole('button', { name: 'Save as Pending' });
    expect(save).toHaveLength(1);
    expect(save[0]!.compareDocumentPosition(deployButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // More than one strut can carry, less than two can.
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), String(Math.floor(COMBO.capacity * 1.5)));
    expect(screen.getByRole('heading', { name: '1 needs more struts for this load' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('radiogroup', { name: 'Shore type' })).getByRole('radio', { name: 'Double-T' }));
    expect(screen.getByRole('heading', { name: '1 carries this load' })).toBeInTheDocument();
    expect(document.querySelector('.fs-rec-need')).toBeNull();
  });

  it('a badly written load locks Deploy with the format reason', async () => {
    const user = userEvent.setup();
    await openAndFind(user);
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '15,00');
    expect(deployButton()).toBeDisabled();
    expect(deployButton().nextElementSibling).toHaveTextContent('Write the load as 15000 or 15,000');
  });
});

// One-tap 3-Post on 6×6 (accepted mockup 2026-10-20). The cut length follows the picked
// wood, so a 3-Post the one-tap built on the form's 4×4 cut and strutted 4″ long on 6×6.
describe('AddShorePointModal — one-tap 3-Post builds on 6×6 (real card)', () => {
  beforeEach(() => {
    mockCommit.mockClear();
    mockCommitMany.mockClear();
    mockInv = INV;
    mockRecs = [COMBO];
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('T-Shore 48″ on 4×4 @ 50,000 lb → "deploy as 3-Post on 6×6" commits three 6×6 points; the form follows', async () => {
    const user = userEvent.setup();
    await openAndFind(user);
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '50000');
    const add = screen.getByRole('button', { name: 'Add 2 more struts — deploy as 3-Post on 6×6' });
    expect(add.parentElement!.querySelector('.fs-rec-add-note')).toHaveTextContent(
      'Switches header and footer to 6×6: strut 37″, cut 35 1/2″. Deploys all 3 LS 304 from Rescue 2',
    );
    await user.click(add);

    await waitFor(() => expect(mockCommit).toHaveBeenCalledTimes(3));
    const added = (mockCommitMany.mock.calls[0]![0] as Array<{ type: string; shorePoint: ShorePoint }>)
      .filter((e) => e.type === 'ShorePointAdded')
      .map((e) => e.shorePoint);
    expect(added).toHaveLength(3);
    for (const p of added) {
      expect(p.shoreType).toBe('3-post');
      expect(p.groupTotal).toBe(3);
      expect(p.deductions).toEqual({ headerWood: '6x6', footerWood: '6x6', topPlate: 'none', bottomPlate: 'none' });
    }
    // Every member deployed the strut the card checked, with no short-deploy ack
    // (16,667 lb each is within LS 304's 22,000 lb at 37″).
    const deploys = mockCommit.mock.calls.map((c) => c[0]).filter((e) => e.type === 'EquipmentDeployed');
    expect(deploys.map((e) => e.spId).sort()).toEqual(added.map((p) => p.id).sort());
    for (const e of deploys) {
      expect(e.deployedBom[0]).toMatchObject({ role: 'strut', model: 'LS 304', inventoryId: 'inv-1' });
      expect(e.overCapacityAcknowledged).toBeUndefined();
    }

    // The form's controls follow so the officer sees what was built.
    expect(within(screen.getByRole('radiogroup', { name: 'Shore type' })).getByRole('radio', { name: '3-Post' })).toBeChecked();
    for (const name of ['Header wood — required', 'Footer wood — required']) {
      expect(within(screen.getByRole('radiogroup', { name })).getByRole('radio', { name: '6×6' })).toBeChecked();
    }
  });

  it('a 6×6 refit that needs an extension no rig stocks locks the tap — never a Pending or off-book member', async () => {
    // 69″ − 4×4 = 62″ → LS 304 + 24″ (60–74), the 24″ on Rescue 2. On 6×6: 58″ → the
    // re-check re-derives LS 304 + 12″ (48–62), and no rig stocks a 12″ extension → locked.
    mockInv = [...INV, { id: 'inv-x24', type: 'extension', system: 'LongShore', length: 24, apparatus: 'Rescue 2', apparatusId: 'a1', quantity: 4, held: 0, available: 4 }];
    mockRecs = [
      findStrutCombinations(69, 0, 2, mockInv, null, { header: 3.5, sole: 3.5 }).find(
        (c) => c.strut.model === 'LS 304' && c.extensions.join() === '24',
      )!,
    ];
    const onDeployed = vi.fn();
    const user = userEvent.setup();
    render(<AddShorePointModal open onClose={() => {}} onDeployed={onDeployed} />);
    await user.type(screen.getByRole('textbox', { name: 'Feet' }), '5');
    await user.type(screen.getByRole('textbox', { name: 'Inches' }), '9');
    for (const name of ['Header wood — required', 'Footer wood — required']) {
      await user.click(within(screen.getByRole('radiogroup', { name })).getByRole('radio', { name: '4×4' }));
    }
    await user.click(screen.getByRole('button', { name: 'Find Available Struts' }));
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '50000');
    const add = screen.getByRole('button', { name: 'Add 2 more struts — deploy as 3-Post on 6×6' });
    expect(add).toBeDisabled();
    expect(add.nextElementSibling).toHaveTextContent('LS 304 on 6×6 needs a 12″ extension no rig on scene has.');
    await user.click(add);
    expect(onDeployed).not.toHaveBeenCalled();
    expect(mockCommit.mock.calls.filter((c) => c[0].type === 'EquipmentDeployed')).toHaveLength(0);
  });

  it('#540 F1: unchanged set, strut on Truck 3 + the 12″ on Rescue 2 → whole-scene tap stays ENABLED', async () => {
    // 130″ − 4×4 = 123″ → LS 610 + 12″; 6×6 → 119″, same set. The modal's inventory spans
    // every rig, so the cross-truck deploy is legitimate (the sheet's rig-filtered one locks).
    mockInv = [
      { id: 'inv-610', type: 'strut', model: 'LS 610', system: 'LongShore', apparatus: 'Truck 3', apparatusId: 'a3', quantity: 3, held: 0, available: 3 },
      { id: 'inv-x12', type: 'extension', system: 'LongShore', length: 12, apparatus: 'Rescue 2', apparatusId: 'a1', quantity: 2, held: 0, available: 2 },
    ];
    mockRecs = [
      findStrutCombinations(130, 30000, 2, mockInv, null, { header: 3.5, sole: 3.5 }).find(
        (c) => c.strut.model === 'LS 610' && c.extensions.join() === '12',
      )!,
    ];
    const user = userEvent.setup();
    render(<AddShorePointModal open onClose={() => {}} />);
    await user.type(screen.getByRole('textbox', { name: 'Feet' }), '10');
    await user.type(screen.getByRole('textbox', { name: 'Inches' }), '10');
    for (const name of ['Header wood — required', 'Footer wood — required']) {
      await user.click(within(screen.getByRole('radiogroup', { name })).getByRole('radio', { name: '4×4' }));
    }
    await user.click(screen.getByRole('button', { name: 'Find Available Struts' }));
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '30000');
    const add = screen.getByRole('button', { name: 'Add 2 more struts — deploy as 3-Post on 6×6' });
    expect(add).toBeEnabled();
    expect(add.parentElement!.querySelector('.fs-rec-add-note')).toHaveTextContent('Deploys all 3 LS 610 + 12″');
  });
});

// L3 (#537 extras, 2026-10-21): the one-tap moved the form to 3-Post 6×6 BEFORE
// handleDeploy's guards ran, so a stopped tap overwrote the officer's explicit T-Shore /
// 4×4 — and a following Save as Pending wrote the flipped values. The form follows only
// once the points exist.
describe('AddShorePointModal — a failed one-tap leaves the form untouched (L3)', () => {
  beforeEach(() => {
    mockCommit.mockClear();
    mockCommitMany.mockReset().mockResolvedValue({ ok: true });
    mockInv = INV;
    mockRecs = [COMBO];
    Element.prototype.scrollIntoView = vi.fn();
  });

  const expectFormUnchanged = () => {
    expect(within(screen.getByRole('radiogroup', { name: 'Shore type' })).getByRole('radio', { name: 'T-Shore' })).toBeChecked();
    for (const name of ['Header wood — required', 'Footer wood — required']) {
      expect(within(screen.getByRole('radiogroup', { name })).getByRole('radio', { name: '4×4' })).toBeChecked();
    }
  };

  it('the strut left inventory (the "no longer in inventory" guard): error, nothing built, still T-Shore on 4×4', async () => {
    // The card's stock row is gone from the live list (same model, another row stays).
    mockRecs = [{ ...COMBO, strut: { ...COMBO.strut, inventoryId: 'inv-gone' } }];
    const user = userEvent.setup();
    await openAndFind(user);
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '50000');
    await user.click(screen.getByRole('button', { name: 'Add 2 more struts — deploy as 3-Post on 6×6' }));
    expect(await screen.findByText('That strut is no longer in inventory — re-check stock.')).toBeInTheDocument();
    expect(mockCommitMany).not.toHaveBeenCalled();
    expect(mockCommit).not.toHaveBeenCalled();
    expectFormUnchanged();
  });

  it('the shore points could not be created: error, still T-Shore on 4×4', async () => {
    mockCommitMany.mockResolvedValue({ ok: false, reason: 'offline' });
    const user = userEvent.setup();
    await openAndFind(user);
    await user.type(screen.getByRole('textbox', { name: /Estimated load/ }), '50000');
    await user.click(screen.getByRole('button', { name: 'Add 2 more struts — deploy as 3-Post on 6×6' }));
    expect(await screen.findByText('Could not create the shore point — try again.')).toBeInTheDocument();
    expect(mockCommit).not.toHaveBeenCalled();
    expectFormUnchanged();
  });
});
