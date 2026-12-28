// core/load — the estimated-load PLANNING input: its upper bound + a shared
// validator. The load is an optional planning aid (blank = 0 = no-load); it must
// be a finite, non-negative number within MAX_LOAD_LBS. Quick Find and Add Shore
// Point both gate their form on this — one source so the rule can't drift.

/** v3 MAX_LOAD_LBS — estimated load upper bound (planning input only). */
export const MAX_LOAD_LBS = 500_000;

/** Room for a wrong number with commas: a shorter cap cut "1,500,000" to "1,500,0". */
export const LOAD_MAX_LENGTH = 12;

const PLAIN = /^-?\d+(\.\d+)?$/;
// One separator, a comma or a space, used the same way in every group (#577).
const GROUPED = /^\d{1,3}([, ])\d{3}(\1\d{3})*(\.\d+)?$/;

/** Parse an estimated-load text input. Blank → 0 (no-load). Plain digits or correct
 *  thousands groups only: "15,00" is refused, never guessed. `loadProblem` is the
 *  reason that both forms show; null when `loadValid`. */
export function parseLoad(estimatedLoad: string): { loadNum: number; loadValid: boolean; loadProblem: string | null } {
  const text = estimatedLoad.trim();
  if (text === '') return { loadNum: 0, loadValid: true, loadProblem: null };
  if (!PLAIN.test(text) && !GROUPED.test(text)) {
    return { loadNum: NaN, loadValid: false, loadProblem: 'Write the load as 15000 or 15,000' };
  }
  const loadNum = Number(text.replace(/[, ]/g, ''));
  const loadValid = loadNum >= 0 && loadNum <= MAX_LOAD_LBS;
  return { loadNum, loadValid, loadProblem: loadValid ? null : 'Load must be between 0 and 500,000 lbs' };
}
