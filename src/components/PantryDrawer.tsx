import { useRef } from 'react';
import { Check, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { STANDARD_PANTRY } from '../types/recipe';

interface PantryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function PantryDrawer({
  isOpen,
  onClose,
  returnFocusRef,
}: PantryDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const totalCount = STANDARD_PANTRY.reduce((sum, group) => sum + group.items.length, 0);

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
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pantry-drawer-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <h2 id="pantry-drawer-title">Mijn standaard voorraadkast</h2>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Sluit voorraadkast"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Inhoud standaard voorraadkast"
        >
          <p className="drawer-intro">
            Deze <strong>{totalCount} basisproducten</strong> staan standaard in
            huis en tellen bij recepten en kostenschattingen altijd als{' '}
            <strong>€ 0,00</strong>. Op een receptpagina kun je ze met één tik
            verbergen van je boodschappenlijst.
          </p>

          {STANDARD_PANTRY.map((group) => (
            <section key={group.titel} aria-label={group.titel}>
              <h3 className="pantry-group-title">{group.titel}</h3>
              <ul className="pantry-list">
                {group.items.map((item) => (
                  <li
                    key={item}
                    className={`pantry-list-item${
                      item.length > 24 ? ' pantry-list-item--wide' : ''
                    }`}
                  >
                    <Check
                      size={15}
                      className="pantry-check-icon"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
