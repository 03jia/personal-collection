"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(",");

type Layer = {
  id: number;
  node: HTMLElement;
  onEscape: { current?: () => void };
};

type LayerOptions = {
  onEscape?: () => void;
  initialFocus?: React.RefObject<HTMLElement | null>;
};

const stack: Layer[] = [];
let nextId = 1;
let bodyState: { overflow: string; paddingRight: string } | null = null;

function focusableElements(node: HTMLElement): HTMLElement[] {
  const measurable = node.getClientRects().length > 0;
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    // Explicit negative tabindex (e.g. a click-only backdrop) is unreachable by Tab,
    // so it must not become the initial focus or a focus-trap boundary.
    if (element.matches('[tabindex^="-"]')) return false;
    if (element.closest('[aria-hidden="true"]')) return false;
    if (measurable && element.getClientRects().length === 0) return false;
    return true;
  });
}

function focusInitial(node: HTMLElement, initialFocus?: React.RefObject<HTMLElement | null>) {
  if (node.contains(document.activeElement)) return;

  const preferred = initialFocus?.current;
  if (preferred && node.contains(preferred)) {
    preferred.focus({ preventScroll: true });
    return;
  }

  const target =
    node.querySelector<HTMLElement>("[data-autofocus]") ?? focusableElements(node)[0] ?? node;
  target.focus({ preventScroll: true });
}

function lockBody() {
  const body = document.body;
  bodyState = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  if (scrollbar > 0) {
    const current = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
    body.style.paddingRight = `${current + scrollbar}px`;
  }
  body.style.overflow = "hidden";
}

function unlockBody() {
  if (!bodyState) return;
  document.body.style.overflow = bodyState.overflow;
  document.body.style.paddingRight = bodyState.paddingRight;
  bodyState = null;
}

function onKeyDown(event: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top) return;

  if (event.key === "Escape") {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    event.preventDefault();
    top.onEscape.current?.();
    return;
  }

  if (event.key !== "Tab") return;

  const focusable = focusableElements(top.node);
  const active = document.activeElement as HTMLElement | null;

  if (focusable.length === 0) {
    event.preventDefault();
    top.node.focus({ preventScroll: true });
    return;
  }

  if (!active || !top.node.contains(active)) {
    event.preventDefault();
    focusable[0].focus({ preventScroll: true });
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey) {
    if (active === first || active === top.node) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  } else if (active === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

export function useDialogLayer(
  ref: React.RefObject<HTMLElement | null>,
  options: LayerOptions,
): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const layerRef = useRef<Layer | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const layer: Layer = {
      id: nextId++,
      node,
      onEscape: { current: optionsRef.current.onEscape },
    };
    layerRef.current = layer;
    const previous = document.activeElement;
    const wasEmpty = stack.length === 0;
    stack.push(layer);

    if (wasEmpty) {
      lockBody();
      document.addEventListener("keydown", onKeyDown);
    }
    focusInitial(node, optionsRef.current.initialFocus);

    return () => {
      const index = stack.findIndex((item) => item.id === layer.id);
      if (index >= 0) stack.splice(index, 1);
      if (layerRef.current === layer) layerRef.current = null;

      if (stack.length === 0) {
        document.removeEventListener("keydown", onKeyDown);
        unlockBody();
      }

      if (previous instanceof HTMLElement && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [ref]);

  if (layerRef.current) layerRef.current.onEscape.current = options.onEscape;
}

export function hasOpenDialog(): boolean {
  return stack.length > 0;
}
