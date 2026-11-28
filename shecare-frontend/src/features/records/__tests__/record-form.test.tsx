import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RECORDS } from '../configs';
import { RecordForm } from '../record-workspace';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const me = { data: { id: 'u1', email: 'a@b.test', profile: { timezone: 'Europe/London' }, modules: {}, permissions: [] } };
vi.mock('@/hooks/use-me', () => ({ useMe: () => me, meKey: ['me'] }));

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('RecordForm create (BUG-FE-02)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a retry after a network failure reuses the same Idempotency-Key, so the server cannot create a duplicate', async () => {
    document.cookie = 'sc_csrf=tok; path=/';
    const keys: string[] = [];
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const h = init.headers as Record<string, string>;
      keys.push(h['Idempotency-Key']);
      if (keys.length === 1) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify({ data: { id: 'r1', version: 1 } }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onSaved = vi.fn();
    render(wrap(<RecordForm cfg={RECORDS.hydration} onSaved={onSaved} />));
    await userEvent.type(screen.getByLabelText(/Amount \(ml\)/), '500');
    await userEvent.click(screen.getByRole('button', { name: 'Save water' }));
    await waitFor(() => expect(keys).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: 'Save water' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
});
