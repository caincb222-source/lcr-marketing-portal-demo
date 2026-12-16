"use client";

import { useEffect, useId, useRef, useState } from "react";

export type TypeaheadOption = {
  id: string;
  primary: string;
  secondary?: string;
};

type Props = {
  label: string;
  placeholder?: string;
  help?: string;
  emptyMessage: string;
  required?: boolean;
  /** Set when the caller wants to show a validation error under the field. */
  error?: string;
  /** Called with the query; returns the options to show. */
  search: (query: string) => Promise<TypeaheadOption[]>;
  /** Fires with null when the agent edits away from a confirmed choice. */
  onSelect: (option: TypeaheadOption | null) => void;
};

export default function Typeahead({
  label,
  placeholder,
  help,
  emptyMessage,
  required,
  error,
  search,
  onSelect,
}: Props) {
  const inputId = useId();
  const listId = `${inputId}-list`;

  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<TypeaheadOption[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [chosen, setChosen] = useState<TypeaheadOption | null>(null);

  const wrapper = useRef<HTMLDivElement>(null);
  // Guards against a slow response overwriting a newer one.
  const requestSeq = useRef(0);
  // Held in a ref so callers can pass an inline arrow without re-running the
  // effect (and re-firing a fetch) on every parent render.
  const searchRef = useRef(search);
  searchRef.current = search;

  useEffect(() => {
    if (chosen && query === chosen.primary) return;

    const seq = requestSeq.current + 1;
    requestSeq.current = seq;

    // Debounce: agents type on phones, one request per keystroke is wasteful.
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const results = await searchRef.current(query);
        if (requestSeq.current === seq) {
          setOptions(results);
          setActive(results.length > 0 ? 0 : -1);
        }
      } catch {
        if (requestSeq.current === seq) setOptions([]);
      } finally {
        if (requestSeq.current === seq) setLoading(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query, chosen]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function choose(option: TypeaheadOption) {
    setChosen(option);
    setQuery(option.primary);
    setOpen(false);
    onSelect(option);
  }

  function onChange(value: string) {
    setQuery(value);
    setOpen(true);
    if (chosen) {
      setChosen(null);
      onSelect(null);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => {
        if (options.length === 0) return -1;
        return (current + delta + options.length) % options.length;
      });
    } else if (event.key === "Enter") {
      if (open && active >= 0 && options[active]) {
        event.preventDefault();
        choose(options[active]);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && !loading;

  return (
    <div ref={wrapper} className="relative">
      <label
        htmlFor={inputId}
        className="block text-sm font-semibold tracking-wide text-lcr-black"
      >
        {label}
        {required && <span className="ml-1 text-lcr-red">*</span>}
      </label>
      {help && <p className="mt-1 text-xs text-lcr-muted">{help}</p>}

      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={Boolean(error)}
        autoComplete="off"
        placeholder={placeholder}
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={`mt-2 w-full border bg-lcr-white px-3 py-3 text-base text-lcr-ink placeholder:text-lcr-muted/70 ${
          error ? "border-lcr-red" : "border-lcr-line"
        }`}
      />

      {chosen && (
        <p className="mt-1.5 text-xs font-semibold text-lcr-red">
          ✓ {chosen.secondary ? `${chosen.primary} — ${chosen.secondary}` : chosen.primary}
        </p>
      )}
      {error && <p className="mt-1.5 text-sm text-lcr-red">{error}</p>}

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto border border-lcr-line bg-lcr-white shadow-lg"
        >
          {options.length === 0 ? (
            <li className="px-3 py-3 text-sm text-lcr-muted">{emptyMessage}</li>
          ) : (
            options.map((option, index) => (
              <li key={option.id} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                  className={`block w-full px-3 py-2.5 text-left ${
                    index === active ? "bg-lcr-red-tint" : "bg-lcr-white"
                  }`}
                >
                  <span className="block text-sm font-semibold text-lcr-black">
                    {option.primary}
                  </span>
                  {option.secondary && (
                    <span className="block text-xs text-lcr-muted">
                      {option.secondary}
                    </span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
