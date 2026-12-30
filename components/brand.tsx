import Link from "next/link";

/** The MAESTRO logo. On dark backgrounds it shows the original gold lettering, which is too pale for light ones. */
export function Brand({ href = "/", on = "light" }: { href?: string; on?: "light" | "dark" }) {
  return (
    <Link href={href} className="brand" translate="no">
      {on === "dark" ? (
        <><img src="/mark-dark.webp" alt="" width={72} height={48} /><img src="/wordmark.webp" alt="MAESTRO" width={145} height={19} /></>
      ) : (
        <><img src="/mark.webp" className="tile" alt="" width={34} height={34} />MAESTRO</>
      )}
    </Link>
  );
}
