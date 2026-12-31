// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';

const mockNavigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mockNavigate }));
vi.mock('@ui/hooks', () => ({ useDepartment: () => ({ department: { id: 'd1', name: 'Hamden' } }) }));

import { ChecklistHub } from './ChecklistHub';

describe('ChecklistHub — rows that open a screen (A3-6)', () => {
  it.each([
    ['Operations', '/operations'],
    ['Inventory', '/inventory'],
    ['Command', '/command'],
  ])('%s closes the list and opens %s', async (name, to) => {
    const onClose = vi.fn();
    render(<ChecklistHub doneLessons={[]} onStartLesson={vi.fn()} onClose={onClose} />);
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mockNavigate).toHaveBeenLastCalledWith({ to });
  });
});
