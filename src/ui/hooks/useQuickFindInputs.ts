import { createStore, useStore } from 'zustand';
import type { StrutSysKey } from '@core/load';
import { NO_DEDUCTIONS, type Deductions } from '@core/schema';
import { sessionStore } from '@data/store';

/**
 * What the operator entered in Quick Find, kept in memory while the app is open so a
 * look at another tab does not empty the form (#577 A1-10). Never written to the
 * device: closing the app, Clear all, or the end of the account's session empties it.
 */
export interface QuickFindInputs {
  measurementEighths: number;
  deductions: Deductions;
  /** The load exactly as typed ("15,000"). */
  estimatedLoad: string;
  systems: ReadonlySet<StrutSysKey>;
}

const EMPTY: QuickFindInputs = {
  measurementEighths: 0,
  deductions: NO_DEDUCTIONS,
  estimatedLoad: '',
  systems: new Set(),
};

const store = createStore<QuickFindInputs>(() => EMPTY);

export const setQuickFindInputs = (patch: Partial<QuickFindInputs>) => store.setState(patch);
export const clearQuickFindInputs = () => store.setState(EMPTY);
export const useQuickFindInputs = () => useStore(store);

// Not every sign-out path reloads the page, so watch the session itself. A guest who
// signs in keeps the numbers.
sessionStore.store.subscribe(({ identity: next }, { identity: prev }) => {
  if (prev.kind === 'member' && !(next.kind === 'member' && next.accountId === prev.accountId)) clearQuickFindInputs();
});
