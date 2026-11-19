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
import { t } from '../i18n';

// mode 'writeoff': removes every remaining box (expired or damaged stock).
// mode 'adjust':   adds or removes a number of boxes (stock count correction).
// Both need a reason, which is saved in stock_adjustments with the user's id.
export function BatchAdjustDialog({ batch, productName, mode, onDone, onClose }) {
  const dispatch = useDispatch();
  const isWriteOff = mode === 'writeoff';
  const [change, setChange] = useState('');
  const [reason, setReason] = useState(isWriteOff && batch.days_left < 0 ? t('Expired') : '');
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
            ? t('Batch {batch} written off: {boxes} removed', {
                batch: batch.batch_number,
                boxes: pluralize(batch.quantity_remaining, 'box', 'boxes'),
              })
            : t('Batch {batch} adjusted by {change}', { batch: batch.batch_number, change: `${quantityChange > 0 ? '+' : ''}${quantityChange}` })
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
    <Modal title={isWriteOff ? t('Write off batch') : t('Adjust stock')} onClose={saving ? () => {} : onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        <p>
          {isWriteOff ? (
            t('Writing off removes all {boxes} of batch {batch} ({product}) from stock. This cannot be undone.', {
              boxes: pluralize(batch.quantity_remaining, 'box', 'boxes'),
              batch: batch.batch_number,
              product: productName,
            })
          ) : (
            t('Batch {batch} ({product}) has {boxes}. Enter how many to add or remove.', {
              boxes: pluralize(batch.quantity_remaining, 'box', 'boxes'),
              batch: batch.batch_number,
              product: productName,
            })
          )}
        </p>
        {!isWriteOff && (
          <TextField
            label={t('Change in boxes')}
            required
            numeric
            type="number"
            help={t('Negative to remove (for example -3), positive to add.')}
            error={errors.quantity_change}
            value={change}
            onChange={(event) => setChange(event.target.value)}
          />
        )}
        <TextField
          label={t('Reason')}
          required
          help={t('Saved with your name in the stock adjustment record.')}
          error={errors.reason}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <div className="modal-actions">
          <Button onClick={onClose} disabled={saving}>
            {t('Go back')}
          </Button>
          <Button type="submit" variant={isWriteOff ? 'danger' : 'primary'} loading={saving}>
            {isWriteOff ? t('Write off batch') : t('Adjust stock')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
