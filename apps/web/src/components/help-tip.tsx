"use client";
import { Tooltip } from "radix-ui";
import { useState } from "react";
import { help, type HelpTopic } from "@/lib/help";

/** A "?" that explains what something is and why. Opens on hover, keyboard focus or tap. */
export function HelpTip({ topic, label }: { topic: HelpTopic; label: string }) {
  const [open, setOpen] = useState(false);
  const { what, why } = help[topic];
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger
          type="button"
          aria-label={`Help: ${label}`}
          // Radix closes on press. Touch screens have no hover, so a tap must open it instead.
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          className="ml-1.5 inline-grid size-4.5 shrink-0 place-items-center rounded-full border border-line bg-card align-middle text-[11px] font-semibold text-muted transition hover:scale-110 hover:border-brand hover:text-brand"
        >
          ?
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content sideOffset={6} collisionPadding={12} className="tip z-50 max-w-72 space-y-2 rounded-lg bg-ink p-3.5 text-sm font-normal text-white shadow-lg">
            <p><strong className="text-accent">What:</strong> {what}</p>
            <p><strong className="text-accent">Why:</strong> {why}</p>
            <Tooltip.Arrow className="fill-ink" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
