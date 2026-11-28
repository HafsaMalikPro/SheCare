import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { RecordStatusBadge, ScalePicker } from '../ui/primitives';
import { EmptyState, ErrorState } from '../ui/states';
import { Tabs } from '../ui/tabs';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('tab=b') }));

describe('UI states and badges', () => {
  it('confirmed and estimated differ by label and icon, not colour alone (§13.3)', () => {
    render(<><RecordStatusBadge status="confirmed" /><RecordStatusBadge status="estimated" /></>);
    expect(screen.getByText('Confirmed by you')).toBeInTheDocument();
    expect(screen.getByText('Estimated by SheCare').className).toMatch(/estimate-hatch/);
  });

  it('error state shows the message, the request id for support, and a retry', async () => {
    const retry = vi.fn();
    render(<ErrorState error={new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.', undefined, 'req_abc')} onRetry={retry} />);
    expect(screen.getByText(/Something went wrong/)).toBeInTheDocument();
    expect(screen.getByText(/req_abc/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(retry).toHaveBeenCalled();
  });

  it('empty state renders title, body and action', () => {
    render(<EmptyState title="No periods recorded" body="Add one" action={<button>Add a period</button>} />);
    expect(screen.getByText('No periods recorded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a period' })).toBeInTheDocument();
  });

  it('severity scale is a keyboard-accessible radio group', async () => {
    const onChange = vi.fn();
    render(<ScalePicker name="Severity for Cramps" value={null} onChange={onChange} />);
    const group = screen.getByRole('radiogroup', { name: 'Severity for Cramps' });
    const radios = screen.getAllByRole('radio');
    expect(group).toBeInTheDocument();
    await userEvent.click(radios[2]);
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('URL-synced tabs open the tab named in ?tab=', async () => {
    render(<Tabs urlParam="tab" tabs={[{ value: 'a', label: 'A', content: 'first' }, { value: 'b', label: 'B', content: 'second' }]} />);
    expect(await screen.findByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('second')).toBeVisible();
  });
});
