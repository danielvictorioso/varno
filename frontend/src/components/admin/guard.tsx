import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, useNavigate, type LinkProps } from "react-router";
import { ConfirmDialog } from "@/components/admin/parts";

type Guard = {
  setDirty: (dirty: boolean) => void;
  /** Navigates, asking first when the editor has unsaved changes. */
  go: (to: string) => void;
};

const GuardContext = createContext<Guard | null>(null);

/**
 * BrowserRouter has no navigation blocker, so in-app links go through `go` and reloads or tab closes
 * go through `beforeunload`. Both only matter while a form reports itself dirty.
 */
export function DirtyGuardProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const dirty = useRef(false);
  const [target, setTarget] = useState<string | null>(null);

  const setDirty = useCallback((d: boolean) => {
    dirty.current = d;
  }, []);

  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  const go = useCallback(
    (to: string) => {
      if (dirty.current) setTarget(to);
      else void navigate(to);
    },
    [navigate],
  );

  const value = useMemo(() => ({ setDirty, go }), [setDirty, go]);
  return (
    <GuardContext.Provider value={value}>
      {children}
      <ConfirmDialog
        open={target !== null}
        title="Leave without saving?"
        body={<p>You have changes that are not saved. If you leave now they are lost.</p>}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onClose={() => setTarget(null)}
        onConfirm={() => {
          const to = target;
          dirty.current = false;
          setTarget(null);
          if (to) void navigate(to);
        }}
      />
    </GuardContext.Provider>
  );
}

export function useDirtyGuard(): Guard {
  const g = useContext(GuardContext);
  if (!g) throw new Error("useDirtyGuard must be used inside DirtyGuardProvider");
  return g;
}

/** Reports the editor's dirty state and clears it on unmount. */
export function useReportDirty(dirty: boolean) {
  const { setDirty } = useDirtyGuard();
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
}

/** A router Link that respects the dirty guard. Modified clicks (new tab) pass through. */
export function GuardedLink({ to, onClick, ...rest }: LinkProps & { to: string }) {
  const { go } = useDirtyGuard();
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return <Link {...rest} to={to} onClick={handle} />;
}
