import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/primitives/Icon";

type ToastKind = "info" | "error" | "success";
type ToastItem = { id: number; message: string; kind: ToastKind };
type ToastApi = { show: (message: string, kind?: ToastKind) => void };

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

const DURATION = 4000;

function ToastView({ item, onDone }: { item: ToastItem; onDone: (id: number) => void }) {
  const timer = useRef<number | undefined>(undefined);
  const start = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onDone(item.id), DURATION);
  }, [item.id, onDone]);
  const stop = () => window.clearTimeout(timer.current);
  // Start on mount through a ref callback so hover can pause and resume.
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (node) start();
      else stop();
    },
    [start],
  );
  return (
    <div ref={ref} className={`toast toast--${item.kind}`} onMouseEnter={stop} onMouseLeave={start}>
      <Icon name={item.kind === "error" ? "alert" : item.kind === "success" ? "check" : "info"} size={20} />
      <span>{item.message}</span>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const show = useCallback((message: string, kind: ToastKind = "info") => {
    setItems((l) => [...l.slice(-2), { id: nextId.current++, message, kind }]);
  }, []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <ToastView key={t.id} item={t} onDone={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
