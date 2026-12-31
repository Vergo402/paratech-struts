// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { getSlide, slideToCommit } from '@ui/primitives/Slider.testkit';
import { applyCuttingFields, deployedCapacityFlag } from '@core/shorepoint';
import { ShorePointCard } from './ShorePointCard';
import type { ShorePoint } from '@core/schema';

function makeSP(over: Partial<ShorePoint> = {}): ShorePoint {
  return {
    id: 'sp-1',
    opId: 'op-1',
    division: '1',
    shoreType: 't-shore',
    measurementEighths: 388, // 48 1/2″
    deductions: { headerWood: 'none', footerWood: 'none', topPlate: 'none', bottomPlate: 'none' },
    status: 'pending',
    ...over,
  };
}

// The quiet value line's full text (unified anatomy, Alex 2026-07-03) — a
// de-emphasized "model · length" line, or just the length when no strut is on it
// (pending, or the Cutting Station where it's the cut length alone). No per-phase
// label anymore; e.g. "LS 203 · 48 1/2″" or "48 1/2″".
function valueLineText(): string {
  return (document.querySelector('.fs-spc-value')?.textContent ?? '').trim();
}

describe('ShorePointCard', () => {
  it('unified anatomy: LOCATION is the headline, label · type the subline, status is the stripe', () => {
    render(<ShorePointCard shorePoint={makeSP({ area: 'NW corner', label: 'B-2' })} />);
    // Location leads (the focus); label · type rides the secondary line (Alex 2026-07-03).
    expect(screen.getByText('Div 1 · NW corner')).toHaveClass('fs-spc-title');
    expect(screen.getByText('B-2 · T-Shore')).toHaveClass('fs-spc-where');
    // No status chip — the left stripe carries status; the lane/divider header carries its text.
    expect(screen.queryByText('Pending Equipment')).not.toBeInTheDocument();
  });

  it('headline falls back to the bare division; subline is the bare type when unlabeled', () => {
    render(<ShorePointCard shorePoint={makeSP()} />);
    expect(screen.getByText('Div 1')).toHaveClass('fs-spc-title');
    expect(screen.getByText('T-Shore')).toHaveClass('fs-spc-where');
  });

  it('shows the group badge only when grouped', () => {
    const { rerender } = render(
      <ShorePointCard shorePoint={makeSP({ shoreType: '3-post', groupId: 'g', groupIndex: 2, groupTotal: 3 })} />,
    );
    expect(screen.getByText('POST 2/3')).toBeInTheDocument();
    rerender(<ShorePointCard shorePoint={makeSP()} />);
    expect(screen.queryByText(/POST \d+\/\d+/)).not.toBeInTheDocument();
  });

  it('pending: shows the Assign Equipment action; no reason line when unset', () => {
    render(<ShorePointCard shorePoint={makeSP()} />);
    expect(screen.getByRole('button', { name: 'Assign Equipment' })).toBeInTheDocument();
    expect(screen.queryByText(/No matching strut/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Waiting for inventory/)).not.toBeInTheDocument();
    // Pending carries no strut model on the value line — just the required length.
    expect(valueLineText()).toBe('48 1/2″opening');
    expect(document.querySelector('.fs-spc-value-model')).toBeNull();
  });

  it('shows the assigned resource as the top-right pill, not on the location line', () => {
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          area: 'West',
          assignedResource: 'Rescue 2',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Engine 1', inventoryId: 'inv-1' }],
        })}
      />,
    );
    // Assigned apparatus is the top-right pill now (Alex 2026-07-03) — the location
    // line stays Building · Div · Side · Unit; the source rig (Engine 1) is in Details.
    expect(screen.getByText('Rescue 2')).toHaveClass('fs-spc-appar');
    expect(screen.getByText('Div 1 · West')).toHaveClass('fs-spc-title');
    expect(screen.queryByText('Engine 1')).not.toBeInTheDocument();
  });

  it('pending: surfaces both pendingReason copies when set', () => {
    // The copy now rides the waiting callout (S12 §1.1) — both the title and the
    // verbatim PENDING_REASON_COPY description share a substring, so assert the
    // full unique string to disambiguate (the title split is covered below).
    const { rerender } = render(<ShorePointCard shorePoint={makeSP({ pendingReason: 'no-match' })} />);
    expect(
      screen.getByText('Nothing fits this opening'),
    ).toBeInTheDocument();
    rerender(<ShorePointCard shorePoint={makeSP({ pendingReason: 'no-inventory' })} />);
    // A no-inventory wait now NAMES the strut(s) that fit (issue: "doesn't tell you
    // what equipment you're waiting for") instead of the generic stock copy.
    expect(screen.getByText(/Needs .+ — none on scene/)).toBeInTheDocument();
  });

  it('waiting PRESENTATION: pending+reason shows the amber Waiting badge + is-waiting hooks', () => {
    const { rerender } = render(<ShorePointCard shorePoint={makeSP({ pendingReason: 'no-inventory' })} />);
    // The badge presents "Waiting" (amber); the operational status stays pending.
    expect(screen.getByText('Waiting')).toHaveClass('fs-badge--status', 'is-waiting');
    expect(screen.queryByText('Pending Equipment')).not.toBeInTheDocument();
    // The card carries BOTH hooks — is-pending (lifecycle) + is-waiting (presentation).
    const card = document.querySelector('.fs-spc')!;
    expect(card.className).toContain('is-pending');
    expect(card.className).toContain('is-waiting');
    // A reasonless pending card presents normally — no Waiting badge, no is-waiting hook.
    rerender(<ShorePointCard shorePoint={makeSP()} />);
    expect(screen.queryByText('Waiting')).not.toBeInTheDocument();
    expect(document.querySelector('.fs-spc')!.className).not.toContain('is-waiting');
  });

  it('active draws the accent focus border class; caption renders under the controls', () => {
    render(
      <ShorePointCard
        shorePoint={makeSP({ status: 'process', deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }] })}
        active
        caption="Slide commits; reverse is always available — no timed undo."
      />,
    );
    expect(document.querySelector('.fs-spc')!.className).toContain('is-active');
    const caption = screen.getByText('Slide commits; reverse is always available — no timed undo.');
    expect(caption).toHaveClass('fs-spc-caption');
  });

  it('pending: tap-to-expand reveals Edit and Delete, and the callbacks fire', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const sp = makeSP();
    render(<ShorePointCard shorePoint={sp} onEdit={onEdit} onDelete={onDelete} />);

    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    const head = screen.getByRole('button', { expanded: false });
    await user.click(head);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onEdit).toHaveBeenCalledWith(sp);
    expect(onDelete).toHaveBeenCalledWith(sp);
  });

  it('the stripe is a labeled button on pending and fires onAssignEquipment', async () => {
    const user = userEvent.setup();
    const onAssign = vi.fn();
    const sp = makeSP();
    render(<ShorePointCard shorePoint={sp} onAssignEquipment={onAssign} />);
    await user.click(screen.getByRole('button', { name: 'Assign equipment' }));
    expect(onAssign).toHaveBeenCalledWith(sp);
  });

  it('non-pending: shows the deployed strut in the bar and no pending actions', () => {
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
      />,
    );
    // The strut identity rides the quiet value line (model · length); the source
    // rig moved entirely to Details (not on the card face).
    expect(valueLineText()).toBe('48 1/2″openingLS 203');
    expect(screen.queryByText('Rescue 2')).not.toBeInTheDocument();
    // No pending-only actions — the slide stack owns the card now (#221).
    expect(screen.queryByRole('button', { name: 'Assign Equipment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign equipment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  // ---- S12 card restyle: value shelf, waiting callout, hazard, removed ----

  it('value line: quiet model·length, no per-phase label (unified anatomy)', () => {
    const { rerender } = render(<ShorePointCard shorePoint={makeSP()} />);
    // Pending: no strut yet — just the required strut length (48½″), no label.
    expect(valueLineText()).toBe('48 1/2″opening');
    expect(screen.queryByText('Strut system')).not.toBeInTheDocument();
    rerender(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
      />,
    );
    // Deployed: hero number + phase label + quiet model suffix (#432 anatomy v2).
    expect(valueLineText()).toBe('48 1/2″openingLS 203');
  });

  it('value line: strut set still reads the RAW opening (no deductions) + the deployed strut', () => {
    // #485 (Alex 2026-10-09): until cutting, the shelf shows what the crew measured.
    // 4×4 header + 4×4 footer would deduct 7″, but the shelf stays at raw 48½″ (388
    // eighths) — the deducted number lives in the Details ledger, not the card face.
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'strutset',
          estimatedLoad: 2000,
          deductions: { headerWood: '4x4', footerWood: '4x4', topPlate: 'none', bottomPlate: 'none' },
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
      />,
    );
    expect(valueLineText()).toBe('48 1/2″openingLS 203');
  });

  it('value line: cutting reads the WOOD cut length alone (no strut model)', () => {
    // 388 eighths = 48 1/2″. The cut length (#361) deducts the SHORE-TYPE lumber
    // (T-Shore → 4×4 + 4×4 = 7″) AND a flat 1.5″ wedge, NO plates:
    // floor((48.5 − 7 − 1.5) × 8)/8 = 40″ = 320 eighths. Differs from the 41½″
    // strut effective length by the wedge.
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'cutting',
          deductions: { headerWood: '4x4', footerWood: '4x4', topPlate: 'none', bottomPlate: 'none' },
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
      />,
    );
    // The Cutting Station needs the cut length alone — no strut model on the line.
    expect(valueLineText()).toBe('40″cut');
    expect(document.querySelector('.fs-spc-value-model')).toBeNull();
  });

  it('value line: secured reads the WOOD cut length + the strut (#361 supersedes SF-1)', () => {
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'secured',
          deductions: { headerWood: '4x4', footerWood: '4x4', topPlate: 'none', bottomPlate: 'none' },
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
      />,
    );
    // The wood was SET at its cut length — shore-type lumber + 1.5″ wedge, no
    // plates (#361): 40″, not the 41½″ strut effective length. Secured still carries
    // the strut model (only cutting drops it).
    expect(valueLineText()).toBe('40″cutLS 203');
  });

  it('waiting callout: title + reason copy for both pending reasons', () => {
    const { rerender } = render(<ShorePointCard shorePoint={makeSP({ pendingReason: 'no-inventory' })} />);
    expect(screen.getByText('Waiting for inventory')).toBeInTheDocument();
    // no-inventory names the needed strut(s); no-match keeps its verbatim copy.
    expect(screen.getByText(/Needs .+ — none on scene/)).toBeInTheDocument();
    rerender(<ShorePointCard shorePoint={makeSP({ pendingReason: 'no-match' })} />);
    expect(screen.getByText('No matching strut')).toBeInTheDocument();
    expect(
      screen.getByText('Nothing fits this opening'),
    ).toBeInTheDocument();
    // The Assign action survives the callout (the "No equipment assigned" line was
    // dropped in the card compaction).
    expect(screen.getByRole('button', { name: 'Assign Equipment' })).toBeInTheDocument();
  });

  it('hazard: renders the severity-typed badge on its own row, above the value shelf (#501)', () => {
    const { container } = render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        hazard="high"
      />,
    );
    const badge = container.querySelector('.fs-spc-hazard');
    expect(badge).not.toBeNull();
    // Severity carried by the WORD (one-tone red; Alex 2026-06-29) — the sentence form.
    expect(badge?.textContent).toBe('⚠ HIGH hazard in area');
    // Own row under the header, NOT a pill in the meta cluster.
    expect(badge?.closest('.fs-spc-meta')).toBeNull();
    // Document order: header → badge → value shelf (directly under the header).
    const head = container.querySelector('.fs-spc-head');
    const shelf = container.querySelector('.fs-spc-value');
    expect(head).not.toBeNull();
    expect(shelf).not.toBeNull();
    expect(head!.compareDocumentPosition(badge!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      badge!.compareDocumentPosition(shelf!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('pending: an arrow on the title shows that it opens Edit and Delete (#581)', async () => {
    const { container, rerender } = render(<ShorePointCard shorePoint={makeSP({ status: 'pending' })} />);
    const head = container.querySelector('button.fs-spc-head')!;
    expect(head.querySelector('.fs-spc-chev--toggle')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    await userEvent.click(head.querySelector('.fs-spc-chev--toggle')!);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    // The archive card does not open, so it must not show the cue.
    rerender(<ShorePointCard shorePoint={makeSP({ status: 'pending' })} readOnly />);
    expect(container.querySelector('.fs-spc-chev--toggle')).toBeNull();
  });

  it('hazard: no badge when the prop is omitted', () => {
    const { container } = render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
      />,
    );
    expect(container.querySelector('.fs-spc-hazard')).toBeNull();
  });

  it('removed: shows the slash chip, drops the slides and the Assign action', () => {
    const { container } = render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        onAdvance={vi.fn()}
        onStepBack={vi.fn()}
        removed
      />,
    );
    expect(screen.getByText('Removed from cut list')).toBeInTheDocument();
    expect(container.querySelector('.fs-spc-slash')).not.toBeNull();
    // The slide stack is suppressed while removed.
    expect(screen.queryByText('Slide to set Strut Set')).not.toBeInTheDocument();
    expect(screen.queryByText('Slide back to Pending Equipment')).not.toBeInTheDocument();
    // A removed pending point shows neither the Assign action nor the stripe button.
    expect(screen.queryByRole('button', { name: 'Assign Equipment' })).not.toBeInTheDocument();
  });

  it('removed (pending): the Assign Equipment action is suppressed', () => {
    render(<ShorePointCard shorePoint={makeSP()} onAssignEquipment={vi.fn()} removed />);
    expect(screen.getByText('Removed from cut list')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign Equipment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign equipment' })).not.toBeInTheDocument();
  });

  it('process: advance + step-back slides commit through the gesture — no button twins (ADR-026)', async () => {
    const onAdvance = vi.fn();
    const onStepBack = vi.fn();
    const sp = makeSP({
      status: 'process',
      deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    });
    render(<ShorePointCard shorePoint={sp} onAdvance={onAdvance} onStepBack={onStepBack} />);

    expect(screen.getByText('Slide to set Strut Set')).toBeInTheDocument();
    expect(screen.getByText('Slide back to Pending Equipment')).toBeInTheDocument();
    // The slide gesture is the ONLY status commit path — no Advance/Step-back buttons.
    expect(screen.queryByRole('button', { name: /Advance|Step back/ })).toBeNull();
    await slideToCommit('Slide to set Strut Set');
    expect(onAdvance).toHaveBeenCalledWith(sp);
    await slideToCommit('Slide back to Pending Equipment');
    expect(onStepBack).toHaveBeenCalledWith(sp);
  });

  it('readOnly (#238 archive): suppresses every interactive affordance, keeps the content', () => {
    // A deployed process card with slides + the apparatus + the value shelf.
    const { rerender } = render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          label: 'B-2',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        readOnly
      />,
    );
    // No slides, no stripe button.
    expect(screen.queryByText('Slide to set Strut Set')).not.toBeInTheDocument();
    expect(screen.queryByText('Slide back to Pending Equipment')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign equipment' })).toBeNull();
    // Presentational content stays — label · type subline + the quiet model · length line.
    expect(screen.getByText('B-2 · T-Shore')).toBeInTheDocument();
    expect(valueLineText()).toBe('48 1/2″openingLS 203');

    // Pending readOnly: no Assign button / Edit / Delete.
    rerender(<ShorePointCard shorePoint={makeSP({ status: 'pending' })} readOnly />);
    expect(screen.queryByRole('button', { name: 'Assign Equipment' })).toBeNull();

    // Secured readOnly: no Remove & Return button, no step-back slide.
    rerender(
      <ShorePointCard
        shorePoint={makeSP({ status: 'secured', deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }] })}
        readOnly
      />,
    );
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
    expect(screen.queryByText('Slide back to Runner')).not.toBeInTheDocument();
  });

  it('process: the group gate disables advance with its visible reason; step-back stays live', async () => {
    const onAdvance = vi.fn();
    const onStepBack = vi.fn();
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'process',
          shoreType: '3-post', // a group of 3 = one physical 3-Post shore (KB-7)
          groupId: 'g',
          groupIndex: 1,
          groupTotal: 3,
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        onAdvance={onAdvance}
        onStepBack={onStepBack}
        advanceDisabledReason="Waiting on group — 2 of 3 still Pending"
      />,
    );
    const advance = getSlide('Slide to set Strut Set');
    expect(advance).toHaveClass('fs-slide--disabled');
    // The gate reason survives the button removal — visible under the track.
    expect(screen.getByText('Waiting on group — 2 of 3 still Pending')).toBeInTheDocument();
    await slideToCommit(advance);
    expect(onAdvance).not.toHaveBeenCalled();
    await slideToCommit('Slide back to Pending Equipment');
    expect(onStepBack).toHaveBeenCalled();
  });

  it('strutset: advance → Cutting + step-back slides both commit through the gesture (#222)', async () => {
    const onAdvance = vi.fn();
    const onStepBack = vi.fn();
    const sp = makeSP({
      status: 'strutset',
      deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    });
    render(<ShorePointCard shorePoint={sp} onAdvance={onAdvance} onStepBack={onStepBack} />);
    expect(screen.getByText('Slide to send to Cutting Station')).toBeInTheDocument();
    expect(screen.getByText('Slide back to Equipment Assigned')).toBeInTheDocument();
    await slideToCommit('Slide to send to Cutting Station');
    expect(onAdvance).toHaveBeenCalledWith(sp);
    await slideToCommit('Slide back to Equipment Assigned');
    expect(onStepBack).toHaveBeenCalledWith(sp);
  });

  it('cutting on the BOARD (no cuttingStation): read-only — the cutter works the station', () => {
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'cutting',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        onAdvance={vi.fn()}
        onStepBack={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Slide/)).not.toBeInTheDocument();
  });

  it('Cutting Station — not cut done: Mark Cut Done + step-back-to-Strut-Set slides commit', async () => {
    const onMarkCutDone = vi.fn();
    const onStepBack = vi.fn();
    const sp = makeSP({
      status: 'cutting',
      deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    });
    render(
      <ShorePointCard shorePoint={sp} cuttingStation onMarkCutDone={onMarkCutDone} onStepBack={onStepBack} />,
    );
    expect(screen.queryByText('✓ Cut done')).not.toBeInTheDocument();
    await slideToCommit('Slide to mark Cut Done');
    expect(onMarkCutDone).toHaveBeenCalledWith(sp);
    await slideToCommit('Slide back to Strut Set');
    expect(onStepBack).toHaveBeenCalledWith(sp);
  });

  it('Cutting Station — cut done: shows the marker, Send to Runner + clear-cut-done slides commit', async () => {
    const onAdvance = vi.fn();
    const onClearCutDone = vi.fn();
    const sp = makeSP({
      status: 'cutting',
      cuttingDone: true,
      deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    });
    render(
      <ShorePointCard shorePoint={sp} cuttingStation onAdvance={onAdvance} onClearCutDone={onClearCutDone} />,
    );
    expect(screen.getByText('✓ Cut done')).toBeInTheDocument();
    await slideToCommit('Slide to send to Runner');
    expect(onAdvance).toHaveBeenCalledWith(sp);
    await slideToCommit('Slide back — clear Cut Done');
    expect(onClearCutDone).toHaveBeenCalledWith(sp);
  });

  it('Runner on the BOARD (#223): advance → Wood Shore Secured + step-back → Cutting Station both commit', async () => {
    const onAdvance = vi.fn();
    const onStepBack = vi.fn();
    const sp = makeSP({
      status: 'runner',
      deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    });
    render(<ShorePointCard shorePoint={sp} onAdvance={onAdvance} onStepBack={onStepBack} />);
    expect(screen.getByText('Slide to set Wood Shore Secured')).toBeInTheDocument();
    expect(screen.getByText('Slide back to Cutting Station')).toBeInTheDocument();
    await slideToCommit('Slide to set Wood Shore Secured');
    expect(onAdvance).toHaveBeenCalledWith(sp);
    await slideToCommit('Slide back to Cutting Station');
    expect(onStepBack).toHaveBeenCalledWith(sp);
  });

  it('Wood Shore Secured on the BOARD (#224): Remove & Return is a BUTTON (not a slide) + step-back → Runner', async () => {
    const onRemoveReturn = vi.fn();
    const onStepBack = vi.fn();
    const sp = makeSP({
      status: 'secured',
      deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
    });
    render(<ShorePointCard shorePoint={sp} onRemoveReturn={onRemoveReturn} onStepBack={onStepBack} />);
    // Inventory-consequential + terminal → a button that raises the confirm modal,
    // NOT an advance slide.
    expect(screen.queryByText(/Slide to/)).not.toBeInTheDocument();
    const btn = screen.getByRole('button', { name: /Remove & Return Equipment/ });
    await userEvent.click(btn);
    expect(onRemoveReturn).toHaveBeenCalledWith(sp);
    expect(screen.getByText('Slide back to Runner')).toBeInTheDocument();
    await slideToCommit('Slide back to Runner');
    expect(onStepBack).toHaveBeenCalledWith(sp);
  });

  it('Returned (#224): terminal — the marker, no slides, no buttons', () => {
    render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'returned',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        onAdvance={vi.fn()}
        onStepBack={vi.fn()}
        onRemoveReturn={vi.fn()}
      />,
    );
    expect(screen.getByText('✓ Equipment returned')).toBeInTheDocument();
    expect(screen.queryByText(/Slide/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('runner/secured in the Cutting Station sent tail (cuttingStation): read-only', () => {
    const { rerender } = render(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'runner',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        cuttingStation
        onAdvance={vi.fn()}
        onStepBack={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Slide/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(
      <ShorePointCard
        shorePoint={makeSP({
          status: 'secured',
          deployedBom: [{ role: 'strut', model: 'LS 203', source: 'Rescue 2', inventoryId: 'inv-1' }],
        })}
        cuttingStation
        onRemoveReturn={vi.fn()}
        onStepBack={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Slide/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('ShorePointCard — created-order number tab (#318)', () => {
  const tab = () => document.querySelector('.fs-spc-tab');

  it('renders #seq and is hidden when seq is absent', () => {
    const { rerender } = render(<ShorePointCard shorePoint={makeSP()} />);
    expect(tab()).toBeNull(); // makeSP has no seq
    rerender(<ShorePointCard shorePoint={makeSP({ seq: 7 })} />);
    expect(tab()!.textContent).toBe('#7');
    expect(tab()).toHaveAttribute('aria-label', 'Shore point number 7');
  });

  it('is a ghost (is-empty) while no strut is assigned', () => {
    render(<ShorePointCard shorePoint={makeSP({ seq: 1 })} />);
    expect(tab()).toHaveClass('fs-spc-tab', 'is-empty');
  });

  it('fills with the deployed strut system: gold / grey / lockstroke', () => {
    const deploy = (model: string) => [{ role: 'strut' as const, model, source: 'Rescue 2', inventoryId: 'inv-1' }];
    const { rerender } = render(
      <ShorePointCard shorePoint={makeSP({ seq: 2, status: 'process', deployedBom: deploy('LS 203') })} />,
    );
    expect(tab()).toHaveClass('is-gold'); // LongShore
    rerender(<ShorePointCard shorePoint={makeSP({ seq: 2, status: 'process', deployedBom: deploy('AT 19-25') })} />);
    expect(tab()).toHaveClass('is-grey'); // AcmeThread
    rerender(<ShorePointCard shorePoint={makeSP({ seq: 2, status: 'process', deployedBom: deploy('LK 19-25') })} />);
    expect(tab()).toHaveClass('is-lockstroke'); // LockStroke (grey-colored, cyan identity)
  });

  it('a 3-digit number renders (Surfside scale)', () => {
    render(<ShorePointCard shorePoint={makeSP({ seq: 147 })} />);
    expect(tab()!.textContent).toBe('#147');
  });
});

// The persistent unrated / over-capacity flag on a DEPLOYED card (2026-07-02 audit
// #7, v3 parity) — its own line below the header, never on the status-badge row.
//
// SME-1 (Phase J gate #260): the card no longer computes this itself. The verdict is
// always threaded in by the caller, because only the caller can see the whole group
// and divide the load by the struts ACTUALLY standing (H1/#415). These tests compute
// the value the way every real caller does — the REAL engine via `deployedCapacityFlag`,
// nothing mocked — so they'd catch a wrong denominator, not just a missing chip.
describe('ShorePointCard — persistent capacity flag', () => {
  const ls406 = (over: Partial<ShorePoint> = {}) =>
    makeSP({
      status: 'process',
      measurementEighths: 468, // 58 1/2″
      deployedBom: [{ role: 'strut', model: 'LS 406', system: 'LongShore', source: 'Eng 1', inventoryId: 'inv-1' }],
      ...over,
    });
  /** What the board/station/archive hand down: the real verdict at N standing struts. */
  const flagFor = (sp: ShorePoint, deployedCount = 1) => deployedCapacityFlag(sp, deployedCount);

  it('shows "⚠ Over capacity" on a deployed shore whose strut share exceeds its rating', () => {
    const sp = ls406({ estimatedLoad: 34000 });
    render(<ShorePointCard shorePoint={sp} capacityFlag={flagFor(sp)} />);
    const flag = document.querySelector('.fs-spc-flag');
    expect(flag).toBeInTheDocument();
    expect(flag!.textContent).toContain('Over capacity');
    expect(flag).toHaveClass('fs-spc-flag--over-capacity');
    // Its OWN line — not inside the meta row that carries the status badge.
    expect(flag!.closest('.fs-spc-meta')).toBeNull();
  });

  it('shows "⚠ Unrated" on a LongShore shore beyond the published chart', () => {
    const sp = ls406({
      measurementEighths: 195 * 8,
      deployedBom: [{ role: 'strut', model: 'LS 1016', system: 'LongShore', source: 'Eng 1', inventoryId: 'inv-1' }],
    });
    render(<ShorePointCard shorePoint={sp} capacityFlag={flagFor(sp)} />);
    const flag = document.querySelector('.fs-spc-flag');
    expect(flag!.textContent).toContain('Unrated');
    expect(flag).toHaveClass('fs-spc-flag--unrated');
  });

  it('shows NO flag on a clean deployed shore or a load-less one', () => {
    const clean = ls406({ estimatedLoad: 5000 });
    const { rerender } = render(<ShorePointCard shorePoint={clean} capacityFlag={flagFor(clean)} />);
    expect(document.querySelector('.fs-spc-flag')).toBeNull();
    const loadless = ls406(); // no load recorded
    rerender(<ShorePointCard shorePoint={loadless} capacityFlag={flagFor(loadless)} />);
    expect(document.querySelector('.fs-spc-flag')).toBeNull();
    const pending = makeSP(); // pending, no strut
    rerender(<ShorePointCard shorePoint={pending} capacityFlag={flagFor(pending)} />);
    expect(document.querySelector('.fs-spc-flag')).toBeNull();
  });

  // SME-1 regression guard. The deleted fallback called `deployedCapacityFlag(sp)`
  // with no count, which divides by the PLANNED groupTotal — the exact false-SAFE
  // #415 closed. A card with nothing threaded must now show nothing: silent-absent
  // is honest, silent-SAFE is not. (If a surface regresses to omitting the prop, the
  // flag disappears loudly rather than quietly reading clean.)
  it('with NO flag threaded, renders no chip at all — never a planned-denominator guess', () => {
    const sp = ls406({ estimatedLoad: 34000 }); // genuinely over capacity at 1 strut
    expect(flagFor(sp)).toBe('over-capacity'); // …and the engine says so
    render(<ShorePointCard shorePoint={sp} />); // but nothing was handed down
    expect(document.querySelector('.fs-spc-flag')).toBeNull();
  });
});

describe('W3wChip — the radio-callout location row (#441)', () => {
  it('renders the words chip and copies ///words on tap', async () => {
    const user = userEvent.setup(); // installs its own clipboard shim — override AFTER
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<ShorePointCard shorePoint={makeSP({ w3w: 'filled.count.soap' })} />);
    const chip = screen.getByRole('button', { name: 'Copy location ///filled.count.soap' });
    expect(chip.textContent).toContain('filled.count.soap');
    await user.click(chip);
    expect(writeText).toHaveBeenCalledWith('///filled.count.soap');
    expect(chip.textContent).toContain('Copied');
  });

  it('coords without words render the copyable coordinate fallback (conversion pending)', () => {
    render(<ShorePointCard shorePoint={makeSP({ coords: { lat: 25.874072, lng: -80.121703 } })} />);
    expect(screen.getByRole('button', { name: /Copy location 25\.87407, -80\.12170/ })).toBeInTheDocument();
  });

  it('no fix + handler → the quiet Capture location action, fanned via the callback', async () => {
    const onCapture = vi.fn();
    const sp = makeSP();
    const user = userEvent.setup();
    render(<ShorePointCard shorePoint={sp} onCaptureLocation={onCapture} />);
    await user.click(screen.getByRole('button', { name: 'Capture location' }));
    expect(onCapture).toHaveBeenCalledWith(sp);
  });

  it('no handler (archive/Cutting Station) → no capture button, no chip without a fix', () => {
    render(<ShorePointCard shorePoint={makeSP()} />);
    expect(screen.queryByRole('button', { name: 'Capture location' })).not.toBeInTheDocument();
  });

  it('terminal returned card offers no capture (action-free doctrine), but keeps existing words', () => {
    const { rerender } = render(
      <ShorePointCard shorePoint={makeSP({ status: 'returned' })} onCaptureLocation={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: 'Capture location' })).not.toBeInTheDocument();
    rerender(
      <ShorePointCard shorePoint={makeSP({ status: 'returned', w3w: 'kept.words.here' })} onCaptureLocation={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Copy location ///kept.words.here' })).toBeInTheDocument();
  });

  // SME-3 (Phase J gate #260) — the shelf's cut length floored to 0″ because the
  // opening can't take the shore-type header + footer + wedge. A bare "0″ cut" reads
  // like a measured value; the chip says it is an impossibility. Real reducer math
  // (cutTooSmall → cutLengthInches), nothing stubbed. 3-Post break-even = 12.5″
  // (2 × 6×6 + 1½″ wedge).
  describe('SME-3 — the too-small cut-length chip', () => {
    const CHIP = 'Opening too small — verify measurement';
    const tooSmall3Post = (over: Partial<ShorePoint> = {}) =>
      makeSP({ shoreType: '3-post', measurementEighths: 96, status: 'cutting', ...over }); // 12″

    it('appears on a cutting card whose raw cut went below zero', () => {
      render(<ShorePointCard shorePoint={tooSmall3Post()} />);
      const chip = screen.getByText(new RegExp(CHIP));
      expect(chip).toHaveAttribute('role', 'status');
      // Amber warning variant, NOT the red danger capacity chip — a different order
      // of alarm (the measurement is unusable; the shore is not declared unsafe).
      expect(chip).toHaveClass('fs-spc-flag--warning');
    });

    it('appears at the exact break-even (0″ cut is as unactionable as a negative)', () => {
      render(<ShorePointCard shorePoint={tooSmall3Post({ measurementEighths: 100 })} />); // 12.5″
      expect(screen.getByText(new RegExp(CHIP))).toBeInTheDocument();
    });

    it('is absent one eighth above break-even — the boundary is not off by one', () => {
      render(<ShorePointCard shorePoint={tooSmall3Post({ measurementEighths: 101 })} />); // 12.625″
      expect(screen.queryByText(new RegExp(CHIP))).toBeNull();
    });

    it('rides every cut-length phase (cutting / runner / secured / returned)', () => {
      for (const status of ['cutting', 'runner', 'secured', 'returned'] as const) {
        const { unmount } = render(<ShorePointCard shorePoint={tooSmall3Post({ status })} />);
        expect(screen.getByText(new RegExp(CHIP))).toBeInTheDocument();
        unmount();
      }
    });

    it('is absent BEFORE cutting even at the same tiny opening — the shelf is showing the raw opening there, and a cut-length warning would explain a number that is not on screen', () => {
      for (const status of ['pending', 'process', 'strutset'] as const) {
        const { unmount } = render(<ShorePointCard shorePoint={tooSmall3Post({ status })} />);
        expect(screen.queryByText(new RegExp(CHIP))).toBeNull();
        unmount();
      }
    });

    it('a normal cutting card is untouched — no chip at all', () => {
      render(<ShorePointCard shorePoint={makeSP({ status: 'cutting' })} />); // T-Shore 48.5″
      expect(screen.queryByText(/Opening too small/)).toBeNull();
    });
  });

  // Re-cut flag (Alex 2026-10-20, accepted mockup "3 · Cut piece flagged" — board card):
  // cut at 45½″ on 4×4, then a mate's wood edit moved this leg to 6×6. Derived from the
  // real reducer helpers (needsRecut), nothing stubbed.
  describe('re-cut chip', () => {
    const CHIP = '⚠ Re-cut: cut length changed after Cut Done';
    const R4 = { eighths: 45.5 * 8, headerWood: '4x4', footerWood: '4x4' } as const;
    const W6 = { headerWood: '6x6', footerWood: '6x6', topPlate: 'none', bottomPlate: 'none' } as const;
    const cutLeg = (over: Partial<ShorePoint> = {}) =>
      makeSP({ status: 'cutting', measurementEighths: 54 * 8, deductions: W6, cuttingDone: true, cutRecord: R4, ...over });

    it('a cut-done card whose cut length changed shows the amber chip near the cut length; "✓ Cut done" stays', () => {
      render(<ShorePointCard shorePoint={cutLeg()} />);
      const chip = screen.getByText(CHIP);
      expect(chip).toHaveAttribute('role', 'status');
      expect(chip).toHaveClass('fs-spc-flag', 'fs-spc-flag--warning');
      // Directly under the value shelf (the cut length the chip is about).
      expect(chip.closest('.fs-spc-flag-row')?.previousElementSibling).toHaveClass('fs-spc-value');
      expect(valueLineText()).toContain('41 1/2″');
      expect(screen.getByText('✓ Cut done')).toBeInTheDocument();
    });

    it('no chip when the length is unchanged, or the point has no record (cut before this shipped)', () => {
      const { unmount } = render(<ShorePointCard shorePoint={cutLeg({ deductions: { ...W6, headerWood: '4x4', footerWood: '4x4' } })} />);
      expect(screen.queryByText(CHIP)).toBeNull();
      unmount();
      render(<ShorePointCard shorePoint={cutLeg({ cutRecord: undefined })} />);
      expect(screen.queryByText(CHIP)).toBeNull();
      expect(screen.getByText('✓ Cut done')).toBeInTheDocument();
    });

    it('a flagged runner card withholds Secured, says why, and keeps the step-back (review fix 2026-10-21)', () => {
      render(<ShorePointCard shorePoint={cutLeg({ status: 'runner' })} onAdvance={vi.fn()} onStepBack={vi.fn()} />);
      expect(screen.getByText('Re-cut before securing. Slide back to the Cutting Station.')).toHaveClass(
        'fs-spc-caption',
      );
      expect(screen.queryByText('Slide to set Wood Shore Secured')).toBeNull();
      expect(screen.getByText('Slide back to Cutting Station')).toBeInTheDocument();
    });

    it('an unflagged runner card still offers Secured', () => {
      const clean = { ...W6, headerWood: '4x4', footerWood: '4x4' } as const;
      render(
        <ShorePointCard shorePoint={cutLeg({ status: 'runner', deductions: clean })} onAdvance={vi.fn()} onStepBack={vi.fn()} />,
      );
      expect(screen.getByText('Slide to set Wood Shore Secured')).toBeInTheDocument();
      expect(screen.queryByText(/Re-cut before securing/)).toBeNull();
    });

    // #537 extras (2026-10-21): the runner card's only slide while flagged is the step-back.
    it('a flagged runner card: the step-back is the only slide and commits; Secured never fires', async () => {
      const onAdvance = vi.fn();
      const onStepBack = vi.fn();
      const sp = cutLeg({ status: 'runner', cuttingStartedAt: 100 });
      const { container } = render(<ShorePointCard shorePoint={sp} onAdvance={onAdvance} onStepBack={onStepBack} />);
      expect(container.querySelectorAll('.fs-spc-slides .fs-slide')).toHaveLength(1);
      await slideToCommit('Slide back to Cutting Station');
      expect(onStepBack).toHaveBeenCalledWith(sp);
      expect(onAdvance).not.toHaveBeenCalled();
    });

    it('stepped back to the station (the fold keeps Cut Done + record), the cutter gets Re-cut Done', async () => {
      const onMarkCutDone = vi.fn();
      // The live path's own transition helper (groupAdvance applies exactly this).
      const back = applyCuttingFields({ ...cutLeg({ status: 'runner', cuttingStartedAt: 100, sawId: 'A' }), status: 'cutting' }, 'runner', 'cutting', 200);
      render(<ShorePointCard shorePoint={back} cuttingStation onMarkCutDone={onMarkCutDone} />);
      expect(screen.getByText(CHIP)).toBeInTheDocument();
      expect(screen.queryByText('Slide to send to Runner')).toBeNull();
      await slideToCommit('Slide to mark Re-cut Done');
      expect(onMarkCutDone).toHaveBeenCalledWith(back);
    });

    it('the chip stays on Secured and Returned cards — history, no gate', () => {
      const { unmount } = render(<ShorePointCard shorePoint={cutLeg({ status: 'secured' })} />);
      expect(screen.getByText(CHIP)).toBeInTheDocument();
      unmount();
      render(<ShorePointCard shorePoint={cutLeg({ status: 'returned' })} />);
      expect(screen.getByText(CHIP)).toBeInTheDocument();
    });

    it('the station card swaps Send to Runner for Re-cut Done while flagged', async () => {
      const onMarkCutDone = vi.fn();
      const sp = cutLeg();
      render(<ShorePointCard shorePoint={sp} cuttingStation onMarkCutDone={onMarkCutDone} />);
      expect(screen.queryByText('Slide to send to Runner')).toBeNull();
      await slideToCommit('Slide to mark Re-cut Done');
      expect(onMarkCutDone).toHaveBeenCalledWith(sp);
    });
  });
});
