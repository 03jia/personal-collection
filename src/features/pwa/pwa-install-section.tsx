"use client";

import { useId } from "react";
import { usePwaInstall } from "./pwa-provider";

export function PwaInstallSection({ variant = "inline" }: { variant?: "inline" | "card" }) {
  const { installed, canInstall, installing, message, install } = usePwaInstall();
  const isCard = variant === "card";
  const titleId = useId();

  return (
    <section
      className={isCard ? "account-card account-pwa-card" : "mt-6 border-t border-border pt-5"}
      aria-labelledby={isCard ? titleId : undefined}
    >
      {isCard ? (
        <div className="account-card-head">
          <h3 id={titleId} className="account-card-title">安装应用</h3>
          <span className="account-pref-badge">PWA</span>
        </div>
      ) : (
        <h3 className="text-[12px] font-medium">安装应用</h3>
      )}
      {installed ? (
        <p className={isCard ? "account-pwa-copy" : "mt-2 text-[12px] leading-relaxed text-muted"}>
          应用已安装，可从桌面或主屏幕打开随记。
        </p>
      ) : (
        <>
          <p className={isCard ? "account-pwa-copy" : "mt-2 text-[12px] leading-relaxed text-muted"}>
            把个人收藏夹添加到桌面或主屏幕，打开即进入随记。首次打开可能需要重新登录。
          </p>
          {canInstall && (
            <button
              type="button"
              className="btn btn-secondary mt-3 min-h-11"
              onClick={() => void install()}
              disabled={installing}
            >
              {installing ? "正在打开安装提示…" : "安装应用"}
            </button>
          )}
          <p
            role="status"
            className={isCard ? "account-pwa-status" : "mt-2 text-[12px] leading-relaxed text-muted"}
          >
            {message}
          </p>
          <details className={isCard ? "account-pwa-details" : "mt-3 text-[12px] leading-relaxed"}>
            <summary
              tabIndex={0}
              className={isCard ? "account-pwa-summary" : "min-h-11 cursor-pointer py-3 font-medium"}
            >
              查看安装方法
            </summary>
            <ul className={isCard ? "account-pwa-list" : "mt-1 list-disc space-y-2 pl-5 text-muted"}>
              <li>iPhone / iPad：用 Safari 打开，轻点“分享”→“添加到主屏幕”；如有“作为 Web App 打开”，请保持开启。</li>
              <li>Chrome / Edge：使用地址栏或浏览器菜单中的“安装应用”或“添加到主屏幕”。</li>
              <li>Mac 上的 Safari：选择“文件”→“添加到程序坞”。</li>
              <li>没有安装选项时，请使用新版 Safari、Chrome 或 Edge，并确认通过 HTTPS 访问。</li>
            </ul>
          </details>
        </>
      )}
      <p className={isCard ? "account-card-note" : "mt-2 text-[11.5px] leading-relaxed text-muted"}>
        断网重新打开时显示离线提示；请联网进入随记后再记录。已打开页面的本机保存与同步方式保持不变。
      </p>
    </section>
  );
}
