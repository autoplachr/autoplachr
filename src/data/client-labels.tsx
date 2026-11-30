"use client";

import { useEffect, useState } from "react";
import { dealershipHoursToday, type WorkingHours } from "./working-hours";

/**
 * SSR-stable client labels (React #418).
 *
 * `new Date()` must never be read during render: the server and the browser can
 * be in different days/zones, which produces different text and a hydration
 * mismatch. Every component below renders a neutral placeholder on the server
 * and on the first client render, then swaps in the local-time label once the
 * component is mounted.
 */
export function useClientLabel(compute: () => string, placeholder: string, key: string): string {
  const [label, setLabel] = useState(placeholder);
  useEffect(() => {
    setLabel(compute());
    // `key` identifies the underlying fact (a timestamp or an hours object);
    // recompute only when that fact changes, never during render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return label;
}

export const HOURS_PLACEHOLDER = "Radno vrijeme danas";
export const STAMP_PLACEHOLDER = "Datum i vrijeme";

/** Deterministic, zone-fixed rendering of a stored timestamp (no "Danas" yet). */
function formatStamp(value: string, now?: Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return STAMP_PLACEHOLDER;
  const day = new Intl.DateTimeFormat("hr-HR", {
    timeZone: "Europe/Zagreb", day: "2-digit", month: "2-digit", year: "numeric",
  });
  const time = new Intl.DateTimeFormat("hr-HR", {
    timeZone: "Europe/Zagreb", hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const sameDay = now ? day.format(date) === day.format(now) : false;
  return (sameDay ? "Danas" : day.format(date)) + " u " + time.format(date);
}

/** `<time>` whose visible label becomes "Danas …" only after mount. */
export function StampTime({ value, prefix, className = "tabular" }: {
  value: string; prefix?: string; className?: string;
}) {
  const label = useClientLabel(() => formatStamp(value, new Date()), STAMP_PLACEHOLDER, value);
  return <time className={className} dateTime={value}>{prefix}{label}</time>;
}

/** "Otvoreno danas …" / "Danas zatvoreno", rendered after mount only. */
export function TodayHours({ hours, className }: { hours: WorkingHours; className?: string }) {
  const label = useClientLabel(() => dealershipHoursToday(hours), HOURS_PLACEHOLDER, JSON.stringify(hours));
  return <span className={className}>{label}</span>;
}
