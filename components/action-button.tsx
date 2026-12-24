"use client";

import { useFormStatus } from "react-dom";
import { useBilingualText } from "@/lib/display-language";

export function ActionButton({
  children,
  className = "kh-button-primary",
  form,
  disabled,
  confirmMessage
}: {
  children: React.ReactNode;
  className?: string;
  form?: string;
  disabled?: boolean;
  // Opt-in guard for destructive actions (delete a task/meeting, etc.) -
  // blocks the form submit itself if the user cancels, no separate modal
  // state needed.
  confirmMessage?: string;
}) {
  const { pending } = useFormStatus();
  const t = useBilingualText();
  return (
    <button
      className={className}
      disabled={pending || disabled}
      form={form}
      onClick={confirmMessage ? (event) => { if (!window.confirm(confirmMessage)) event.preventDefault(); } : undefined}
    >
      {pending ? t("កំពុងដំណើរការ...", "Working...") : children}
    </button>
  );
}
