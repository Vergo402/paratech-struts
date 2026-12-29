import { Segmented } from '@ui/primitives';

// The Operations view switcher (#356 → tri-view). Three coordinated reads of the
// same shore points: Division (by floor), Board (kanban lanes by status), List
// (flat + sortable). The internal 'lanes' value reads "Status": "Board" is already
// the word on the Board|Cutting scope control beside it (#580).
// #580: glyph + word on every surface. The phone shows this inside the Layout &
// Filters sheet, because three words do not fit its control row.
export type BoardLayout = 'division' | 'lanes' | 'list';

function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <svg
      className="fs-viewtoggle-glyph"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const VIEW_OPTIONS = [
  {
    value: 'division',
    ariaLabel: 'Division view',
    // stacked floor bands
    label: (
      <>
        <Glyph>
          <rect x="4" y="4" width="16" height="4.5" rx="1" />
          <rect x="4" y="10" width="16" height="4.5" rx="1" />
          <rect x="4" y="16" width="16" height="4.5" rx="1" />
        </Glyph>
        Division
      </>
    ),
  },
  {
    value: 'lanes',
    ariaLabel: 'Status view',
    // a BOARD: frame + lane columns (the bare bars read as nothing — Alex)
    label: (
      <>
        <Glyph>
          <rect x="3.5" y="4" width="17" height="16" rx="2" />
          <path d="M9.2 4v16M14.8 4v16" />
        </Glyph>
        Status
      </>
    ),
  },
  {
    value: 'list',
    ariaLabel: 'List view',
    // flat rows
    label: (
      <>
        <Glyph>
          <path d="M4 6h16M4 12h16M4 18h10" />
        </Glyph>
        List
      </>
    ),
  },
] as const;

export function ViewToggle({
  value,
  onChange,
}: {
  value: BoardLayout;
  onChange: (v: BoardLayout) => void;
}) {
  return (
    <Segmented
      aria-label="Board layout"
      size="operational"
      options={VIEW_OPTIONS}
      value={value}
      onChange={(v) => onChange(v as BoardLayout)}
    />
  );
}
