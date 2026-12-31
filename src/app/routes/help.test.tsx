// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockNavigate = vi.fn();
const mockHistoryBack = vi.fn();
const mockCanGoBack = vi.fn();
const mockDepartment = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useRouter: () => ({ history: { canGoBack: mockCanGoBack, back: mockHistoryBack } }),
}));
vi.mock('@ui/hooks', () => ({ useDepartment: () => ({ department: mockDepartment() }) }));

import { HelpRoute } from './help';

beforeEach(() => {
  vi.clearAllMocks();
  mockCanGoBack.mockReturnValue(false);
  mockDepartment.mockReturnValue({ id: 'd1', name: 'Hamden' });
});

describe('HelpRoute — Contents (A3-5)', () => {
  it('links every Contents line to a chapter that exists', () => {
    const { container } = render(<HelpRoute />);
    const list = screen.getByRole('heading', { name: 'Contents' }).nextElementSibling as HTMLElement;
    const items = within(list).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(5);
    for (const item of items) {
      const id = within(item).getByRole('link').getAttribute('href')!.slice(1);
      const heading = container.querySelector(`h2[id="${id}"]`);
      expect(heading?.textContent?.replace(/^\d+\. /, '')).toBe(item.textContent);
    }
    // Only Contents gets chapter links, not a list that names a chapter in passing.
    expect(container.querySelectorAll('.fs-help-toc')).toHaveLength(items.length);
  });

  it('a tap goes to the chapter and adds no history entry', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<HelpRoute />);
    const before = window.history.length;
    await userEvent.setup().click(screen.getByRole('link', { name: 'Inventory' }));
    expect(scroll.mock.contexts[0]).toBe(document.getElementById('inventory'));
    expect(document.getElementById('inventory')).toHaveFocus();
    expect(window.history.length).toBe(before);
    expect(window.location.hash).toBe('');
  });
});

describe('HelpRoute — Back (A3-9)', () => {
  const back = () => userEvent.setup().click(screen.getByRole('button', { name: 'Back' }));

  it('goes to the page the person came from', async () => {
    mockCanGoBack.mockReturnValue(true);
    render(<HelpRoute />);
    await back();
    expect(mockHistoryBack).toHaveBeenCalledOnce();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('after a cold load goes to Help & reference, or to Quick Find for a guest', async () => {
    const { unmount } = render(<HelpRoute />);
    await back();
    expect(mockNavigate).toHaveBeenLastCalledWith({ to: '/settings/help' });
    unmount();
    mockDepartment.mockReturnValue(null);
    render(<HelpRoute />);
    await back();
    expect(mockNavigate).toHaveBeenLastCalledWith({ to: '/quickfind' });
  });
});
