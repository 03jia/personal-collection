/** 弹簧参数集中在这里，见 docs/design.md §6。 */
export const spring = { type: "spring", stiffness: 320, damping: 26 } as const;

/** 菜单、高亮条、搜索框等小元素。 */
export const springSnappy = { type: "spring", stiffness: 420, damping: 32 } as const;

/** LazyMotion 按需加载动画特性，首屏不打包完整 motion。 */
export const loadMotionFeatures = () =>
  import("./motion-features").then((mod) => mod.default);
