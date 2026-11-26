import { useRef } from 'react';
import { Printer, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { Recipe } from '../types/recipe';
import { PrintCard } from './PrintCard';

interface PrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPrint: () => void;
  recipe: Recipe;
  personen: number;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function PrintPreviewModal({
  isOpen,
  onClose,
  onPrint,
  recipe,
  personen,
  returnFocusRef,
}: PrintPreviewModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusRef,
  });

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop modal-backdrop--center"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="preview-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="print-preview-title"
        tabIndex={-1}
      >
        <div className="preview-dialog-header">
          <h2 id="print-preview-title">A4-voorbeeld</h2>
          <div className="preview-dialog-actions">
            <button
              type="button"
              className="btn btn-primary preview-print-btn"
              onClick={onPrint}
            >
              <Printer size={18} aria-hidden="true" />
              <span>Afdrukken</span>
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="Sluit A4-printvoorbeeld"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className="preview-dialog-body"
          tabIndex={0}
          role="region"
          aria-label="Scrollbaar A4-printvoorbeeld"
        >
          <div className="preview-paper-frame">
            <PrintCard recipe={recipe} personen={personen} />
          </div>
        </div>
      </div>
    </div>
  );
}
