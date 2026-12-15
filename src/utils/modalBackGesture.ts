import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';

interface ModalStackEntry {
  id: number;
  onClose: () => void;
}

const modalStack: ModalStackEntry[] = [];
let nextModalId = 1;
let globalListenersAttached = false;
let suppressNextPopState = false;

function ensureGlobalModalBackListeners() {
  if (globalListenersAttached || typeof window === 'undefined') return;
  globalListenersAttached = true;

  // 1. Capacitor Native Android hardware back button & edge-swipe gesture
  window.addEventListener('app:android-back', (e: Event) => {
    if (modalStack.length === 0) return;
    e.preventDefault();
    const top = modalStack[modalStack.length - 1];
    top.onClose();
  });

  // 2. Web / Mobile Browser back gesture (popstate)
  window.addEventListener('popstate', () => {
    if (suppressNextPopState) {
      suppressNextPopState = false;
      return;
    }
    if (Capacitor.isNativePlatform()) return;
    if (modalStack.length === 0) return;

    const currentModalId = window.history.state?.__railModalId;
    const top = modalStack[modalStack.length - 1];
    // Close top modal if its history entry was just popped
    if (currentModalId !== top.id) {
      // Remove top entry before invoking onClose so cleanup won't call history.back() again
      modalStack.pop();
      top.onClose();
    }
  });
}

/**
 * Registers an open modal/drawer with the global LIFO back-gesture stack so
 * both Android native back gestures and mobile browser edge-swipe back close
 * only the topmost modal without navigating away or triggering extra API calls.
 */
export function useModalBackGesture(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    ensureGlobalModalBackListeners();

    const id = nextModalId++;
    const entry: ModalStackEntry = {
      id,
      onClose: () => onCloseRef.current(),
    };
    modalStack.push(entry);

    const isNative = Capacitor.isNativePlatform();
    if (!isNative && typeof window !== 'undefined') {
      try {
        const nextState = { ...(window.history.state || {}), __railModalId: id };
        window.history.pushState(nextState, '', window.location.href);
      } catch {
        // Ignore history pushState restrictions
      }
    }

    return () => {
      const idx = modalStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        modalStack.splice(idx, 1);
      }
      if (!isNative && typeof window !== 'undefined' && window.history.state?.__railModalId === id) {
        try {
          suppressNextPopState = true;
          window.history.back();
        } catch {
          suppressNextPopState = false;
        }
      }
    };
  }, [isOpen]);
}
