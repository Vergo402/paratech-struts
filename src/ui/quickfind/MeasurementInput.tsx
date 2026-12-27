import * as RadioGroup from '@radix-ui/react-radio-group';
import { useId, useState } from 'react';
import { MAX_MEASUREMENT_EIGHTHS } from '@core/schema';
import { MeasurementValue, eighthsToParts, tapHaptic, useNativeControls } from '@ui/primitives';
import { PowerSelect } from '@ui/picker';

/**
 * MeasurementInput — the gloved measurement entry (KB-3).
 * Feet and inches are TYPED directly (numeric keyboard — faster than the old
 * +/- steppers, #248 re-drive); the eighths tap-strip sets the fraction. Value
 * is EXACT eighths int end-to-end (ADR-012) — never float, never above the ceiling.
 *
 * The two text fields hold what you TYPE and are never reformatted mid-entry: the
 * whole opening can be entered in inches alone (72 → 6 ft) and those digits stay
 * put instead of rolling into the feet box and vanishing. They re-seed from
 * `value` only when it changes from OUTSIDE the component (form reset, editing an
 * existing point) — never off our own keystrokes, which previously re-added the
 * feet on every digit and grew the opening wildly (bug, 2026-06-15).
 *
 * No character is ever dropped silently: "6.5" used to become 65 and a pasted
 * "1 1/2" became 112. An exact eighth is read and lights the strip; anything else
 * stays on screen with the reason and commits 0 (Alex 2026-12-26).
 */
export interface MeasurementInputProps {
  label?: string;
  /** Exact eighths-of-an-inch. */
  value: number;
  onChange: (eighths: number) => void;
  maxEighths?: number;
}

const EIGHTHS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
// The eighths as options for the OS-native fallback (#398): same values the
// tap-strip offers, so switching surfaces never changes what you can pick.
const EIGHTHS_OPTIONS = EIGHTHS.map((n) => {
  const p = eighthsToParts(n);
  return { value: String(n), label: n === 0 ? '0' : `${p.n}/${p.d}` };
});
const isWhole = (s: string) => /^\d*$/.test(s.trim());
const toInt = (s: string) => Math.max(0, parseInt(s, 10) || 0);

/** Read the inches text. `frac` is set only when the text itself carries a fraction
 *  (6.5, 1 1/2); null = not whole inches plus an exact eighth. */
function readInches(text: string): { whole: number; frac?: number } | null {
  const t = text.trim();
  if (isWhole(t)) return { whole: toInt(t) };
  const point = /^(\d*)(\.\d*)$/.exec(t);
  const slash = /^(\d+)[ -]+(\d+)\/(\d+)$/.exec(t);
  const part = point ? Number(`0${point[2]}`) : slash ? Number(slash[2]) / Number(slash[3]) : NaN;
  const frac = part * 8;
  // `< 8` also refuses 1 9/8 and a zero denominator.
  if (!Number.isInteger(frac) || frac >= 8) return null;
  return { whole: toInt((point ?? slash)![1]!), frac };
}

/** The opening in eighths; 0 when either box cannot be read. */
function compose(feet: string, inches: string, frac: number): number {
  const read = readInches(inches);
  if (!read || !isWhole(feet)) return 0;
  return (toInt(feet) * 12 + read.whole) * 8 + frac;
}

/** Canonical feet + inches text for a value — used to seed the fields from the
 *  outside (an edit-load splits 75″ into 6 ft / 3 in; 0 in shows the placeholder). */
function seedFields(value: number) {
  const totalInches = Math.floor(value / 8);
  return {
    feet: totalInches >= 12 ? String(Math.floor(totalInches / 12)) : '',
    inches: totalInches % 12 > 0 ? String(totalInches % 12) : '',
  };
}

export function MeasurementInput({
  label = 'Measurement',
  value,
  onChange,
  maxEighths = MAX_MEASUREMENT_EIGHTHS,
}: MeasurementInputProps) {
  const labelId = useId();
  const feetId = useId();
  const inchesId = useId();
  const msgId = useId();
  const [overMax, setOverMax] = useState(false);
  const [feetStr, setFeetStr] = useState(() => seedFields(value).feet);
  const [inchesStr, setInchesStr] = useState(() => seedFields(value).inches);
  const [frac, setFrac] = useState(value % 8);
  const [lastValue, setLastValue] = useState(value);
  const nativeControls = useNativeControls();

  // Re-seed when `value` changes from OUTSIDE (reset / edit-load) — detected by the
  // fields no longer composing to it. Our own edits always compose to what they emit,
  // so typing never reseeds. (React's "adjust state during render on prop change".)
  if (value !== lastValue) {
    setLastValue(value);
    if (compose(feetStr, inchesStr, frac) !== value) {
      const s = seedFields(value);
      setFeetStr(s.feet);
      setInchesStr(s.inches);
      setFrac(value % 8);
      setOverMax(false);
    }
  }

  // Commit feet + inches + fraction. Reject (keep the last good text and value) over
  // the 30 ft ceiling, so a stray digit can never silently balloon the opening — and
  // the typed digits never disappear underneath you. The ceiling note flashes on the
  // rejected keystroke and clears on the next valid edit or on blur (the kept value is
  // valid, so it never lingers stale beside a good number). Text that cannot be read
  // commits 0, "no measurement", so every caller's gate stays shut until it is fixed.
  const commit = (nextFeet: string, nextInches: string, nextFrac: number) => {
    const next = compose(nextFeet, nextInches, nextFrac);
    if (next > maxEighths) {
      setOverMax(true);
      return false;
    }
    setOverMax(false);
    setFeetStr(nextFeet);
    setInchesStr(nextInches);
    setFrac(nextFrac);
    onChange(next);
    return true;
  };

  const onFeet = (raw: string) => commit(raw.trim(), inchesStr, frac);
  const onInches = (raw: string) => {
    const text = raw.trimStart();
    const read = readInches(text);
    // A typed fraction owns the strip: typing one sets it, and typing whole inches over
    // one clears it. Otherwise "6.5" replaced by "7" would leave 7 1/2.
    const nextFrac = read?.frac ?? (read && isWhole(inchesStr) ? frac : 0);
    commit(feetStr, text, nextFrac);
  };

  const onFrac = (v: string) => {
    // The tap replaces a typed fraction: keep only the whole inches in the box.
    const inches = isWhole(inchesStr) ? inchesStr : (/^\d*/.exec(inchesStr)?.[0] ?? '');
    if (commit(feetStr, inches, Number(v))) tapHaptic();
  };

  const read = readInches(inchesStr);
  const feetBad = !isWhole(feetStr);
  const wholeTyped = /^\d+/.exec(inchesStr)?.[0];
  const problem = overMax
    ? `Maximum opening is 30 ft (${maxEighths / 8} inches)`
    : feetBad
      ? 'Feet take whole numbers only. Put the rest in the inches box.'
      : !read
        ? /^\d*\.\d+$/.test(inchesStr.trim())
          ? `${inchesStr.trim()} is not an eighth. Type ${wholeTyped ?? 0}, then tap the fraction below.`
          : 'Type whole inches, then tap the fraction below.'
        : null;

  return (
    <div className="fs-meas-input">
      <span className="fs-field-label" id={labelId}>
        {label}
      </span>

      {/* Typed feet + inches — the fast path (#248): no steppers, no keypad modal.
          Either box accepts the whole opening; the other can stay empty. */}
      <div className="fs-meas-fields" role="group" aria-labelledby={labelId}>
        <div className={`fs-meas-field${feetBad ? ' is-invalid' : ''}`}>
          <input
            id={feetId}
            type="text"
            inputMode="numeric"
            className="fs-meas-field-input"
            value={feetStr}
            placeholder="0"
            onChange={(e) => onFeet(e.target.value)}
            onBlur={() => setOverMax(false)}
            aria-label="Feet"
            aria-invalid={overMax || feetBad}
            aria-describedby={msgId}
          />
          <label htmlFor={feetId} className="fs-meas-unit">
            ft
          </label>
        </div>
        <div className={`fs-meas-field${read ? '' : ' is-invalid'}`}>
          <input
            id={inchesId}
            type="text"
            inputMode="numeric"
            className="fs-meas-field-input"
            value={inchesStr}
            placeholder="0"
            onChange={(e) => onInches(e.target.value)}
            onBlur={() => setOverMax(false)}
            aria-label="Inches"
            aria-invalid={overMax || !read}
            aria-describedby={msgId}
          />
          <label htmlFor={inchesId} className="fs-meas-unit">
            in
          </label>
        </div>
      </div>

      {/* What the boxes mean, between the text and the strip it lights. Always mounted so
          a screen reader hears the change. */}
      <div id={msgId} role="status" className="fs-meas-msg">
        {problem ? (
          <span className="fs-meas-problem">{problem}</span>
        ) : read?.frac != null ? (
          <span className="fs-meas-read">
            Read as <MeasurementValue eighths={read.whole * 8 + read.frac} />
          </span>
        ) : null}
      </div>

      {/* Eighths — the fraction (KB-2): 1/8 1/4 3/8 1/2 5/8 3/4 7/8. Native-controls
          fallback (accessibility.md §Power Select) routes this raw strip to an OS
          <select> under VoiceOver/TalkBack-or-Native-controls (#398); the four
          picker variants already fell back, this raw consumer did not. */}
      {nativeControls ? (
        <PowerSelect
          label={`${label} — eighths of an inch`}
          options={EIGHTHS_OPTIONS}
          value={String(frac)}
          onChange={onFrac}
        />
      ) : (
        <RadioGroup.Root
          className="fs-eighths-strip"
          aria-label={`${label} — eighths of an inch`}
          value={String(frac)}
          onValueChange={onFrac}
        >
          {EIGHTHS.map((n) => {
            const p = eighthsToParts(n);
            return (
              <RadioGroup.Item
                key={n}
                /* "0" is the REST state, not a choice — checked, it stays neutral
                   so the strip's gold only marks a genuinely picked fraction
                   (#433 gold budget; quickfind.css .fs-eighth--zero). */
                className={n === 0 ? 'fs-eighth fs-eighth--zero' : 'fs-eighth'}
                value={String(n)}
                aria-label={n === 0 ? 'zero eighths' : `${p.n}/${p.d} inch`}
              >
                {n === 0 ? '0' : `${p.n}/${p.d}`}
              </RadioGroup.Item>
            );
          })}
        </RadioGroup.Root>
      )}
    </div>
  );
}
