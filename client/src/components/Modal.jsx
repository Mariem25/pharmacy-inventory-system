// Modal window and the confirmation dialog built on it.
import { useEffect, useRef } from 'react';
import { Button } from './ui';
import { t } from '../i18n';

// A window on top of the page. Closes with the Escape key or a click on
// the dark background. Focus moves into it when it opens.
export function Modal({ title, wide, onClose, children }) {
  const boxRef = useRef(null);
  // Always call the newest onClose without re-running the effect below
  // (re-running it would pull focus out of an input while the user types).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Runs once when the modal opens, and cleans up when it closes.
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    boxRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.(); // give focus back to the button that opened it
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={boxRef}
        className={`modal ${wide ? 'modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// Asked before anything that changes stock or cannot be undone.
// `children` says exactly what will happen ("Cancelling releases 6 reserved boxes.").
// `danger` makes the confirm button red (reject, cancel, write off).
// `confirmDisabled` keeps the confirm button off until a condition is met (a ticked box, for example).
export function ConfirmDialog({ title, confirmLabel, danger, loading, error, confirmDisabled, onConfirm, onClose, children }) {
  return (
    <Modal title={title} onClose={loading ? () => {} : onClose}>
      <div className="stack">
        <div>{children}</div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-actions">
        <Button onClick={onClose} disabled={loading}>
          {t('Go back')}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} loading={loading} disabled={confirmDisabled} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
