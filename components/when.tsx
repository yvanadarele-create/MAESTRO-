"use client";

import { useEffect, useState } from "react";

/** The server doesn't know the reader's time zone, so it renders the UTC date and the browser corrects it. */
export function When({ date, time }: { date: Date | string; time?: boolean }) {
  const [zone, setZone] = useState<string | undefined>("UTC");
  useEffect(() => setZone(undefined), []);
  const text = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", ...(time ? { timeStyle: "short" as const } : {}), timeZone: zone }).format(new Date(date));
  return <time dateTime={new Date(date).toISOString()}>{text}</time>;
}
