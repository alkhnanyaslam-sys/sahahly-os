"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * تنبيهات نجاح/تنبيه موحّدة خفيفة (عينة المرحلة 1): aria-live،
 * إغلاق تلقائي بعد 4 ثوانٍ ويدوي، بلا مكتبات. الاستخدام:
 * const toast = useToast(); toast("اتحفظ الحضور ✓");
 */
type ToastKind = "success" | "info";
interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(
  () => undefined
);

export function useToast() {
  return useContext(ToastContext);
}

export default function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (message: string, kind: ToastKind = "success") => {
      const id = nextId.current++;
      setItems((current) => [...current.slice(-2), { id, message, kind }]);
      window.setTimeout(() => dismiss(id), 4000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="nz-toast-stack" aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <div key={item.id} className={`nz-toast nz-toast-${item.kind}`} role="status">
            <span aria-hidden="true">{item.kind === "success" ? "✓" : "ℹ"}</span>
            <span>{item.message}</span>
            <button
              type="button"
              className="nz-toast-close"
              aria-label="إغلاق التنبيه"
              onClick={() => dismiss(item.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
