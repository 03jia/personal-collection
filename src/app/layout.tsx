import { NavigationProgress } from "@/components/navigation-progress";
import type { Metadata, Viewport } from "next";
import { ThemedToaster } from "@/components/themed-toaster";
import { MotionProvider } from "@/components/motion-provider";
import { PwaProvider } from "@/features/pwa/pwa-provider";
import screens from "@/features/pwa/iphone-screens.json";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "个人收藏夹",
    template: "%s · 个人收藏夹",
  },
  description: "私人收藏夹：把值得回看的网站收在一处。",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2ede5" },
    { media: "(prefers-color-scheme: dark)", color: "#16130f" },
  ],
};

const themeScript = `(function(){
  var t;
  try { t = localStorage.getItem("pc.theme"); } catch(e) {}
  try {
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
    var dark = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.head.querySelectorAll('meta[name="theme-color"]').forEach(function(meta){
      meta.content = dark ? "#16130f" : "#f2ede5";
    });
  } catch(e) {}
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="随记" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
        {screens.map(([width, height, scale]) =>
          ["light", "dark"].map((theme) => (
            <link
              key={`${width}-${height}-${scale}-${theme}`}
              rel="apple-touch-startup-image"
              href={`/splash/${width * scale}x${height * scale}-${theme}.png`}
              media={`(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: portrait) and (prefers-color-scheme: ${theme})`}
            />
          )),
        )}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <PwaProvider>
          <NavigationProgress />
          <MotionProvider>{children}</MotionProvider>
          <ThemedToaster />
        </PwaProvider>
      </body>
    </html>
  );
}
