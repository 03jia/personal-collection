"use client";

import { useEffect, useState, type ComponentType } from "react";
import { notifyFailure } from "@/lib/action-feedback";

/**
 * 只在打开时才挂载的弹窗按需加载：高频入口可选空闲时预取，首次打开通常已就绪；
 * 未就绪时展示加载状态（不冒泡到路由 loading.tsx），加载失败提示并关闭，下次打开重试。
 */
export function lazyDialog<P extends { onClose: () => void }>(
  load: () => Promise<ComponentType<P>>,
  { preloadOnIdle = false } = {},
): ComponentType<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;

  function preload(): Promise<ComponentType<P>> {
    if (loaded) return Promise.resolve(loaded);
    pending ??= load().then(
      (component) => (loaded = component),
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  }

  if (preloadOnIdle && typeof window !== "undefined") {
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback : (run: () => void) => setTimeout(run, 1);
    idle(() => void preload().catch(() => {}));
  }

  function LazyDialog(props: P) {
    const [Dialog, setDialog] = useState<ComponentType<P> | null>(() => loaded);
    const { onClose } = props;

    useEffect(() => {
      if (Dialog) return;
      let active = true;
      preload().then(
        (component) => active && setDialog(() => component),
        () => {
          if (!active) return;
          notifyFailure({ message: "加载失败，请检查网络后重试" });
          onClose();
        },
      );
      return () => {
        active = false;
      };
    }, [Dialog, onClose]);

    return Dialog ? <Dialog {...props} /> : (
      <div className="nav-progress" data-state="loading" role="status"><span className="sr-only">正在加载</span></div>
    );
  }
  return LazyDialog;
}
