import { AnimatePresence, motion } from "motion/react";
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/primitives/Icon";
import { useFocusTrap } from "@/components/primitives/useFocusTrap";

const spring = { type: "spring" as const, stiffness: 380, damping: 36 };

type OverlayProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
};

function Panel({ onClose, label, children, variant }: Omit<OverlayProps, "open"> & { variant: "left" | "right" | "dialog" | "sheet" | "top" }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true, onClose);
  const offscreen =
    variant === "left"
      ? { x: "-100%" }
      : variant === "right"
        ? { x: "100%" }
        : variant === "sheet"
          ? { y: "100%" }
          : variant === "top"
            ? { y: "-100%" }
            : { y: 16, opacity: 0, scale: 0.98 };
  const onscreen = variant === "dialog" ? { y: 0, opacity: 1, scale: 1 } : variant === "sheet" || variant === "top" ? { y: 0 } : { x: 0 };
  return (
    <div className={`overlay overlay--${variant}`}>
      <motion.div className="overlay__scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose} />
      <motion.div
        ref={ref}
        className="overlay__panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        initial={offscreen}
        animate={onscreen}
        exit={offscreen}
        transition={spring}
      >
        <button type="button" className="overlay__close" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={24} />
        </button>
        {children}
      </motion.div>
    </div>
  );
}

export function Drawer({ side = "right", ...p }: OverlayProps & { side?: "left" | "right" }) {
  return createPortal(<AnimatePresence>{p.open ? <Panel key="d" variant={side} onClose={p.onClose} label={p.label}>{p.children}</Panel> : null}</AnimatePresence>, document.body);
}

export function Dialog(p: OverlayProps) {
  return createPortal(<AnimatePresence>{p.open ? <Panel key="d" variant="dialog" onClose={p.onClose} label={p.label}>{p.children}</Panel> : null}</AnimatePresence>, document.body);
}

/** Bottom sheet for the filter controls below 1280px. */
export function Sheet(p: OverlayProps) {
  return createPortal(<AnimatePresence>{p.open ? <Panel key="d" variant="sheet" onClose={p.onClose} label={p.label}>{p.children}</Panel> : null}</AnimatePresence>, document.body);
}

/** Panel that drops from the top edge, used by header search. */
export function TopPanel(p: OverlayProps) {
  return createPortal(<AnimatePresence>{p.open ? <Panel key="d" variant="top" onClose={p.onClose} label={p.label}>{p.children}</Panel> : null}</AnimatePresence>, document.body);
}
