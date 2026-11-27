import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '../StatusBadge';

describe('StatusBadge', () => {
  it('renders clear labels for debt and payment statuses', () => {
    render(
      <div>
        <StatusBadge status="pending" />
        <StatusBadge status="active" />
        <StatusBadge status="declined" />
        <StatusBadge status="settled" />
        <StatusBadge status="pending_acknowledgement" />
        <StatusBadge status="acknowledged" />
        <StatusBadge status="flagged" />
      </div>
    );

    expect(screen.getByText('Pending acceptance')).toBeInTheDocument();
    expect(screen.getByText('Active (Locked)')).toBeInTheDocument();
    expect(screen.getByText('Declined')).toBeInTheDocument();
    expect(screen.getByText('Settled')).toBeInTheDocument();
    expect(screen.getByText('Waiting for acknowledgement')).toBeInTheDocument();
    expect(screen.getByText('Acknowledged')).toBeInTheDocument();
    expect(screen.getByText('Flagged')).toBeInTheDocument();
  });
});

