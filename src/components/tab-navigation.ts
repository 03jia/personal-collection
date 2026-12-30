import type { KeyboardEvent } from "react";

/** 横向标签组的方向键导航。键盘切换后，焦点留在标签上以便连续切换。 */
export function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, select: (index: number) => void) {
  const tabs = event.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  if (!tabs?.length) return;
  const index = Array.from(tabs).indexOf(event.currentTarget);
  let next: number;
  switch (event.key) {
    case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
    case "ArrowRight": next = (index + 1) % tabs.length; break;
    case "Home": next = 0; break;
    case "End": next = tabs.length - 1; break;
    default: return;
  }
  event.preventDefault();
  select(next);
  tabs[next].focus();
}
