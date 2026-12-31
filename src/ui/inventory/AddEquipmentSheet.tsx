import { useEffect, useRef, useState, type ReactNode } from 'react';
import { STRUTS, EXTENSIONS, BASE_PLATES } from '@core/load';
import { Button, Segmented, Sheet } from '@ui/primitives';
import { PlateThumb } from '@ui/picker';
import type { InventoryItem, StockRow, System } from '@core/schema';
import { SYSTEM_LABELS } from './systemLabels';

// Quick-add for the selected rig, one tab per system plus the plates (A3-11, #585). A line
// the rig does not own is one tap row: the tap adds one. A line it owns gets the row stepper
// with a count you can type. The count is the OWNED total (deployed units included), the same
// number the rig tab adds up. The sheet stays open until Done.

// Derived from the @core domain type — keeps this component free of any @data import
// (lint invariant 3). Structurally identical to the store's AddSpec.
type NewEquipment = Omit<InventoryItem, 'id' | 'quantity'>;

export interface AddEquipmentSheetProps {
  open: boolean;
  onClose: () => void;
  apparatusId: string;
  apparatusName: string;
  /** The rig's current items — drives the per-line owned count. */
  items: StockRow[];
  onAdd: (spec: NewEquipment) => void;
  /** One fewer. The caller asks first when it is the last unit. */
  onStepDown: (item: StockRow) => void;
  /** The typed owned total. The caller asks first when it is 0. */
  onSetCount: (item: StockRow, count: number) => void;
}

type Tab = System | 'plates';
const TABS: { value: Tab; label: string }[] = [
  ...(['LongShore', 'AcmeThread', 'LockStroke'] as System[]).map((s) => ({ value: s, label: SYSTEM_LABELS[s] })),
  { value: 'plates', label: 'Plates' },
];

interface CellProps {
  label: string;
  sub?: string;
  /** The label with its system where the length alone is not enough. */
  spoken?: string;
  /** The rig's rows for this line: none, one, or (old imports) duplicates. */
  rows: StockRow[];
  thumb?: ReactNode;
  onPick: () => void;
  onStepDown: (item: StockRow) => void;
  onSetCount: (item: StockRow, count: number) => void;
}

function QuickCell({ label, sub, spoken = label, rows, thumb, onPick, onStepDown, onSetCount }: CellProps) {
  const [draft, setDraft] = useState<string | null>(null); // the digits being typed, null = not typing
  const [floored, setFloored] = useState(false);
  const count = rows.reduce((n, i) => n + i.quantity, 0);
  const row = rows.length === 1 ? rows[0] : undefined;
  const text = (
    <>
      {thumb}
      <span className="fs-qa-text">
        <span className="fs-qa-label">{label}</span>
        {sub && <span className="fs-qa-sub">{sub}</span>}
      </span>
    </>
  );

  // Duplicate rows of one line: a typed total has no single row to go to, so add only.
  if (!row) {
    return (
      <button
        type="button"
        className="fs-qa-cell"
        onClick={onPick}
        aria-label={`Add one ${spoken}${count > 0 ? `, ${count} on rig` : ''}`}
      >
        {text}
        {count > 0 && <span className="fs-qa-count">{count}</span>}
        <span className="fs-qa-plus" aria-hidden="true">
          +
        </span>
      </button>
    );
  }

  const canStepDown = row.available > 0;
  function commit() {
    if (draft === null) return;
    setDraft(null);
    if (draft === '' || !row) return; // cleared and left: the count stays
    const typed = Number(draft);
    setFloored(typed < row.held);
    if (typed !== row.quantity) onSetCount(row, Math.max(typed, row.held));
  }

  return (
    <div className="fs-qa-cell fs-qa-cell--owned">
      {text}
      <div className="fs-inv-stepper">
        <button
          type="button"
          className="fs-inv-step"
          aria-label={canStepDown ? `Decrease ${spoken} quantity` : `Decrease ${spoken} quantity, none available`}
          disabled={!canStepDown}
          onClick={() => {
            setFloored(false);
            onStepDown(row);
          }}
        >
          −
        </button>
        <input
          className="fs-qa-num"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          aria-label={`${spoken} owned`}
          value={draft ?? String(row.quantity)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setFloored(false);
            setDraft(e.target.value.replace(/\D/g, ''));
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault(); // else this same key press also taps "Keep it" in the question
            e.currentTarget.blur();
          }}
          onBlur={commit}
        />
        <button
          type="button"
          className="fs-inv-step"
          aria-label={`Increase ${spoken} quantity`}
          onClick={() => {
            setFloored(false);
            onPick();
          }}
        >
          +
        </button>
      </div>
      {floored && (
        <span role="alert" className="fs-qa-msg">
          {row.held} {row.held === 1 ? 'is' : 'are'} deployed, so the count stays at {row.held} or more.
        </span>
      )}
    </div>
  );
}

export function AddEquipmentSheet({
  open,
  onClose,
  apparatusId,
  apparatusName,
  items,
  onAdd,
  onStepDown,
  onSetCount,
}: AddEquipmentSheetProps) {
  const [tab, setTab] = useState<Tab>('LongShore');
  const rootRef = useRef<HTMLDivElement>(null);

  // An iPhone keyboard lies over a bottom sheet: it hid the number and Done. Lift the sheet by
  // the hidden height, and bring the number back into view. (A pinch zoom also shrinks the
  // visual viewport; scale tells the two apart.)
  useEffect(() => {
    const view = window.visualViewport;
    if (!open || !view) return;
    const lift = () => {
      const sheet = rootRef.current?.closest<HTMLElement>('[role="dialog"]');
      if (!sheet) return;
      const hidden = view.scale > 1.01 ? 0 : Math.round(window.innerHeight - view.height - view.offsetTop);
      sheet.style.bottom = hidden > 0 ? `${hidden}px` : '';
      sheet.style.maxHeight = hidden > 0 ? `min(60vh, ${Math.round(view.height)}px)` : '';
      const field = document.activeElement;
      if (hidden > 0 && field instanceof HTMLInputElement && sheet.contains(field)) field.scrollIntoView({ block: 'center' });
    };
    view.addEventListener('resize', lift);
    view.addEventListener('scroll', lift);
    return () => {
      view.removeEventListener('resize', lift);
      view.removeEventListener('scroll', lift);
    };
  }, [open]);

  const base = { apparatus: apparatusName, apparatusId };
  const edit = {
    onStepDown,
    onSetCount: (item: StockRow, count: number) => {
      // Enter, or Done on the phone keyboard, leaves the focus on nothing. The question for a
      // typed 0 stacks on this sheet only when it opens from inside it (overlay.ts), else it
      // closes the sheet, and the focus that goes back then closes the question too.
      if (count <= 0) rootRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
      onSetCount(item, count);
    },
  };

  return (
    <Sheet open={open} onClose={onClose} title={`Add equipment — ${apparatusName}`}>
      <div className="fs-qa" ref={rootRef}>
        <div className="fs-qa-top">
          <Segmented
            aria-label="Equipment system"
            options={TABS}
            value={tab}
            onChange={(next) => {
              setTab(next);
              if (rootRef.current?.parentElement) rootRef.current.parentElement.scrollTop = 0;
            }}
          />
          <p className="fs-qa-note">Units {apparatusName} owns, with the deployed ones.</p>
        </div>
        {/* key: a new tab is a new list, so no typed digits carry over */}
        <div className="fs-qa-group" key={`${apparatusId}-${tab}`}>
          {tab === 'plates'
            ? BASE_PLATES.filter((p) => p.id !== 'none').map((p) => (
                <QuickCell
                  key={p.id}
                  label={p.name}
                  rows={items.filter((i) => i.type === 'plate' && i.plateId === p.id)}
                  thumb={<PlateThumb id={p.id} name={p.name} />}
                  onPick={() => onAdd({ ...base, type: 'plate', plateId: p.id })}
                  {...edit}
                />
              ))
            : [
                ...STRUTS.filter((s) => s.system === tab).map((s) => (
                  <QuickCell
                    key={s.id}
                    label={s.model}
                    sub={`${s.collapsed}″–${s.extended}″`}
                    rows={items.filter((i) => i.type === 'strut' && i.model === s.model)}
                    onPick={() => onAdd({ ...base, type: 'strut', model: s.model, system: s.system })}
                    {...edit}
                  />
                )),
                ...EXTENSIONS[tab].map((len) => (
                  <QuickCell
                    key={`ext-${len}`}
                    label={`${len}″ extension`}
                    sub={SYSTEM_LABELS[tab]}
                    spoken={`${SYSTEM_LABELS[tab]} ${len}″ extension`}
                    rows={items.filter((i) => i.type === 'extension' && i.system === tab && i.length === len)}
                    onPick={() => onAdd({ ...base, type: 'extension', system: tab, length: len })}
                    {...edit}
                  />
                )),
              ]}
        </div>
        <div className="fs-qa-foot">
          <Button variant="primary" fullWidth onPress={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
