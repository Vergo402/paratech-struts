import type { RefObject } from 'react';

/**
 * ChecklistTab — the persistent edge tab that summons a checklist side-drawer
 * (ADR-019, side-drawer.md "summon tab"). A thumb-reachable labeled tab anchored to
 * the right screen edge. The caller passes `hidden` while a drawer is open and must
 * NOT unmount the tab: the drawer returns focus to it (`buttonRef`) on close (#549).
 */
export interface ChecklistTabProps {
  onOpen: () => void;
  label: string;
  hidden?: boolean;
  buttonRef?: RefObject<HTMLButtonElement>;
}

export function ChecklistTab({ onOpen, label, hidden, buttonRef }: ChecklistTabProps) {
  return (
    <button ref={buttonRef} type="button" className="fs-checklist-tab" onClick={onOpen} aria-label={label} hidden={hidden}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="3" y="2.5" width="14" height="15" rx="2" stroke="currentColor" strokeWidth="1.6" />
        <path d="M6.5 9.5L9 12L13.5 6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="fs-checklist-tab-label" aria-hidden="true">
        Checklist
      </span>
    </button>
  );
}
