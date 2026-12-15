"use client";

import { usePathname } from "next/navigation";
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
  const pathname = usePathname();
  const prompting = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
    const scaleLimit = ", maximum-scale=1, user-scalable=no";
    const getViewport = () => document.head.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const preventPinch = (event: Event) => event.preventDefault();
    if (iosStandalone) document.addEventListener("gesturestart", preventPinch, { passive: false });

    const syncHead = () => {
      // Next 可在切页后异步替换 viewport，限制仅作用于 iOS 主屏幕窗口。
      if (iosStandalone) {
        const viewport = getViewport();
        if (viewport && !viewport.content.endsWith(scaleLimit)) viewport.content += scaleLimit;
      }
      const color = getComputedStyle(root).getPropertyValue("--bg").trim();
      if (!color) return;
      const tags = document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
      // 切页时 Next 可能重写 viewport 标签；自身写入也会触发观察器。
      if (tags.length === 1 && !tags[0].hasAttribute("media") && tags[0].content === color) return;

      const meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.content = color;
      // React 卸载路由元数据时仍会通过 parentNode.removeChild 清理旧节点。
      const detached = document.createDocumentFragment();
      detached.append(...tags);
      document.head.append(meta);
    };
    syncHead();
    const observer = new MutationObserver(syncHead);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      attributeFilter: ["name", "content", "media"],
    });
    media?.addEventListener("change", syncHead);
    return () => {
      observer.disconnect();
      if (iosStandalone) {
        document.removeEventListener("gesturestart", preventPinch);
        const viewport = getViewport();
        if (viewport?.content.endsWith(scaleLimit)) viewport.content = viewport.content.slice(0, -scaleLimit.length);
      }
      media?.removeEventListener("change", syncHead);
    };
  }, [pathname]);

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
    const updateMode = () => {
      const standalone = isStandalone();
      document.documentElement.toggleAttribute("data-standalone", standalone);
      setInstalled(appInstalled || standalone);
    };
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
      document.documentElement.removeAttribute("data-standalone");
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
