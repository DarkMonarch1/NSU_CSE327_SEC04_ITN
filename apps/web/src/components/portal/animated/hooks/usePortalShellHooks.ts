'use client';

import { RefObject, useEffect, useState } from 'react';

/**
 * Invokes `onClose` when Escape is pressed while `open` is true.
 */
export function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);
}

/**
 * Calm real-time UX: keeps WebSocket/SSE sync silent and surfaces a subtle
 * reconnecting indicator ONLY if the connection stays down for > `delayMs`.
 */
export function useDelayedOfflineNotice(connected: boolean, delayMs = 3000): boolean {
  const [showNotice, setShowNotice] = useState(false);

  useEffect(() => {
    if (connected) {
      setShowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setShowNotice(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [connected, delayMs]);

  return showNotice;
}

/**
 * Focuses the given search input when the user presses `/` outside form fields.
 */
export function useSearchShortcut(inputRef: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputRef]);
}
