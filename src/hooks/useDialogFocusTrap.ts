import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

export interface UseDialogFocusTrapOptions {
  isOpen: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  lockBodyScroll?: boolean;
}

/**
 * Manages accessible dialog keyboard focus:
 * - Moves initial focus inside the dialog on open
 * - Traps Tab / Shift+Tab within focusable elements (dynamically queried)
 * - Handles Escape to close
 * - Restores focus to the triggering element on close
 */
export function useDialogFocusTrap({
  isOpen,
  dialogRef,
  initialFocusRef,
  onClose,
  lockBodyScroll = false,
}: UseDialogFocusTrapOptions): void {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const container = dialogRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = lockBodyScroll ? document.body.style.overflow : '';
    if (lockBodyScroll) {
      document.body.style.overflow = 'hidden';
    }

    const focusableOnOpen = getFocusableElements(container);
    const initialTarget = initialFocusRef?.current ?? focusableOnOpen[0] ?? container;
    initialTarget.focus({ preventScroll: true });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab') return;

      const focusable = getFocusableElements(container);
      if (focusable.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const isInside = active ? container.contains(active) : false;

      if (e.shiftKey) {
        if (!isInside || active === first) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (!isInside || active === last) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (lockBodyScroll) {
        document.body.style.overflow = prevOverflow;
      }
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen, dialogRef, initialFocusRef, lockBodyScroll]);
}
