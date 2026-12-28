// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { StrictMode, useRef, useState } from 'react';
import { SideDrawer } from './SideDrawer';
import { claimOverlay, releaseOverlay } from './overlay';

// Desktop = matchMedia('(min-width:768px)') matches. Without the stub jsdom has no
// matchMedia → useIsDesktop()=false → the phone/modal branch (the test default).
function stubDesktop() {
  const mql = {
    matches: true,
    media: '',
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  } as unknown as MediaQueryList;
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
}

afterEach(() => vi.unstubAllGlobals());

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <SideDrawer open={open} onClose={() => setOpen(false)} title="Shore detail">
        <p>Body content</p>
      </SideDrawer>
    </>
  );
}

describe('SideDrawer — phone (modal drawer)', () => {
  it('renders a modal dialog over the scrim with the phone class', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.querySelector('.fs-drawer--phone')).not.toBeNull();
    expect(document.querySelector('.fs-scrim')).not.toBeNull();
    expect(screen.getByText('Body content')).toBeInTheDocument();
  });

  it('Esc closes and returns focus to the opener', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('the Close button closes', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('SideDrawer — desktop (docked companion)', () => {
  it('renders a non-modal complementary panel: no dialog, no scrim, dock class', async () => {
    stubDesktop();
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));

    expect(screen.getByRole('complementary', { name: 'Shore detail' })).toBeInTheDocument();
    // The board beside it stays live — never a focus-trapping dialog, never a scrim.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.fs-scrim')).toBeNull();
    expect(document.querySelector('.fs-drawer--dock')).not.toBeNull();
    expect(screen.getByText('Body content')).toBeInTheDocument();
  });

  it('moves focus to Close on open and Esc closes + restores opener focus', async () => {
    stubDesktop();
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  // #459 — a Modal/Sheet/Popover opened over the docked drawer (e.g. from a
  // control inside it) claims the shared overlay stack; the dock itself never
  // claims it (by design, so the board stays live beside it). Esc meant for that
  // nested overlay must NOT also close the dock or yank focus to its opener.
  it('Esc defers to a nested overlay: the dock stays open and focus is not yanked', async () => {
    stubDesktop();
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    // Simulate a nested overlay (Modal/Sheet/Popover) claiming the stack, with
    // its own focus — the dock's Close button is no longer the focused element.
    const nestedClose = vi.fn();
    claimOverlay(nestedClose);
    const nestedControl = document.createElement('button');
    document.body.appendChild(nestedControl);
    nestedControl.focus();

    await user.keyboard('{Escape}');

    expect(screen.getByRole('complementary')).toBeInTheDocument(); // dock still open
    expect(nestedControl).toHaveFocus(); // focus was NOT yanked to the drawer opener

    releaseOverlay(nestedClose);
    document.body.removeChild(nestedControl);
  });

  // #549 — the real order: Radix closes its overlay on capture and calls preventDefault, so
  // the overlay's claim is already released when the dock's own listener runs.
  it('Esc already used by an overlay that has released its claim leaves the dock open', async () => {
    stubDesktop();
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const nestedClose = vi.fn();
    claimOverlay(nestedClose);
    const radix = (e: KeyboardEvent) => {
      e.preventDefault();
      releaseOverlay(nestedClose);
    };
    document.addEventListener('keydown', radix, { capture: true, once: true });
    await user.keyboard('{Escape}');
    expect(screen.getByRole('complementary')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('two docks side by side: one Esc closes only the newest', async () => {
    stubDesktop();
    const user = userEvent.setup();
    function Two() {
      const [a, setA] = useState(false);
      const [b, setB] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setA(true)}>A</button>
          <button type="button" onClick={() => setB(true)}>B</button>
          <SideDrawer open={b} onClose={() => setB(false)} title="Dock B">b</SideDrawer>
          <SideDrawer open={a} onClose={() => setA(false)} title="Dock A">a</SideDrawer>
        </>
      );
    }
    render(<Two />);
    await user.click(screen.getByRole('button', { name: 'A' }));
    await user.click(screen.getByRole('button', { name: 'B' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary', { name: 'Dock B' })).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Dock A' })).toBeInTheDocument();
  });
});

// #549 — an opener that is hidden (not unmounted) while the drawer is open gets focus back,
// by Close and by Esc, in both postures.
describe('SideDrawer — focus returns to an opener that was hidden while open', () => {
  function HidingHarness() {
    const [open, setOpen] = useState(false);
    const tab = useRef<HTMLButtonElement>(null);
    const openIt = () => {
      setOpen(true);
      tab.current?.blur(); // a browser blurs an element as it hides; jsdom does not
    };
    return (
      <>
        <button ref={tab} type="button" hidden={open} onClick={openIt}>
          Tab
        </button>
        <SideDrawer open={open} onClose={() => setOpen(false)} title="T" returnFocusTo={tab}>
          body
        </SideDrawer>
      </>
    );
  }
  it.each([
    ['phone', 'Close'],
    ['phone', 'Esc'],
    ['desktop', 'Close'],
    ['desktop', 'Esc'],
  ])('%s, %s', async (posture, how) => {
    if (posture === 'desktop') stubDesktop();
    const user = userEvent.setup();
    render(
      <StrictMode>
        <HidingHarness />
      </StrictMode>,
    );
    await user.click(screen.getByRole('button', { name: 'Tab' }));
    if (how === 'Esc') await user.keyboard('{Escape}');
    else await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tab' })).toHaveFocus());
  });
});
