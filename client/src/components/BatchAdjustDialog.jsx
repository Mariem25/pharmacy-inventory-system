// Dialog to write off a whole batch, or to correct its quantity.
// Used on the inventory page and on the alerts page.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { showToast } from '../store/toastSlice';
import { fetchCounts } from '../store/countsSlice';
import { Modal } from './Modal';
import { Button } from './ui';
import { TextField } from './Field';
import { pluralize } from '../format';

// mode 'writeoff': removes every remaining box (expired or damaged stock).
// mode 'adjust':   adds or removes a number of boxes (stock count correction).
// Both need a reason, which is saved in stock_adjustments with the user's id.
export function BatchAdjustDialog({ batch, productName, mode, onDone, onClose }) {
  const dispatch = useDispatch();
  const isWriteOff = mode === 'writeoff';
  const [change, setChange] = useState('');
  const [reason, setReason] = useState(isWriteOff && batch.days_left < 0 ? 'Expired' : '');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const quantityChange = isWriteOff ? -batch.quantity_remaining : Number(change);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      await api.post(`/batches/${batch.id}/adjust`, { quantity_change: quantityChange, reason });
      dispatch(
        showToast(
          isWriteOff
            ? `Batch ${batch.batch_number} written off: ${pluralize(batch.quantity_remaining, 'box', 'boxes')} removed`
            : `Batch ${batch.batch_number} adjusted by ${quantityChange > 0 ? '+' : ''}${quantityChange}`
        )
      );
      dispatch(fetchCounts()); // the alerts badge may have changed
      onDone();
    } catch (err) {
      // Field messages go under the fields; anything else under the reason.
      setErrors(Object.keys(err.details).length > 0 ? err.details : { reason: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={isWriteOff ? 'Write off batch' : 'Adjust stock'} onClose={saving ? () => {} : onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        <p>
          {isWriteOff ? (
            <>
              Writing off removes all <strong>{pluralize(batch.quantity_remaining, 'box', 'boxes')}</strong> of batch{' '}
              <strong>{batch.batch_number}</strong> ({productName}) from stock. This cannot be undone.
            </>
          ) : (
            <>
              Batch <strong>{batch.batch_number}</strong> ({productName}) has{' '}
              <strong>{pluralize(batch.quantity_remaining, 'box', 'boxes')}</strong>. Enter how many to add or remove.
            </>
          )}
        </p>
        {!isWriteOff && (
          <TextField
            label="Change in boxes"
            required
            numeric
            type="number"
            help="Negative to remove (for example -3), positive to add."
            error={errors.quantity_change}
            value={change}
            onChange={(event) => setChange(event.target.value)}
          />
        )}
        <TextField
          label="Reason"
          required
          help="Saved with your name in the stock adjustment record."
          error={errors.reason}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <div className="modal-actions">
          <Button onClick={onClose} disabled={saving}>
            Go back
          </Button>
          <Button type="submit" variant={isWriteOff ? 'danger' : 'primary'} loading={saving}>
            {isWriteOff ? 'Write off batch' : 'Adjust stock'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
