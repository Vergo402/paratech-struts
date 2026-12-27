// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { slideToCommit } from '@ui/primitives/Slider.testkit';
import { peerCutStore } from '@data/sync';
import { CuttingStation } from './CuttingStation';
import type { ShorePoint, ShorePointStatus } from '@core/schema';
import { cutRecordOf, shorePointReducer } from '@core/shorepoint';

function makeSP(id: string, over: Partial<ShorePoint> = {}): ShorePoint {
  return {
    id,
    opId: 'op-1',
    division: '1',
    shoreType: 't-shore',
    measurementEighths: 388,
    deductions: { headerWood: 'none', footerWood: 'none', topPlate: 'none', bottomPlate: 'none' },
    status: 'cutting' as ShorePointStatus,
    deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    ...over,
  };
}

const noop = vi.fn();

describe('CuttingStation', () => {
  afterEach(() => peerCutStore.reset()); // the badge store is a singleton — don't leak

  it('#404: shows the "N new" peer-cut badge and clears the count on unmount', () => {
    peerCutStore.add(2); // two cuts arrived from another device
    const { unmount } = render(
      <CuttingStation
        queue={[makeSP('a')]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    expect(screen.getByText('2 new')).toBeInTheDocument();
    unmount(); // leaving the station clears it — next visit reflects only new arrivals
    expect(peerCutStore.store.getState().count).toBe(0);
  });

  it('empty queue, nothing sent: shows the upstream-blocked "No cuts queued" empty state (#389)', () => {
    render(
      <CuttingStation
        queue={[]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    expect(screen.getByText('No cuts queued')).toBeInTheDocument();
    expect(screen.getByText(/Cuts arrive when a shore point is moved to Cutting/)).toBeInTheDocument();
  });

  it('empty queue but cuts were sent: shows the "All cuts done" all-clear + the sent tail (#389)', () => {
    render(
      <CuttingStation
        queue={[]}
        sent={[makeSP('a', { label: 'A-1' })]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    expect(screen.getByText('All cuts done')).toBeInTheDocument();
    expect(screen.getByText(/sent to the runner/)).toBeInTheDocument();
    expect(screen.getByText('Sent to runner')).toBeInTheDocument(); // the tail stays visible
  });

  it('renders the queue in the order given, with a live count', () => {
    render(
      <CuttingStation
        queue={[makeSP('a', { label: 'A-1' }), makeSP('b', { label: 'B-2' })]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    // #435: the count numeral is its own mono-stat span, so the text spans elements.
    expect(document.querySelector('.fs-cutstation-count')).toHaveTextContent('2 cuts in queue');
    // The hero+list shows the location subtitle, not the card title; assert the
    // queue order via the data-sp-id the hero (queue head) + up-next rows carry.
    const ids = Array.from(document.querySelectorAll('.fs-cutstation [data-sp-id]')).map((el) =>
      el.getAttribute('data-sp-id'),
    );
    expect(ids).toEqual(['a', 'b']);
  });

  it('singular count copy when one cut is queued', () => {
    render(
      <CuttingStation
        queue={[makeSP('a')]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    expect(document.querySelector('.fs-cutstation-count')).toHaveTextContent('1 cut in queue');
  });

  it('#475: a second cut carrying the same sawId is listed under Up next, not hidden', () => {
    render(
      <CuttingStation
        queue={[makeSP('x', { sawId: 'A' }), makeSP('y', { sawId: 'A' })]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    expect(document.querySelector('.fs-cutstation-count')).toHaveTextContent('2 cuts in queue');
    const upNext = document.querySelector('.fs-cutstation-upnext') as HTMLElement;
    expect(within(upNext).getByText(/Up next/)).toBeInTheDocument();
    expect(upNext.querySelector('.fs-cutstation-upnext-head')).toHaveTextContent(/Up next\s*1/);
    expect(Array.from(upNext.querySelectorAll('[data-sp-id]')).map((el) => el.getAttribute('data-sp-id'))).toEqual(['y']);
    expect(document.querySelector('.fs-cutstation-heroside [data-sp-id="x"]')).not.toBeNull();
  });

  it('Mark Cut Done fires onMarkCutDone for that card', async () => {
    const onMarkCutDone = vi.fn();
    const sp = makeSP('a');
    render(
      <CuttingStation
        queue={[sp]}
        sent={[]}
        onMarkCutDone={onMarkCutDone}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    await slideToCommit('Slide to mark Cut Done');
    expect(onMarkCutDone).toHaveBeenCalledWith(sp);
  });

  it('a cut-done card offers Send to Runner, which fires onSendToRunner', async () => {
    const onSendToRunner = vi.fn();
    const sp = makeSP('a', { cuttingDone: true });
    render(
      <CuttingStation
        queue={[sp]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={onSendToRunner}
        onStepBack={noop}
      />,
    );
    expect(screen.getByText('✓ Cut done')).toBeInTheDocument();
    await slideToCommit('Slide to send to Runner');
    expect(onSendToRunner).toHaveBeenCalledWith(sp);
  });

  it('step-back out of cutting fires onStepBack AND leaves a dismissible red-slash (Principle 10)', async () => {
    const user = userEvent.setup();
    const onStepBack = vi.fn();
    const sp = makeSP('a', { label: 'A-1' });
    render(
      <CuttingStation
        queue={[sp]}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={onStepBack}
      />,
    );
    await slideToCommit('Slide back to Strut Set');
    expect(onStepBack).toHaveBeenCalledWith(sp);
    // The card does not vanish silently — it shows the red-slash until dismissed.
    expect(screen.getByText('Removed from cut list')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Removed from cut list')).not.toBeInTheDocument();
  });

  it('#390: phone multi-saw = pick-your-station screen, then the view locks to that saw', async () => {
    const user = userEvent.setup();
    render(
      <CuttingStation
        queue={[makeSP('a', { sawId: 'A', seq: 22 }), makeSP('b', { sawId: 'B', division: '2', seq: 23 })]}
        saws={['A', 'B']}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
        onClaim={noop}
      />,
    );
    // Screen 1 — the station select: one card per saw, each naming its current cut.
    expect(screen.getByText(/Pick it — you’ll see only your cut/)).toBeInTheDocument();
    const sawACard = screen.getByRole('button', { name: /Saw A.*Shore point number 22/s });
    expect(screen.getByRole('button', { name: /Saw B.*Shore point number 23/s })).toBeInTheDocument();

    // Pick Saw A → screen 2, locked: header says which saw, back control present,
    // Saw B's cut is one muted sentence — not a selectable row.
    await user.click(sawACard);
    expect(screen.getByRole('heading', { name: 'Saw A' })).toBeInTheDocument();
    expect(screen.getByText(/Up next/)).toBeInTheDocument();
    expect(screen.getByText(/Saw B is on its own cut \(#23\) — not in your queue/)).toBeInTheDocument();

    // Back returns to the station select.
    await user.click(screen.getByRole('button', { name: '‹ Stations' }));
    expect(screen.getByText(/Pick it — you’ll see only your cut/)).toBeInTheDocument();
  });

  it('every cut carries its #N, label and post — hero, up-next and the other-saw line', async () => {
    const user = userEvent.setup();
    const props = { sent: [], onMarkCutDone: noop, onClearCutDone: noop, onSendToRunner: noop, onStepBack: noop };
    const leg = (i: number, over: Partial<ShorePoint> = {}) =>
      makeSP(`f${i}`, { seq: 6, label: 'Foxtrot', shoreType: '3-post', groupId: 'g', groupIndex: i, groupTotal: 3, ...over });
    const { container, unmount } = render(
      <CuttingStation {...props} queue={[makeSP('e', { seq: 5, label: 'Echo' }), leg(1), leg(2)]} />,
    );
    const hero = container.querySelector<HTMLElement>('.fs-cutstation-hero')!;
    expect(within(hero).getByText('#5')).toBeInTheDocument();
    expect(within(hero).getByText('Echo')).toBeInTheDocument();
    // #N is shared by a group, so two identical lengths are told apart by the post.
    const rows = [...container.querySelectorAll<HTMLElement>('.fs-cutstation-row')];
    expect(rows.map((r) => r.querySelector('.fs-cutstation-id')?.textContent)).toEqual([
      '#6FoxtrotPOST 1/3',
      '#6FoxtrotPOST 2/3',
    ]);
    unmount();

    render(<CuttingStation {...props} saws={['A', 'B']} onClaim={noop} queue={[makeSP('e', { seq: 5, sawId: 'A' }), leg(2, { sawId: 'B' })]} />);
    await user.click(screen.getByRole('button', { name: /Saw A/ }));
    expect(screen.getByText(/Saw B is on its own cut \(#6, Post 2\/3\) — not in your queue/)).toBeInTheDocument();
  });

  it('a legacy cut with no number, label or group shows no empty identity line', () => {
    const { container } = render(
      <CuttingStation queue={[makeSP('a')]} sent={[]} onMarkCutDone={noop} onClearCutDone={noop} onSendToRunner={noop} onStepBack={noop} />,
    );
    expect(container.querySelector('.fs-cutstation-hero')).not.toBeNull();
    expect(container.querySelector('.fs-cutstation-id')).toBeNull();
  });

  it('#390: a clear saw shows the per-saw all-clear, not a blank card', async () => {
    const user = userEvent.setup();
    // Saw B holds the only cut; Saw A has nothing claimed and nothing waiting.
    render(
      <CuttingStation
        queue={[makeSP('b', { sawId: 'B' })]}
        saws={['A', 'B']}
        sent={[]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
        onClaim={noop}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Saw A/ }));
    expect(screen.getByText('Saw A is clear')).toBeInTheDocument();
    expect(screen.getByText(/stand by for the next shore point/)).toBeInTheDocument();
  });

  it('renders the read-only sent-to-runner tail', () => {
    render(
      <CuttingStation
        queue={[]}
        sent={[makeSP('s', { label: 'S-9', status: 'runner' })]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    const tail = screen.getByText('Sent to runner').closest('.fs-cutstation-sent') as HTMLElement;
    expect(within(tail).getByText('S-9 · T-Shore')).toBeInTheDocument();
    // Read-only: no slide controls on the tail card.
    expect(within(tail).queryByText(/Slide/)).not.toBeInTheDocument();
  });

  // SME-3 (Phase J gate #260) — the hero's promoted number is now clamped at 0 in
  // `cutLengthInches`, so the station must SAY why instead of printing a bare 0″ the
  // saw operator can't act on. Real reducer math throughout; nothing stubbed.
  describe('SME-3 — opening too small for the shore-type wood', () => {
    const hero = () => screen.getByText('Cut length').closest('.fs-cutstation-hero') as HTMLElement;
    const TOO_SMALL = /Opening too small for this header and footer wood — verify measurement/;

    function renderQueue(sp: ShorePoint) {
      render(
        <CuttingStation
          queue={[sp]}
          sent={[]}
          onMarkCutDone={noop}
          onClearCutDone={noop}
          onSendToRunner={noop}
          onStepBack={noop}
        />,
      );
    }

    it('warns (and shows 0″, never a negative) when the raw cut goes below zero', () => {
      // 3-Post, 12″ opening: 12 − 2×5.5 − 1.5 = −0.5 raw → clamped to 0.
      renderQueue(makeSP('a', { shoreType: '3-post', measurementEighths: 96 }));
      expect(within(hero()).getByText(TOO_SMALL)).toBeInTheDocument();
      // The clamp holds at the display layer too: the ONE promoted number reads a
      // plain 0″, never the "−1/2″" MeasurementValue would happily render.
      // (Scoped to the numeral — the math line below it legitimately shows minuses.)
      expect(hero().querySelector('.fs-cutstation-hero-num')).toHaveTextContent(/^0″$/);
    });

    it('warns at the exact 12.5″ break-even — a 0″ cut is as unactionable as a negative', () => {
      renderQueue(makeSP('b', { shoreType: '3-post', measurementEighths: 100 }));
      expect(within(hero()).getByText(TOO_SMALL)).toBeInTheDocument();
    });

    it('does NOT warn one eighth above break-even — the boundary is not off by one', () => {
      // 12.625 − 12.5 = 0.125: a real, if tiny, cut.
      renderQueue(makeSP('c', { shoreType: '3-post', measurementEighths: 101 }));
      expect(within(hero()).queryByText(TOO_SMALL)).toBeNull();
    });

    it('a normal cut carries no warning', () => {
      renderQueue(makeSP('d')); // T-Shore at 48.5″ — the file default
      expect(screen.queryByText(/Opening too small/)).toBeNull();
    });

    it('a clean hero with no verdict threaded carries NO chip row at all (SME-1 pixel-identity)', () => {
      // The hero gained a capacity chip above the too-small one; both are absent on a
      // healthy cut, so a clean hero renders exactly what it rendered before either
      // shipped. Counting rows (not matching text) is what makes this a real pin.
      renderQueue(makeSP('e'));
      expect(hero().querySelectorAll('.fs-spc-flag-row')).toHaveLength(0);
    });
  });
});

// Alex 2026-10-17 (accepted mockups): the cut follows the header + footer wood picked
// at creation. Real reducer math — the manual's own Stairwell B point (T-Shore, 54″).
describe('CuttingStation — the cut follows the picked wood', () => {
  const hero = () => screen.getByText('Cut length').closest('.fs-cutstation-hero') as HTMLElement;
  const num = () => hero().querySelector('.fs-cutstation-hero-num');
  const math = () => hero().querySelector('.fs-cutstation-hero-math');
  const wood = (headerWood: 'none' | '4x4' | '6x6', footerWood: 'none' | '4x4' | '6x6') =>
    makeSP('w', { measurementEighths: 54 * 8, deductions: { headerWood, footerWood, topPlate: 'none', bottomPlate: 'none' } });
  const renderQueue = (sp: ShorePoint) =>
    render(
      <CuttingStation queue={[sp]} sent={[]} onMarkCutDone={noop} onClearCutDone={noop} onSendToRunner={noop} onStepBack={noop} />,
    );

  it('6×6 picked → cuts for 6×6, with no warning chip', () => {
    renderQueue(wood('6x6', '6x6'));
    expect(num()).toHaveTextContent('41 1/2″');
    expect(math()).toHaveTextContent('Opening 54″ − 6×6 header + footer − 1½″ wedge');
    expect(hero().querySelector('.fs-spc-flag-row')).toBeNull();
  });

  it('a mixed pick names each side', () => {
    renderQueue(wood('6x6', '4x4'));
    expect(num()).toHaveTextContent('43 1/2″');
    expect(math()).toHaveTextContent('Opening 54″ − 6×6 header − 4×4 footer − 1½″ wedge');
  });

  it('a legacy point with no wood falls back to the standard and says so', () => {
    renderQueue(wood('none', 'none'));
    expect(num()).toHaveTextContent('45 1/2″');
    expect(math()).toHaveTextContent('Opening 54″ − 4×4 header + footer (standard, none picked) − 1½″ wedge');
  });
});

// Re-cut flag (Alex 2026-10-20, accepted mockup "3 · Cut piece flagged"): the piece was
// cut at 45½″ on 4×4, then a mate's wood edit moved this leg to 6×6 (41½″). Real reducer
// math + the real Mark Cut Done fold, so "re-cut clears it" is the actual round trip.
describe('CuttingStation — re-cut flag', () => {
  const W4 = { headerWood: '4x4', footerWood: '4x4', topPlate: 'none', bottomPlate: 'none' } as const;
  const W6 = { ...W4, headerWood: '6x6', footerWood: '6x6' } as const;
  const R4 = { eighths: 45.5 * 8, headerWood: '4x4', footerWood: '4x4' } as const;
  const hero = () => screen.getByText('Cut length').closest('.fs-cutstation-hero') as HTMLElement;
  const chip = () => hero().querySelector('.fs-spc-flag--warning');
  const station = (sp: ShorePoint, handlers: Partial<Record<'onMarkCutDone' | 'onSendToRunner' | 'onClearCutDone' | 'onStepBack', (sp: ShorePoint) => void>> = {}) => (
    <CuttingStation
      queue={[sp]}
      sent={[]}
      onMarkCutDone={handlers.onMarkCutDone ?? noop}
      onClearCutDone={handlers.onClearCutDone ?? noop}
      onSendToRunner={handlers.onSendToRunner ?? noop}
      onStepBack={handlers.onStepBack ?? noop}
    />
  );
  // The board's Mark Cut Done commit, folded through the real reducer.
  const markCutDone = (sp: ShorePoint): ShorePoint =>
    shorePointReducer(sp, {
      type: 'ShorePointEdited', id: 'e', opId: 'op-1', at: 1, by: 't', spId: sp.id,
      patch: { cuttingDone: true, cutRecord: cutRecordOf(sp) },
    });
  const flagged = () =>
    makeSP('r', { measurementEighths: 54 * 8, deductions: W6, cuttingDone: true, cutRecord: R4 });

  it('a flagged leg already sent to the runner shows in the read-only tail with no slide (#537 extras)', () => {
    render(
      <CuttingStation
        queue={[]}
        sent={[{ ...flagged(), status: 'runner', cuttingStartedAt: 100 }]}
        onMarkCutDone={noop}
        onClearCutDone={noop}
        onSendToRunner={noop}
        onStepBack={noop}
      />,
    );
    const tail = screen.getByText('Sent to runner').closest('.fs-cutstation-sent') as HTMLElement;
    expect(within(tail).queryByText(/Slide/)).not.toBeInTheDocument();
    expect(tail.querySelector('.fs-slide')).toBeNull();
  });

  it('shows the amber chip with what was cut vs. now, and Re-cut Done takes the primary slide', () => {
    render(station(flagged()));
    expect(chip()).toHaveAttribute('role', 'status');
    expect(chip()?.closest('.fs-spc-flag-row')).not.toBeNull();
    expect(chip()).toHaveTextContent(
      '⚠ Cut length changed after Cut Done: was 45 1/2″ on 4×4, now 41 1/2″ on 6×6. Re-cut.',
    );
    expect(screen.getByText('Slide to mark Re-cut Done')).toBeInTheDocument();
    expect(screen.queryByText('Slide to send to Runner')).not.toBeInTheDocument(); // withheld until re-cut
    expect(screen.getByText('Slide back — clear Cut Done')).toBeInTheDocument();
    expect(screen.queryByText('✓ Cut done')).not.toBeInTheDocument(); // the mockup drops it while flagged
  });

  it('a mixed pick reads header / footer in the chip', () => {
    render(station(makeSP('m', { measurementEighths: 54 * 8, deductions: { ...W4, headerWood: '6x6' }, cuttingDone: true, cutRecord: R4 })));
    expect(chip()).toHaveTextContent('was 45 1/2″ on 4×4, now 43 1/2″ on 6×6 / 4×4. Re-cut.');
  });

  it('sliding Re-cut Done re-records the new length and the chip clears (cuttingDone stays true)', async () => {
    let sp = flagged();
    const onMarkCutDone = vi.fn((p: ShorePoint) => {
      sp = markCutDone(p);
    });
    const { rerender } = render(station(sp, { onMarkCutDone }));
    await slideToCommit('Slide to mark Re-cut Done');
    expect(onMarkCutDone).toHaveBeenCalledTimes(1);
    expect(sp.cuttingDone).toBe(true);
    expect(sp.cutRecord).toEqual({ eighths: 41.5 * 8, headerWood: '6x6', footerWood: '6x6' });
    rerender(station(sp, { onMarkCutDone }));
    expect(chip()).toBeNull();
    expect(screen.getByText('✓ Cut done')).toBeInTheDocument();
    expect(screen.getByText('Slide to send to Runner')).toBeInTheDocument();
  });

  it('clearing Cut Done clears it too', () => {
    const cleared = shorePointReducer(flagged(), {
      type: 'ShorePointEdited', id: 'e', opId: 'op-1', at: 1, by: 't', spId: 'r', patch: { cuttingDone: false },
    });
    render(station(cleared));
    expect(chip()).toBeNull();
    expect(screen.getByText('Slide back to Strut Set')).toBeInTheDocument();
  });

  it('no record (cut before this shipped) or an unchanged length → no chip', () => {
    const { unmount } = render(station(makeSP('o', { measurementEighths: 54 * 8, deductions: W6, cuttingDone: true })));
    expect(chip()).toBeNull();
    expect(screen.getByText('Slide to send to Runner')).toBeInTheDocument();
    unmount();
    render(station(markCutDone(makeSP('u', { measurementEighths: 54 * 8, deductions: W4 }))));
    expect(chip()).toBeNull();
    expect(screen.getByText('✓ Cut done')).toBeInTheDocument();
  });
});
