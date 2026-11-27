import type { Metadata } from "next";
import { ThemedToaster } from "@/components/themed-toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "个人收藏夹",
    template: "%s · 个人收藏夹",
  },
  description: "私人收藏夹：把值得回看的网站收在一处。",
};

const themeScript = `try{var t=localStorage.getItem("pc.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        {children}
        <ThemedToaster />
      </body>
    </html>
  );
}
