import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Printer, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { ComposedMeal } from '../utils/compose';
import { PrintCard } from './PrintCard';

const A4_MAX_PX = 1040;

interface PrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPrint: () => void;
  meal: ComposedMeal;
  personen: number;
  hidePantryOnPrint: boolean;
  onToggleHidePantryOnPrint: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

type FitStatus = 'measured-ok' | 'measured-warn' | 'unmeasured';

export function PrintPreviewModal({
  isOpen,
  onClose,
  onPrint,
  meal,
  personen,
  hidePantryOnPrint,
  onToggleHidePantryOnPrint,
  returnFocusRef,
}: PrintPreviewModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const paperFrameRef = useRef<HTMLDivElement | null>(null);
  const [fitStatus, setFitStatus] = useState<FitStatus>('unmeasured');

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusRef,
  });

  useEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      const card = paperFrameRef.current?.querySelector('.print-card') as HTMLElement | null;
      if (!card) return;
      // Alleen op brede 2-koloms A4-weergave daadwerkelijk meten; op smal scherm stapelt preview 1-koloms
      if (window.innerWidth >= 680) {
        setFitStatus(
          card.getBoundingClientRect().height <= A4_MAX_PX
            ? 'measured-ok'
            : 'measured-warn'
        );
      } else {
        setFitStatus('unmeasured');
      }
    };
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    };
  }, [isOpen, meal, personen, hidePantryOnPrint]);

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

        <div className="preview-subbar">
          <button
            type="button"
            className="btn btn-secondary preview-pantry-btn"
            aria-pressed={hidePantryOnPrint}
            onClick={onToggleHidePantryOnPrint}
          >
            {hidePantryOnPrint ? (
              <Eye size={16} aria-hidden="true" />
            ) : (
              <EyeOff size={16} aria-hidden="true" />
            )}
            <span>
              {hidePantryOnPrint
                ? `Toon voorraad (${meal.totalPantryCount})`
                : `Verberg voorraad (${meal.totalPantryCount})`}
            </span>
          </button>

          <span
            className={`preview-fit-pill${
              fitStatus === 'measured-ok'
                ? ' preview-fit-pill--ok'
                : fitStatus === 'measured-warn'
                ? ' preview-fit-pill--warn'
                : ' preview-fit-pill--neutral'
            }`}
          >
            {fitStatus === 'measured-ok'
              ? 'Past op 1 A4'
              : fitStatus === 'measured-warn'
              ? 'Krap op 1 A4 — verberg voorraad'
              : '2-koloms A4 bij afdrukken'}
          </span>
        </div>

        <div
          className="preview-dialog-body"
          tabIndex={0}
          role="region"
          aria-label="Scrollbaar A4-printvoorbeeld"
        >
          <div ref={paperFrameRef} className="preview-paper-frame">
            <PrintCard
              meal={meal}
              personen={personen}
              hidePantry={hidePantryOnPrint}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
