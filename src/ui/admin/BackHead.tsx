import type { ReactNode } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useHasRailNav } from '@ui/primitives';
import { BackIcon } from './icons';
import './admin.css';

/**
 * The head of a page one level below a Settings page (Users & roles, Audit log, User
 * guide). Back opens the page the person came from; after a cold load there is none, so
 * it opens `parent`. On phone the shell header shows the title, so only Back shows here.
 */
export function BackHead({ title, parent, children }: { title: string; parent: string; children?: ReactNode }) {
  const rail = useHasRailNav();
  const navigate = useNavigate();
  const { history } = useRouter();
  const back = () => (history.canGoBack() ? history.back() : void navigate({ to: parent }));

  return (
    <div className="fs-um-head">
      {rail ? (
        <>
          <button type="button" className="fs-um-back" aria-label="Back" onClick={back}>
            <BackIcon />
          </button>
          <h1 className="fs-um-title">{title}</h1>
        </>
      ) : (
        <button type="button" className="fs-um-back fs-um-back--text" onClick={back}>
          <span aria-hidden="true">‹</span> Back
        </button>
      )}
      {children}
    </div>
  );
}
