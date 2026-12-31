import { useNavigate } from '@tanstack/react-router';
import { Button, Card, Modal } from '@ui/primitives';
import { useDepartment } from '@ui/hooks';
import { LESSON_QUICK_FIND } from './tours';

/**
 * ChecklistHub — the getting-started home (a form Modal: a focused panel that
 * scrolls). Professional, no gamification: a plain progress count, tappable
 * lessons, and rows that open the other screens.
 * Closing it (Done / Esc) marks the tour seen; it stays replayable from Settings.
 */
function CheckMark({ done }: { done: boolean }) {
  return done ? (
    <svg className="fs-ob-check is-done" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M7 12.5l3 3 7-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg className="fs-ob-check" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function Row({
  done,
  title,
  desc,
  onPress,
}: {
  /** Leave out for a row that is not a task: it gets a chevron and no check circle. */
  done?: boolean;
  title: string;
  desc: string;
  onPress?: () => void;
}) {
  return (
    <Card className="fs-ob-row" onPress={onPress}>
      {done !== undefined && <CheckMark done={done} />}
      <span className="fs-ob-row-text">
        <span className="fs-ob-row-title">{title}</span>
        <span className="fs-ob-row-desc">{desc}</span>
      </span>
      {done === undefined && (
        <svg className="fs-ob-row-chev" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      )}
    </Card>
  );
}

export interface ChecklistHubProps {
  doneLessons: string[];
  onStartLesson: (id: string) => void;
  onClose: () => void;
}

export function ChecklistHub({ doneLessons, onStartLesson, onClose }: ChecklistHubProps) {
  const { department } = useDepartment();
  const navigate = useNavigate();
  const quickFindDone = doneLessons.includes(LESSON_QUICK_FIND);
  const deptDone = department != null;

  // Close first: the host stays mounted across tabs and would cover the screen.
  const openScreen = (to: string) => {
    onClose();
    void navigate({ to });
  };

  // Progress counts only the starter tasks, not the rows that open a screen.
  const tracked = [quickFindDone, deptDone];
  const completed = tracked.filter(Boolean).length;
  const total = tracked.length;
  const pct = Math.round((completed / total) * 100);

  return (
    <Modal
      open
      variant="form"
      title="Getting started"
      onClose={onClose}
      footer={
        <Button variant="primary" size="standard" onPress={onClose}>
          <span data-modal-cancel>Done</span>
        </Button>
      }
    >
      <div className="fs-ob-hub">
        <div className="fs-ob-progress">
          <div className="fs-ob-progress-track">
            <span className="fs-ob-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <p className="fs-ob-progress-label">
            {completed} of {total} done
          </p>
        </div>

        <Row
          done={quickFindDone}
          title="Run your first Quick Find"
          desc="Turn a measurement into a strut pick."
          onPress={() => onStartLesson(LESSON_QUICK_FIND)}
        />
        <Row
          done={deptDone}
          title="Set up your department"
          desc={deptDone ? (department?.name ?? 'Department set') : 'Create or join one to sync your work.'}
        />

        <h3 className="fs-ob-screens-head">Go to a screen</h3>
        <Row title="Operations" desc="Track shore points cradle to grave." onPress={() => openScreen('/operations')} />
        <Row title="Inventory" desc="Manage struts across your rigs." onPress={() => openScreen('/inventory')} />
        <Row title="Command" desc="Run the ICS board and org chart." onPress={() => openScreen('/command')} />
      </div>
    </Modal>
  );
}
