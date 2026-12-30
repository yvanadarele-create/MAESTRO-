import Link from "next/link";

/** The MAESTRO logo, cut from the original artwork. */
export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand" translate="no">
      <img src="/mark.webp" alt="" width={40} height={40} /><img src="/wordmark.webp" alt="MAESTRO" width={148} height={20} />
    </Link>
  );
}
