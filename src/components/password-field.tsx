"use client";

import { useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/icons";

const FIELD = "field mt-2";
const LABEL = "block text-[12.5px] font-medium tracking-[0.01em] text-muted";

export function PasswordField({
  id,
  label,
  autoComplete,
  minLength,
  placeholder,
  value,
  onChange,
  error,
  className,
}: {
  id: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
  error?: string | null;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={className}>
      <label className={LABEL} htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          placeholder={placeholder}
          value={value}
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${FIELD} pr-11 ${error ? "border-accent" : ""}`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "隐藏密码" : "显示密码"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted transition-colors hover:text-ink focus-visible:text-ink"
        >
          {visible ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-[12px] text-accent">
          {error}
        </p>
      )}
    </div>
  );
}
