import "@fontsource-variable/jost/wght.css";
import "@fontsource-variable/schibsted-grotesk/wght.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { themeScript } from "@/components/theme-script";
import { env } from "@/lib/env";

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(env.appUrl),
    title: { default: "MAESTRO, one intelligent operating system for your business", template: "%s · MAESTRO" },
    description: "MAESTRO connects your company's knowledge, tools and workflows so your team can find information, simplify operations and get more work done with AI.",
  };
}
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
