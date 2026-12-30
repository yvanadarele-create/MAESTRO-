import type { NextConfig } from "next";

// Scripts may come only from this site and from Cloudflare's bot check. Next.js needs inline scripts.
const cloudflare = "https://challenges.cloudflare.com";
const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
const policy = (scripts = "", frames = "") => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${cloudflare}${scripts}${dev}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  `frame-src 'self' ${cloudflare}${frames}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "unpdf", "mammoth"],
  /** On an address MAESTRO has left, sends every visitor to the new one. The health check stays, or the old host would restart the site. */
  async redirects() {
    const to = process.env.MOVED_TO;
    return to ? [{ source: "/:path((?!api/health).*)", destination: `${to}/:path`, permanent: false }] : [];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "content-security-policy", value: policy() },
        { key: "x-content-type-options", value: "nosniff" },
        { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
        { key: "strict-transport-security", value: "max-age=31536000" },
        { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }, {
      // The one page that opens Google's own file window.
      source: "/app/connections/drive",
      headers: [{ key: "content-security-policy", value: policy(" https://apis.google.com", " https://docs.google.com") }],
    }];
  },
};
export default config;
