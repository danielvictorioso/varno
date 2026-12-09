import { useId, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Icon } from "@/components/primitives/Icon";
import { TopPanel } from "@/components/primitives/Overlay";

function SearchForm({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [sp] = useSearchParams();
  const [value, setValue] = useState(pathname === "/search" ? (sp.get("q") ?? "") : "");
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = value.trim().slice(0, 100);
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
    onDone();
  };
  return (
    <form className="searchpanel container" role="search" onSubmit={submit}>
      <label className="searchpanel__label" htmlFor={id}>
        Search Varno
      </label>
      <div className="searchpanel__row">
        <Icon name="search" size={24} className="searchpanel__icon" />
        <input
          id={id}
          data-autofocus
          className="searchpanel__input"
          type="search"
          name="q"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
          placeholder="Watches, straps, cases"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" className="btn btn--primary searchpanel__go">
          <span className="btn__label">Search</span>
        </button>
      </div>
    </form>
  );
}

export function SearchPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <TopPanel open={open} onClose={onClose} label="Search">
      <SearchForm onDone={onClose} />
    </TopPanel>
  );
}
