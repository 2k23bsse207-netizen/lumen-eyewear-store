'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

export interface ToastContextValue {
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const ToastMessageContext = createContext<string | null>(null);
const ToastActionContext = createContext<((msg: string) => void) | undefined>(
  undefined
);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  return (
    <ToastActionContext.Provider value={showToast}>
      <ToastMessageContext.Provider value={toastMessage}>
        {children}
      </ToastMessageContext.Provider>
    </ToastActionContext.Provider>
  );
}

export function useShowToast(): (msg: string) => void {
  const showToast = useContext(ToastActionContext);
  if (!showToast) {
    throw new Error('useShowToast must be used within ToastProvider');
  }
  return showToast;
}

export function useToastMessage(): string | null {
  useShowToast();
  return useContext(ToastMessageContext);
}

export function useToast(): ToastContextValue {
  const showToast = useShowToast();
  const toastMessage = useContext(ToastMessageContext);
  return useMemo(() => ({ toastMessage, showToast }), [toastMessage, showToast]);
}
