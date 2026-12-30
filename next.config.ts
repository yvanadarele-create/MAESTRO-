import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "unpdf", "mammoth"],
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "content-security-policy", value: "img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "x-content-type-options", value: "nosniff" },
        { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
        { key: "strict-transport-security", value: "max-age=31536000" },
        { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};
export default config;
