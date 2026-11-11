"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function Modal({
  labelledBy,
  className,
  children,
}: {
  labelledBy: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className={className}
    >
      {children}
    </div>,
    document.body,
  );
}
