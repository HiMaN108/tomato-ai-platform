import { useId, type ComponentProps } from "react";
import type { HelpTopic } from "@/lib/help";
import { HelpTip } from "./help-tip";

export function Field({ label, topic, ...input }: { label: string; topic?: HelpTopic } & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="text-sm">
      <div className="mb-1">
        <label htmlFor={id} className="font-medium">{label}</label>
        {topic && <HelpTip topic={topic} label={label} />}
      </div>
      <input id={id} className="input" {...input} />
    </div>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  return children && <p role="alert" className="shake text-sm text-brand-dark">{children}</p>;
}
