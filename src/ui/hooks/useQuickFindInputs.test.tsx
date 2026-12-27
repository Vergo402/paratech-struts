// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStore, type Identity } from '@data/store';
import { clearQuickFindInputs, setQuickFindInputs, useQuickFindInputs } from './useQuickFindInputs';

const member = (accountId: string): Identity => ({ kind: 'member', accountId, displayName: 'Capt. A' });
const guest = { kind: 'guest' } as Identity;
const become = (identity: Identity) => act(() => sessionStore.store.setState({ identity }));
const load = () => renderHook(() => useQuickFindInputs()).result.current.estimatedLoad;

describe('useQuickFindInputs — the end of an account session empties Quick Find (#577)', () => {
  beforeEach(() => {
    become(guest);
    clearQuickFindInputs();
    setQuickFindInputs({ estimatedLoad: '15,000' });
  });

  it('a guest who signs in keeps the numbers', () => {
    become(member('a'));
    expect(load()).toBe('15,000');
  });

  it('sign-out empties it, also when the same account signs in again', () => {
    become(member('a'));
    become(guest);
    expect(load()).toBe('');
    become(member('a'));
    expect(load()).toBe('');
  });

  it('a change to another account empties it', () => {
    become(member('a'));
    become(member('b'));
    expect(load()).toBe('');
  });

  it('a new display name for the same account does not', () => {
    become(member('a'));
    become({ ...member('a'), displayName: 'Chief A' } as Identity);
    expect(load()).toBe('15,000');
  });
});
