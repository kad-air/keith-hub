import type { Metadata, Viewport } from "next";
import "./fonts.css";
import "./globals.css";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import OfflineWarm from "@/components/OfflineWarm";
import ThemeProvider from "@/components/ThemeProvider";
import Masthead from "@/components/Masthead";
import SideNav from "@/components/SideNav";

// The four typefaces are self-hosted (app/fonts.css, files in public/fonts/)
// rather than loaded through next/font/google, which fetches them from Google
// at build time: a Google Fonts hiccup failed a Railway deploy (2026-12-13).
// Newsreader is the hub's display + body face, JetBrains Mono its kickers and
// timestamps; Almendra and Almendra SC are the Discworld map's poster type,
// referenced only by that section. The latin files are preloaded, as next/font
// did; keep these names in step with app/fonts.css.
const FONT_PRELOADS = [
  "hub-newsreader-latin-normal-2a69ec1c.woff2",
  "hub-newsreader-latin-italic-19a83cc7.woff2",
  "hub-jetbrains-mono-latin-normal-2c32b9b3.woff2",
  "hub-almendra-latin-normal-2bb44ff2.woff2",
  "hub-almendra-latin-normal-e4c2b8b5.woff2",
  "hub-almendra-sc-latin-normal-3c92fbaf.woff2",
];

export const metadata: Metadata = {
  title: "hub",
  description: "Personal content hub for intentional media consumption.",
  applicationName: "hub",
  // NOTE: manifest is NOT set here. Next.js 14.2.3 hardcodes
  // crossOrigin="use-credentials" on the metadata-generated <link rel="manifest">
  // (see node_modules/next/dist/lib/metadata/generate/basic.js), which causes
  // iOS Safari to silently fail to fetch the manifest — meaning Add to Home
  // Screen produces a regular bookmark instead of a real PWA install. We emit
  // the link manually in the JSX below to avoid the broken attribute.
  appleWebApp: {
    capable: true,
    title: "hub",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
    shortcut: "/icons/favicon-32.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0c0a08",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      data-theme="auto"
      data-text-size="default"
      suppressHydrationWarning
    >
      <head>
        {FONT_PRELOADS.map((file) => (
          <link
            key={file}
            rel="preload"
            href={`/fonts/${file}`}
            as="font"
            type="font/woff2"
            crossOrigin=""
          />
        ))}
        {/* Manual manifest link — see comment on metadata above for why this
            is hand-rolled instead of using metadata.manifest. */}
        <link rel="manifest" href="/manifest.webmanifest" />
        {/* Blocking script: apply saved theme and text size before first paint
            to avoid a flash. Must run before React hydrates. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("hub-theme");if(t&&["light","dark","auto"].indexOf(t)!==-1){document.documentElement.setAttribute("data-theme",t)}var s=localStorage.getItem("hub-text-size");if(s==="default"||s==="large"){document.documentElement.setAttribute("data-text-size",s)}}catch(e){}})()`,
          }}
        />
      </head>
      <body className="font-display text-cream bg-ink min-h-screen">
        <ThemeProvider>
          {/* Desktop (lg+) gets a fixed section rail on the left; everything
              else shifts right by its width. Below lg nothing changes. See
              components/SideNav.tsx before touching either width. */}
          <SideNav />
          <div className="hub-shell">
            <Masthead />
            <main className="relative z-10">{children}</main>
          </div>
          <ServiceWorkerRegister />
          <OfflineWarm />
        </ThemeProvider>
      </body>
    </html>
  );
}
