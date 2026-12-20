"use client";

import { useDeferredValue, useRef, useState } from "react";
import { Check, Loader2, MapPin, X } from "lucide-react";
import { useCitySearch } from "@/hooks/use-cities";
import { cn } from "@/lib/utils";
import type { City } from "@/lib/api/types";

interface CityComboboxProps {
  id: string;
  label: string;
  value: City | null;
  onChange: (city: City | null) => void;
  placeholder?: string;
  invalid?: boolean;
  autoFocus?: boolean;
}

/**
 * Accessible city picker (WAI-ARIA combobox pattern): type at least two
 * letters, move with arrow keys, pick with Enter. Cities come from the API
 * layer, so nothing here knows whether the answers are mocked or real.
 */
export function CityCombobox({
  id,
  label,
  value,
  onChange,
  placeholder = "Enter city",
  invalid = false,
  autoFocus = false,
}: CityComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const deferredQuery = useDeferredValue(query);
  const { isError, isFetching, data: suggestions = [] } = useCitySearch(deferredQuery, open);
  const listboxId = `${id}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);

  const openList = () => {
    setOpen(true);
    setQuery(value?.name ?? "");
    setActiveIndex(0);
  };

  const closeList = (restore = true) => {
    setOpen(false);
    if (restore) setQuery(value?.name ?? "");
  };

  const select = (city: City) => {
    onChange(city);
    setOpen(false);
    setQuery(city.name);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) openList();
      else setActiveIndex((i) => Math.max(0,Math.min(i + 1, suggestions.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      if (open && suggestions[activeIndex]) {
        event.preventDefault();
        select(suggestions[activeIndex]);
      }
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        closeList();
      }
    }
  };

  const showSpinner = isFetching && suggestions.length === 0;

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node)) closeList();
      }}
    >
      <div className="relative">
        <MapPin
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          autoFocus={autoFocus}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={open && suggestions[activeIndex] ? `${id}-opt-${activeIndex}` : undefined}
          aria-invalid={invalid || undefined}
          aria-label={label}
          placeholder={placeholder}
          className={cn(
            "h-11 w-full rounded-md border border-input bg-card ps-9 pe-9 text-sm shadow-sm transition-colors",
            "placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring/60",
            (invalid || open) && "border-ring",
            invalid && "border-destructive focus-visible:outline-destructive/60"
          )}
          value={open ? query : (value?.name ?? "")}
          onFocus={(event) => {
            openList();
            event.target.select();
          }}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            setOpen(true);
            setActiveIndex(0);
            if (value && next !== value.name) onChange(null);
          }}
          onKeyDown={handleKeyDown}
        />
        {value && !open && (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange(null);
              setQuery("");
            }}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        )}
        {showSpinner && (
          <Loader2 aria-hidden="true" className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute z-30 mt-1.5 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
          onMouseDown={(event) => event.preventDefault()}
        >
          {suggestions.length === 0 && (
            <li aria-hidden="true" className="px-3 py-2.5 text-sm text-muted-foreground">
              {isError ? "Could not load cities. Try again." : showSpinner ? "Searching cities…" : "No matching city — try another spelling."}
            </li>
          )}
          {suggestions.map((city, index) => (
            <li
              key={city.id}
              id={`${id}-opt-${index}`}
              role="option"
              aria-selected={value?.id === city.id}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                index === activeIndex && "bg-accent text-accent-foreground"
              )}
              onClick={() => select(city)}
              onMouseEnter={() => setActiveIndex(index)}
            >
              <Check
                aria-hidden="true"
                className={cn("size-3.5 shrink-0", value?.id === city.id ? "opacity-100" : "opacity-0")}
              />
              <span className="font-medium">{city.name}</span>
              <span className="text-xs text-muted-foreground">{city.state}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
