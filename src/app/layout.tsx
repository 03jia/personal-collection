import type { Metadata, Viewport } from "next";
import { ThemedToaster } from "@/components/themed-toaster";
import { MotionProvider } from "@/components/motion-provider";
import { PwaProvider } from "@/features/pwa/pwa-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "个人收藏夹",
    template: "%s · 个人收藏夹",
  },
  description: "私人收藏夹：把值得回看的网站收在一处。",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  appleWebApp: { capable: true, title: "随记", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2ede5" },
    { media: "(prefers-color-scheme: dark)", color: "#16130f" },
  ],
};

const themeScript = `try{var t=localStorage.getItem("pc.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        <PwaProvider>
          <MotionProvider>{children}</MotionProvider>
          <ThemedToaster />
        </PwaProvider>
      </body>
    </html>
  );
}
