"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const InstallContext = createContext({
  installed: false,
  canInstall: false,
  installing: false,
  message: "",
  install: async () => {},
});

export function usePwaInstall() {
  return useContext(InstallContext);
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [offer, setOffer] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState("");
  const prompting = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const syncThemeColor = () => {
      const color = getComputedStyle(root).getPropertyValue("--bg").trim();
      if (!color) return;
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
        // 值相同时不写，避免监听 head 时自我触发。
        if (meta.content !== color) meta.content = color;
      });
    };
    syncThemeColor();
    const observer = new MutationObserver(syncThemeColor);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    // 路由切换时 Next 会重新渲染 head 里的 metadata，把 theme-color 改回根布局的值或替换元素。
    observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
    media?.addEventListener("change", syncThemeColor);
    return () => {
      observer.disconnect();
      media?.removeEventListener("change", syncThemeColor);
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      // 安装能力不阻断正常页面；不强制激活更新或刷新正在编辑的页面。
      void navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      }).catch(() => {});
    }

    const mode = window.matchMedia?.("(display-mode: standalone)");
    let appInstalled = false;
    const isStandalone = () => Boolean(
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone,
    );
    const updateMode = () => setInstalled(appInstalled || isStandalone());
    const onInstalled = () => {
      appInstalled = true;
      setInstalled(true);
      setOffer(null);
      setMessage("");
    };
    const onOffer = (event: Event) => {
      if (appInstalled || isStandalone()) return;
      event.preventDefault();
      setOffer(event as InstallPrompt);
      setMessage("");
    };
    updateMode();
    mode?.addEventListener("change", updateMode);
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      mode?.removeEventListener("change", updateMode);
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!offer || prompting.current || installed) return;
    prompting.current = true;
    setInstalling(true);
    try {
      await offer.prompt();
      const choice = await offer.userChoice;
      setMessage(choice.outcome === "accepted"
        ? "请按浏览器提示完成安装。"
        : "未安装，仍可继续使用网页；需要时可从浏览器菜单安装。");
    } catch {
      setMessage("暂时无法打开安装提示，请从浏览器菜单安装。");
    } finally {
      setOffer(null);
      prompting.current = false;
      setInstalling(false);
    }
  }

  return (
    <InstallContext.Provider value={{ installed, canInstall: Boolean(offer), installing, message, install }}>
      {children}
    </InstallContext.Provider>
  );
}
