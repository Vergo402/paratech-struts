import type { ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BackHead } from '@ui/admin/BackHead';
import { useDepartment } from '@ui/hooks';
// The canonical user manual (docs/USER-MANUAL.md) rendered in-app — one source of
// truth, imported as raw text so it can never drift from the committed doc. GFM
// gives the manual's tables + task lists. react-markdown renders no raw HTML by
// default, so the trusted doc is also XSS-inert.
import manual from '../../../docs/USER-MANUAL.md?raw';
import './help.css';

/** "1. Getting Started" and "Getting Started" give the same id, so a Contents line finds
 *  its numbered chapter without a link in the manual itself. */
const chapterId = (text: string) =>
  text
    .toLowerCase()
    .replace(/^\d+\.\s*/, '')
    .replace(/[^a-z0-9]+/g, '-');

const CHAPTERS = new Set([...manual.matchAll(/^## (.+)$/gm)].map((m) => chapterId(m[1]!)));

/** A jump inside the page. It adds no history entry, so Back still leaves the guide. */
function ChapterLink({ id, children }: { id: string; children: ReactNode }) {
  return (
    <a
      href={`#${id}`}
      className="fs-help-toc"
      onClick={(e) => {
        e.preventDefault();
        const heading = document.getElementById(id);
        heading?.scrollIntoView();
        heading?.focus({ preventScroll: true });
      }}
    >
      {children}
    </a>
  );
}

const components: Components = {
  h2: ({ children }) => (
    <h2 id={chapterId(String(children))} tabIndex={-1}>
      {children}
    </h2>
  ),
  li: ({ children }) => {
    const id = typeof children === 'string' ? chapterId(children) : '';
    return <li>{CHAPTERS.has(id) ? <ChapterLink id={id}>{children}</ChapterLink> : children}</li>;
  },
};

/**
 * HelpRoute — the in-app user guide, reachable from Settings → Help & reference.
 * Read-only long-form: the manual rendered to themed prose. Open to guests, whose
 * Back goes to Quick Find because Settings is closed to them.
 */
export function HelpRoute() {
  const { department } = useDepartment();
  return (
    <div className="fs-help">
      <BackHead title="User guide" parent={department ? '/settings/help' : '/quickfind'} />
      <article className="fs-help-doc">
        <Markdown remarkPlugins={[remarkGfm]} components={components}>
          {manual}
        </Markdown>
      </article>
    </div>
  );
}
