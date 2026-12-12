"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import type { Airport } from "@/lib/flight/types";
import { searchAirports } from "@/lib/airports/data";

interface Props {
  label: string;
  value: Airport | null;
  onChange: (airport: Airport) => void;
}

/**
 * Airport search box: type a city (in any of the four languages), an
 * airport name, or an IATA/ICAO code; arrow keys and Enter pick a result.
 */
export function AirportPicker({ label, value, onChange }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const results = useMemo(() => (query.trim() ? searchAirports(query, 8) : []), [query]);

  const choose = (airport: Airport) => {
    onChange(airport);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      const pick = results[active];
      if (pick) {
        event.preventDefault();
        choose(pick);
      }
    } else if (event.key === "Escape") {
      setQuery("");
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const searching = open && query.trim().length > 0;

  return (
    <div className="relative">
      <label htmlFor={id} className="text-[11px] font-semibold tracking-[0.16em] text-white/50 uppercase">
        {label}
      </label>
      <div className="mt-1.5 flex items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 transition focus-within:bg-white/[0.09] focus-within:ring-accent/70">
        <span
          className={`w-14 shrink-0 text-2xl font-semibold tracking-tight transition-colors ${searching ? "text-white/25" : ""}`}
        >
          {value?.iata ?? "—"}
        </span>
        <div className="min-w-0 flex-1">
          <input
            ref={inputRef}
            id={id}
            role="combobox"
            aria-expanded={open && results.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && results[active] ? `${listId}-${results[active].iata}` : undefined}
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={value ? value.city : "Search airport"}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className="w-full bg-transparent text-base text-white placeholder:text-white/85 focus:outline-none focus:placeholder:text-white/35"
          />
          <div className="truncate text-xs text-white/45">
            {searching
              ? "↑ ↓ to choose · Enter to pick · Esc to cancel"
              : value
                ? `${value.name} · ${value.country}`
                : "City, airport or code"}
          </div>
        </div>
        <Search className="size-4 shrink-0 text-white/35" aria-hidden="true" />
      </div>

      {open && results.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-auto rounded-xl bg-[#0b1220]/95 p-1.5 shadow-2xl ring-1 shadow-black/60 ring-white/10 backdrop-blur-xl"
        >
          {results.map((airport, i) => (
            <li
              key={airport.iata}
              id={`${listId}-${airport.iata}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => {
                // Pick before the input's blur closes the list.
                event.preventDefault();
                choose(airport);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? "bg-white/10" : ""}`}
            >
              <span className="w-11 shrink-0 font-mono text-sm font-semibold text-accent-soft">{airport.iata}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-white">{airport.city}</span>
                <span className="block truncate text-xs text-white/45">{airport.name}</span>
              </span>
              <span className="shrink-0 text-xs text-white/40">{airport.countryCode}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
