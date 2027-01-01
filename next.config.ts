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
  /**
   * MAESTRO has one address. Vercel gives each deployment several more, and an old host keeps its own (MOVED_TO): all of them send visitors to the one address.
   * The health check stays everywhere, or an old host would restart the site.
   */
  async redirects() {
    const old = process.env.MOVED_TO, main = process.env.VERCEL_ENV === "production" && process.env.APP_URL;
    const rule = { source: "/:path((?!api/health).*)", permanent: false };
    if (old) return [{ ...rule, destination: `${old}/:path` }];
    if (main) return [{ ...rule, destination: `${new URL(main).origin}/:path`, missing: [{ type: "host", value: new URL(main).hostname.replaceAll(".", "\\.") }] }];
    return [];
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
