// Shows the messages from the toasts slice at the bottom right.
// Success messages leave after 4 seconds; errors stay until dismissed.
import { useDispatch, useSelector } from 'react-redux';
import { CircleCheck, CircleAlert, X } from 'lucide-react';
import { toastDismissed } from '../store/toastSlice';
import { t } from '../i18n';

export function Toasts() {
  const toasts = useSelector((state) => state.toasts);
  const dispatch = useDispatch();

  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}>
          {toast.type === 'error' ? <CircleAlert size={16} aria-hidden="true" /> : <CircleCheck size={16} aria-hidden="true" />}
          <span>{toast.message}</span>
          <button className="toast-close" onClick={() => dispatch(toastDismissed(toast.id))} aria-label={t('Dismiss message')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
