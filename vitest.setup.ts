import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach } from "vitest";

// 测试里不等弹簧动画跑完，退场元素立即移除。
MotionGlobalConfig.skipAnimations = true;

afterEach(() => cleanup());
