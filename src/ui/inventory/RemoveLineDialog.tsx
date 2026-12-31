import { useState } from 'react';
import type { StockRow } from '@core/schema';
import { Button, Modal } from '@ui/primitives';
import { itemLabel } from './EquipmentRow';

/**
 * The question before the last unit of a line goes (A3-3, #585). Step to 0 is the way to
 * delete a line; this makes sure nobody does it by accident. The text reads the LIVE row, so
 * a count that a peer changes while it is open is the count the person agrees to. A row that
 * a peer deletes closes it (`item` becomes null).
 */
export interface RemoveLineDialogProps {
  /** The line to ask about, or null when there is no question. */
  item: StockRow | null;
  onClose: () => void;
  onRemove: (id: string) => Promise<void>;
}

export function RemoveLineDialog({ item, onClose, onRemove }: RemoveLineDialogProps) {
  // The Modal animates out for ~190 ms after `item` goes: keep the last line on show.
  const [shown, setShown] = useState(item);
  const [error, setError] = useState(false);
  if (item && item !== shown) {
    if (item.id !== shown?.id) setError(false);
    setShown(item);
  }

  const { label, sub } = shown ? itemLabel(shown) : { label: '', sub: undefined };
  const name = shown?.type === 'extension' && sub ? `${sub} ${label}` : label;
  const rig = shown?.apparatus ?? '';

  function close() {
    setError(false);
    onClose();
  }

  async function confirm() {
    if (!item) return; // a stray tap on the closing dialog
    try {
      await onRemove(item.id);
    } catch {
      setError(true); // a crew took a unit while the question was open
      return;
    }
    close();
  }

  return (
    <Modal
      open={item !== null}
      onClose={close}
      title={`Remove ${name} from ${rig}?`}
      variant="destructive"
      footer={
        <>
          <Button variant="secondary" onPress={close}>
            <span data-modal-cancel>Keep it</span>
          </Button>
          <Button variant="primary" destructive onPress={confirm}>
            Remove it
          </Button>
        </>
      }
    >
      <p>
        {shown && shown.quantity > 1
          ? `${rig} owns ${shown.quantity}. All ${shown.quantity} go off the inventory. If a crew took them to a shore point, keep them here and assign them in Operations.`
          : `This is the last one ${rig} owns, so the line goes off the inventory. If a crew took it to a shore point, keep it here and assign it in Operations.`}
      </p>
      {error && (
        <p role="alert" className="fs-modal-error">
          Couldn&rsquo;t remove it. If a crew has it on a shore point, return it first.
        </p>
      )}
    </Modal>
  );
}
