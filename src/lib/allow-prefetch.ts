export function allowPrefetch() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return document.visibilityState === "visible" && !connection?.saveData &&
    connection?.effectiveType !== "slow-2g" && connection?.effectiveType !== "2g";
}
