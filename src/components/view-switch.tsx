"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function ViewSwitch<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: Record<T, string>;
  value: T;
  onChange: (next: T) => void;
}) {
  const interactive = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <div role="group" aria-label={label} className="mt-6 flex flex-wrap gap-x-5 border-b border-line">
      {(Object.keys(options) as T[]).map((key) => (
        <button disabled={!interactive} key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={`min-h-11 border-b-2 text-sm font-semibold ${value === key
            ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}>
          {options[key]}
        </button>
      ))}
    </div>
  );
}
