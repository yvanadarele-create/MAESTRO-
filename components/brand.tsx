import Link from "next/link";

/** The MAESTRO logo, cut from the original artwork. */
export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand" translate="no">
      <img src="/mark-dark.webp" alt="" width={72} height={48} /><img src="/wordmark.webp" alt="MAESTRO" width={145} height={19} />
    </Link>
  );
}
