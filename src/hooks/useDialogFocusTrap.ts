import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

interface SavedScrollLockStyles {
  htmlOverflow: string;
  htmlScrollbarGutter: string;
  bodyOverflow: string;
  bodyPaddingRight: string;
}

let activeScrollLocks = 0;
let savedScrollLockStyles: SavedScrollLockStyles | null = null;

function acquireScrollLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (activeScrollLocks === 0) {
    const html = document.documentElement;
    const body = document.body;
    const beforeBodyWidth = body.clientWidth;
    const existingBodyPaddingRight =
      Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;

    savedScrollLockStyles = {
      htmlOverflow: html.style.overflow,
      htmlScrollbarGutter: html.style.scrollbarGutter,
      bodyOverflow: body.style.overflow,
      bodyPaddingRight: body.style.paddingRight,
    };

    // Laat scrollbar-gutter tijdelijk los tijdens een geopende modal/drawer zodat
    // position:fixed overlays en drawers 100% naadloos tot de rechter vensterrand lopen,
    // en compenseer het werkelijke breedteverschil op body (border-box) voor 0px verspringing.
    html.style.scrollbarGutter = 'auto';
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';

    const widthDelta = body.clientWidth - beforeBodyWidth;
    if (widthDelta > 0) {
      body.style.paddingRight = `${existingBodyPaddingRight + widthDelta}px`;
    }
  }

  activeScrollLocks += 1;
}

function releaseScrollLock(): void {
  if (typeof document === 'undefined' || activeScrollLocks === 0) return;

  activeScrollLocks -= 1;
  if (activeScrollLocks === 0 && savedScrollLockStyles) {
    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = savedScrollLockStyles.htmlOverflow;
    html.style.scrollbarGutter = savedScrollLockStyles.htmlScrollbarGutter;
    body.style.overflow = savedScrollLockStyles.bodyOverflow;
    body.style.paddingRight = savedScrollLockStyles.bodyPaddingRight;
    savedScrollLockStyles = null;
  }
}

interface UseDialogFocusTrapOptions {
  isOpen: boolean;
  onClose: () => void;
  dialogRef: React.RefObject<HTMLElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
}

export function useDialogFocusTrap({
  isOpen,
  onClose,
  dialogRef,
  initialFocusRef,
  returnFocusRef,
}: UseDialogFocusTrapOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialogEl = dialogRef.current;

    const getFocusableElements = (): HTMLElement[] => {
      if (!dialogEl) return [];
      return Array.from(dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => {
          const style = window.getComputedStyle(el);
          return (
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            !el.hasAttribute('disabled')
          );
        }
      );
    };

    acquireScrollLock();

    const focusTarget = initialFocusRef?.current ?? getFocusableElements()[0] ?? dialogEl;
    focusTarget?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusables = getFocusableElements();
      if (focusables.length === 0) {
        event.preventDefault();
        dialogEl?.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || active === first || !dialogEl?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !dialogEl?.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      releaseScrollLock();
      const restoreEl = returnFocusRef?.current ?? previouslyFocused;
      restoreEl?.focus({ preventScroll: true });
    };
  }, [isOpen, dialogRef, initialFocusRef, returnFocusRef]);
}
