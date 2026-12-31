// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@core/id';
import { NO_DEDUCTIONS, type FieldShoreEvent, type ShorePoint } from '@core/schema';
import { createDB, type FieldShoreDB } from '@data/store/db';
import { createOperationStore, type OperationStoreApi } from '@data/store/operationStore';

// The open Audit Log follows the log (#559), over a REAL operation store.
const holder = vi.hoisted(() => ({ ops: null as unknown as OperationStoreApi }));
vi.mock('@data/store', () => ({
  get operationStore() {
    return holder.ops;
  },
}));
vi.mock('./useDeviceUid', () => ({ useDeviceUid: () => async () => 'device-me' }));

import { useEventLog } from './useEventLog';

const OP = 'op-1';
const sp: ShorePoint = {
  id: 'sp-1', opId: OP, seq: 1, label: 'Alpha', division: '1', shoreType: 't-shore',
  measurementEighths: 240, deductions: NO_DEDUCTIONS, status: 'pending',
};
let clock = 10;
const peer = (x: object): FieldShoreEvent => ({ id: newId(), opId: OP, at: ++clock, by: 'device-peer', receivedAt: clock, ...x }) as FieldShoreEvent;

describe('useEventLog', () => {
  let db: FieldShoreDB;
  beforeEach(async () => {
    db = createDB(`test-event-log-${newId()}`);
    holder.ops = createOperationStore({ db, deviceUid: () => 'device-me' });
    await holder.ops.ingestRemote([peer({ type: 'OperationCreated', name: 'Op', multiBuilding: false })]);
  });
  afterEach(async () => {
    await db.delete();
  });

  it('shows a peer event while it is open, also one that has no effect on the operation', async () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useEventLog(OP), { wrapper });
    await waitFor(() => expect(result.current.events).toHaveLength(1));

    await act(async () => void (await holder.ops.ingestRemote([peer({ type: 'ShorePointAdded', shorePoint: sp })])));
    await waitFor(() => expect(result.current.events).toHaveLength(2));

    // A status change that lost its race leaves the folded operation as it was.
    const before = holder.ops.store.getState();
    const lost = peer({ type: 'ShorePointStatusChanged', spId: 'sp-1', from: 'cutting', to: 'runner' });
    await act(async () => void (await holder.ops.ingestRemote([lost])));
    expect(holder.ops.store.getState()).toBe(before); // the control: `store` alone is silent here
    await waitFor(() => expect(result.current.events).toHaveLength(3));
    expect(result.current.outcomes.get(lost.id)).toBe('no-effect');
  });
});
