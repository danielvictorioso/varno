import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuthActions } from "@/api/hooks";
import type { User } from "@/api/types";
import { Icon } from "@/components/primitives/Icon";
import { isStaff } from "@/features/account/api";
import "@/styles/account-menu.css";

/** Header account menu for a signed-in visitor: Account, Orders, Wishlist, Store admin (staff and admins), Sign out. */
export function AccountMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const navigate = useNavigate();
  const { logout } = useAuthActions();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const items = (): HTMLElement[] => Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  const close = (restore = false) => {
    setOpen(false);
    if (restore) button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const list = items();
        const at = list.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "ArrowDown" ? (at + 1) % list.length : (at - 1 + list.length) % list.length;
        list[next]?.focus();
      } else if (e.key === "Tab") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const toggle = () => {
    setOpen((o) => !o);
  };
  // Move focus to the first item once the menu is in the DOM.
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  return (
    <div className="acmenu" ref={root}>
      <button ref={button} type="button" className="icon-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={toggle}>
        <Icon name="user" size={24} />
      </button>
      {open ? (
        <div className="acmenu__panel" id={id} role="menu" aria-label="Account">
          <Link role="menuitem" to="/account" className="acmenu__item" onClick={() => close()}>
            Account
          </Link>
          <Link role="menuitem" to="/account/orders" className="acmenu__item" onClick={() => close()}>
            Orders
          </Link>
          <Link role="menuitem" to="/account/wishlist" className="acmenu__item" onClick={() => close()}>
            Wishlist
          </Link>
          {isStaff(user.roles) ? (
            <Link role="menuitem" to="/admin" className="acmenu__item" onClick={() => close()}>
              Store admin
            </Link>
          ) : null}
          <button
            role="menuitem"
            type="button"
            className="acmenu__item acmenu__item--rule"
            onClick={() => {
              close();
              logout.mutate(undefined, { onSuccess: () => navigate("/") });
            }}
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
