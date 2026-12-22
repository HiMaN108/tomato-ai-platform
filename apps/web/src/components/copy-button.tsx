"use client";
import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  const labels = { idle: "Copy key", copied: "Copied ✓", failed: "Could not copy. Select it instead." };
  return <button type="button" className="btn" onClick={copy}><span aria-live="polite">{labels[state]}</span></button>;
}
