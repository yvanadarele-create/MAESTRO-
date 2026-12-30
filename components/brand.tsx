import Link from "next/link";

/** Lines of a score, or bars of a schedule, held together by one beat. */
export function Mark({ size = 26, on = "light" }: { size?: number; on?: "light" | "dark" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
      <path d="M3 8h17M10 16h19M3 24h14" stroke={on === "light" ? "#4a5424" : "#fbfaf4"} />
      <path d="M15 3v26" stroke={on === "light" ? "#b8923a" : "#d9b969"} />
    </svg>
  );
}

export function Brand({ href = "/", on }: { href?: string; on?: "light" | "dark" }) {
  return <Link href={href} className="brand" translate="no"><Mark on={on} />MAESTRO</Link>;
}
