"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useDialogLayer } from "./dialog-layer";

type ModalProps = {
  labelledBy: string;
  className?: string;
  onEscape?: () => void;
  dismissOnBackdrop?: boolean;
  onBackdropClick?: () => void;
  initialFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
};

export function Modal({
  labelledBy,
  className,
  onEscape,
  dismissOnBackdrop = true,
  onBackdropClick,
  initialFocus,
  children,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  return createPortal(
    <ModalLayer
      labelledBy={labelledBy}
      className={className}
      onEscape={onEscape}
      dismissOnBackdrop={dismissOnBackdrop}
      onBackdropClick={onBackdropClick}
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
  dismissOnBackdrop = true,
  onBackdropClick,
  initialFocus,
  children,
}: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const backdropDownRef = useRef(false);
  useDialogLayer(ref, { onEscape, initialFocus });

  const backdropHandler = onBackdropClick ?? onEscape;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className={cn(className, "outline-none")}
      onPointerDown={(event) => {
        backdropDownRef.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => {
        backdropDownRef.current = false;
      }}
      onClick={(event) => {
        const startedOnBackdrop = backdropDownRef.current;
        backdropDownRef.current = false;
        if (!dismissOnBackdrop || !backdropHandler) return;
        if (startedOnBackdrop && event.target === event.currentTarget) {
          backdropHandler();
        }
      }}
    >
      {children}
    </div>
  );
}
