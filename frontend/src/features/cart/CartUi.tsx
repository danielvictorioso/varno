import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";

type Flight = { id: number; src: string; from: DOMRect; to: DOMRect };
type CartUi = {
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  flyToCart: (src: string, from: DOMRect) => void;
};

const Ctx = createContext<CartUi | null>(null);

export function useCartUi(): CartUi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCartUi outside CartUiProvider");
  return v;
}

let flightId = 1;

export function CartUiProvider({ children }: { children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [flights, setFlights] = useState<Flight[]>([]);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const flyToCart = useCallback((src: string, from: DOMRect) => {
    const target = document.querySelector<HTMLElement>("[data-cart-target]");
    if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = flightId++;
    setFlights((f) => [...f, { id, src, from, to: target.getBoundingClientRect() }]);
  }, []);
  const value = useMemo(() => ({ drawerOpen, openDrawer, closeDrawer, flyToCart }), [drawerOpen, openDrawer, closeDrawer, flyToCart]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <AnimatePresence>
        {flights.map((f) => (
          <motion.img
            key={f.id}
            className="fly"
            src={f.src}
            alt=""
            initial={{ left: f.from.left + f.from.width / 2 - 28, top: f.from.top + f.from.height / 2 - 35, scale: 1, opacity: 1 }}
            animate={{
              left: [f.from.left + f.from.width / 2 - 28, f.from.left + f.from.width / 2 - 28, f.to.left + f.to.width / 2 - 28],
              top: [f.from.top + f.from.height / 2 - 35, f.from.top - 90, f.to.top + f.to.height / 2 - 35],
              scale: [1, 1, 0.2],
              opacity: [1, 1, 0],
            }}
            transition={{
              duration: 0.7,
              ease: [0.22, 1, 0.36, 1],
              times: [0, 0.4, 1],
              opacity: { duration: 0.7, ease: "linear", times: [0, 0.8, 1] },
            }}
            onAnimationComplete={() => setFlights((l) => l.filter((x) => x.id !== f.id))}
          />
        ))}
      </AnimatePresence>
    </Ctx.Provider>
  );
}
