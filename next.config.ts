import type { NextConfig } from "next";

// Scripts may come only from this site and from Cloudflare's bot check. Next.js needs inline scripts.
const cloudflare = "https://challenges.cloudflare.com";
const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${cloudflare}${dev}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  `frame-src 'self' ${cloudflare}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "unpdf", "mammoth"],
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "content-security-policy", value: policy },
        { key: "x-content-type-options", value: "nosniff" },
        { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
        { key: "strict-transport-security", value: "max-age=31536000" },
        { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};
export default config;
