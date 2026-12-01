import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EmptyState, ErrorState, LoadingState } from './feedback';

describe('EmptyState', () => {
  it('renders its title and description', () => {
    render(<EmptyState title="Rien ici" description="Ajoutez un élément" />);

    expect(screen.getByText('Rien ici')).toBeInTheDocument();
    expect(screen.getByText('Ajoutez un élément')).toBeInTheDocument();
  });

  it('renders a call to action when provided', () => {
    render(<EmptyState title="Vide" action={<button>Créer</button>} />);

    expect(screen.getByRole('button', { name: 'Créer' })).toBeInTheDocument();
  });
});

describe('ErrorState', () => {
  it('invokes onRetry when the retry button is clicked', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <ErrorState title="Erreur" onRetry={onRetry} retryLabel="Réessayer" />,
    );
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('omits the retry button when no handler is supplied', () => {
    render(<ErrorState title="Erreur" />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('LoadingState', () => {
  it('shows the label when one is given', () => {
    render(<LoadingState label="Chargement…" />);

    expect(screen.getByText('Chargement…')).toBeInTheDocument();
  });
});
