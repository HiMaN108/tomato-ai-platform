"use client";
import { useState } from "react";

export function CopyButton({ text, label = "Copy key", className = "btn" }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  const labels = { idle: label, copied: "Copied ✓", failed: "Could not copy. Select it instead." };
  return <button type="button" className={className} onClick={copy}><span aria-live="polite">{labels[state]}</span></button>;
}
