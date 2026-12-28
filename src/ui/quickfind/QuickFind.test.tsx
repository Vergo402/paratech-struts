// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { clearQuickFindInputs } from '@ui/hooks';
import type { Operation } from '@core/schema';
import { QuickFind } from './QuickFind';
import { takeShorePointSeed } from './handoff';

const mockNavigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mockNavigate }));
const mockOperation = vi.fn((): Pick<Operation, 'status'> | null => null);
vi.mock('@ui/hooks', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOperation: () => mockOperation(),
}));

// Calculator cards (#433) carry no deduction ledger — the shared math lives once
// in the sheet's stat strip — so count cards by their root class instead.
const cardCount = () => document.querySelectorAll('.fs-rec').length;
const feetField = () => screen.getByRole('textbox', { name: 'Feet' });
const inchesField = () => screen.getByRole('textbox', { name: 'Inches' });

// 30" (2 ft 6 in) — a span where LongShore (gold), AcmeThread (grey) and
// LockStroke all fit, so the system filter has something to narrow.
async function enter30in(user: ReturnType<typeof userEvent.setup>) {
  await user.type(feetField(), '2');
  await user.type(inchesField(), '6');
}

beforeEach(() => {
  clearQuickFindInputs(); // kept between mounts on purpose, so empty it between tests
  mockNavigate.mockClear();
  mockOperation.mockReturnValue(null);
});

describe('QuickFind', () => {
  it('shows no result cards until Find Struts is tapped, then computes', async () => {
    const user = userEvent.setup();
    render(<QuickFind />);
    await enter30in(user);
    expect(cardCount()).toBe(0); // measurement entered, but not searched yet
    await user.click(screen.getByRole('button', { name: 'Find Struts' }));
    expect(cardCount()).toBeGreaterThan(0);
  });

  it('narrows results to the selected system (client-side filter)', async () => {
    const user = userEvent.setup();
    render(<QuickFind />);
    await enter30in(user);
    await user.click(screen.getByRole('button', { name: 'Find Struts' }));
    const all = cardCount();
    expect(all).toBeGreaterThan(0);
    // Keep only Acme thread (AcmeThread) — LongShore + LockStroke cards drop out.
    await user.click(screen.getByRole('button', { name: 'Acme thread' }));
    const greyOnly = cardCount();
    expect(greyOnly).toBeGreaterThan(0);
    expect(greyOnly).toBeLessThan(all);
  });
});

const loadField = () => screen.getByRole('textbox', { name: /Estimated load/ });
const findButton = () => screen.getByRole('button', { name: 'Find Struts' });
const rows = () => [...document.querySelectorAll('.fs-qf-row')];

describe('QuickFind — #577', () => {
  async function search(user: ReturnType<typeof userEvent.setup>, feet: string, inches: string, load: string) {
    render(<QuickFind />);
    await user.type(feetField(), feet);
    if (inches) await user.type(inchesField(), inches);
    if (load) await user.type(loadField(), load);
    await user.click(findButton());
  }

  it('15,000 works; 15,00 and 1,500,000 are refused with the true reason', async () => {
    const user = userEvent.setup();
    render(<QuickFind />);
    await enter30in(user);
    await user.type(loadField(), '15,000');
    expect(findButton()).toBeEnabled();
    await user.clear(loadField());
    await user.type(loadField(), '15,00');
    expect(findButton()).toBeDisabled();
    expect(screen.getByText('Write the load as 15000 or 15,000')).toBeInTheDocument();
    await user.clear(loadField());
    await user.type(loadField(), '1,500,000');
    expect(screen.getByText('Load must be between 0 and 500,000 lbs')).toBeInTheDocument();
  });

  it('counts who carries the load, and gives each short row its own strut count', async () => {
    const user = userEvent.setup();
    await search(user, '6', '6', '15,000');
    expect(screen.getByRole('dialog', { name: '3 carry this load 12 need more struts for this load' })).toBeInTheDocument();
    expect(cardCount()).toBe(3); // only the clean cards stay full size
    expect(document.querySelector('.fs-rec .fs-rec-fit--no')).toBeNull();
    expect(rows()).toHaveLength(12);
    expect(screen.getAllByText('A single strut is not enough')).toHaveLength(1);
    for (const row of rows()) {
      expect(row).toHaveTextContent(/×2.*Rated [\d,]+ lb\. Double-T: 7,500 lbs each/);
      expect(row).toHaveTextContent('Planning aid, not an engineering certification.');
    }
  });

  it('4 struts or more: the row says to plan more sets, and the engineering advice stays', async () => {
    const user = userEvent.setup();
    await search(user, '6', '6', '45000');
    expect(rows().some((r) => /×3.*3-Post: 15,000 lbs each/.test(r.textContent!))).toBe(true);
    expect(rows().some((r) => /×4.*4 struts: plan more shore sets/.test(r.textContent!))).toBe(true);
    expect(screen.getByText(/consult rescue engineering/)).toBeInTheDocument();
  });

  it('unrated struts share one warning and one check box', async () => {
    const user = userEvent.setup();
    await search(user, '17', '', '');
    expect(screen.getByRole('dialog', { name: '4 reach, all unrated' })).toBeInTheDocument();
    expect(rows()).toHaveLength(4);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    await user.click(screen.getByRole('checkbox', { name: 'Team acknowledges the unrated zone' }));
    expect(screen.getByRole('alert')).toBeInTheDocument(); // acknowledged, still on screen
    // Another result set is another risk: the check box is empty again.
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.type(inchesField(), '6');
    await user.click(findButton());
    expect(screen.getByRole('checkbox', { name: 'Team acknowledges the unrated zone' })).not.toBeChecked();
  });

  it('says "none taken" only when no deduction is taken', async () => {
    const user = userEvent.setup();
    await search(user, '6', '6', '');
    expect(screen.getByText('none taken')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: /^Deductions/ }));
    await user.click(screen.getAllByRole('radio', { name: '4×4' })[0]!);
    await user.click(findButton());
    expect(screen.queryByText('none taken')).toBeNull();
    expect(screen.getByText('Header wood 4×4')).toBeInTheDocument();
  });

  it('keeps the entries when the screen closes and opens; Clear all empties every box', async () => {
    const user = userEvent.setup();
    const first = render(<QuickFind />);
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull(); // nothing to clear
    await user.type(feetField(), '6');
    await user.type(loadField(), '15,000');
    first.unmount();
    render(<QuickFind />);
    expect(feetField()).toHaveValue('6');
    expect(loadField()).toHaveValue('15,000');
    await user.clear(loadField());
    await user.type(inchesField(), '6.3'); // cannot be read: commits "no measurement"
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    for (const box of [feetField(), inchesField(), loadField()]) expect(box).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('a result starts a shore point only during an active operation, with opening and load only', async () => {
    const user = userEvent.setup();
    const view = render(<QuickFind />);
    await user.type(feetField(), '6');
    await user.type(inchesField(), '6');
    await user.type(loadField(), '15,000');
    await user.click(findButton());
    expect(screen.queryByRole('button', { name: /^Start a shore point/ })).toBeNull();
    mockOperation.mockReturnValue({ status: 'active' });
    view.rerender(<QuickFind />);
    await user.click(screen.getByRole('button', { name: 'Start a shore point: 78″, 15,000 lbs' }));
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/operations' });
    expect(takeShorePointSeed()).toEqual({ measurementEighths: 624, estimatedLoad: '15,000', platesPicked: false });
    expect(takeShorePointSeed()).toBeNull(); // one shot
  });

  it.each(['Top plate', 'Bottom plate'])('the hand-off says that a picked %s stays behind', async (slot) => {
    const user = userEvent.setup();
    mockOperation.mockReturnValue({ status: 'active' });
    render(<QuickFind />);
    await user.type(feetField(), '6');
    await user.click(screen.getByRole('button', { name: /^Deductions/ }));
    await user.click(screen.getByRole('button', { name: new RegExp(slot) }));
    fireEvent.click(screen.getByRole('option', { name: /6" Rigid Base/ }));
    await user.click(findButton());
    await user.click(screen.getByRole('button', { name: /^Start a shore point/ }));
    expect(takeShorePointSeed()).toEqual({ measurementEighths: 576, estimatedLoad: '', platesPicked: true });
  });
});
