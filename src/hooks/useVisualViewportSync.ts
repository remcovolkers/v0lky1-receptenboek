import { useEffect } from 'react';

const KEYBOARD_HEIGHT_THRESHOLD_PX = 120;
const MOBILE_BREAKPOINT_PX = 1024;

function isTextInputElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden', 'range', 'color'].includes(
      type
    );
  }
  return false;
}

/**
 * Synchroniseert de actuele `window.visualViewport` (hoogte + offsetTop) naar CSS-variabelen
 * (`--vvh`, `--vv-top`, `--keyboard-inset`) en `html[data-keyboard-open="true"]` zodat
 * drawers, chat-composers en modals op zowel iOS Safari (`resizes-visual`) als Android Chrome
 * (`interactive-widget=resizes-content`) rotsvast binnen het zichtbare scherm blijven zodra
 * het mobiele toetsenbord opent.
 */
export function useVisualViewportSync(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const root = document.documentElement;
    let rafId: number | null = null;
    let lastWidth = window.innerWidth;
    let baselineHeight = Math.max(
      window.innerHeight,
      window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight
    );

    const applyViewportMetrics = () => {
      rafId = null;
      const vv = window.visualViewport;
      const currentWidth = window.innerWidth;
      const layoutHeight = window.innerHeight;
      const vvHeight = vv ? Math.round(vv.height) : layoutHeight;
      const vvTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

      // Reset baseline zodra schermbreedte / oriëntatie verandert; verhoog anders mee met maximale hoogte
      if (Math.abs(currentWidth - lastWidth) > 20) {
        lastWidth = currentWidth;
        baselineHeight = Math.max(layoutHeight, vvHeight);
      } else {
        const candidateHeight = Math.max(layoutHeight, vvHeight);
        if (candidateHeight > baselineHeight) {
          baselineHeight = candidateHeight;
        }
      }

      const visualDelta = Math.max(0, Math.round(layoutHeight - vvHeight));
      const baselineDelta = Math.max(0, Math.round(baselineHeight - vvHeight));
      const keyboardHeight = Math.max(visualDelta, baselineDelta);
      const isMobile = currentWidth < MOBILE_BREAKPOINT_PX;
      const inputFocused = isTextInputElement(document.activeElement);

      // iOS resizes-visual: visualDelta > 120; Android resizes-content: baselineDelta > 120 terwijl invoerveld focus heeft
      const keyboardOpen =
        isMobile &&
        (visualDelta > KEYBOARD_HEIGHT_THRESHOLD_PX ||
          (inputFocused && baselineDelta > KEYBOARD_HEIGHT_THRESHOLD_PX));

      root.style.setProperty('--vvh', `${vvHeight}px`);
      root.style.setProperty('--vv-top', `${vvTop}px`);
      root.style.setProperty(
        '--keyboard-inset',
        `${keyboardOpen ? keyboardHeight : 0}px`
      );

      if (keyboardOpen) {
        root.dataset.keyboardOpen = 'true';
      } else {
        delete root.dataset.keyboardOpen;
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(applyViewportMetrics);
    };

    applyViewportMetrics();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', scheduleSync);
    vv?.addEventListener('scroll', scheduleSync);
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('orientationchange', scheduleSync);
    document.addEventListener('focusin', scheduleSync);
    document.addEventListener('focusout', scheduleSync);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      vv?.removeEventListener('resize', scheduleSync);
      vv?.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', scheduleSync);
      document.removeEventListener('focusin', scheduleSync);
      document.removeEventListener('focusout', scheduleSync);
      root.style.removeProperty('--vvh');
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--keyboard-inset');
      delete root.dataset.keyboardOpen;
    };
  }, []);
}
