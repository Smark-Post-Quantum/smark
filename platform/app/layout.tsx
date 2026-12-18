import type { Metadata, Viewport } from "next";
import "./globals.css";

// Only the Next pages (/admin) use this layout; the SMARK site itself is served as static files from public/site.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "https://smarkprotocol.xyz"),
  title: { default: "SMARK", template: "%s · SMARK" },
  icons: { icon: [{ url: "/site/logo.svg", type: "image/svg+xml" }] },
};
export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
