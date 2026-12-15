// Keeps result cards short: the first 5 items, the rest behind "Show N more" (a plain <details>, no JS state).
import type { ReactNode } from "react";

const LIMIT = 5;

type Props<T> = { items: T[]; render: (item: T, index: number) => ReactNode; className?: string };

export function ShortList<T>({ items, render, className = "flex flex-col gap-1" }: Props<T>) {
  const rest = items.slice(LIMIT);
  return (
    <ul className={className}>
      {items.slice(0, LIMIT).map(render)}
      {rest.length > 0 && (
        <li>
          <details>
            <summary className="cursor-pointer text-xs text-neutral-500">Show {rest.length} more</summary>
            <ul className={`mt-1 ${className}`}>{rest.map((item, i) => render(item, i + LIMIT))}</ul>
          </details>
        </li>
      )}
    </ul>
  );
}