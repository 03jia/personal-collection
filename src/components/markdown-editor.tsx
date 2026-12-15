"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BoldIcon,
  ClipboardPasteIcon,
  CodeIcon,
  EyeIcon,
  Heading2Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListTodoIcon,
  PenIcon,
  QuoteIcon,
  TextSelectIcon,
  UndoIcon,
} from "@/components/icons";
import { MarkdownContent } from "@/components/markdown-content";
import {
  applyMarkdownFormat,
  type MarkdownFormatAction,
} from "@/lib/markdown-editor";
import { cn } from "@/lib/utils";

type FormatButton = {
  action: MarkdownFormatAction;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
};

type HistorySnapshot = {
  value: string;
  start: number;
  end: number;
};

const MAX_HISTORY = 50;
const MANUAL_UNDO_COALESCE_MS = 600;

const FORMAT_BUTTONS: FormatButton[] = [
  { action: "bold", label: "加粗", shortcut: "⌘/Ctrl+B", icon: <BoldIcon size={14} /> },
  { action: "italic", label: "斜体", shortcut: "⌘/Ctrl+I", icon: <ItalicIcon size={14} /> },
  { action: "heading", label: "二级标题", icon: <Heading2Icon size={14} /> },
  { action: "bullet", label: "无序列表", icon: <ListIcon size={14} /> },
  { action: "todo", label: "待办列表", icon: <ListTodoIcon size={14} /> },
  { action: "quote", label: "引用", icon: <QuoteIcon size={14} /> },
  { action: "code", label: "代码", icon: <CodeIcon size={14} /> },
  { action: "link", label: "链接", shortcut: "⌘/Ctrl+K", icon: <LinkIcon size={14} /> },
];

export type MarkdownEditorProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  ariaInvalid?: boolean;
  textareaClassName?: string;
  previewClassName?: string;
  className?: string;
  variant?: "default" | "flush";
  /** 该值变化时自动退出预览态回到编辑态（如切 Tab 时）。 */
  resetPreviewKey?: unknown;
  /** 进入/退出预览态时回调，便于外部按需重算自动高度。 */
  onPreviewChange?: (previewing: boolean) => void;
};

function assignRef(ref: React.Ref<HTMLTextAreaElement> | undefined, node: HTMLTextAreaElement | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(node);
  else (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
}

export function MarkdownEditor({
  id,
  value,
  onChange,
  textareaRef,
  placeholder,
  rows = 6,
  maxLength,
  disabled = false,
  readOnly = false,
  required,
  ariaLabel,
  ariaDescribedBy,
  ariaInvalid,
  textareaClassName,
  previewClassName,
  className,
  variant = "default",
  resetPreviewKey,
  onPreviewChange,
}: MarkdownEditorProps) {
  const [previewing, setPreviewing] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const shouldFocusAfterEditRef = useRef(false);
  const historyRef = useRef<HistorySnapshot[]>([]);
  const lastManualPushRef = useRef(0);

  const editLocked = disabled || readOnly;

  useEffect(() => {
    setPreviewing(false);
    onPreviewChange?.(false);
  }, [resetPreviewKey, onPreviewChange]);

  useLayoutEffect(() => {
    if (previewing) return;
    const field = localRef.current;
    if (!field) return;

    const pending = pendingSelectionRef.current;
    if (pending) {
      pendingSelectionRef.current = null;
      shouldFocusAfterEditRef.current = false;
      field.focus();
      field.setSelectionRange(pending.start, pending.end);
      return;
    }

    if (shouldFocusAfterEditRef.current) {
      shouldFocusAfterEditRef.current = false;
      field.focus();
    }
  }, [value, previewing]);

  function pushSnapshot(snapshot: HistorySnapshot, force: boolean) {
    const stack = historyRef.current;
    const now = Date.now();
    if (!force && stack.length > 0 && now - lastManualPushRef.current < MANUAL_UNDO_COALESCE_MS) {
      return;
    }
    const last = stack[stack.length - 1];
    if (last && last.value === snapshot.value) return;
    stack.push(snapshot);
    if (stack.length > MAX_HISTORY) stack.shift();
    lastManualPushRef.current = force ? 0 : now;
    setCanUndo(stack.length > 0);
  }

  function handleUndo() {
    if (editLocked) return;
    const stack = historyRef.current;
    const previous = stack.pop();
    setCanUndo(stack.length > 0);
    if (!previous) return;
    lastManualPushRef.current = 0;
    pendingSelectionRef.current = { start: previous.start, end: previous.end };
    if (previewing) setPreview(false);
    onChange(previous.value);
  }

  function setPreview(next: boolean) {
    setPreviewing(next);
    onPreviewChange?.(next);
  }

  function runFormat(action: MarkdownFormatAction) {
    if (editLocked || previewing) return;
    const field = localRef.current;
    const start = field?.selectionStart ?? value.length;
    const end = field?.selectionEnd ?? value.length;
    const next = applyMarkdownFormat(value, start, end, action, maxLength);
    pendingSelectionRef.current = { start: next.selectionStart, end: next.selectionEnd };
    if (next.value === value) {
      if (field) {
        pendingSelectionRef.current = null;
        field.focus();
        field.setSelectionRange(next.selectionStart, next.selectionEnd);
      }
      return;
    }
    pushSnapshot({ value, start, end }, true);
    onChange(next.value);
  }

  function handleSelectAll() {
    if (disabled || !value) return;
    if (previewing) {
      pendingSelectionRef.current = { start: 0, end: value.length };
      setPreview(false);
      return;
    }
    const field = localRef.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(0, value.length);
  }

  function fallbackSelectAllForPaste() {
    if (previewing) {
      pendingSelectionRef.current = { start: 0, end: value.length };
      setPreview(false);
    } else if (localRef.current) {
      localRef.current.focus();
      localRef.current.setSelectionRange(0, value.length);
    }
    toast("已全选正文，直接点系统粘贴即可替换");
  }

  async function handleReplacePaste() {
    if (editLocked) return;
    const readText = navigator.clipboard?.readText;
    if (typeof readText !== "function") {
      fallbackSelectAllForPaste();
      return;
    }
    try {
      const text = await readText.call(navigator.clipboard);
      if (!text) {
        toast("剪贴板为空");
        return;
      }
      const previous = value;
      const start = localRef.current?.selectionStart ?? value.length;
      const end = localRef.current?.selectionEnd ?? value.length;
      const truncated = typeof maxLength === "number" && text.length > maxLength;
      const nextValue = truncated ? text.slice(0, maxLength) : text;
      pushSnapshot({ value: previous, start, end }, true);
      pendingSelectionRef.current = { start: nextValue.length, end: nextValue.length };
      if (previewing) setPreview(false);
      onChange(nextValue);
      if (truncated) {
        toast("剪贴板内容超出字数上限，已自动截断", {
          action: {
            label: "撤销",
            onClick: () => {
              pendingSelectionRef.current = { start: previous.length, end: previous.length };
              onChange(previous);
            },
          },
        });
      } else {
        toast("已用剪贴板内容替换正文", {
          action: {
            label: "撤销",
            onClick: () => {
              pendingSelectionRef.current = { start: previous.length, end: previous.length };
              onChange(previous);
            },
          },
        });
      }
    } catch {
      fallbackSelectAllForPaste();
    }
  }

  function handleTogglePreview() {
    if (previewing) {
      shouldFocusAfterEditRef.current = true;
      setPreview(false);
    } else {
      setPreview(true);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (editLocked || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key === "b") {
      event.preventDefault();
      runFormat("bold");
    } else if (key === "i") {
      event.preventDefault();
      runFormat("italic");
    } else if (key === "k") {
      event.preventDefault();
      runFormat("link");
    } else if (key === "z" && historyRef.current.length > 0) {
      event.preventDefault();
      handleUndo();
    }
  }

  return (
    <div className={cn("md-editor", variant === "flush" && "is-flush", className)}>
      <div className="md-toolbar" role="toolbar" aria-label="Markdown 格式工具栏">
        <div className="md-toolbar-scroll">
          {FORMAT_BUTTONS.map((btn) => (
            <button
              key={btn.action}
              type="button"
              className="md-toolbar-btn"
              aria-label={btn.label}
              title={btn.shortcut ? `${btn.label} (${btn.shortcut})` : btn.label}
              disabled={editLocked || previewing}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => runFormat(btn.action)}
            >
              {btn.icon}
            </button>
          ))}
        </div>

        <div className="md-toolbar-actions">
          <button
            type="button"
            className="md-toolbar-btn"
            aria-label="撤销"
            title="撤销 (⌘/Ctrl+Z)"
            disabled={editLocked || !canUndo}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleUndo}
          >
            <UndoIcon size={14} />
          </button>
          <button
            type="button"
            className="md-toolbar-btn"
            aria-label="全选正文"
            title="全选正文"
            disabled={disabled || !value}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleSelectAll}
          >
            <TextSelectIcon size={14} />
          </button>
          <button
            type="button"
            className="md-toolbar-btn"
            aria-label="替换粘贴"
            title="用剪贴板内容替换全文"
            disabled={editLocked}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void handleReplacePaste()}
          >
            <ClipboardPasteIcon size={14} />
          </button>
          <button
            type="button"
            className="md-toolbar-btn"
            aria-label={previewing ? "切回编辑" : "预览 Markdown"}
            aria-pressed={previewing}
            title={previewing ? "切回编辑" : "预览 Markdown"}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleTogglePreview}
          >
            {previewing ? <PenIcon size={14} /> : <EyeIcon size={14} />}
          </button>
        </div>
      </div>

      {previewing ? (
        <div
          className={cn("md-preview", previewClassName)}
          role="region"
          aria-label="Markdown 预览"
        >
          {value.trim() ? (
            <MarkdownContent content={value} />
          ) : (
            <p className="md-preview-empty">暂无可预览的内容</p>
          )}
        </div>
      ) : (
        <textarea
          ref={(node) => {
            localRef.current = node;
            assignRef(textareaRef, node);
          }}
          id={id}
          value={value}
          onChange={(event) => {
            const field = event.currentTarget;
            pushSnapshot(
              {
                value,
                start: field.selectionStart ?? value.length,
                end: field.selectionEnd ?? value.length,
              },
              false,
            );
            onChange(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={rows}
          maxLength={maxLength}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          className={cn("md-editor-textarea", textareaClassName)}
        />
      )}
    </div>
  );
}
