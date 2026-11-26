"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useDialogLayer } from "./dialog-layer";

export function Modal({
  labelledBy,
  className,
  onEscape,
  initialFocus,
  children,
}: {
  labelledBy: string;
  className?: string;
  onEscape?: () => void;
  initialFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  return createPortal(
    <ModalLayer
      labelledBy={labelledBy}
      className={className}
      onEscape={onEscape}
      initialFocus={initialFocus}
    >
      {children}
    </ModalLayer>,
    document.body,
  );
}

function ModalLayer({
  labelledBy,
  className,
  onEscape,
  initialFocus,
  children,
}: {
  labelledBy: string;
  className?: string;
  onEscape?: () => void;
  initialFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogLayer(ref, { onEscape, initialFocus });

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className={cn(className, "outline-none")}
    >
      {children}
    </div>
  );
}
