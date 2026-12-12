"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { loadMotionFeatures } from "@/lib/motion";

/**
 * 全站动效根：特性异步加载（strict 禁止误用完整 motion 组件，只用 `motion/react-m`），
 * 并遵循系统“减少动效”偏好。见 docs/design.md §6。
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
