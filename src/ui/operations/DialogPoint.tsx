import type { ShorePoint } from '@core/schema';
import { Badge, MeasurementValue } from '@ui/primitives';
import { shorePointDrawerTitle } from './ShorePointCard';
import { cardLocation } from './cardParts';

/**
 * WHICH shore point a dialog acts on (#578) — the Quick View name plus the location,
 * at the top of every dialog that takes stock or returns it. The three posts of one
 * 3-Post share a number and a label, so `post` adds the card's POST badge; leave it
 * off when the dialog acts on the whole shore.
 */
export function DialogPoint({ sp, post, opening }: { sp: ShorePoint; post?: boolean; opening?: boolean }) {
  return (
    <div className="fs-dialog-point">
      <p className="fs-dialog-point-name">
        <span>{shorePointDrawerTitle(sp)}</span>
        {post && sp.groupIndex && sp.groupTotal ? (
          <Badge variant="label">{`POST ${sp.groupIndex}/${sp.groupTotal}`}</Badge>
        ) : null}
      </p>
      <p className="fs-dialog-point-loc">
        {cardLocation(sp)}
        {opening && (
          <>
            {' · '}
            <MeasurementValue eighths={sp.measurementEighths} /> opening
          </>
        )}
      </p>
    </div>
  );
}
